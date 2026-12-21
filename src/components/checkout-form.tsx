"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { api } from "./api";
import { RapidScanner } from "./rapid-scanner";

type Customer = { id: number; name: string };
type Device = { id: number; asset_tag: string; label: string; customer_id: number | null };
type PendingLine = { item_id: number; sku: string; name: string; quantity: number; on_hand: number };
type LookupItem = { id: number; sku: string; name: string; quantity: number };

export function CheckoutForm({ customers, devices }: { customers: Customer[]; devices: Device[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<"onsite" | "other">("onsite");
  const [customerId, setCustomerId] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<PendingLine[]>([]);
  const [choices, setChoices] = useState<LookupItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const visibleDevices = devices.filter((d) => !customerId || d.customer_id === Number(customerId));

  const addItem = useCallback((item: LookupItem) => {
    setChoices([]);
    setError(null);
    setLines((current) => {
      const existing = current.find((line) => line.item_id === item.id);
      if (existing) {
        return current.map((line) =>
          line.item_id === item.id ? { ...line, quantity: line.quantity + 1, on_hand: item.quantity } : line,
        );
      }
      return [...current, { item_id: item.id, sku: item.sku, name: item.name, quantity: 1, on_hand: item.quantity }];
    });
    setStatus(`Added ${item.name}`);
  }, []);

  const addCode = useCallback(async (code: string) => {
    setError(null);
    try {
      const result = await api<{ item: LookupItem | null; matches: LookupItem[] }>(
        `/api/checkout/lookup?code=${encodeURIComponent(code)}`,
        "GET",
      );
      if (result.item) {
        addItem(result.item);
        return;
      }
      setChoices(result.matches);
      setStatus(null);
    } catch (err) {
      setChoices([]);
      setError((err as Error).message);
    }
  }, [addItem]);

  function setQuantity(itemId: number, quantity: number) {
    setLines((current) =>
      current.map((line) => (line.item_id === itemId ? { ...line, quantity: Math.max(1, quantity) } : line)),
    );
  }

  async function processCheckout() {
    setSaving(true);
    setError(null);
    try {
      const result = await api<{ id: number }>("/api/checkout", "POST", {
        kind,
        reason,
        reference,
        customer_id: customerId || null,
        device_id: deviceId || null,
        lines: lines.map((line) => ({ item_id: line.item_id, quantity: line.quantity })),
      });
      router.push(`/checkout/${result.id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="card space-y-4 p-5">
          <div>
            <label className="field-label" htmlFor="checkout-kind">Checkout type</label>
            <select
              id="checkout-kind"
              className="input"
              value={kind}
              onChange={(e) => setKind(e.target.value as "onsite" | "other")}
            >
              <option value="onsite">Onsite job</option>
              <option value="other">Other checkout</option>
            </select>
          </div>
          {kind === "onsite" ? (
            <>
              <div>
                <label className="field-label" htmlFor="checkout-customer">Customer (optional)</label>
                <select
                  id="checkout-customer"
                  className="input"
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setDeviceId("");
                  }}
                >
                  <option value="">No customer</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-reference">Ticket or PO (optional)</label>
                <input id="checkout-reference" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div>
                <label className="field-label" htmlFor="checkout-device">Device (optional)</label>
                <select id="checkout-device" className="input" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                  <option value="">No device</option>
                  {visibleDevices.map((d) => (
                    <option key={d.id} value={d.id}>{d.asset_tag}{d.label ? ` · ${d.label}` : ""}</option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <div>
              <label className="field-label" htmlFor="checkout-reason">Reason</label>
              <input
                id="checkout-reason"
                className="input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Van restock, loaner kit…"
                required
              />
            </div>
          )}
        </div>
        <RapidScanner onCode={addCode} disabled={saving} />
      </div>

      <div className="min-w-0 space-y-4">
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {status && !error && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{status}</p>}
        {choices.length > 0 && (
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-800">Matching items</h2>
              <p className="text-xs text-slate-500">Several items match that name. Pick the one leaving the stockroom.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {choices.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-slate-50"
                    onClick={() => addItem(item)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-slate-900">{item.name}</span>
                      <span className="font-mono text-xs text-slate-500">{item.sku}</span>
                    </span>
                    <span className="text-sm text-slate-500">{item.quantity} on hand</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-800">Pending items</h2>
            <p className="text-xs text-slate-500">Search again or re-scan to add another. Nothing leaves stock until you process checkout.</p>
          </div>
          {lines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Search by name, or scan a barcode, to build this checkout.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lines.map((line) => (
                <li key={line.item_id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{line.name}</div>
                    <div className="font-mono text-xs text-slate-500">{line.sku} · {line.on_hand} on hand</div>
                    {line.quantity > line.on_hand && (
                      <div className="text-xs text-rose-600">More than on hand — checkout will be refused.</div>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    className="input w-20"
                    aria-label={`Quantity for ${line.name}`}
                    value={line.quantity}
                    onChange={(e) => setQuantity(line.item_id, Number(e.target.value) || 1)}
                  />
                  <button
                    type="button"
                    className="btn-ghost px-2"
                    aria-label={`Remove ${line.name}`}
                    onClick={() => setLines((current) => current.filter((row) => row.item_id !== line.item_id))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-slate-100 p-4">
            <button
              type="button"
              className="btn-primary w-full"
              disabled={saving || lines.length === 0 || (kind === "other" && reason.trim() === "")}
              onClick={() => void processCheckout()}
            >
              {saving ? "Processing…" : "Process checkout"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
