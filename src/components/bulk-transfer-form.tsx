"use client";

import { Minus, Plus, Printer, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { restockScanMatches } from "@/lib/car-stock-rules";
import { api } from "./api";
import { RestockScanField } from "./restock-scan-field";

type ItemOption = {
  id: number;
  sku: string;
  name: string;
  barcode: string | null;
  warehouse_quantity: number;
  car_quantities: Record<string, number>;
};
type CarOption = { id: number; name: string };
type PendingLine = { item_id: number; sku: string; name: string; barcode: string | null; quantity: number };

export function BulkTransferForm({
  mode,
  items,
  cars,
  defaultCarId,
  initialLines = [],
}: {
  mode: "restock" | "consolidate";
  items: ItemOption[];
  cars: CarOption[];
  defaultCarId?: number;
  initialLines?: PendingLine[];
}) {
  const router = useRouter();
  const restock = mode === "restock";
  const initialCarId = cars.some((row) => row.id === defaultCarId) ? defaultCarId : cars[0]?.id;
  const [carId, setCarId] = useState(String(initialCarId ?? ""));
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<PendingLine[]>(initialLines);
  const [scans, setScans] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const car = cars.find((row) => String(row.id) === carId);

  const availableFor = (item: ItemOption) =>
    restock ? item.warehouse_quantity : Number(item.car_quantities[carId] ?? 0);

  const catalog = useMemo(() => {
    const source = restock ? items : items.filter((item) => Number(item.car_quantities[carId] ?? 0) > 0);
    const q = query.trim().toLowerCase();
    if (!q) return source.slice(0, 12);
    return source
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          (item.barcode?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 12);
  }, [carId, items, query, restock]);

  function addItem(item: ItemOption) {
    setError(null);
    setStatus(null);
    setLines((current) => {
      const existing = current.find((line) => line.item_id === item.id);
      if (existing) {
        return current.map((line) => (line.item_id === item.id ? { ...line, quantity: line.quantity + 1 } : line));
      }
      return [...current, { item_id: item.id, sku: item.sku, name: item.name, barcode: item.barcode, quantity: 1 }];
    });
  }

  function setQuantity(itemId: number, quantity: number) {
    const next = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
    setLines((current) => current.map((line) => (line.item_id === itemId ? { ...line, quantity: next } : line)));
  }

  function confirmCode(code: string) {
    setError(null);
    const remaining = lines.filter((line) => !scans[line.item_id]);
    const match = remaining.find((line) => restockScanMatches(code, { id: line.item_id, sku: line.sku, barcode: line.barcode }));
    if (!match) {
      const already = lines.find((line) => restockScanMatches(code, { id: line.item_id, sku: line.sku, barcode: line.barcode }));
      setError(already ? `${already.name} is already confirmed.` : "That scan is not on this restock list.");
      setStatus(null);
      return;
    }
    setScans((current) => ({ ...current, [match.item_id]: code.trim() }));
    setStatus(`Confirmed ${match.name}`);
  }

  async function submit() {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const result = await api<{ car_name: string; units: number; lines: { name: string }[] }>(
        "/api/transfers/bulk",
        "POST",
        {
          car_location_id: Number(carId),
          direction: restock ? "to_car" : "to_warehouse",
          lines: lines.map((line) => ({ item_id: line.item_id, quantity: line.quantity })),
          ...(restock ? { scans: lines.map((line) => ({ item_id: line.item_id, code: scans[line.item_id] })) } : {}),
        },
      );
      setLines([]);
      setScans({});
      setStatus(
        restock
          ? `Restocked ${result.car_name} with ${result.units} unit${result.units === 1 ? "" : "s"} across ${result.lines.length} item${result.lines.length === 1 ? "" : "s"}. Total on-hand is unchanged.`
          : `Consolidated ${result.units} unit${result.units === 1 ? "" : "s"} from ${result.car_name} back to the warehouse. Total on-hand is unchanged.`,
      );
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (cars.length === 0) {
    return <p className="text-sm text-slate-500">Add a car location in Settings before moving stock.</p>;
  }

  const overLines = lines.filter((line) => {
    const item = items.find((row) => row.id === line.item_id);
    return item ? line.quantity > availableFor(item) : true;
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div>
          <label className="field-label" htmlFor={`${mode}-car`}>Car</label>
          <select
            id={`${mode}-car`}
            className="input"
            value={carId}
            onChange={(e) => {
              setCarId(e.target.value);
              setLines([]);
              setScans({});
              setError(null);
              setStatus(null);
            }}
          >
            {cars.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </div>
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 p-4">
            <label className="field-label" htmlFor={`${mode}-item-search`}>Add items</label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id={`${mode}-item-search`}
                type="search"
                className="input pl-9"
                placeholder="Search by name, SKU, or barcode…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (catalog.length === 1) {
                      addItem(catalog[0]);
                      setQuery("");
                    }
                  }
                }}
                disabled={saving}
              />
            </div>
          </div>
          {catalog.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              {restock
                ? items.length === 0
                  ? "No items available to restock."
                  : `No items match "${query.trim()}".`
                : `No stock on ${car?.name ?? "this car"} to consolidate.`}
            </p>
          ) : (
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {catalog.map((item) => {
                const pending = lines.find((line) => line.item_id === item.id);
                const available = availableFor(item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 disabled:opacity-50"
                      disabled={saving}
                      onClick={() => addItem(item)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{item.name}</span>
                        <span className="font-mono text-xs text-slate-500">
                          {item.sku} · {available} {restock ? "in warehouse" : `on ${car?.name ?? "car"}`}
                        </span>
                      </span>
                      {pending && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                          {pending.quantity} in list
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                        <Plus className="h-3.5 w-3.5" /> Add
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">
                {restock ? "Restock list" : "Consolidate list"}
                {lines.length > 0 ? ` (${lines.length})` : ""}
              </h2>
              <p className="text-xs text-slate-500">
                {restock
                  ? "Each line moves warehouse units onto this car. Scan each item barcode before saving. Nothing is recorded as used. If any line is short, the whole save is refused."
                  : "Each line moves units from this car back to the warehouse. If any line is short, the whole save is refused."}
              </p>
            </div>
            {restock && lines.length > 0 && (
              <button type="button" className="btn-secondary no-print" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print list
              </button>
            )}
          </div>
          {restock && lines.length > 0 && (
            <div className="print-only px-5 pt-4">
              <h1 className="text-xl font-semibold">Restock list · {car?.name ?? "Car"}</h1>
            </div>
          )}
          {lines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Add items and quantities, then save once.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lines.map((line) => {
                const item = items.find((row) => row.id === line.item_id);
                const available = item ? availableFor(item) : 0;
                return (
                  <li key={line.item_id} className="flex items-center gap-2 px-4 py-3 sm:gap-3 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{line.name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {line.sku} · {available} available
                      </div>
                      {line.quantity > available && (
                        <div className="text-xs text-rose-600">More than available — the save will be refused.</div>
                      )}
                      {restock && (
                        <div className={`text-xs ${scans[line.item_id] ? "text-emerald-700" : "text-amber-700"}`}>
                          {scans[line.item_id] ? "Barcode confirmed" : "Scan barcode before saving"}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn-secondary px-2 py-1.5"
                        aria-label={`Decrease quantity for ${line.name}`}
                        disabled={saving || line.quantity <= 1}
                        onClick={() => setQuantity(line.item_id, line.quantity - 1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        className="input w-16 text-center tabular-nums"
                        aria-label={`Quantity for ${line.name}`}
                        value={line.quantity}
                        onChange={(e) => setQuantity(line.item_id, Number(e.target.value) || 1)}
                      />
                      <button
                        type="button"
                        className="btn-secondary px-2 py-1.5"
                        aria-label={`Increase quantity for ${line.name}`}
                        disabled={saving}
                        onClick={() => setQuantity(line.item_id, line.quantity + 1)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost px-2 text-slate-400 hover:text-rose-600"
                      aria-label={`Remove ${line.name}`}
                      onClick={() => {
                        setLines((current) => current.filter((row) => row.item_id !== line.item_id));
                        setScans((current) => {
                          const next = { ...current };
                          delete next[line.item_id];
                          return next;
                        });
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="border-t border-slate-100 p-4">
            {overLines.length > 0 && (
              <p className="mb-3 text-sm text-rose-700">
                One or more lines exceed what is available. Saving will be refused and nothing will move.
              </p>
            )}
            {restock && lines.length > 0 && (
              <div className="no-print mb-3">
                <RestockScanField
                  onCode={confirmCode}
                  disabled={saving || lines.every((line) => scans[line.item_id])}
                />
              </div>
            )}
            <button
              type="button"
              className="btn-primary w-full justify-center"
              disabled={saving || !carId || lines.length === 0 || (restock && lines.some((line) => !scans[line.item_id]))}
              onClick={() => void submit()}
            >
              {saving ? "Saving…" : restock ? "Restock car" : "Consolidate stock"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
