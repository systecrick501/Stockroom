"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ProductSuggestion } from "@/lib/scan";
import { formatMoney } from "@/lib/format";
import { belowTargetMargin, DEFAULT_TARGET_MARKUP_PERCENT, formatMarkupPercent, minCustomerPrice } from "@/lib/margin";
import { api, formValues } from "./api";

type Option = { id: number; name: string };
type Item = {
  id: number;
  sku: string;
  name: string;
  description: string;
  category_id: number | null;
  location_id: number | null;
  reorder_threshold: number;
  reorder_quantity: number;
  unit_cost: number;
  customer_price: number;
  barcode: string | null;
  supplier: string;
  halo_item_id: number | null;
};

export function ItemForm({
  item,
  categories,
  locations,
  initialBarcode,
  suggestion,
  markupPercent = DEFAULT_TARGET_MARKUP_PERCENT,
  onCancel,
}: {
  item?: Item;
  categories: Option[];
  locations: Option[];
  initialBarcode?: string;
  suggestion?: ProductSuggestion;
  markupPercent?: number;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [unitCost, setUnitCost] = useState(item?.unit_cost != null ? String(item.unit_cost) : "");
  const [customerPrice, setCustomerPrice] = useState(item?.customer_price != null ? String(item.customer_price) : "");
  const parsedCost = Number(String(unitCost).replace(/[$,]/g, "").trim());
  const parsedPrice = Number(String(customerPrice).replace(/[$,]/g, "").trim());
  const marginWarning = Number.isFinite(parsedCost) && Number.isFinite(parsedPrice) && belowTargetMargin(parsedCost, parsedPrice, markupPercent);
  const markupLabel = formatMarkupPercent(markupPercent);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const values = formValues(e.currentTarget);
      if (item) {
        await api(`/api/items/${item.id}`, "PATCH", values);
        router.push(`/items/${item.id}`);
      } else {
        const { id } = await api<{ id: number }>("/api/items", "POST", values);
        router.push(`/items/${id}`);
      }
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="name">Name</label>
          <input id="name" name="name" required className="input" defaultValue={item?.name ?? suggestion?.name} placeholder="e.g. Ubiquiti U6 Pro Access Point" />
        </div>
        <div>
          <label className="field-label" htmlFor="sku">SKU</label>
          <input id="sku" name="sku" required className="input font-mono uppercase" defaultValue={item?.sku ?? suggestion?.barcode} placeholder="NET-U6-PRO" />
        </div>
        <div>
          <label className="field-label" htmlFor="barcode">Barcode / UPC</label>
          <input id="barcode" name="barcode" className="input font-mono" defaultValue={item?.barcode ?? suggestion?.barcode ?? initialBarcode ?? ""} placeholder="Scan or type; leave blank to use the SKU" />
        </div>
        <div>
          <label className="field-label" htmlFor="category_id">Category</label>
          <select id="category_id" name="category_id" className="input" defaultValue={item?.category_id ?? ""}>
            <option value="">Uncategorised</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="location_id">Location</label>
          <select id="location_id" name="location_id" className="input" defaultValue={item?.location_id ?? ""}>
            <option value="">No location</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        {!item && (
          <div>
            <label className="field-label" htmlFor="quantity">Starting quantity</label>
            <input id="quantity" name="quantity" type="number" min={0} className="input" defaultValue={0} />
          </div>
        )}
        <div>
          <label className="field-label" htmlFor="unit_cost">Unit cost (USD)</label>
          <input id="unit_cost" name="unit_cost" inputMode="decimal" className="input" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="0.00" />
          <p className="mt-1 text-xs text-slate-500">What you paid. Stock in can update this when a later purchase costs something different.</p>
        </div>
        <div>
          <label className="field-label" htmlFor="customer_price">Customer price (USD)</label>
          <input id="customer_price" name="customer_price" inputMode="decimal" className="input" value={customerPrice} onChange={(e) => setCustomerPrice(e.target.value)} placeholder="0.00" />
          <p className="mt-1 text-xs text-slate-500">The set price charged to customers. Typical price is {markupLabel}% above unit cost.</p>
          {marginWarning && (
            <p className="mt-1 text-xs text-amber-700">
              This is below {markupLabel}% above cost. {formatMoney(minCustomerPrice(parsedCost, markupPercent))} would cover the usual margin. You can still save a lower price.
            </p>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor="reorder_threshold">Low-stock alert at or below</label>
          <input id="reorder_threshold" name="reorder_threshold" type="number" min={0} className="input" defaultValue={item?.reorder_threshold ?? 2} />
        </div>
        <div>
          <label className="field-label" htmlFor="reorder_quantity">Usual reorder quantity</label>
          <input id="reorder_quantity" name="reorder_quantity" type="number" min={0} className="input" defaultValue={item?.reorder_quantity ?? 5} />
        </div>
        <div>
          <label className="field-label" htmlFor="supplier">Supplier</label>
          <input id="supplier" name="supplier" className="input" defaultValue={item?.supplier} placeholder="Ingram Micro, CDW…" />
        </div>
        <div>
          <label className="field-label" htmlFor="halo_item_id">Halo item ID (optional)</label>
          <input id="halo_item_id" name="halo_item_id" type="number" min={1} className="input" defaultValue={item?.halo_item_id ?? ""} placeholder="Links to the HaloPSA product" />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="description">Description / notes</label>
          <textarea id="description" name="description" rows={3} className="input" defaultValue={item?.description ?? suggestion?.description} />
        </div>
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={saving}>{saving ? "Saving…" : item ? "Save changes" : "Create item"}</button>
        <button type="button" className="btn-secondary" disabled={saving} onClick={onCancel ?? (() => router.back())}>Cancel</button>
      </div>
    </form>
  );
}
