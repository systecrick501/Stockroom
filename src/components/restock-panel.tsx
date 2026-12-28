"use client";

import { Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { restockScanMatches } from "@/lib/car-stock-rules";
import { api } from "./api";
import { RestockScanField } from "./restock-scan-field";

export type RestockPanelLine = {
  item_id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity: number;
  warehouse_quantity: number;
  suggested_quantity: number;
};

export function RestockPanel({
  carId,
  carName,
  threshold,
  lines,
  canSave,
}: {
  carId: number;
  carName: string;
  threshold: number;
  lines: RestockPanelLine[];
  canSave: boolean;
}) {
  const router = useRouter();
  const [scans, setScans] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const transferable = useMemo(() => lines.filter((line) => line.suggested_quantity > 0), [lines]);
  const remaining = useMemo(
    () => transferable.filter((line) => !scans[line.item_id]),
    [transferable, scans],
  );

  function confirmCode(code: string) {
    setError(null);
    const match = remaining.find((line) => restockScanMatches(code, { id: line.item_id, sku: line.sku, barcode: line.barcode }));
    if (!match) {
      const already = lines.find((line) => restockScanMatches(code, { id: line.item_id, sku: line.sku, barcode: line.barcode }));
      setError(already ? `${already.name} is already confirmed.` : "That scan is not on this restock list.");
      return;
    }
    setScans((current) => ({ ...current, [match.item_id]: code.trim() }));
    setStatus(`Confirmed ${match.name}`);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const result = await api<{ car_name: string; units: number; lines: { name: string }[] }>(
        "/api/transfers/bulk",
        "POST",
        {
          car_location_id: carId,
          direction: "to_car",
          lines: transferable.map((line) => ({ item_id: line.item_id, quantity: line.suggested_quantity })),
          scans: transferable.map((line) => ({ item_id: line.item_id, code: scans[line.item_id] })),
        },
      );
      setStatus(
        `Restocked ${result.car_name} with ${result.units} unit${result.units === 1 ? "" : "s"} across ${result.lines.length} item${result.lines.length === 1 ? "" : "s"}. Total on-hand is unchanged.`,
      );
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (lines.length === 0) return null;

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Restock {carName}</h2>
          <p className="text-xs text-slate-500">
            This car is at or below its low-stock threshold of {threshold}. Print the list, scan each item barcode, then save the transfer.
          </p>
        </div>
        <button type="button" className="btn-secondary no-print" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print list
        </button>
      </div>
      <div className="print-only hidden px-5 pt-4">
        <h1 className="text-xl font-semibold">Restock list · {carName}</h1>
        <p className="text-sm text-slate-600">Car low-stock threshold: {threshold}</p>
      </div>
      <table className="data-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>On car</th>
            <th>Warehouse</th>
            <th>Restock</th>
            <th className="no-print">Scan</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.item_id}>
              <td>
                <div className="font-medium">{line.name}</div>
                <div className="font-mono text-xs text-slate-500">{line.sku}{line.barcode ? ` · ${line.barcode}` : ""}</div>
              </td>
              <td className="tabular-nums">{line.quantity}</td>
              <td className="tabular-nums">{line.warehouse_quantity}</td>
              <td className="tabular-nums font-semibold">
                {line.suggested_quantity}
                {line.suggested_quantity < 1 ? (
                  <div className="text-xs font-normal text-rose-600">Warehouse is short</div>
                ) : null}
              </td>
              <td className="no-print">
                {scans[line.item_id] ? (
                  <span className="text-xs font-medium text-emerald-700">Confirmed</span>
                ) : (
                  <span className="text-xs text-amber-700">Scan barcode</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canSave && (
        <div className="no-print space-y-3 border-t border-slate-100 p-4">
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
          <RestockScanField onCode={confirmCode} disabled={saving || remaining.length === 0} />
          <p className="text-xs text-slate-500">
            {remaining.length === 0
              ? "Every item is confirmed. Save to move the warehouse units onto this car."
              : `${remaining.length} item${remaining.length === 1 ? " still needs" : "s still need"} a barcode scan.`}
          </p>
          <button
            type="button"
            className="btn-primary w-full justify-center"
            disabled={saving || remaining.length > 0 || transferable.length === 0}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save restock"}
          </button>
        </div>
      )}
    </div>
  );
}
