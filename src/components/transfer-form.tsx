"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";

type ItemOption = { id: number; sku: string; name: string; warehouse_quantity: number; car_quantity?: number };
type CarOption = { id: number; name: string };

export function TransferForm({
  items,
  cars,
  defaultItemId,
  defaultCarId,
  lockItem = false,
}: {
  items: ItemOption[];
  cars: CarOption[];
  defaultItemId?: number;
  defaultCarId?: number;
  lockItem?: boolean;
}) {
  const router = useRouter();
  const [itemId, setItemId] = useState(String(defaultItemId ?? items[0]?.id ?? ""));
  const [carId, setCarId] = useState(String(defaultCarId ?? cars[0]?.id ?? ""));
  const [direction, setDirection] = useState<"to_car" | "to_warehouse">("to_car");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const item = items.find((row) => String(row.id) === itemId);
  const car = cars.find((row) => String(row.id) === carId);

  async function submit() {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const result = await api<{ quantity: number; warehouse: number; car: number }>("/api/transfers", "POST", {
        item_id: Number(itemId),
        car_location_id: Number(carId),
        quantity: Number(quantity),
        direction,
      });
      setStatus(
        direction === "to_car"
          ? `Moved ${quantity} to ${car?.name ?? "the car"}. Warehouse ${result.warehouse}, car ${result.car}, total ${result.quantity}.`
          : `Moved ${quantity} back to the warehouse. Warehouse ${result.warehouse}, car ${result.car}, total ${result.quantity}.`,
      );
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (items.length === 0 || cars.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        {cars.length === 0 ? "Add a car location in Settings before transferring stock." : "No items available to transfer."}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {!lockItem && (
        <div>
          <label className="field-label" htmlFor="transfer-item">Item</label>
          <select id="transfer-item" className="input" value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((row) => (
              <option key={row.id} value={row.id}>{row.name} ({row.sku})</option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label className="field-label" htmlFor="transfer-car">Car</label>
        <select id="transfer-car" className="input" value={carId} onChange={(e) => setCarId(e.target.value)}>
          {cars.map((row) => (
            <option key={row.id} value={row.id}>{row.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor="transfer-direction">Direction</label>
        <select
          id="transfer-direction"
          className="input"
          value={direction}
          onChange={(e) => setDirection(e.target.value as "to_car" | "to_warehouse")}
        >
          <option value="to_car">Warehouse to car</option>
          <option value="to_warehouse">Car to warehouse</option>
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor="transfer-qty">Quantity</label>
        <input
          id="transfer-qty"
          type="number"
          min={1}
          className="input"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        {item && (
          <p className="mt-1 text-xs text-slate-500">
            Warehouse {item.warehouse_quantity}
            {item.car_quantity != null ? ` · This car ${item.car_quantity}` : ""}
          </p>
        )}
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={saving || !itemId || !carId} onClick={() => void submit()}>
        {saving ? "Transferring…" : "Transfer stock"}
      </button>
    </div>
  );
}
