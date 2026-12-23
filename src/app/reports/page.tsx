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
  type ItemRow,
} from "@/lib/queries";
import {
  parseReportFilters,
  parseReportKind,
  reportExportHref,
  usageMovementType,
  type ReportFilters,
  type ReportKind,
} from "@/lib/report-filters";

const REPORTS: { kind: ReportKind; title: string; body: string; costOnly?: boolean }[] = [
  { kind: "stock-levels", title: "Stock levels", body: "Quantity, thresholds, prices, and value for active items." },
  { kind: "low-stock", title: "Low stock / reorder list", body: "Items at or below their threshold, with a suggested order quantity." },
  { kind: "movements", title: "Stock movements", body: "Stock in, stock out, and adjustments, with usage by item and customer." },
  { kind: "devices", title: "Customer devices", body: "Asset tag, hostname, customer, status, and warranty." },
  { kind: "margin", title: "Below margin", body: "Items whose customer price is under the margin alert.", costOnly: true },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const viewer = await pageViewer();
  const canSeeCost = can(viewer, "manage_items");
  const sp = await searchParams;
  const kind = parseReportKind(sp.report, canSeeCost);
  if (!kind) return <ReportChooser canSeeCost={canSeeCost} />;
  return <ReportView kind={kind} search={sp} canSeeCost={canSeeCost} />;
}

function ReportChooser({ canSeeCost }: { canSeeCost: boolean }) {
  const reports = REPORTS.filter((report) => canSeeCost || !report.costOnly);
  return (
    <>
      <PageHeader
        title="Reports"
        description="Choose a report, then set the filters that report uses."
        actions={<Link href="/movements" className="btn-secondary">Stock movements</Link>}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {reports.map((report) => (
          <Link key={report.kind} href={`/reports?report=${report.kind}`} className="card group flex flex-col p-4 transition hover:border-indigo-300">
            <span className="text-sm font-semibold text-slate-900">{report.title}</span>
            <span className="mt-1 text-xs text-slate-500">{report.body}</span>
            <span className="mt-auto pt-3 text-xs font-medium text-indigo-600">Set filters</span>
          </Link>
        ))}
      </div>
    </>
  );
}

async function ReportView({
  kind,
  search,
  canSeeCost,
}: {
  kind: ReportKind;
  search: Record<string, string | undefined>;
  canSeeCost: boolean;
}) {
  const filters = parseReportFilters(search, new Date(), { defaultDates: kind === "movements" });
  const report = REPORTS.find((entry) => entry.kind === kind)!;
  const targetMarkup = canSeeCost ? await getTargetMarkupPercent() : 20;
  const markupLabel = formatMarkupPercent(targetMarkup);
  const marginOn = canSeeCost && (kind === "margin" || filters.margin);

  return (
    <>
      <PageHeader
        back={{ href: "/reports", label: "Reports" }}
        title={report.title}
        description="Set this report’s filters, review the result, then download the CSV."
        actions={<a href={reportExportHref(kind, filters, canSeeCost)} className="btn-primary"><Download className="h-4 w-4" /> Download CSV</a>}
      />
      <ReportFiltersForm kind={kind} filters={filters} canSeeCost={canSeeCost} markupLabel={markupLabel} />
      {kind === "stock-levels" || kind === "low-stock" ? (
        <StockReport kind={kind} filters={filters} canSeeCost={canSeeCost} marginOn={marginOn} />
      ) : null}
      {kind === "movements" ? <MovementReport filters={filters} canSeeCost={canSeeCost} /> : null}
      {kind === "devices" ? <DeviceReport filters={filters} /> : null}
      {kind === "margin" ? <MarginReport filters={filters} targetMarkup={targetMarkup} markupLabel={markupLabel} /> : null}
    </>
  );
}

async function ReportFiltersForm({
  kind,
  filters,
  canSeeCost,
  markupLabel,
}: {
  kind: ReportKind;
  filters: ReportFilters;
  canSeeCost: boolean;
  markupLabel: string;
}) {
  const stock = kind === "stock-levels" || kind === "low-stock" || kind === "margin";
  const movements = kind === "movements";
  const devices = kind === "devices";
  const [categories, locations, customers, deviceTypes] = await Promise.all([
    stock || movements ? listOptions("categories") : Promise.resolve([]),
    stock || movements ? listOptions("locations") : Promise.resolve([]),
    movements || devices ? listCustomers() : Promise.resolve([]),
    devices
      ? sql<{ device_type: string }>("select distinct device_type from devices where device_type <> '' order by device_type")
      : Promise.resolve([]),
  ]);

  return (
    <form className="card mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="report" value={kind} />
      {movements && (
        <>
          <label className="block">
            <span className="field-label">From</span>
            <input type="date" name="from" defaultValue={filters.from ?? ""} className="input" />
          </label>
          <label className="block">
            <span className="field-label">To</span>
            <input type="date" name="to" defaultValue={filters.to ?? ""} className="input" />
          </label>
        </>
      )}
      {(movements || devices) && (
        <label className="block">
          <span className="field-label">Customer</span>
          <select name="customer" defaultValue={filters.customerId ?? ""} className="input">
            <option value="">All customers</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      {(stock || movements) && (
        <>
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
        </>
      )}
      {movements && (
        <label className="block">
          <span className="field-label">Movement type</span>
          <select name="type" defaultValue={filters.movementType ?? ""} className="input">
            <option value="">All types</option>
            <option value="in">Stock in</option>
            <option value="out">Stock out</option>
            <option value="adjust">Adjustments</option>
          </select>
        </label>
      )}
      {devices && (
        <>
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
        </>
      )}
      <label className="block sm:col-span-2">
        <span className="field-label">Search</span>
        <input
          name="q"
          defaultValue={filters.q ?? ""}
          placeholder={devices ? "Asset tag, hostname, serial, or customer" : movements ? "Item, SKU, ticket, customer, asset tag, or hostname" : "Item, SKU, barcode, or supplier"}
          className="input"
        />
      </label>
      {(kind === "stock-levels" || kind === "margin" || devices) && (
        <div className="flex flex-col justify-center gap-2 text-sm text-slate-600">
          {kind === "stock-levels" && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="low" value="1" defaultChecked={filters.low} className="h-4 w-4 rounded accent-indigo-600" />
              Low stock only
            </label>
          )}
          {canSeeCost && (kind === "stock-levels" || kind === "low-stock") && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="margin" value="1" defaultChecked={filters.margin} className="h-4 w-4 rounded accent-indigo-600" />
              Below {markupLabel}% only
            </label>
          )}
          {kind === "margin" && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="low" value="1" defaultChecked={filters.low} className="h-4 w-4 rounded accent-indigo-600" />
              Low stock only
            </label>
          )}
          {devices && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="warranty" value="1" defaultChecked={filters.warranty} className="h-4 w-4 rounded accent-indigo-600" />
              Warranty expired
            </label>
          )}
        </div>
      )}
      <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
        <button className="btn-primary">Apply filters</button>
        <Link href={`/reports?report=${kind}`} className="btn-ghost">Reset</Link>
      </div>
    </form>
  );
}

async function StockReport({
  kind,
  filters,
  canSeeCost,
  marginOn,
}: {
  kind: "stock-levels" | "low-stock";
  filters: ReportFilters;
  canSeeCost: boolean;
  marginOn: boolean;
}) {
  const stockFilter = {
    q: filters.q,
    categoryId: filters.categoryId,
    locationId: filters.locationId,
    low: kind === "low-stock" || filters.low,
    margin: marginOn,
  };
  const [byCategory, byLocation, items] = await Promise.all([
    reportStockByCategory(stockFilter),
    reportStockByLocation(stockFilter),
    kind === "low-stock"
      ? listItems({ q: filters.q, category: filters.categoryId, location: filters.locationId, low: true, margin: marginOn })
      : Promise.resolve([] as ItemRow[]),
  ]);
  const totalValue = byCategory.reduce((s, r) => s + r.value, 0);
  const totalBillable = byCategory.reduce((s, r) => s + r.billable, 0);

  return (
    <div className="grid gap-6">
      <Card title={canSeeCost ? `Stock value by category · ${formatMoney(totalValue)} at cost · ${formatMoney(totalBillable)} at customer price` : `Stock by category · ${formatMoney(totalBillable)} at customer price`} padded={false}>
        {byCategory.length === 0 ? <EmptyState title="No stock matches these filters" /> : (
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
        {byLocation.length === 0 ? <EmptyState title="No stock matches these filters" /> : (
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
      {kind === "low-stock" && (
        <Card title={`Reorder list · ${items.length} item${items.length === 1 ? "" : "s"}`} padded={false}>
          {items.length === 0 ? <EmptyState title="No low-stock items match these filters" /> : (
            <ItemQuantityTable items={items} canSeeCost={canSeeCost} />
          )}
        </Card>
      )}
    </div>
  );
}

async function MovementReport({ filters, canSeeCost }: { filters: ReportFilters; canSeeCost: boolean }) {
  const usageType = usageMovementType(filters);
  const usageFilter = {
    q: filters.q,
    categoryId: filters.categoryId,
    locationId: filters.locationId,
    customerId: filters.customerId,
    from: filters.from,
    to: filters.to,
    type: usageType,
  };
  const [topUsed, byCustomer] = await Promise.all([reportUsageByItem(usageFilter), reportUsageByCustomer(usageFilter)]);
  const usageLabel = MOVEMENT_LABELS[usageType] ?? "Stock out";
  const period = filters.from || filters.to ? `${filters.from ?? "start"} to ${filters.to ?? "today"}` : "all dates";
  return (
    <div className="grid gap-6">
      <p className="text-sm text-slate-500">
        Usage shows {usageLabel.toLowerCase()} for {period}.
        {filters.movementType ? "" : " The CSV includes every movement type until you pick one."}
      </p>
      <Card title={`${usageLabel} by item · ${period}`} padded={false}>
        {topUsed.length === 0 ? <EmptyState title="No matching stock movements" /> : (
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
        {byCustomer.length === 0 ? <EmptyState title="No matching customer usage" /> : (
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
    </div>
  );
}

async function DeviceReport({ filters }: { filters: ReportFilters }) {
  const devices = await listDevices({
    q: filters.q,
    customerId: filters.customerId,
    status: filters.deviceStatus,
    type: filters.deviceType,
    warranty: filters.warranty,
  });
  return (
    <Card title={`Customer devices · ${devices.length}`} padded={false}>
      {devices.length === 0 ? <EmptyState title="No devices match these filters" /> : (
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
  );
}

async function MarginReport({
  filters,
  targetMarkup,
  markupLabel,
}: {
  filters: ReportFilters;
  targetMarkup: number;
  markupLabel: string;
}) {
  const items = await listItems({
    q: filters.q,
    category: filters.categoryId,
    location: filters.locationId,
    low: filters.low,
    margin: true,
  });
  return (
    <Card title={`Below ${markupLabel}% above cost · ${items.length} item${items.length === 1 ? "" : "s"}`} padded={false}>
      {items.length === 0 ? (
        <EmptyState title={`Every matching item with a unit cost is at least ${markupLabel}% above what you paid`} />
      ) : (
        <table className="data-table">
          <thead><tr><th>Item</th><th className="text-right">Unit cost</th><th className="text-right">Customer price</th><th className="text-right">Above cost</th><th className="text-right">{markupLabel}% price</th></tr></thead>
          <tbody>
            {items.map((item) => (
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
  );
}

function ItemQuantityTable({ items, canSeeCost }: { items: ItemRow[]; canSeeCost: boolean }) {
  return (
    <table className="data-table">
      <thead><tr><th>Item</th><th className="text-right">On hand</th><th className="text-right">Threshold</th><th className="text-right">Suggested order</th>{canSeeCost && <th className="text-right">Unit cost</th>}</tr></thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td><Link href={`/items/${item.id}`} className="font-medium hover:text-indigo-600">{item.name}</Link><div className="font-mono text-xs text-slate-500">{item.sku}</div></td>
            <td className="text-right tabular-nums">{item.quantity}</td>
            <td className="text-right tabular-nums">{item.reorder_threshold}</td>
            <td className="text-right tabular-nums">{Math.max(item.reorder_quantity, item.reorder_threshold - item.quantity + 1, 0)}</td>
            {canSeeCost && <td className="text-right tabular-nums">{formatMoney(item.unit_cost)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
