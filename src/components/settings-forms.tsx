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
  rows: { id: number; name: string; count: number }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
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
            <span className="flex-1 text-sm">{r.name}</span>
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
            if (await run("POST", { name })) setName("");
          }}
        >
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${kind}`} required />
          <button className="btn-secondary"><Plus className="h-4 w-4" /> Add</button>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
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
      `Sync complete: ${r.orgsCreated} new / ${r.orgsUpdated} updated customers, ${r.devicesCreated} new / ${r.devicesUpdated} updated devices, ${r.tagsWritten} asset tags written${r.tagErrors ? `, ${r.tagErrors} tag writes failed (see below)` : ""}.`,
  },
} as const;

export function IntegrationActions({
  kind,
  configured,
  readOnly,
  canEdit,
}: {
  kind: keyof typeof INTEGRATIONS;
  configured: boolean;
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
        <button className="btn-primary" disabled={disabled} onClick={() => run("sync")}>
          {busy === "sync" ? "Syncing…" : copy.syncLabel}
        </button>
      </div>
      {!readOnly && <p className="mt-2 text-xs text-slate-500">This integration is disabled. Switch it to read-only before testing or syncing.</p>}
      {!canEdit && configured && readOnly && <p className="mt-2 text-xs text-slate-500">Only admins can run a sync.</p>}
      {msg && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>
      )}
    </div>
  );
}

type MappingDraft = {
  customerId: number;
  customerName: string;
  haloName: string;
  haloId: string;
  haloEnabled: boolean;
  ninjaName: string;
  ninjaId: string;
  ninjaEnabled: boolean;
};

export function CompanyMappingsForm({
  customers,
  mappings,
  canEdit,
}: {
  customers: { id: number; name: string }[];
  mappings: { customerId: number; provider: "halo" | "ninja"; remoteId: number | null; remoteName: string; enabled: boolean }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<MappingDraft[]>(() =>
    customers.map((customer) => {
      const halo = mappings.find((m) => m.customerId === customer.id && m.provider === "halo");
      const ninja = mappings.find((m) => m.customerId === customer.id && m.provider === "ninja");
      return {
        customerId: customer.id,
        customerName: customer.name,
        haloName: halo?.remoteName ?? "",
        haloId: halo?.remoteId ? String(halo.remoteId) : "",
        haloEnabled: halo?.enabled ?? false,
        ninjaName: ninja?.remoteName ?? "",
        ninjaId: ninja?.remoteId ? String(ninja.remoteId) : "",
        ninjaEnabled: ninja?.enabled ?? false,
      };
    }),
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  function patch(customerId: number, next: Partial<MappingDraft>) {
    setRows((current) => current.map((row) => (row.customerId === customerId ? { ...row, ...next } : row)));
  }

  async function save(row: MappingDraft) {
    setBusy(row.customerId);
    setMsg(null);
    try {
      await api("/api/mappings", "PATCH", {
        customer_id: row.customerId,
        provider: "halo",
        remote_name: row.haloName,
        remote_id: row.haloId,
        enabled: row.haloEnabled,
      });
      await api("/api/mappings", "PATCH", {
        customer_id: row.customerId,
        provider: "ninja",
        remote_name: row.ninjaName,
        remote_id: row.ninjaId,
        enabled: row.ninjaEnabled,
      });
      setMsg(`Saved mappings for ${row.customerName}.`);
      router.refresh();
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Map a Stockroom customer to a Halo client or NinjaOne organization by name and ID. Halo and NinjaOne
        opt in separately. Nothing is mapped until you enable it. Sync, lookup and tag write-back stay closed
        for unmapped companies, and a missing or duplicate ID stops the run.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">Add a customer before mapping companies.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Halo name</th>
                <th>Halo ID</th>
                <th>Halo</th>
                <th>Ninja name</th>
                <th>Ninja ID</th>
                <th>Ninja</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.customerId}>
                  <td className="font-medium">{row.customerName}</td>
                  <td><input className="input min-w-32" value={row.haloName} disabled={!canEdit} onChange={(e) => patch(row.customerId, { haloName: e.target.value })} /></td>
                  <td><input className="input w-24 font-mono" inputMode="numeric" value={row.haloId} disabled={!canEdit} onChange={(e) => patch(row.customerId, { haloId: e.target.value })} /></td>
                  <td><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={row.haloEnabled} disabled={!canEdit} onChange={(e) => patch(row.customerId, { haloEnabled: e.target.checked })} aria-label={`Enable Halo mapping for ${row.customerName}`} /></td>
                  <td><input className="input min-w-32" value={row.ninjaName} disabled={!canEdit} onChange={(e) => patch(row.customerId, { ninjaName: e.target.value })} /></td>
                  <td><input className="input w-24 font-mono" inputMode="numeric" value={row.ninjaId} disabled={!canEdit} onChange={(e) => patch(row.customerId, { ninjaId: e.target.value })} /></td>
                  <td><input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={row.ninjaEnabled} disabled={!canEdit} onChange={(e) => patch(row.customerId, { ninjaEnabled: e.target.checked })} aria-label={`Enable NinjaOne mapping for ${row.customerName}`} /></td>
                  <td>{canEdit && <button type="button" className="btn-secondary" disabled={busy !== null} onClick={() => save(row)}>{busy === row.customerId ? "Saving…" : "Save"}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </div>
  );
}

export function IntegrationModeForm({
  haloMode,
  ninjaMode,
  ninjaWriteEnabled,
  canEdit,
}: {
  haloMode: "disabled" | "read_only";
  ninjaMode: "disabled" | "read_only";
  ninjaWriteEnabled: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [halo, setHalo] = useState(haloMode);
  const [ninja, setNinja] = useState(ninjaMode);
  const [write, setWrite] = useState(ninjaWriteEnabled);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          await api("/api/settings", "PATCH", {
            halo_mode: halo,
            ninja_mode: ninja,
            ninja_write_enabled: ninja === "read_only" && write,
          });
          setMsg("Saved. Disabled integrations make no Halo or NinjaOne calls.");
          router.refresh();
        } catch (err) {
          setMsg((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-slate-600">
        Both integrations start disabled. Read-only allows mapped-company sync and lookup. NinjaOne tag
        write-back stays off until you opt in separately.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="halo-mode">HaloPSA mode</label>
          <select id="halo-mode" className="input" value={halo} disabled={!canEdit || busy} onChange={(e) => setHalo(e.target.value as typeof halo)}>
            <option value="disabled">Disabled</option>
            <option value="read_only">Read-only</option>
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="ninja-mode">NinjaOne mode</label>
          <select id="ninja-mode" className="input" value={ninja} disabled={!canEdit || busy} onChange={(e) => {
            const next = e.target.value as typeof ninja;
            setNinja(next);
            if (next !== "read_only") setWrite(false);
          }}>
            <option value="disabled">Disabled</option>
            <option value="read_only">Read-only</option>
          </select>
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-indigo-600"
          checked={write && ninja === "read_only"}
          disabled={!canEdit || busy || ninja !== "read_only"}
          onChange={(e) => setWrite(e.target.checked)}
        />
        <span>Allow NinjaOne asset tag writes for mapped companies. This is separate from read-only sync and lookup.</span>
      </label>
      {canEdit && <button className="btn-secondary" disabled={busy}>{busy ? "Saving…" : "Save modes"}</button>}
      {msg && <p className="text-sm text-slate-600">{msg}</p>}
    </form>
  );
}

export function CredentialStatus({
  names,
  missing,
  optional = [],
}: {
  names: string[];
  missing: string[];
  optional?: string[];
}) {
  return (
    <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
      <p className="font-medium text-slate-800">API credentials</p>
      <p className="mt-1 text-slate-600">
        An admin enters these in the secure App Secrets form. Stockroom never stores the values in the
        database, never logs them, and never shows them again. This page only reports whether each name is set.
      </p>
      <ul className="mt-2 space-y-1">
        {names.map((n) => {
          const invalid = missing.some((m) => m.startsWith(`${n} (`));
          const unset = missing.includes(n) || invalid;
          return (
            <li key={n} className="flex items-center gap-2">
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">{n}</code>
              {unset ? (
                <span className="text-xs text-amber-700">
                  {invalid ? "invalid" : optional.includes(n) ? "optional" : "missing"}
                </span>
              ) : (
                <span className="text-xs text-emerald-700">set</span>
              )}
            </li>
          );
        })}
      </ul>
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
