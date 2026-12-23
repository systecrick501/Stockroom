"use client";

import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Minus, Plus, RotateCcw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { CheckinPhotos, type CheckinPhotoDevice } from "./checkin-photos";
import { matchCheckoutQuery } from "@/lib/checkout-rules";
import { deviceChoiceLabel } from "@/lib/device-label";

const SAME_CODE_MS = 1500;

type Line = {
  item_id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity_out: number;
  quantity_returned: number;
};

type LoanerInfo = { id: number; asset_tag: string; label: string | null };

export function CheckinForm({
  sessionId,
  lines,
  loaner,
  photoDevices = [],
}: {
  sessionId: number;
  lines: Line[];
  loaner?: LoanerInfo | null;
  photoDevices?: CheckinPhotoDevice[];
}) {
  const router = useRouter();
  const [returned, setReturned] = useState<Record<number, number>>(
    Object.fromEntries(lines.map((line) => [line.item_id, 0])),
  );
  const [returnLoaner, setReturnLoaner] = useState(Boolean(loaner));
  const [query, setQuery] = useState("");
  const [choices, setChoices] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const lastScan = useRef({ code: "", at: 0 });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const filteredLines = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter(
      (line) =>
        line.name.toLowerCase().includes(q) ||
        line.sku.toLowerCase().includes(q) ||
        (line.barcode?.toLowerCase().includes(q) ?? false),
    );
  }, [lines, query]);

  const bump = useCallback((line: Line) => {
    setChoices([]);
    setError(null);
    setReturned((current) => {
      const next = Math.min(line.quantity_out, (current[line.item_id] ?? 0) + 1);
      return { ...current, [line.item_id]: next };
    });
    setStatus(`Returning ${line.name}`);
  }, []);

  const addCode = useCallback(async (code: string) => {
    setError(null);
    const local = matchCheckoutQuery(code, lines);
    if (local.exact) {
      bump(local.exact);
      return;
    }
    if (local.matches.length > 1) {
      setChoices(local.matches);
      setStatus(null);
      return;
    }
    try {
      const result = await api<{ item: { id: number; name: string } | null; matches: { name: string }[] }>(
        `/api/checkout/lookup?code=${encodeURIComponent(code)}`,
        "GET",
      );
      const line = result.item ? lines.find((row) => row.item_id === result.item!.id) : undefined;
      if (result.item && !line) {
        setChoices([]);
        setError(`${result.item.name} was not on this checkout.`);
        return;
      }
      setChoices([]);
      setError(result.matches.length > 0 ? "None of those items are on this checkout." : "No matching item on this checkout.");
    } catch (err) {
      setChoices([]);
      setError((err as Error).message);
    }
  }, [bump, lines]);

  const addCodeRef = useRef(addCode);
  addCodeRef.current = addCode;

  const stopCamera = useCallback(() => {
    cameraSession.current++;
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access isn't available here (browsers require HTTPS on phones/LAN). Type a name or use a USB scanner instead.");
      return;
    }
    const session = ++cameraSession.current;
    setCameraActive(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (cameraSession.current !== session) return;
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 150 });
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current!,
        (res) => {
          if (!res || cameraSession.current !== session) return;
          const code = res.getText().trim();
          if (!code) return;
          const now = Date.now();
          if (code === lastScan.current.code && now - lastScan.current.at < SAME_CODE_MS) return;
          lastScan.current = { code, at: now };
          void addCodeRef.current(code);
          if (navigator.vibrate) navigator.vibrate(40);
        },
      );
      if (cameraSession.current === session) controlsRef.current = scanner;
      else scanner.stop();
    } catch (err) {
      if (cameraSession.current !== session) return;
      const name = (err as Error).name;
      setCameraError(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in your browser settings and try again."
          : name === "NotFoundError"
            ? "No camera was found on this device."
            : "Couldn't start the camera.",
      );
      stopCamera();
    }
  }, [stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);

  function setQty(itemId: number, quantityOut: number, value: number) {
    const next = Number.isFinite(value) ? Math.max(0, Math.min(quantityOut, Math.trunc(value))) : 0;
    setReturned((current) => ({ ...current, [itemId]: next }));
  }

  function returnAll() {
    setReturned(Object.fromEntries(lines.map((line) => [line.item_id, line.quantity_out])));
    setStatus("Marked all items as returned.");
    setError(null);
  }

  function markAllUsed() {
    setReturned(Object.fromEntries(lines.map((line) => [line.item_id, 0])));
    setStatus("Marked all items as used (0 returned).");
    setError(null);
  }

  async function complete() {
    stopCamera();
    setSaving(true);
    setError(null);
    try {
      await api(`/api/checkout/${sessionId}/checkin`, "POST", {
        return_loaner: loaner ? returnLoaner : false,
        lines: lines.map((line) => ({ item_id: line.item_id, quantity_returned: returned[line.item_id] ?? 0 })),
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const totalOut = lines.reduce((sum, line) => sum + line.quantity_out, 0);
  const totalReturned = lines.reduce((sum, line) => sum + (returned[line.item_id] ?? 0), 0);
  const totalUsed = totalOut - totalReturned;

  return (
    <div className={lines.length > 0 ? "grid grid-cols-1 gap-6 lg:grid-cols-2" : "max-w-xl space-y-4"}>
      {lines.length > 0 && (
        <div className="min-w-0 space-y-4">
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 p-4">
              <label className="field-label" htmlFor="checkin-item-search">Quick pick &amp; scan</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    id="checkin-item-search"
                    type="search"
                    className="input pl-9"
                    placeholder="Search items on this checkout, or scan barcode…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const trimmed = query.trim();
                        if (!trimmed) return;
                        if (filteredLines.length === 1) {
                          bump(filteredLines[0]);
                        } else {
                          void addCode(trimmed);
                        }
                        setQuery("");
                        searchInputRef.current?.focus();
                      }
                    }}
                    disabled={saving}
                  />
                </div>
                {cameraActive ? (
                  <button type="button" className="btn-secondary shrink-0" onClick={stopCamera}>
                    <CameraOff className="h-4 w-4" />
                    <span className="hidden sm:inline">Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    onClick={() => void startCamera()}
                    disabled={saving}
                    title="Scan barcode with camera"
                  >
                    <Camera className="h-4 w-4" />
                    <span className="hidden sm:inline">Scan</span>
                  </button>
                )}
              </div>
              {cameraError && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{cameraError}</p>
              )}
            </div>

            {cameraActive && (
              <div className="relative aspect-[16/9] border-b border-slate-100 bg-slate-900">
                <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="h-1/2 w-3/4 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
                </div>
              </div>
            )}

            <ul className="divide-y divide-slate-100">
              {filteredLines.length === 0 ? (
                <li className="px-4 py-6 text-center text-xs text-slate-500">
                  No items on this checkout match &ldquo;{query}&rdquo;.
                </li>
              ) : (
                filteredLines.map((line) => {
                  const qty = returned[line.item_id] ?? 0;
                  const full = qty >= line.quantity_out;
                  return (
                    <li key={line.item_id}>
                      <button
                        type="button"
                        disabled={saving || full}
                        onClick={() => bump(line)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-900">{line.name}</div>
                          <div className="font-mono text-xs text-slate-500">
                            {line.sku} · {qty} / {line.quantity_out} returning
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium ${
                            full ? "bg-emerald-50 text-emerald-700" : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {full ? "All back" : "+1 return"}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      )}

      <div className="min-w-0 space-y-4">
        <CheckinPhotos sessionId={sessionId} devices={photoDevices} />
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
        {choices.length > 0 && (
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-800">Matching items</h2>
              <p className="text-xs text-slate-500">Pick the unused item you are bringing back.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {choices.map((line) => (
                <li key={line.item_id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50"
                    onClick={() => bump(line)}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{line.name}</div>
                      <div className="font-mono text-xs text-slate-500">{line.sku} · {line.quantity_out} taken</div>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-indigo-600">+1 return</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">
                {lines.length > 0 ? "Items on this checkout" : "Complete check-in"}
              </h2>
              <p className="text-xs text-slate-500">
                {lines.length > 0
                  ? "Adjust returned quantities or scan unused items. Anything not returned is recorded as used."
                  : loaner
                    ? "Confirm the loaner device return to close this loan."
                    : "Confirm the device install to close this checkout. The device stays with the customer."}
              </p>
            </div>
            {lines.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button type="button" className="btn-secondary text-xs" disabled={saving} onClick={returnAll}>
                  <RotateCcw className="h-3.5 w-3.5" /> Return all
                </button>
                <button type="button" className="btn-ghost text-xs" disabled={saving} onClick={markAllUsed}>
                  All used
                </button>
              </div>
            )}
          </div>
          {lines.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {lines.map((line) => {
                const qty = returned[line.item_id] ?? 0;
                return (
                  <li key={line.item_id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{line.name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {line.sku} · Taken: {line.quantity_out} · Used: {line.quantity_out - qty}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-secondary px-2 py-1.5"
                        aria-label={`Decrease returned quantity for ${line.name}`}
                        disabled={saving || qty <= 0}
                        onClick={() => setQty(line.item_id, line.quantity_out, qty - 1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={line.quantity_out}
                        className="input w-16 text-center tabular-nums"
                        aria-label={`Returned quantity for ${line.name}`}
                        value={qty}
                        onChange={(e) => setQty(line.item_id, line.quantity_out, Number(e.target.value))}
                      />
                      <button
                        type="button"
                        className="btn-secondary px-2 py-1.5"
                        aria-label={`Increase returned quantity for ${line.name}`}
                        disabled={saving || qty >= line.quantity_out}
                        onClick={() => setQty(line.item_id, line.quantity_out, qty + 1)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-slate-100 p-4">
            {loaner && (
              <label className="mb-3 flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  checked={returnLoaner}
                  onChange={(e) => setReturnLoaner(e.target.checked)}
                />
                <span>
                  Return loaner device <strong className="font-mono">{deviceChoiceLabel(loaner.asset_tag, loaner.label)}</strong>
                  {" "}to <strong>In stock</strong>
                </span>
              </label>
            )}
            {lines.length > 0 && (
              <div className="mb-3 flex items-center justify-between text-xs text-slate-600">
                <span>Returning: <strong className="text-emerald-700">{totalReturned}</strong></span>
                <span>Used: <strong className="text-amber-700">{totalUsed}</strong></span>
              </div>
            )}
            <button type="button" className="btn-primary w-full justify-center" disabled={saving} onClick={() => void complete()}>
              {saving ? "Saving…" : "Complete check-in"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
