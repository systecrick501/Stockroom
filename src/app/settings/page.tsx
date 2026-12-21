import { CheckCircle2, CircleDashed, PlugZap } from "lucide-react";
import { CompanyMappingsForm, CredentialStatus, IntegrationActions, IntegrationModeForm, NinjaFieldForm, PrefixForm, RoleSelect, SupportContactForm, TaxonomyManager } from "@/components/settings-forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { hasRole, pageViewer, ROLE_LABELS, type Role } from "@/lib/auth";
import { one, sql } from "@/lib/db";
import { formatDateTime, relativeTime } from "@/lib/format";
import { haloStatus } from "@/lib/halo";
import { getIntegrationSettings } from "@/lib/integrations";
import { getSupportContact } from "@/lib/labels";
import { listCustomersForMapping, listMappings } from "@/lib/mappings";
import { assetTagField, ninjaStatus } from "@/lib/ninja";
import { nextAssetTag } from "@/lib/queries";

const ROLE_HELP: Record<Role, string> = {
  admin: "Everything, plus users and roles, categories, locations, archiving, company mappings, and HaloPSA / NinjaOne modes and sync.",
  staff: "Add and edit items, devices and customers; record stock in/out and counts; scan.",
  viewer: "See everything, print labels and export reports. No changes.",
};

export default async function SettingsPage() {
  const viewer = await pageViewer();
  const isAdmin = hasRole(viewer, "admin");
  const halo = haloStatus();
  const ninja = ninjaStatus();
  const [users, categories, locations, prefix, nextTag, runs] = await Promise.all([
    sql<{ id: number; name: string; email: string; kind: string; role: Role; last_seen_at: string }>(
      "select id, name, email, kind, role, last_seen_at::text from app_users order by role = 'admin' desc, name",
    ),
    sql<{ id: number; name: string; count: number }>(
      "select c.id, c.name, (select count(*)::int from items i where i.category_id = c.id) as count from categories c order by c.name",
    ),
    sql<{ id: number; name: string; count: number }>(
      "select l.id, l.name, (select count(*)::int from items i where i.location_id = l.id) as count from locations l order by l.name",
    ),
    one<{ value: string }>("select value from app_settings where key = 'asset_tag_prefix'"),
    nextAssetTag(),
    sql<{
      id: number; started_at: string; status: string; clients_created: number; clients_updated: number;
      assets_created: number; assets_updated: number; message: string; triggered_by: string;
    }>("select id, started_at::text, status, clients_created, clients_updated, assets_created, assets_updated, message, triggered_by from halo_sync_runs order by started_at desc limit 5"),
  ]);
  const [linked, ninjaLinked, ninjaRuns, ninjaField, supportContact] = await Promise.all([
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
  ]);
  const [mappingCustomers, mappings, modes] = await Promise.all([
    listCustomersForMapping(),
    listMappings(),
    getIntegrationSettings(),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="Team access, item organisation and integrations." />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title={<span className="flex items-center gap-2"><PlugZap className="h-4 w-4 text-indigo-500" /> HaloPSA integration</span>}
            actions={
              modes.haloMode === "disabled"
                ? <Badge><CircleDashed className="h-3 w-3" /> Disabled</Badge>
                : halo.configured
                  ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Read-only</Badge>
                  : <Badge><CircleDashed className="h-3 w-3" /> Not configured</Badge>
            }
          >
            <p className="text-sm text-slate-600">
              HaloPSA starts disabled. Read-only syncs clients and assets only for customers with an enabled company mapping below.
              Unmapped companies are not imported. The app works fully without Halo.
            </p>

            <dl className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-slate-500">Halo instance</dt><dd className="font-mono">{halo.host ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Tenant</dt><dd>{halo.tenantSet ? "Set" : "Not set (on-prem / not needed)"}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked customers</dt><dd>{linked?.customers ?? 0}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked devices</dt><dd>{linked?.devices ?? 0}</dd></div>
            </dl>

            <CredentialStatus
              names={["HALO_BASE_URL", "HALO_CLIENT_ID", "HALO_CLIENT_SECRET", "HALO_TENANT"]}
              missing={halo.tenantSet ? halo.missing : [...halo.missing, "HALO_TENANT"]}
              optional={["HALO_TENANT"]}
            />
            <p className="mt-3 text-xs text-slate-500">
              In HaloPSA: Configuration → Integrations → HaloPSA API → View Applications → New. Choose
              &quot;Client ID and Secret (Services)&quot;, give it an agent to log in as, and grant <code>read:customers</code>, <code>read:assets</code> (or <code>all</code>) permissions.
              Enter the values in App Secrets, not in this form and not in chat.
            </p>

            <div className="mt-4"><IntegrationActions kind="halo" configured={halo.configured} readOnly={modes.haloMode === "read_only"} canEdit={isAdmin} /></div>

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
              modes.ninjaMode === "disabled"
                ? <Badge><CircleDashed className="h-3 w-3" /> Disabled</Badge>
                : ninja.configured
                  ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> {modes.ninjaWriteEnabled ? "Read-only + writes" : "Read-only"}</Badge>
                  : <Badge><CircleDashed className="h-3 w-3" /> Not configured</Badge>
            }
          >
            <p className="text-sm text-slate-600">
              NinjaOne starts disabled. Read-only syncs organizations and devices only for customers with an enabled company mapping below.
              Asset tags are written back only after a separate write opt-in, and only for those mapped customers.
            </p>

            <dl className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-slate-500">NinjaOne instance</dt><dd className="font-mono">{ninja.host ?? "—"}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked customers</dt><dd>{ninjaLinked?.customers ?? 0}</dd></div>
              <div><dt className="text-xs text-slate-500">Linked devices</dt><dd>{ninjaLinked?.devices ?? 0} <span className="text-xs text-slate-500">({ninjaLinked?.both ?? 0} also in Halo)</span></dd></div>
              <div><dt className="text-xs text-slate-500">Asset tags written</dt><dd>{ninjaLinked?.tagged ?? 0} / {ninjaLinked?.devices ?? 0}</dd></div>
              <div><dt className="text-xs text-slate-500">Tag write errors</dt><dd className={ninjaLinked?.tag_errors ? "text-rose-600" : ""}>{ninjaLinked?.tag_errors ?? 0}</dd></div>
            </dl>

            <div className="mt-4"><NinjaFieldForm field={ninjaField} canEdit={isAdmin} /></div>

            <CredentialStatus
              names={["NINJA_BASE_URL", "NINJA_CLIENT_ID", "NINJA_CLIENT_SECRET"]}
              missing={ninja.missing}
            />
            <p className="mt-3 text-xs text-slate-500">
              NINJA_BASE_URL is your instance URL or region (<code>app.ninjarmm.com</code>, <code>us2</code>, <code>eu</code>, <code>ca</code>, <code>oc</code>).
              In NinjaOne: Administration → Apps → API → Client App IDs → Add. Platform &quot;API Services (machine-to-machine)&quot;, scopes
              <strong> Monitoring</strong> and <strong>Management</strong>, grant type <strong>Client Credentials</strong>. Then Administration → Devices →
              Global Custom Fields → add a Text field named <code>{ninjaField}</code> with API permission <strong>Read/Write</strong>.
              Enter the values in App Secrets, not in this form and not in chat.
            </p>

            <div className="mt-4"><IntegrationActions kind="ninja" configured={ninja.configured} readOnly={modes.ninjaMode === "read_only"} canEdit={isAdmin} /></div>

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
                          : `+${r.orgs_created} / ~${r.orgs_updated} customers · +${r.devices_created} / ~${r.devices_updated} devices · ${r.tags_written} tags written${r.tag_errors ? `, ${r.tag_errors} failed` : ""} · ${r.message}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          <Card title="Integration modes">
            <IntegrationModeForm
              haloMode={modes.haloMode}
              ninjaMode={modes.ninjaMode}
              ninjaWriteEnabled={modes.ninjaWriteEnabled}
              canEdit={isAdmin}
            />
          </Card>

          <Card title="Company mappings">
            <CompanyMappingsForm customers={mappingCustomers} mappings={mappings} canEdit={isAdmin} />
          </Card>

          <Card title="Users & roles" padded={false}>
            <p className="px-5 pt-4 text-sm text-slate-500">
              People appear here the first time they open the app with their Grok Build sign-in. The first person became admin;
              everyone else starts as read-only until an admin changes their role.
            </p>
            <table className="data-table mt-3">
              <thead><tr><th>User</th><th>Last seen</th><th>Role</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="font-medium">{u.name}{u.id === viewer.id && <span className="ml-2 text-xs text-slate-400">(you)</span>}</div>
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
            <Card title="Categories"><TaxonomyManager kind="category" rows={categories} canEdit={isAdmin} /></Card>
            <Card title="Locations"><TaxonomyManager kind="location" rows={locations} canEdit={isAdmin} /></Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card title="Your access">
            <div className="text-sm font-medium">{viewer.name}</div>
            <div className="text-xs text-slate-500">{viewer.email}</div>
            <div className="mt-3"><Badge tone="indigo">{ROLE_LABELS[viewer.role]}</Badge></div>
            {viewer.preview && <p className="mt-2 text-xs text-amber-700">Preview build: read-only regardless of role ({ROLE_LABELS[viewer.assignedRole]}).</p>}
            <dl className="mt-4 space-y-3">
              {(Object.keys(ROLE_HELP) as Role[]).map((r) => (
                <div key={r}>
                  <dt className="text-xs font-semibold text-slate-700">{ROLE_LABELS[r]}</dt>
                  <dd className="text-xs text-slate-500">{ROLE_HELP[r]}</dd>
                </div>
              ))}
            </dl>
          </Card>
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
