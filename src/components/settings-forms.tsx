"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_LABELS, ROLES } from "@/lib/roles";
import type { SupportContact } from "@/lib/labels";
import { api, formValues } from "./api";

export function RoleSelect({ userId, role, disabled }: { userId: number; role: string; disabled?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(role);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <select
        aria-label="Role"
        className="input w-44 py-1.5"
        value={value}
        disabled={disabled}
        onChange={async (e) => {
          const next = e.target.value;
          const prev = value;
          setValue(next);
          setError(null);
          try {
            await api(`/api/users/${userId}`, "PATCH", { role: next });
            router.refresh();
          } catch (err) {
            setValue(prev);
            setError((err as Error).message);
          }
        }}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function TaxonomyManager({
  kind,
  rows,
  canEdit,
}: {
  kind: "category" | "location";
  rows: { id: number; name: string; count: number; location_kind?: string; low_stock_threshold?: number }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [locationKind, setLocationKind] = useState<"warehouse" | "car">("warehouse");
  const [error, setError] = useState<string | null>(null);

  async function run(method: string, body: Record<string, unknown>) {
    setError(null);
    try {
      await api("/api/taxonomy", method, { kind, ...body });
      router.refresh();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2">
            <span className="flex-1 text-sm">
              {r.name}
              {kind === "location" && r.location_kind === "car" && (
                <span className="ml-2 text-xs text-slate-400">
                  Car · alert at or below {r.low_stock_threshold ?? 2}
                </span>
              )}
            </span>
            <span className="text-xs text-slate-400">{r.count} item{r.count === 1 ? "" : "s"}</span>
            {canEdit && (
              <>
                <button
                  className="btn-ghost p-1.5"
                  aria-label={`Rename ${r.name}`}
                  onClick={() => {
                    const next = prompt(`Rename ${kind}`, r.name);
                    if (next && next.trim() && next !== r.name) void run("PATCH", { id: r.id, name: next });
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  className="btn-ghost p-1.5 text-rose-500"
                  aria-label={`Delete ${r.name}`}
                  onClick={() => {
                    if (confirm(`Delete ${r.name}?`)) void run("DELETE", { id: r.id });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run("POST", kind === "location" ? { name, location_kind: locationKind } : { name })) setName("");
          }}
        >
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${kind}`} required />
          {kind === "location" && (
            <select
              className="input w-32"
              aria-label="Location type"
              value={locationKind}
              onChange={(e) => setLocationKind(e.target.value as "warehouse" | "car")}
            >
              <option value="warehouse">Warehouse</option>
              <option value="car">Car</option>
            </select>
          )}
          <button className="btn-secondary"><Plus className="h-4 w-4" /> Add</button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}

export function MarginAlertForm({ percent, canEdit }: { percent: number; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(String(percent));
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/settings", "PATCH", { target_markup_percent: value });
          setMsg("Saved");
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <p className="text-sm text-slate-600">
        Warn when a customer price is below this percent above unit cost. The usual starting point is 20%. Selling below it is still allowed.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="field-label" htmlFor="target-markup">Alert below this percent above cost</label>
          <input
            id="target-markup"
            className="input w-28"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={!canEdit}
          />
        </div>
        {canEdit && <button className="btn-secondary">Save</button>}
        {msg && <span className="pb-2 text-sm text-slate-500">{msg}</span>}
      </div>
      {!canEdit && <p className="text-xs text-slate-500">Only admins can change this alert.</p>}
    </form>
  );
}

export function PrefixForm({ prefix, next, canEdit }: { prefix: string; next: string; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(prefix);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/settings", "PATCH", { asset_tag_prefix: value });
          setMsg("Saved");
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="prefix">Asset tag prefix</label>
        <input id="prefix" className="input w-32 font-mono uppercase" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} />
      </div>
      <div className="pb-2 text-sm text-slate-500">Next tag: <span className="font-mono text-slate-800">{next}</span></div>
      {canEdit && <button className="btn-secondary">Save</button>}
      {msg && <span className="pb-2 text-sm text-slate-500">{msg}</span>}
    </form>
  );
}

export function SupportContactForm({ contact, canEdit }: { contact: SupportContact; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-3"
      onChange={() => { setError(""); setSaved(false); }}
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        setSaved(false);
        try {
          await api("/api/settings", "PATCH", formValues(event.currentTarget));
          setSaved(true);
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-slate-600">
        Customer tags show the SysTec logo, computer name and asset ID. Blank fields and customer contact details never print.
      </p>
      <div>
        <label className="field-label" htmlFor="support-phone">Support phone</label>
        <input id="support-phone" name="support_phone" className="input" type="tel" autoComplete="off"
          disabled={!canEdit || busy} maxLength={24} defaultValue={contact.phone} />
      </div>
      <div>
        <label className="field-label" htmlFor="support-address">Support email or website</label>
        <input id="support-address" name="support_address" className="input" autoCapitalize="none" autoComplete="off"
          disabled={!canEdit || busy} maxLength={40} defaultValue={contact.address} />
      </div>
      {canEdit && <button className="btn-secondary" disabled={busy}>{busy ? "Saving…" : "Save contact info"}</button>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {saved && <p role="status" className="text-sm text-emerald-700">Saved for future customer labels.</p>}
    </form>
  );
}

type Result = Record<string, number>;

const INTEGRATIONS = {
  halo: {
    syncLabel: "Sync clients & assets now",
    tested: (r: Result) => `Connected. Halo reports ${r.clientCount} clients.`,
    synced: (r: Result) =>
      `Sync complete: ${r.clientsCreated} new / ${r.clientsUpdated} updated customers, ${r.assetsCreated} new / ${r.assetsUpdated} updated devices.`,
  },
  ninja: {
    syncLabel: "Sync organizations & devices now",
    tested: (r: Result) => `Connected. NinjaOne returned ${r.organizationCount} organizations.`,
    synced: (r: Result) =>
      `Sync complete: ${r.orgsCreated} new / ${r.orgsUpdated} updated customers, ${r.devicesCreated} new / ${r.devicesUpdated} updated devices${r.tagsWritten ? `, ${r.tagsWritten} asset tags written` : ""}${r.tagErrors ? `, ${r.tagErrors} tag writes failed (see below)` : ""}.`,
  },
} as const;

export function IntegrationActions({
  kind,
  configured,
  hasCompanies,
  readOnly,
  canEdit,
}: {
  kind: keyof typeof INTEGRATIONS;
  configured: boolean;
  hasCompanies: boolean;
  readOnly: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"test" | "sync" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const copy = INTEGRATIONS[kind];

  async function run(action: "test" | "sync") {
    setBusy(action);
    setMsg(null);
    try {
      const r = await api<Result>(`/api/${kind}/${action}`, "POST");
      setMsg({ ok: !(r.tagErrors > 0), text: action === "test" ? copy.tested(r) : copy.synced(r) });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      router.refresh();
      setBusy(null);
    }
  }

  const disabled = !configured || !readOnly || !canEdit || busy !== null;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" disabled={disabled} onClick={() => run("test")}>
          {busy === "test" ? "Testing…" : "Test connection"}
        </button>
        <button className="btn-primary" disabled={disabled || !hasCompanies} onClick={() => run("sync")}>
          {busy === "sync" ? "Syncing…" : copy.syncLabel}
        </button>
      </div>
      {readOnly && !hasCompanies && <p className="mt-2 text-xs text-slate-500">Connect at least one company to sync.</p>}
      {!canEdit && configured && readOnly && <p className="mt-2 text-xs text-slate-500">Only admins can run a sync.</p>}
      {msg && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>
      )}
    </div>
  );
}

export function NinjaFieldForm({ field, canEdit }: { field: string; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(field);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/settings", "PATCH", { ninja_asset_tag_field: value });
          setMsg(value === field ? "Saved" : "Saved. Tags will be written to the new field on the next sync.");
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        }
      }}
    >
      <div>
        <label className="field-label" htmlFor="ninja-field">Asset tag custom field (API name)</label>
        <input id="ninja-field" className="input w-56 font-mono" value={value} onChange={(e) => setValue(e.target.value)} disabled={!canEdit} />
      </div>
      {canEdit && <button className="btn-secondary">Save</button>}
      {msg && <span className="pb-2 text-sm text-slate-500">{msg}</span>}
    </form>
  );
}
