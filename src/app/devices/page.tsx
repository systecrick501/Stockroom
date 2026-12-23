import { Search } from "lucide-react";
import Link from "next/link";
import { ColumnPicker } from "@/components/column-picker";
import { Badge, Card, DEVICE_STATUS_TONE, EmptyState, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, STATUS_LABELS } from "@/lib/format";
import {
  columnsQuery,
  DEFAULT_DEVICE_COLUMNS,
  DEVICE_COLUMNS,
  parseColumns,
} from "@/lib/list-columns";
import { DEVICE_STATUSES, listDevices, type DeviceRow } from "@/lib/queries";

function deviceCell(d: DeviceRow, key: string, today: string) {
  switch (key) {
    case "asset_tag":
      return (
        <>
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
        </>
      );
    case "hostname":
      return <span className="font-mono text-slate-900">{d.hostname || "—"}</span>;
    case "make_model":
      return <span>{[d.make, d.model].filter(Boolean).join(" ") || "—"}</span>;
    case "device_type":
      return <span className="text-slate-600">{d.device_type || "—"}</span>;
    case "make":
      return <span className="text-slate-600">{d.make || "—"}</span>;
    case "model":
      return <span className="text-slate-600">{d.model || "—"}</span>;
    case "serial_number":
      return <span className="font-mono text-slate-600">{d.serial_number || "—"}</span>;
    case "customer":
      return d.customer_id ? <Link href={`/customers/${d.customer_id}`} className="text-slate-600 hover:text-indigo-600">{d.customer_name}</Link> : <span className="text-slate-600">Our stock</span>;
    case "assigned_to":
      return <span className="text-slate-600">{d.assigned_to || "—"}</span>;
    case "site":
      return <span className="text-slate-600">{d.site || "—"}</span>;
    case "warranty":
      return <span className={d.warranty_expires && d.warranty_expires < today && d.status !== "retired" ? "text-rose-600" : "text-slate-600"}>{formatDate(d.warranty_expires)}</span>;
    case "purchase_date":
      return <span className="text-slate-600">{formatDate(d.purchase_date)}</span>;
    case "replacement":
      return (
        <span className="text-slate-600">
          {d.replaced_by_id ? (
            <span>Replaced by <Link href={`/devices/${d.replaced_by_id}`} className="font-mono hover:text-indigo-600">{d.replaced_by_tag}</Link></span>
          ) : d.replaces_id ? (
            <span>Replaces <Link href={`/devices/${d.replaces_id}`} className="font-mono hover:text-indigo-600">{d.replaces_tag}</Link></span>
          ) : "—"}
        </span>
      );
    case "status":
      return <Badge tone={DEVICE_STATUS_TONE[d.status]}>{STATUS_LABELS[d.status]}</Badge>;
    case "halo":
      return <span className="text-slate-600">{d.halo_asset_id ? `#${d.halo_asset_id}` : "—"}</span>;
    case "ninja":
      return <span className="text-slate-600">{d.ninja_device_id ? `#${d.ninja_device_id}` : "—"}</span>;
    default:
      return null;
  }
}

export default async function DevicesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const filter = {
    q: sp.q?.trim() || undefined,
    customerId: Number(sp.customer) || undefined,
    status: sp.status || undefined,
    type: sp.type || undefined,
    warranty: sp.warranty === "1",
  };
  const columns = parseColumns(sp.cols, DEVICE_COLUMNS, DEFAULT_DEVICE_COLUMNS, true);
  const [devices, customers, counts, types] = await Promise.all([
    listDevices(filter),
    sql<{ id: number; name: string }>("select id, name from customers order by name"),
    sql<{ status: string; n: number }>("select status, count(*)::int as n from devices group by status"),
    sql<{ device_type: string }>("select distinct device_type from devices where device_type <> '' order by device_type"),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const today = new Date().toISOString().slice(0, 10);
  const statusHref = (s?: string) => {
    const p = new URLSearchParams();
    if (filter.q) p.set("q", filter.q);
    if (filter.customerId) p.set("customer", String(filter.customerId));
    if (filter.type) p.set("type", filter.type);
    if (filter.warranty) p.set("warranty", "1");
    if (sp.cols) p.set("cols", columnsQuery(columns));
    if (s) p.set("status", s);
    return `/devices${p.size ? `?${p}` : ""}`;
  };
  const exportParams = new URLSearchParams();
  if (filter.q) exportParams.set("q", filter.q);
  if (filter.customerId) exportParams.set("customer", String(filter.customerId));
  if (filter.status) exportParams.set("status", filter.status);
  if (filter.type) exportParams.set("type", filter.type);
  if (filter.warranty) exportParams.set("warranty", "1");
  exportParams.set("cols", columnsQuery(columns));

  return (
    <>
      <PageHeader
        title="Customer devices"
        description="Customer-owned hardware tracked by asset tag and hostname, with status and full history."
        actions={
          <>
            <Link href={`/labels?devices=${devices.map((d) => d.id).join(",")}`} className="btn-secondary">Print asset tags</Link>
            <a href={`/api/export/devices?${exportParams}`} className="btn-secondary">Export CSV</a>
            <ColumnPicker columns={DEVICE_COLUMNS} selected={columns} defaults={DEFAULT_DEVICE_COLUMNS} />
            {can(viewer, "manage_assets") && <Link href="/devices/new" className="btn-primary">Add device</Link>}
          </>
        }
      />
      <p className="mb-4 text-sm text-slate-500">
        <Link href="/labels" className="font-medium text-indigo-600 hover:underline">Choose labels</Link>
        {" "}to print a custom set of item or device tags.
      </p>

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

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_200px_180px_auto_auto]">
        {filter.status && <input type="hidden" name="status" value={filter.status} />}
        {sp.cols && <input type="hidden" name="cols" value={columnsQuery(columns)} />}
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input name="q" defaultValue={filter.q} placeholder="Asset tag, serial, hostname, model, assignee…" className="input pl-9" />
        </div>
        <select name="customer" defaultValue={filter.customerId ?? ""} className="input">
          <option value="">All customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="type" defaultValue={filter.type ?? ""} className="input">
          <option value="">All types</option>
          {types.map((t) => <option key={t.device_type} value={t.device_type}>{t.device_type}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" name="warranty" value="1" defaultChecked={filter.warranty} className="h-4 w-4 rounded accent-indigo-600" />
          Warranty expired
        </label>
        <div className="flex gap-2">
          <button className="btn-primary">Filter</button>
          <Link href="/devices" className="btn-ghost">Reset</Link>
        </div>
      </form>

      <Card padded={false}>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((key) => <th key={key}>{DEVICE_COLUMNS.find((column) => column.key === key)?.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id}>
                  {columns.map((key) => <td key={key}>{deviceCell(d, key, today)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {devices.length === 0 && <EmptyState title="No devices match" />}
      </Card>
    </>
  );
}
