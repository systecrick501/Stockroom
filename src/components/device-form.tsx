"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deviceChoiceLabel } from "@/lib/device-label";
import { api, formValues } from "./api";

type Option = { id: number; name: string };
type Device = {
  id: number;
  asset_tag: string;
  customer_id: number | null;
  device_type: string;
  make: string;
  model: string;
  serial_number: string;
  status: string;
  assigned_to: string;
  site: string;
  purchase_date: string | null;
  warranty_expires: string | null;
  notes: string;
  halo_asset_id: number | null;
  hostname: string;
  ninja_device_id: number | null;
};

const TYPES = ["Laptop", "Desktop", "Workstation", "Server", "NAS", "Firewall", "Switch", "Access Point", "Printer", "UPS", "Phone", "Tablet", "Monitor", "Other"];

export function DeviceForm({
  device,
  customers,
  suggestedTag,
  defaultCustomerId,
  replaces,
}: {
  device?: Device;
  customers: Option[];
  suggestedTag?: string;
  defaultCustomerId?: number;
  replaces?: { id: number; asset_tag: string; hostname: string; customer_id: number | null; assigned_to: string; site: string; device_type: string };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const values = formValues(e.currentTarget);
      if (device) {
        await api(`/api/devices/${device.id}`, "PATCH", values);
        router.push(`/devices/${device.id}`);
      } else {
        const { id } = await api<{ id: number }>("/api/devices", "POST", {
          ...values,
          ...(replaces ? { replaces_id: replaces.id } : {}),
        });
        router.push(`/devices/${id}`);
      }
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {replaces && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          This device will replace <span className="font-mono font-medium text-slate-900">{deviceChoiceLabel(replaces.asset_tag, replaces.hostname)}</span>
          {replaces.customer_id ? " for the same customer" : ""}. If that device is not retired yet, saving retires it.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="asset_tag">Asset tag</label>
          <input id="asset_tag" name="asset_tag" required className="input font-mono uppercase" defaultValue={device?.asset_tag ?? suggestedTag} />
        </div>
        <div>
          <label className="field-label" htmlFor="customer_id">Customer</label>
          <select id="customer_id" name="customer_id" className="input" defaultValue={device?.customer_id ?? defaultCustomerId ?? ""} disabled={Boolean(replaces)}>
            <option value="">Unassigned (our stock)</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {replaces && <input type="hidden" name="customer_id" value={replaces.customer_id ?? ""} />}
        </div>
        <div>
          <label className="field-label" htmlFor="device_type">Type</label>
          <input id="device_type" name="device_type" list="device-types" className="input" defaultValue={device?.device_type ?? replaces?.device_type ?? "Laptop"} />
          <datalist id="device-types">{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        {!device && (
          <div>
            <label className="field-label" htmlFor="status">Status</label>
            <select id="status" name="status" className="input" defaultValue="active">
              <option value="active">Active</option>
              <option value="in_repair">In repair</option>
              <option value="out_for_warranty">Out for warranty</option>
              <option value="in_stock">In stock</option>
              <option value="loaned">Loaned</option>
              {!replaces && <option value="retired">Retired</option>}
            </select>
          </div>
        )}
        <div>
          <label className="field-label" htmlFor="make">Make</label>
          <input id="make" name="make" className="input" defaultValue={device?.make} placeholder="Dell" />
        </div>
        <div>
          <label className="field-label" htmlFor="model">Model</label>
          <input id="model" name="model" className="input" defaultValue={device?.model} placeholder="Latitude 5450" />
        </div>
        <div>
          <label className="field-label" htmlFor="serial_number">Serial number</label>
          <input id="serial_number" name="serial_number" className="input font-mono" defaultValue={device?.serial_number} />
        </div>
        <div>
          <label className="field-label" htmlFor="hostname">Computer name (hostname)</label>
          <input id="hostname" name="hostname" className="input scroll-mt-24 font-mono" defaultValue={device?.hostname} placeholder="RBD-FRONT-01" />
        </div>
        <div>
          <label className="field-label" htmlFor="assigned_to">Assigned to</label>
          <input id="assigned_to" name="assigned_to" className="input" defaultValue={device?.assigned_to ?? replaces?.assigned_to} placeholder="Person or role" />
        </div>
        <div>
          <label className="field-label" htmlFor="site">Site / location</label>
          <input id="site" name="site" className="input" defaultValue={device?.site ?? replaces?.site} placeholder="Main Office" />
        </div>
        <div>
          <label className="field-label" htmlFor="halo_asset_id">Halo asset ID</label>
          <input id="halo_asset_id" name="halo_asset_id" type="number" min={1} className="input" defaultValue={device?.halo_asset_id ?? ""} placeholder="Set by Halo sync, or enter to link" />
        </div>
        <div>
          <label className="field-label" htmlFor="ninja_device_id">NinjaOne device ID</label>
          <input id="ninja_device_id" name="ninja_device_id" type="number" min={1} className="input" defaultValue={device?.ninja_device_id ?? ""} placeholder="Set by NinjaOne sync, or enter to link" />
        </div>
        <div>
          <label className="field-label" htmlFor="purchase_date">Purchase date</label>
          <input id="purchase_date" name="purchase_date" type="date" className="input" defaultValue={device?.purchase_date ?? ""} />
        </div>
        <div>
          <label className="field-label" htmlFor="warranty_expires">Warranty expires</label>
          <input id="warranty_expires" name="warranty_expires" type="date" className="input" defaultValue={device?.warranty_expires ?? ""} />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={3} className="input" defaultValue={device?.notes} />
        </div>
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={saving}>{saving ? "Saving…" : device ? "Save changes" : "Add device"}</button>
        <button type="button" className="btn-secondary" onClick={() => router.back()}>Cancel</button>
      </div>
    </form>
  );
}
