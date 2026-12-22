"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./api";
import { formatMoney } from "@/lib/format";

type Customer = { id: number; name: string };
type Device = { id: number; asset_tag: string; label: string; customer_id: number | null };

const TYPES = [
  { value: "in", label: "Stock in", hint: "Received, returned or found" },
  { value: "out", label: "Stock out", hint: "Used, sold or issued" },
  { value: "adjust", label: "Count", hint: "Set to the counted quantity" },
] as const;

export function MovementForm({
  itemId,
  onHand,
  unitCost,
  customers,
  devices,
  compact = false,
  onDone,
}: {
  itemId: number;
  onHand: number;
  unitCost: number;
  customers: Customer[];
  devices: Device[];
  compact?: boolean;
  onDone?: (quantity: number) => void;
}) {
  const router = useRouter();
  const [type, setType] = useState<"in" | "out" | "adjust">("out");
  const [quantity, setQuantity] = useState(type === "adjust" ? onHand : 1);
  const [receiptTotal, setReceiptTotal] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const after = type === "in" ? onHand + quantity : type === "out" ? onHand - quantity : quantity;
  const receiptAmount = Number(String(receiptTotal).replace(/[$,]/g, "").trim());
  const receiptEach = type === "in" && receiptTotal !== "" && quantity > 0 && Number.isFinite(receiptAmount)
    ? Math.round((receiptAmount / quantity) * 100) / 100
    : null;
  const visibleDevices = devices.filter((d) => !customerId || d.customer_id === Number(customerId));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setDone(null);
    try {
      const res = await api<{ quantity: number }>(`/api/items/${itemId}/movements`, "POST", {
        movement_type: type,
        quantity,
        reason,
        reference,
        customer_id: customerId,
        device_id: deviceId,
        ...(type === "in" && receiptTotal !== "" ? { receipt_total: receiptTotal } : {}),
      });
      setDone(`Saved. ${res.quantity} now on hand.`);
      setReason("");
      setReference("");
      setReceiptTotal("");
      setQuantity(type === "adjust" ? res.quantity : 1);
      onDone?.(res.quantity);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => {
              setType(t.value);
              setQuantity(t.value === "adjust" ? onHand : 1);
            }}
            className={`rounded-md px-2 py-1.5 text-sm font-medium transition ${
              type === t.value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-xs text-slate-500">{TYPES.find((t) => t.value === type)!.hint}</p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="field-label" htmlFor={`qty-${itemId}`}>{type === "adjust" ? "Counted quantity" : "Quantity"}</label>
          <input
            id={`qty-${itemId}`}
            type="number"
            min={type === "adjust" ? 0 : 1}
            required
            className="input text-lg font-semibold"
            value={Number.isNaN(quantity) ? "" : quantity}
            onChange={(e) => setQuantity(e.target.valueAsNumber)}
          />
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">On hand after</div>
          <div className={`text-lg font-semibold tabular-nums ${after < 0 ? "text-rose-600" : "text-slate-900"}`}>
            {Number.isNaN(after) ? "—" : after}
          </div>
        </div>
      </div>

      {type === "in" && (
        <div>
          <label className="field-label" htmlFor={`cost-${itemId}`}>Receipt total (USD)</label>
          <input
            id={`cost-${itemId}`}
            inputMode="decimal"
            className="input"
            value={receiptTotal}
            onChange={(e) => setReceiptTotal(e.target.value)}
            placeholder="0.00"
          />
          <p className="mt-1 text-xs text-slate-500">
            {receiptEach == null
              ? `Total paid for this receipt. It is divided by the quantity received. Current unit cost is ${formatMoney(unitCost)}.`
              : `${formatMoney(receiptAmount)} for ${quantity} is ${formatMoney(receiptEach)} each. Current unit cost is ${formatMoney(unitCost)}.`}
          </p>
        </div>
      )}

      <div>
        <label className="field-label" htmlFor={`reason-${itemId}`}>Reason {type === "adjust" && <span className="text-rose-500">*</span>}</label>
        <input
          id={`reason-${itemId}`}
          className="input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={type === "in" ? "Received PO" : type === "out" ? "Installed for customer" : "Cycle count"}
        />
      </div>

      {type !== "adjust" && (
        <div className={compact ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
          <div>
            <label className="field-label" htmlFor={`ref-${itemId}`}>Reference (PO / ticket)</label>
            <input id={`ref-${itemId}`} className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="T-10512" />
          </div>
          <div>
            <label className="field-label" htmlFor={`cust-${itemId}`}>Customer</label>
            <select
              id={`cust-${itemId}`}
              className="input"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setDeviceId("");
              }}
            >
              <option value="">Internal / none</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {visibleDevices.length > 0 && (
            <div className={compact ? "" : "sm:col-span-2"}>
              <label className="field-label" htmlFor={`dev-${itemId}`}>Customer device (optional)</label>
              <select id={`dev-${itemId}`} className="input" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">Not tied to a device</option>
                {visibleDevices.map((d) => <option key={d.id} value={d.id}>{d.asset_tag} · {d.label}</option>)}
              </select>
            </div>
          )}
        </div>
      )}

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {done && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{done}</p>}
      <button className="btn-primary w-full" disabled={saving}>{saving ? "Saving…" : "Record movement"}</button>
    </form>
  );
}
