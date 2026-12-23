import { Download } from "lucide-react";
import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatMoney, MOVEMENT_LABELS, STATUS_LABELS } from "@/lib/format";
import { formatMarkupPercent, markupPercent, minCustomerPrice } from "@/lib/margin";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import {
  DEVICE_STATUSES,
  listCustomers,
  listDevices,
  listItems,
  listOptions,
  reportStockByCategory,
  reportStockByLocation,
  reportUsageByCustomer,
  reportUsageByItem,
} from "@/lib/queries";
import { parseReportFilters, reportQuery, usageMovementType } from "@/lib/report-filters";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const viewer = await pageViewer();
  const canSeeCost = can(viewer, "manage_items");
  const sp = await searchParams;
  const filters = parseReportFilters(sp);
  const marginOn = canSeeCost && filters.margin;
  const stockFilter = {
    q: filters.q,
    categoryId: filters.categoryId,
    locationId: filters.locationId,
    low: filters.low,
    margin: marginOn,
  };
  const usageType = usageMovementType(filters);
  const usageFilter = {
    ...stockFilter,
    customerId: filters.customerId,
    from: filters.from,
    to: filters.to,
    type: usageType,
  };

  const [byCategory, byLocation, topUsed, byCustomer, categories, locations, customers, deviceTypes, devices, targetMarkup] =
    await Promise.all([
      reportStockByCategory(stockFilter),
      reportStockByLocation(stockFilter),
      reportUsageByItem(usageFilter),
      reportUsageByCustomer(usageFilter),
      listOptions("categories"),
      listOptions("locations"),
      listCustomers(),
      sql<{ device_type: string }>("select distinct device_type from devices where device_type <> '' order by device_type"),
      listDevices({
        q: filters.q,
        customerId: filters.customerId,
        status: filters.deviceStatus,
        type: filters.deviceType,
        warranty: filters.warranty,
      }),
      canSeeCost ? getTargetMarkupPercent() : Promise.resolve(20),
    ]);

  const totalValue = byCategory.reduce((s, r) => s + r.value, 0);
  const totalBillable = byCategory.reduce((s, r) => s + r.billable, 0);
  const markupLabel = formatMarkupPercent(targetMarkup);
  const belowMargin = canSeeCost
    ? await listItems({
        q: filters.q,
        category: filters.categoryId,
        location: filters.locationId,
        low: filters.low,
        margin: true,
      })
    : [];

  const stockQuery = reportQuery({
    ...filters,
    from: undefined,
    to: undefined,
    customerId: undefined,
    movementType: undefined,
    deviceStatus: undefined,
    deviceType: undefined,
    warranty: false,
    margin: marginOn,
  });
  const lowQuery = reportQuery({
    ...filters,
    from: undefined,
    to: undefined,
    customerId: undefined,
    movementType: undefined,
    deviceStatus: undefined,
    deviceType: undefined,
    warranty: false,
    low: true,
    margin: marginOn,
  });
  const movementQuery = reportQuery({
    ...filters,
    deviceStatus: undefined,
    deviceType: undefined,
    warranty: false,
    low: false,
    margin: false,
  });
  const deviceParams = new URLSearchParams();
  if (filters.q) deviceParams.set("q", filters.q);
  if (filters.customerId) deviceParams.set("customer", String(filters.customerId));
  if (filters.deviceStatus) deviceParams.set("status", filters.deviceStatus);
  if (filters.deviceType) deviceParams.set("type", filters.deviceType);
  if (filters.warranty) deviceParams.set("warranty", "1");
  const deviceQuery = deviceParams.size ? `?${deviceParams}` : "";
  const usageLabel = MOVEMENT_LABELS[usageType] ?? "Stock out";
  const period = filters.from || filters.to ? `${filters.from ?? "start"} to ${filters.to ?? "today"}` : "all dates";

  const exports = [
    {
      href: `/api/export/stock-levels${stockQuery}`,
      title: "Stock levels",
      body: canSeeCost
        ? "Active items matching the filters, with quantity, thresholds, cost, customer price and value."
        : "Active items matching the filters, with quantity, thresholds, customer price and value.",
    },
    {
      href: `/api/export/low-stock${lowQuery}`,
      title: "Low stock / reorder list",
      body: "Items at or below their threshold that also match the other filters, with a suggested order quantity.",
    },
    {
      href: `/api/export/movements${movementQuery}`,
      title: "Stock movements",
      body: `In, out, and adjustments for ${period}, using the customer, category, location, type, and search filters. Up to 5,000 rows.`,
    },
    {
      href: `/api/export/devices${deviceQuery}`,
      title: "Customer devices",
      body: `${devices.length} device${devices.length === 1 ? "" : "s"} match. Asset tag, hostname, customer, status, warranty and replacement links.`,
    },
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        description="Set the filters, review the report, then download the CSV."
        actions={<Link href="/movements" className="btn-secondary">Stock movements</Link>}
      />

      <form className="card mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="field-label">From</span>
          <input type="date" name="from" defaultValue={filters.from ?? ""} className="input" />
        </label>
        <label className="block">
          <span className="field-label">To</span>
          <input type="date" name="to" defaultValue={filters.to ?? ""} className="input" />
        </label>
        <label className="block">
          <span className="field-label">Customer</span>
          <select name="customer" defaultValue={filters.customerId ?? ""} className="input">
            <option value="">All customers</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Category</span>
          <select name="category" defaultValue={filters.categoryId ?? ""} className="input">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Location</span>
          <select name="location" defaultValue={filters.locationId ?? ""} className="input">
            <option value="">All locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Movement type</span>
          <select name="type" defaultValue={filters.movementType ?? ""} className="input">
            <option value="">All types</option>
            <option value="in">Stock in</option>
            <option value="out">Stock out</option>
            <option value="adjust">Adjustments</option>
          </select>
        </label>
        <label className="block">
          <span className="field-label">Device status</span>
          <select name="status" defaultValue={filters.deviceStatus ?? ""} className="input">
            <option value="">All statuses</option>
            {DEVICE_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="field-label">Device type</span>
          <select name="device_type" defaultValue={filters.deviceType ?? ""} className="input">
            <option value="">All device types</option>
            {deviceTypes.map((t) => <option key={t.device_type} value={t.device_type}>{t.device_type}</option>)}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="field-label">Search</span>
          <input name="q" defaultValue={filters.q ?? ""} placeholder="Item, SKU, ticket, customer, asset tag, or hostname" className="input" />
        </label>
        <div className="flex flex-col justify-center gap-2 text-sm text-slate-600 sm:col-span-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="low" value="1" defaultChecked={filters.low} className="h-4 w-4 rounded accent-indigo-600" />
            Low stock only
          </label>
          {canSeeCost && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="margin" value="1" defaultChecked={filters.margin} className="h-4 w-4 rounded accent-indigo-600" />
              Below {markupLabel}% only
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" name="warranty" value="1" defaultChecked={filters.warranty} className="h-4 w-4 rounded accent-indigo-600" />
            Warranty expired
          </label>
        </div>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
          <button className="btn-primary">Apply filters</button>
          <Link href="/reports" className="btn-ghost">Reset</Link>
        </div>
        <p className="text-xs text-slate-500 sm:col-span-2 lg:col-span-4">
          Dates apply to the usage tables and the movements CSV. Usage currently shows {usageLabel.toLowerCase()} for {period}.
          {filters.movementType ? "" : " Pick a movement type to change the usage tables. Until then, the movements CSV includes every type."}
        </p>
      </form>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {exports.map((e) => (
          <a key={e.href} href={e.href} className="card group flex flex-col p-4 transition hover:border-indigo-300">
            <span className="flex items-center justify-between text-sm font-semibold">
              {e.title}
              <Download className="h-4 w-4 text-slate-400 group-hover:text-indigo-600" />
            </span>
            <span className="mt-1 text-xs text-slate-500">{e.body}</span>
            <span className="mt-auto pt-3 text-xs font-medium text-indigo-600">Download CSV</span>
          </a>
        ))}
      </div>

      <div className="grid gap-6">
        <Card title={canSeeCost ? `Stock value by category · ${formatMoney(totalValue)} at cost · ${formatMoney(totalBillable)} at customer price` : `Stock by category · ${formatMoney(totalBillable)} at customer price`} padded={false}>
          {byCategory.length === 0 ? (
            <EmptyState title="No stock matches these filters" />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Category</th><th className="text-right">Items</th><th className="text-right">Units</th><th className="text-right">Low</th>{canSeeCost && <th className="text-right">At cost</th>}<th className="text-right">At customer price</th></tr></thead>
                <tbody>
                  {byCategory.map((r) => (
                    <tr key={r.name}>
                      <td>
                        <div className="font-medium">{r.name}</div>
                        <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${(canSeeCost ? totalValue : totalBillable) ? ((canSeeCost ? r.value : r.billable) / (canSeeCost ? totalValue : totalBillable)) * 100 : 0}%` }} /></div>
                      </td>
                      <td className="text-right tabular-nums">{r.items}</td>
                      <td className="text-right tabular-nums">{r.units}</td>
                      <td className={`text-right tabular-nums ${r.low ? "text-amber-600" : "text-slate-400"}`}>{r.low}</td>
                      {canSeeCost && <td className="text-right tabular-nums">{formatMoney(r.value)}</td>}
                      <td className="text-right tabular-nums">{formatMoney(r.billable)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Stock by location" padded={false}>
          {byLocation.length === 0 ? (
            <EmptyState title="No stock matches these filters" />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Location</th><th className="text-right">Items</th><th className="text-right">Units</th>{canSeeCost && <th className="text-right">At cost</th>}<th className="text-right">At customer price</th></tr></thead>
                <tbody>
                  {byLocation.map((r) => (
                    <tr key={r.name}>
                      <td className="font-medium">{r.name}</td>
                      <td className="text-right tabular-nums">{r.items}</td>
                      <td className="text-right tabular-nums">{r.units}</td>
                      {canSeeCost && <td className="text-right tabular-nums">{formatMoney(r.value)}</td>}
                      <td className="text-right tabular-nums">{formatMoney(r.billable)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canSeeCost && (
          <Card title={`Below ${markupLabel}% above cost · ${belowMargin.length} item${belowMargin.length === 1 ? "" : "s"}`} padded={false}>
            {belowMargin.length === 0 ? (
              <EmptyState title={`Every matching item with a unit cost is at least ${markupLabel}% above what you paid`} />
            ) : (
              <table className="data-table">
                <thead><tr><th>Item</th><th className="text-right">Unit cost</th><th className="text-right">Customer price</th><th className="text-right">Above cost</th><th className="text-right">{markupLabel}% price</th></tr></thead>
                <tbody>
                  {belowMargin.map((item) => (
                    <tr key={item.id}>
                      <td><Link href={`/items/${item.id}`} className="font-medium hover:text-indigo-600">{item.name}</Link><div className="font-mono text-xs text-slate-500">{item.sku}</div></td>
                      <td className="text-right tabular-nums">{formatMoney(item.unit_cost)}</td>
                      <td className="text-right tabular-nums">{formatMoney(item.customer_price)}</td>
                      <td className="text-right tabular-nums">{markupPercent(item.unit_cost, item.customer_price) ?? "—"}%</td>
                      <td className="text-right tabular-nums">{formatMoney(minCustomerPrice(item.unit_cost, targetMarkup))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )}

        <Card title={`${usageLabel} by item · ${period}`} padded={false}>
          {topUsed.length === 0 ? (
            <EmptyState title="No matching stock movements" />
          ) : (
            <table className="data-table">
              <thead><tr><th>Item</th><th className="text-right">Units</th>{canSeeCost && <th className="text-right">Cost</th>}<th className="text-right">Customer price</th></tr></thead>
              <tbody>
                {topUsed.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/items/${r.id}`} className="font-medium hover:text-indigo-600">{r.name}</Link><div className="font-mono text-xs text-slate-500">{r.sku}</div></td>
                    <td className="text-right tabular-nums">{r.used}</td>
                    {canSeeCost && <td className="text-right tabular-nums">{formatMoney(r.value)}</td>}
                    <td className="text-right tabular-nums">{formatMoney(r.billable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title={`${usageLabel} by customer · ${period}`} padded={false}>
          {byCustomer.length === 0 ? (
            <EmptyState title="No matching customer usage" />
          ) : (
            <table className="data-table">
              <thead><tr><th>Customer</th><th className="text-right">Units</th>{canSeeCost && <th className="text-right">Cost</th>}<th className="text-right">Customer price</th></tr></thead>
              <tbody>
                {byCustomer.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/customers/${r.id}`} className="font-medium hover:text-indigo-600">{r.name}</Link></td>
                    <td className="text-right tabular-nums">{r.units}</td>
                    {canSeeCost && <td className="text-right tabular-nums">{formatMoney(r.value)}</td>}
                    <td className="text-right tabular-nums">{formatMoney(r.billable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title={`Customer devices · ${devices.length}`} padded={false}>
          {devices.length === 0 ? (
            <EmptyState title="No devices match these filters" />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Asset tag</th><th>Hostname</th><th>Customer</th><th>Status</th></tr></thead>
                <tbody>
                  {devices.slice(0, 12).map((d) => (
                    <tr key={d.id}>
                      <td><Link href={`/devices/${d.id}`} className="font-mono font-medium hover:text-indigo-600">{d.asset_tag}</Link></td>
                      <td className="font-mono">{d.hostname || "—"}</td>
                      <td>{d.customer_name ?? "Our stock"}</td>
                      <td>{STATUS_LABELS[d.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {devices.length > 12 && <p className="px-5 py-3 text-xs text-slate-500">Showing 12 of {devices.length}. Download the CSV for the full filtered list.</p>}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
