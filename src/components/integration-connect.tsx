"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, formValues } from "./api";

type Provider = "halo" | "ninja";

const COPY = {
  halo: { name: "HaloPSA", company: "client", companies: "clients", urlHint: "https://yourcompany.halopsa.com" },
  ninja: { name: "NinjaOne", company: "organization", companies: "organizations", urlHint: "app.ninjarmm.com, us2, eu, ca or oc" },
} as const;

export function IntegrationConnection({
  provider,
  source,
  readOnly,
  saved,
  storageReady,
  canEdit,
}: {
  provider: Provider;
  source: "server" | "app" | null;
  readOnly: boolean;
  saved: { baseUrl: string; tenant: string; clientId: string; hasSecret: boolean } | null;
  storageReady: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const copy = COPY[provider];

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await action() });
      setEditing(false);
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const message = msg && (
    <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{msg.text}</p>
  );
  if (!canEdit) return <p className="text-sm text-slate-500">Only admins can manage this connection.</p>;

  if (source && !editing) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {source === "app" && <button className="btn-secondary" disabled={busy} onClick={() => setEditing(true)}>Edit connection</button>}
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => run(async () => {
              await api("/api/settings", "PATCH", { [`${provider}_mode`]: readOnly ? "disabled" : "read_only" });
              return readOnly ? `Paused. Stockroom makes no ${copy.name} calls until you resume.` : "Read-only access is on.";
            })}
          >
            {readOnly ? "Pause" : "Resume read-only"}
          </button>
          {source === "app" && (
            <button
              className="btn-ghost text-rose-600"
              disabled={busy}
              onClick={() => {
                if (!confirm(`Disconnect ${copy.name}? The saved credentials are deleted. Customers and devices already in Stockroom stay.`)) return;
                void run(async () => {
                  await api(`/api/integrations/${provider}`, "DELETE");
                  return "Disconnected. The saved credentials were deleted.";
                });
              }}
            >
              Disconnect
            </button>
          )}
        </div>
        {source === "server" && <p className="text-xs text-slate-500">These credentials come from the server&apos;s environment variables, so they can&apos;t be edited here.</p>}
        {message}
      </div>
    );
  }

  if (!storageReady) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
        Set <code>STOCKROOM_ENCRYPTION_KEY</code> (32 or more characters) on the server, then restart, to connect {copy.name} here.
      </p>
    );
  }

  const reusable = saved?.hasSecret === true && source === "app";
  return (
    <form
      className="space-y-3"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const values = formValues(event.currentTarget);
        void run(async () => {
          const result = await api<{ company_count: number }>(`/api/integrations/${provider}`, "POST", values);
          return `Connected read-only. ${copy.name} returned ${result.company_count} ${copy.companies}. Choose which to connect below.`;
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor={`${provider}-url`}>Instance URL{provider === "ninja" ? " or region" : ""}</label>
          <input id={`${provider}-url`} name="base_url" className="input" required maxLength={300} placeholder={copy.urlHint} defaultValue={saved?.baseUrl} disabled={busy} />
        </div>
        <div>
          <label className="field-label" htmlFor={`${provider}-client-id`}>Client ID</label>
          <input id={`${provider}-client-id`} name="client_id" className="input font-mono" required maxLength={300} defaultValue={saved?.clientId} disabled={busy} />
        </div>
        <div>
          <label className="field-label" htmlFor={`${provider}-client-secret`}>Client secret</label>
          <input
            id={`${provider}-client-secret`}
            name="client_secret"
            type="password"
            autoComplete="new-password"
            className="input font-mono"
            required={!reusable}
            maxLength={1000}
            placeholder={reusable ? "Leave blank to keep the saved secret" : ""}
            disabled={busy}
          />
        </div>
        {provider === "halo" && (
          <div>
            <label className="field-label" htmlFor="halo-tenant">Tenant (Halo-hosted only)</label>
            <input id="halo-tenant" name="tenant" className="input" maxLength={200} defaultValue={saved?.tenant} disabled={busy} />
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Stockroom checks these with {copy.name} before saving. The secret is stored encrypted and never shown again.
      </p>
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>{busy ? "Connecting…" : `Connect ${copy.name}`}</button>
        {editing && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>}
      </div>
      {message}
    </form>
  );
}

type Company = { id: number; name: string };
type Connected = { remoteId: number; remoteName: string; customerId: number; customerName: string };

export function CompanyPicker({
  provider,
  customers,
  connected,
}: {
  provider: Provider;
  customers: { id: number; name: string }[];
  connected: Connected[];
}) {
  const router = useRouter();
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<number | "load" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[provider];

  async function load() {
    setBusy("load");
    setError(null);
    try {
      setCompanies((await api<{ companies: Company[] }>(`/api/integrations/${provider}/companies`, "GET")).companies);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function choose(company: Company, value: string) {
    setBusy(company.id);
    setError(null);
    try {
      await api(`/api/integrations/${provider}/companies`, "PATCH", {
        remote_id: company.id,
        remote_name: company.name,
        ...(value === "create" ? { create: true } : { customer_id: value || null }),
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const byRemote = new Map(connected.map((c) => [c.remoteId, c]));
  const takenCustomers = new Set(connected.map((c) => c.customerId));
  const listed = companies ?? connected.map((c) => ({ id: c.remoteId, name: c.remoteName || `#${c.remoteId}` }));
  const query = search.trim().toLowerCase();
  const visible = listed.filter((c) => c.name.toLowerCase().includes(query));

  return (
    <section className="mt-5 border-t border-slate-100 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">Connected {copy.companies} ({connected.length})</h3>
        <button className="btn-secondary" disabled={busy !== null} onClick={load}>
          {busy === "load" ? "Loading…" : companies ? "Reload list" : `Choose ${copy.companies}`}
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Every {copy.company} starts as Not connected. Only the ones you connect are saved to Stockroom.
      </p>
      {companies && (
        <input
          type="search"
          className="input mt-3"
          aria-label={`Search ${copy.name} ${copy.companies}`}
          placeholder={`Search ${companies.length} ${copy.companies}…`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {visible.length > 0 && (
        <ul className="mt-3 max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {visible.map((company) => {
            const current = byRemote.get(company.id);
            const match = customers.find((c) => !takenCustomers.has(c.id) && c.name.trim().toLowerCase() === company.name.trim().toLowerCase());
            return (
              <li key={company.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{company.name}</div>
                  <div className="font-mono text-xs text-slate-500">#{company.id}</div>
                </div>
                <select
                  className={`input w-full sm:w-64 ${current ? "border-emerald-300 bg-emerald-50" : ""}`}
                  aria-label={`Stockroom customer for ${company.name}`}
                  value={current?.customerId ?? ""}
                  disabled={busy !== null}
                  onChange={(event) => void choose(company, event.target.value)}
                >
                  <option value="">Not connected</option>
                  {match && <option value={match.id}>{match.name} (same name)</option>}
                  {!current && !match && <option value="create">+ New customer “{company.name}”</option>}
                  {customers
                    .filter((c) => c.id !== match?.id && (c.id === current?.customerId || !takenCustomers.has(c.id)))
                    .map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
      )}
      {companies && visible.length === 0 && <p className="mt-3 text-sm text-slate-500">No {copy.companies} match.</p>}
    </section>
  );
}
