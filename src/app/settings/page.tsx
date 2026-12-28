import { CheckCircle2, CircleDashed, PlugZap } from "lucide-react";
import Link from "next/link";
import { ApiKeyManager } from "@/components/api-key-manager";
import { CompanyPicker, IntegrationConnection } from "@/components/integration-connect";
import { IntegrationActions, MarginAlertForm, NinjaFieldForm, PrefixForm, RoleSelect, SupportContactForm, TaxonomyManager } from "@/components/settings-forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { listAccounts } from "@/lib/accounts";
import { listApiKeys } from "@/lib/api-keys";
import { can, pageViewer, ROLE_LABELS } from "@/lib/auth";
import { credentialStorageReady, savedConnection } from "@/lib/credentials";
import { one, sql } from "@/lib/db";
import { formatDateTime, relativeTime } from "@/lib/format";
import { haloStatus } from "@/lib/halo";
import { NINJA_WRITES_AVAILABLE } from "@/lib/integration-mode";
import { getIntegrationSettings } from "@/lib/integrations";
import { getSupportContact } from "@/lib/labels";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { listCustomersForMapping, listMappings } from "@/lib/mappings";
import { assetTagField, ninjaStatus } from "@/lib/ninja";
import { nextAssetTag } from "@/lib/queries";
import { ROLE_HELP, ROLES } from "@/lib/roles";

export default async function SettingsPage() {
  const viewer = await pageViewer();
  const isAdmin = can(viewer, "admin");
  const canManageTaxonomy = can(viewer, "manage_taxonomy");
  const canSeeCost = can(viewer, "manage_items");
  const [halo, ninja, haloSaved, ninjaSaved, storageReady] = await Promise.all([
    haloStatus(),
    ninjaStatus(),
    isAdmin ? savedConnection("halo") : null,
    isAdmin ? savedConnection("ninja") : null,
    credentialStorageReady(),
  ]);
  const apiKeys = isAdmin ? await listApiKeys(viewer) : [];
  const [users, categories, locations, prefix, nextTag, runs] = await Promise.all([
    listAccounts(),
    sql<{ id: number; name: string; count: number }>(
      "select c.id, c.name, (select count(*)::int from items i where i.category_id = c.id) as count from categories c order by c.name",
    ),
    sql<{ id: number; name: string; count: number; location_kind: string; low_stock_threshold: number }>(
      `select l.id, l.name, l.kind as location_kind, l.low_stock_threshold,
              (select count(*)::int from items i where i.location_id = l.id) as count
       from locations l order by l.name`,
    ),
    one<{ value: string }>("select value from app_settings where key = 'asset_tag_prefix'"),
    nextAssetTag(),
    sql<{
      id: number; started_at: string; status: string; clients_created: number; clients_updated: number;
      assets_created: number; assets_updated: number; message: string; triggered_by: string;
    }>("select id, started_at::text, status, clients_created, clients_updated, assets_created, assets_updated, message, triggered_by from halo_sync_runs order by started_at desc limit 5"),
  ]);
  const [linked, ninjaLinked, ninjaRuns, ninjaField, supportContact, targetMarkup] = await Promise.all([
    one<{ customers: number; devices: number }>(
      `select (select count(*)::int from customers where halo_client_id is not null) as customers,
              (select count(*)::int from devices where halo_asset_id is not null) as devices`,
    ),
    one<{ customers: number; devices: number; both: number; tagged: number; tag_errors: number }>(
      `select (select count(*)::int from customers where ninja_org_id is not null) as customers,
              (select count(*)::int from devices where ninja_device_id is not null) as devices,
              (select count(*)::int from devices where ninja_device_id is not null and halo_asset_id is not null) as both,
              (select count(*)::int from devices where ninja_device_id is not null and ninja_tag_written = asset_tag) as tagged,
              (select count(*)::int from devices where ninja_tag_error is not null) as tag_errors`,
    ),
    sql<{
      id: number; started_at: string; status: string; orgs_created: number; orgs_updated: number; devices_created: number;
      devices_updated: number; tags_written: number; tag_errors: number; message: string; triggered_by: string;
    }>("select id, started_at::text, status, orgs_created, orgs_updated, devices_created, devices_updated, tags_written, tag_errors, message, triggered_by from ninja_sync_runs order by started_at desc limit 5"),
    assetTagField(),
    getSupportContact(),
    canSeeCost ? getTargetMarkupPercent() : Promise.resolve(null),
  ]);
  const [mappingCustomers, mappings, modes] = await Promise.all([
    listCustomersForMapping(),
    listMappings(),
    getIntegrationSettings(),
  ]);
  const connected = (provider: "halo" | "ninja") =>
    mappings.flatMap((m) =>
      m.provider === provider && m.enabled && m.remoteId
        ? [{ remoteId: m.remoteId, remoteName: m.remoteName, customerId: m.customerId, customerName: m.customerName }]
        : [],
    );
  const haloCompanies = connected("halo");
  const ninjaCompanies = connected("ninja");

  return (
    <>
      <PageHeader title="Settings" description="Team access, item organisation and integrations." />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title={<span className="flex items-center gap-2"><PlugZap className="h-4 w-4 text-indigo-500" /> HaloPSA integration</span>}
            actions={
              !halo.configured
                ? <Badge><CircleDashed className="h-3 w-3" /> Not connected</Badge>
                : modes.haloMode === "read_only"
                  ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Read-only</Badge>
                  : <Badge tone="amber"><CircleDashed className="h-3 w-3" /> Paused</Badge>
            }
          >
            <p className="text-sm text-slate-600">
              Reads clients and assets from HaloPSA for the clients you connect. Stockroom never changes anything in Halo.
            </p>

            <dl className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-slate-500">Halo instance</dt><dd className="font-mono">{halo.host ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked customers</dt><dd>{linked?.customers ?? 0}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked devices</dt><dd>{linked?.devices ?? 0}</dd></div>
            </dl>

            <div className="mt-4">
              <IntegrationConnection
                provider="halo"
                source={halo.source}
                readOnly={modes.haloMode === "read_only"}
                saved={haloSaved}
                storageReady={storageReady}
                canEdit={isAdmin}
              />
            </div>
            {!halo.configured && (
              <p className="mt-3 text-xs text-slate-500">
                In HaloPSA: Configuration → Integrations → HaloPSA API → View Applications → New. Choose
                &quot;Client ID and Secret (Services)&quot;, give it an agent to log in as, and grant only <code>read:customers</code> and <code>read:assets</code>.
              </p>
            )}

            {isAdmin && halo.configured && modes.haloMode === "read_only" && (
              <CompanyPicker provider="halo" customers={mappingCustomers} connected={haloCompanies} />
            )}

            {halo.configured && (
              <div className="mt-4">
                <IntegrationActions kind="halo" configured={halo.configured} hasCompanies={haloCompanies.length > 0} readOnly={modes.haloMode === "read_only"} canEdit={isAdmin} />
              </div>
            )}

            {runs.length > 0 && (
              <div className="mt-5">
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Recent syncs</h3>
                <ul className="divide-y divide-slate-100 text-sm">
                  {runs.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <Badge tone={r.status === "success" ? "green" : r.status === "error" ? "red" : "amber"}>{r.status}</Badge>
                      <span className="text-slate-600" title={formatDateTime(r.started_at)}>{relativeTime(r.started_at)}</span>
                      <span className="text-slate-500">by {r.triggered_by}</span>
                      <span className="w-full text-xs text-slate-500">
                        {r.status === "success"
                          ? `+${r.clients_created} / ~${r.clients_updated} customers · +${r.assets_created} / ~${r.assets_updated} devices · ${r.message}`
                          : r.message}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card
            title={<span className="flex items-center gap-2"><PlugZap className="h-4 w-4 text-emerald-500" /> NinjaOne RMM integration</span>}
            actions={
              !ninja.configured
                ? <Badge><CircleDashed className="h-3 w-3" /> Not connected</Badge>
                : modes.ninjaMode === "read_only"
                  ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> {modes.ninjaWriteEnabled ? "Read-only + writes" : "Read-only"}</Badge>
                  : <Badge tone="amber"><CircleDashed className="h-3 w-3" /> Paused</Badge>
            }
          >
            <p className="text-sm text-slate-600">
              Reads organizations and devices from NinjaOne for the organizations you connect. Stockroom never changes anything in NinjaOne.
            </p>

            <dl className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-slate-500">NinjaOne instance</dt><dd className="font-mono">{ninja.host ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked customers</dt><dd>{ninjaLinked?.customers ?? 0}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked devices</dt><dd>{ninjaLinked?.devices ?? 0} <span className="text-xs text-slate-500">({ninjaLinked?.both ?? 0} also in Halo)</span></dd></div>
              {NINJA_WRITES_AVAILABLE && <div><dt className="text-xs text-slate-500">Asset tags written</dt><dd>{ninjaLinked?.tagged ?? 0} / {ninjaLinked?.devices ?? 0}</dd></div>}
              {NINJA_WRITES_AVAILABLE && <div><dt className="text-xs text-slate-500">Tag write errors</dt><dd className={ninjaLinked?.tag_errors ? "text-rose-600" : ""}>{ninjaLinked?.tag_errors ?? 0}</dd></div>}
            </dl>

            {NINJA_WRITES_AVAILABLE && <div className="mt-4"><NinjaFieldForm field={ninjaField} canEdit={isAdmin} /></div>}

            <div className="mt-4">
              <IntegrationConnection
                provider="ninja"
                source={ninja.source}
                readOnly={modes.ninjaMode === "read_only"}
                saved={ninjaSaved}
                storageReady={storageReady}
                canEdit={isAdmin}
              />
            </div>
            {!ninja.configured && (
              <p className="mt-3 text-xs text-slate-500">
                In NinjaOne: Administration → Apps → API → Client App IDs → Add. Choose platform &quot;API Services (machine-to-machine)&quot;,
                scope <strong>Monitoring</strong> only, and grant type <strong>Client Credentials</strong>.
              </p>
            )}

            {isAdmin && ninja.configured && modes.ninjaMode === "read_only" && (
              <CompanyPicker provider="ninja" customers={mappingCustomers} connected={ninjaCompanies} />
            )}

            {ninja.configured && (
              <div className="mt-4">
                <IntegrationActions kind="ninja" configured={ninja.configured} hasCompanies={ninjaCompanies.length > 0} readOnly={modes.ninjaMode === "read_only"} canEdit={isAdmin} />
              </div>
            )}

            {ninjaRuns.length > 0 && (
              <div className="mt-5">
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Recent syncs</h3>
                <ul className="divide-y divide-slate-100 text-sm">
                  {ninjaRuns.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <Badge tone={r.status === "success" ? "green" : r.status === "error" ? "red" : "amber"}>{r.status}</Badge>
                      <span className="text-slate-600" title={formatDateTime(r.started_at)}>{relativeTime(r.started_at)}</span>
                      <span className="text-slate-500">by {r.triggered_by}</span>
                      <span className="w-full text-xs text-slate-500">
                        {r.status === "error"
                          ? r.message
                          : `+${r.orgs_created} / ~${r.orgs_updated} customers · +${r.devices_created} / ~${r.devices_updated} devices${r.tags_written ? ` · ${r.tags_written} tags written` : ""}${r.tag_errors ? `, ${r.tag_errors} failed` : ""} · ${r.message}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {isAdmin && (
            <Card title="API keys">
              <ApiKeyManager
                accounts={users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active }))}
                keys={apiKeys}
              />
            </Card>
          )}

          <Card
            title="Accounts & roles"
            padded={false}
            actions={isAdmin && <Link href="/accounts" className="text-xs font-medium text-indigo-600 hover:underline">Manage accounts</Link>}
          >
            <p className="px-5 pt-4 text-sm text-slate-500">
              People sign in with Grok Build. Admins can pre-assign roles by email or deactivate accounts on the Accounts page.
            </p>
            <table className="data-table mt-3">
              <thead><tr><th>Account</th><th>Last seen</th><th>Role</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                    <td>
                      <div className="font-medium">
                        {u.name}
                        {u.id === viewer.id && <span className="ml-2 text-xs text-slate-400">(you)</span>}
                        {!u.active && <span className="ml-2"><Badge tone="red">Deactivated</Badge></span>}
                      </div>
                      <div className="text-xs text-slate-500">{u.email || (u.kind === "key" ? "API key" : "")}</div>
                    </td>
                    <td className="text-slate-500">{relativeTime(u.last_seen_at)}</td>
                    <td>{isAdmin ? <RoleSelect userId={u.id} role={u.role} /> : <Badge>{ROLE_LABELS[u.role]}</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="grid gap-6 sm:grid-cols-2">
            <Card title="Categories"><TaxonomyManager kind="category" rows={categories} canEdit={canManageTaxonomy} /></Card>
            <Card title="Locations"><TaxonomyManager kind="location" rows={locations} canEdit={canManageTaxonomy} /></Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card title="Your access">
            <div className="text-sm font-medium">{viewer.name}</div>
            <div className="text-xs text-slate-500">{viewer.email}</div>
            <div className="mt-3"><Badge tone="indigo">{ROLE_LABELS[viewer.role]}</Badge></div>
            {viewer.preview && <p className="mt-2 text-xs text-amber-700">Preview build: read-only regardless of role ({ROLE_LABELS[viewer.assignedRole]}).</p>}
            <dl className="mt-4 space-y-3">
              {ROLES.map((r) => (
                <div key={r}>
                  <dt className="text-xs font-semibold text-slate-700">{ROLE_LABELS[r]}</dt>
                  <dd className="text-xs text-slate-500">{ROLE_HELP[r]}</dd>
                </div>
              ))}
            </dl>
          </Card>
          {canSeeCost && targetMarkup != null && (
            <Card title="Profit margin alert">
              <MarginAlertForm percent={targetMarkup} canEdit={isAdmin} />
            </Card>
          )}
          <Card title="Asset tags">
            <PrefixForm prefix={prefix?.value ?? "AT-"} next={nextTag} canEdit={isAdmin} />
          </Card>
          <div id="support-contact" className="scroll-mt-20">
            <Card title="Systec support contact">
              <SupportContactForm contact={supportContact} canEdit={isAdmin} />
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
