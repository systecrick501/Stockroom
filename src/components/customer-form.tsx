"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, formValues } from "./api";

type Customer = {
  id: number;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  notes: string;
  halo_client_id: number | null;
  ninja_org_id: number | null;
};

export function CustomerForm({ customer, onSaved }: { customer?: Customer; onSaved?: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const values = formValues(e.currentTarget);
      if (customer) {
        await api(`/api/customers/${customer.id}`, "PATCH", values);
        onSaved?.();
        router.refresh();
      } else {
        const { id } = await api<{ id: number }>("/api/customers", "POST", values);
        router.push(`/customers/${id}`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="c-name">Company name</label>
          <input id="c-name" name="name" required className="input" defaultValue={customer?.name} />
        </div>
        <div>
          <label className="field-label" htmlFor="c-contact">Primary contact</label>
          <input id="c-contact" name="contact_name" className="input" defaultValue={customer?.contact_name} />
        </div>
        <div>
          <label className="field-label" htmlFor="c-email">Email</label>
          <input id="c-email" name="email" type="email" className="input" defaultValue={customer?.email} />
        </div>
        <div>
          <label className="field-label" htmlFor="c-phone">Phone</label>
          <input id="c-phone" name="phone" className="input" defaultValue={customer?.phone} />
        </div>
        <div>
          <label className="field-label" htmlFor="c-halo">Halo client ID</label>
          <input id="c-halo" name="halo_client_id" type="number" min={1} className="input" defaultValue={customer?.halo_client_id ?? ""} placeholder="Set by Halo sync, or enter to link" />
        </div>
        <div>
          <label className="field-label" htmlFor="c-ninja">NinjaOne organization ID</label>
          <input id="c-ninja" name="ninja_org_id" type="number" min={1} className="input" defaultValue={customer?.ninja_org_id ?? ""} placeholder="Set by NinjaOne sync, or enter to link" />
        </div>
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="c-notes">Notes</label>
          <textarea id="c-notes" name="notes" rows={3} className="input" defaultValue={customer?.notes} />
        </div>
      </div>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <button className="btn-primary" disabled={saving}>{saving ? "Saving…" : customer ? "Save changes" : "Add customer"}</button>
    </form>
  );
}
