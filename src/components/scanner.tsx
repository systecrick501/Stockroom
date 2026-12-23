"use client";

import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Keyboard } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { isRetailCode } from "@/lib/scan";
import { api } from "./api";
import { MovementForm } from "./movement-form";
import { DeviceLookups, ProductLookup, type ScanOptions } from "./scan-lookups";

type FoundItem = { id: number; sku: string; name: string; quantity: number; warehouse_quantity?: number; reorder_threshold: number; customer_price: number; unit_cost?: number; location: string | null };
type FoundDevice = {
  id: number; asset_tag: string; hostname: string; make: string; model: string; serial_number: string;
  status: string; customer_name: string | null; halo_asset_id: number | null; ninja_device_id: number | null;
};
type Lookup = { code: string; items: FoundItem[]; devices: FoundDevice[] };

export function Scanner({
  options,
  customers,
  devices,
  canManageItems = false,
  canManageAssets = false,
  canCheckout = false,
  markupPercent,
}: {
  options: ScanOptions | null;
  customers: { id: number; name: string }[];
  devices: { id: number; asset_tag: string; label: string; customer_id: number | null }[];
  canManageItems?: boolean;
  canManageAssets?: boolean;
  canCheckout?: boolean;
  markupPercent: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const requestId = useRef(0);
  const [active, setActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [result, setResult] = useState<Lookup | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookup = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const current = ++requestId.current;
    setResult(null);
    if (code.length > 200) {
      setLooking(false);
      setError("Code too long. Scan the product barcode, serial number or asset tag.");
      return;
    }
    setLooking(true);
    setError(null);
    try {
      const data = await api<Omit<Lookup, "code">>(`/api/lookup?code=${encodeURIComponent(code)}`, "GET");
      if (requestId.current !== current) return;
      setResult({ code, ...data });
      if (navigator.vibrate) navigator.vibrate(60);
    } catch (err) {
      if (requestId.current === current) setError((err as Error).message);
    } finally {
      if (requestId.current === current) setLooking(false);
    }
  }, []);

  const stop = useCallback(() => {
    cameraSession.current++;
    controlsRef.current?.stop();
    controlsRef.current = null;
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser can't open the camera here. Use HTTPS, or type / use a USB scanner below.");
      return;
    }
    const session = ++cameraSession.current;
    setActive(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (cameraSession.current !== session) return;
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 150 });
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current!,
        (res, _, controls) => {
          if (!res || cameraSession.current !== session) return;
          // Hold this result for review; the next camera frame must not replace it.
          controlsRef.current = controls;
          stop();
          void lookup(res.getText());
        },
      );
      // The first frame can resolve synchronously while the camera is still starting.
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
      stop();
    }
  }, [lookup, stop]);

  useEffect(() => stop, [stop]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="card overflow-hidden">
          <div className="relative aspect-[4/3] bg-slate-900">
            <video ref={videoRef} className={`h-full w-full object-cover ${active ? "" : "hidden"}`} muted playsInline />
            {active ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="h-1/2 w-3/4 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
            ) : (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-slate-300">
                <div>
                  <Camera className="mx-auto mb-3 h-10 w-10 text-slate-500" />
                  <p className="text-sm">Point your camera at a barcode, QR code or asset tag.</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <span className="text-sm text-slate-500">{active ? (looking ? "Looking up…" : "Scanning…") : "Camera off"}</span>
            {active ? (
              <button className="btn-secondary" onClick={stop}><CameraOff className="h-4 w-4" /> Stop camera</button>
            ) : (
              <button className="btn-primary" onClick={start}><Camera className="h-4 w-4" /> Start camera</button>
            )}
          </div>
        </div>
        {cameraError && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{cameraError}</p>}

        <form
          className="card flex gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            stop();
            void lookup(manual);
            setManual("");
          }}
        >
          <div className="relative flex-1">
            <Keyboard className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              autoFocus
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Type or use a USB/Bluetooth scanner…"
              className="input pl-9 font-mono"
              aria-label="Barcode, SKU or asset tag"
            />
          </div>
          <button className="btn-secondary">Look up</button>
        </form>
      </div>

      <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {!result && (
          <div role="status" className="card p-8 text-center text-sm text-slate-500">
            {looking ? "Checking Stockroom…" : "Scan results appear here."}
          </div>
        )}
        {result && (
          <div key={result.code} className="space-y-4 break-words">
            <div className="text-sm text-slate-500">
              Scanned <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono break-all text-slate-800">{result.code}</span>
            </div>
            {result.items.map((item) => (
              <div key={item.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link href={`/items/${item.id}`} className="text-lg font-semibold hover:text-indigo-600">{item.name}</Link>
                    <div className="font-mono text-xs text-slate-500">{item.sku} · {item.location ?? "No location"}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">On hand</div>
                    <div className={`text-2xl font-semibold tabular-nums ${item.quantity <= item.reorder_threshold ? "text-amber-600" : ""}`}>{item.quantity}</div>
                    <div className="text-xs text-slate-500">Warehouse {item.warehouse_quantity ?? item.quantity}</div>
                  </div>
                </div>
                {canManageItems ? (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <MovementForm
                      key={item.id}
                      itemId={item.id}
                      onHand={item.warehouse_quantity ?? item.quantity}
                      unitCost={item.unit_cost ?? 0}
                      customerPrice={item.customer_price}
                      customers={customers}
                      devices={devices}
                      markupPercent={markupPercent}
                      compact
                      onDone={(q) =>
                        setResult((r) => r && { ...r, items: r.items.map((i) => (i.id === item.id ? { ...i, quantity: q } : i)) })
                      }
                    />
                  </div>
                ) : canCheckout ? (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap gap-2">
                      <Link href="/checkout/new" className="btn-secondary">Check out stock for a job</Link>
                      <Link href="/cars" className="btn-secondary">Transfer to a car</Link>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
            {result.devices.map((d) => (
              <Link key={d.id} href={`/devices/${d.id}`} className="card block p-5 hover:border-indigo-300">
                <div className="text-xs font-medium tracking-wide text-indigo-600 uppercase">Customer device</div>
                <div className="mt-1 font-mono text-lg font-semibold">{d.asset_tag}</div>
                <div className="text-sm text-slate-600">{d.hostname.trim() || "No hostname"} · {d.customer_name ?? "Our stock"}</div>
                <div className="text-xs text-slate-500">Serial {d.serial_number || "—"} · {d.status.replace("_", " ")}</div>
                <div className="text-xs text-indigo-600">
                  {[d.halo_asset_id && `HaloPSA #${d.halo_asset_id}`, d.ninja_device_id && `NinjaOne #${d.ninja_device_id}`].filter(Boolean).join(" · ")}
                </div>
              </Link>
            ))}
            {options && canManageItems && !result.items.length && !result.devices.length && isRetailCode(result.code) && (
              <ProductLookup code={result.code} options={options} />
            )}
            {options && canManageAssets && (!result.items.length || result.devices.length > 0) && (
              <DeviceLookups code={result.code} options={options} />
            )}
            {result.items.length === 0 && result.devices.length === 0 && (
              <div className="card p-5">
                <p className="text-sm font-medium">No local match in Stockroom.</p>
                {(canManageItems || canManageAssets) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canManageItems && result.code.length <= 128 && (
                      <Link href={`/items/new?barcode=${encodeURIComponent(result.code)}`} className="btn-secondary">Create item manually</Link>
                    )}
                    {canManageAssets && result.code.length <= 64 && (
                      <Link href={`/devices/new?tag=${encodeURIComponent(result.code)}`} className="btn-secondary">Add as device asset tag</Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
