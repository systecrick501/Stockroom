import { Search } from "lucide-react";
import Link from "next/link";
import { Badge, Card, DEVICE_STATUS_TONE, EmptyState, PageHeader } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, STATUS_LABELS } from "@/lib/format";
import { DEVICE_STATUSES, listDevices } from "@/lib/queries";

export default async function DevicesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const filter = { q: sp.q?.trim() || undefined, customerId: Number(sp.customer) || undefined, status: sp.status || undefined };
  const [devices, customers, counts] = await Promise.all([
    listDevices(filter),
    sql<{ id: number; name: string }>("select id, name from customers order by name"),
    sql<{ status: string; n: number }>("select status, count(*)::int as n from devices group by status"),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const today = new Date().toISOString().slice(0, 10);
  const statusHref = (s?: string) => {
    const p = new URLSearchParams();
    if (filter.q) p.set("q", filter.q);
    if (filter.customerId) p.set("customer", String(filter.customerId));
    if (s) p.set("status", s);
    return `/devices${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Customer devices"
        description="Customer-owned hardware tracked by asset tag, with status and full history."
        actions={
          <>
            <Link href={`/labels?devices=${devices.map((d) => d.id).join(",")}`} className="btn-secondary">Print asset tags</Link>
            {hasRole(viewer, "staff") && <Link href="/devices/new" className="btn-primary">Add device</Link>}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={statusHref()} className={`rounded-full px-3 py-1 text-sm ${!filter.status ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
          All <span className="opacity-60">{counts.reduce((s, c) => s + c.n, 0)}</span>
        </Link>
        {DEVICE_STATUSES.map((s) => (
          <Link key={s} href={statusHref(s)} className={`rounded-full px-3 py-1 text-sm ${filter.status === s ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
            {STATUS_LABELS[s]} <span className="opacity-60">{countOf(s)}</span>
          </Link>
        ))}
      </div>

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-[1fr_260px_auto]">
        {filter.status && <input type="hidden" name="status" value={filter.status} />}
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input name="q" defaultValue={filter.q} placeholder="Asset tag, serial, hostname, model, assignee…" className="input pl-9" />
        </div>
        <select name="customer" defaultValue={filter.customerId ?? ""} className="input">
          <option value="">All customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="flex gap-2">
          <button className="btn-primary">Filter</button>
          <Link href="/devices" className="btn-ghost">Reset</Link>
        </div>
      </form>

      <Card padded={false}>
        {devices.length === 0 ? (
          <EmptyState title="No devices match" />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Asset tag</th>
                  <th>Device</th>
                  <th>Customer</th>
                  <th>Assigned to</th>
                  <th>Warranty</th>
                  <th>Replacement</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/devices/${d.id}`} className="font-mono font-medium text-slate-900 hover:text-indigo-600">{d.asset_tag}</Link>
                      <div className="flex gap-2 text-xs text-slate-400">
                        {d.halo_asset_id && <span>Halo #{d.halo_asset_id}</span>}
                        {d.ninja_device_id && (
                          <span className="flex items-center gap-1">
                            <span className={`h-1.5 w-1.5 rounded-full ${d.ninja_offline ? "bg-slate-300" : "bg-emerald-500"}`} />
                            Ninja #{d.ninja_device_id}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div>{[d.make, d.model].filter(Boolean).join(" ") || "—"}</div>
                      <div className="text-xs text-slate-500">{d.device_type}{d.hostname && ` · ${d.hostname}`}{d.serial_number && ` · ${d.serial_number}`}</div>
                    </td>
                    <td className="text-slate-600">
                      {d.customer_id ? <Link href={`/customers/${d.customer_id}`} className="hover:text-indigo-600">{d.customer_name}</Link> : "Our stock"}
                    </td>
                    <td className="text-slate-600">{d.assigned_to || "—"}</td>
                    <td className={d.warranty_expires && d.warranty_expires < today && d.status !== "retired" ? "text-rose-600" : "text-slate-600"}>
                      {formatDate(d.warranty_expires)}
                    </td>
                    <td className="text-slate-600">
                      {d.replaced_by_id ? (
                        <span>Replaced by <Link href={`/devices/${d.replaced_by_id}`} className="font-mono hover:text-indigo-600">{d.replaced_by_tag}</Link></span>
                      ) : d.replaces_id ? (
                        <span>Replaces <Link href={`/devices/${d.replaces_id}`} className="font-mono hover:text-indigo-600">{d.replaces_tag}</Link></span>
                      ) : "—"}
                    </td>
                    <td><Badge tone={DEVICE_STATUS_TONE[d.status]}>{STATUS_LABELS[d.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
