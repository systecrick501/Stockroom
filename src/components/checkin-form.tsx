"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { api } from "./api";
import { matchCheckoutQuery } from "@/lib/checkout-rules";
import { RapidScanner } from "./rapid-scanner";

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
}: {
  sessionId: number;
  lines: Line[];
  loaner?: LoanerInfo | null;
}) {
  const router = useRouter();
  const [returned, setReturned] = useState<Record<number, number>>(
    Object.fromEntries(lines.map((line) => [line.item_id, 0])),
  );
  const [returnLoaner, setReturnLoaner] = useState(Boolean(loaner));
  const [choices, setChoices] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <RapidScanner onCode={addCode} disabled={saving} placeholder="Type a name from this checkout, or scan it…" />
      <div className="min-w-0 space-y-4">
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
                    className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50"
                    onClick={() => bump(line)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{line.name}</span>
                      <span className="font-mono text-xs text-slate-500">{line.sku}</span>
                    </span>
                    <span className="text-sm text-slate-500">took {line.quantity_out}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Unused items coming back</h2>
              <p className="text-xs text-slate-500">Anything not returned is recorded as used.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn-secondary py-1 text-xs"
                disabled={saving}
                onClick={returnAll}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Return all
              </button>
              <button
                type="button"
                className="btn-ghost py-1 text-xs"
                disabled={saving}
                onClick={markAllUsed}
              >
                All used
              </button>
            </div>
          </div>
          <ul className="divide-y divide-slate-100">
            {lines.map((line) => {
              const qty = returned[line.item_id] ?? 0;
              return (
                <li key={line.item_id} className="flex items-center gap-2 px-4 py-3 sm:gap-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{line.name}</div>
                    <div className="font-mono text-xs text-slate-500">{line.sku} · took {line.quantity_out}</div>
                    <div className="text-xs text-slate-500">Used if not returned: {line.quantity_out - qty}</div>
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
                  Return loaner device <strong className="font-mono">{loaner.asset_tag}</strong>
                  {loaner.label ? ` (${loaner.label})` : ""} to <strong>In stock</strong>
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
