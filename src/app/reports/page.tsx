import { Download } from "lucide-react";
import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { formatMarkupPercent, markupPercent, minCustomerPrice } from "@/lib/margin";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { listItems } from "@/lib/queries";

export default async function ReportsPage() {
  const viewer = await pageViewer();
  const canSeeCost = can(viewer, "manage_items");
  const [byCategory, byLocation, topUsed, byCustomer] = await Promise.all([
    sql<{ name: string; items: number; units: number; value: number; billable: number; low: number }>(
      `select coalesce(c.name, 'Uncategorised') as name, count(i.id)::int as items, coalesce(sum(i.quantity), 0)::int as units,
              coalesce(sum(i.quantity * i.unit_cost), 0)::float8 as value,
              coalesce(sum(i.quantity * i.customer_price), 0)::float8 as billable,
              count(*) filter (where i.quantity <= i.reorder_threshold)::int as low
       from items i left join categories c on c.id = i.category_id
       where not i.archived group by c.name order by value desc`,
    ),
    sql<{ name: string; items: number; units: number; value: number; billable: number }>(
      `select coalesce(l.name, 'No location') as name, count(i.id)::int as items, coalesce(sum(i.quantity), 0)::int as units,
              coalesce(sum(i.quantity * i.unit_cost), 0)::float8 as value,
              coalesce(sum(i.quantity * i.customer_price), 0)::float8 as billable
       from items i left join locations l on l.id = i.location_id
       where not i.archived group by l.name order by value desc`,
    ),
    sql<{ id: number; name: string; sku: string; used: number; value: number; billable: number }>(
      `select i.id, i.name, i.sku, (-sum(m.quantity_change))::int as used,
              (-sum(m.quantity_change) * i.unit_cost)::float8 as value,
              (-sum(m.quantity_change) * i.customer_price)::float8 as billable
       from stock_movements m join items i on i.id = m.item_id
       where m.movement_type = 'out' and m.created_at > now() - interval '30 days'
       group by i.id order by used desc limit 8`,
    ),
    sql<{ id: number; name: string; units: number; value: number; billable: number }>(
      `select c.id, c.name, (-sum(m.quantity_change))::int as units,
              (-sum(m.quantity_change * i.unit_cost))::float8 as value,
              (-sum(m.quantity_change * i.customer_price))::float8 as billable
       from stock_movements m join items i on i.id = m.item_id join customers c on c.id = m.customer_id
       where m.movement_type = 'out' and m.created_at > now() - interval '30 days'
       group by c.id order by value desc limit 8`,
    ),
  ]);
  const totalValue = byCategory.reduce((s, r) => s + r.value, 0);
  const totalBillable = byCategory.reduce((s, r) => s + r.billable, 0);
  const targetMarkup = canSeeCost ? await getTargetMarkupPercent() : 20;
  const markupLabel = formatMarkupPercent(targetMarkup);
  const belowMargin = canSeeCost ? await listItems({ margin: true }) : [];
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);

  const exports = [
    { href: "/api/export/stock-levels", title: "Stock levels", body: canSeeCost ? "Every active item with quantity, thresholds, cost, customer price and value." : "Every active item with quantity, thresholds, customer price and value." },
    { href: "/api/export/low-stock", title: "Low stock / reorder list", body: "Items at or below their threshold, with a suggested order quantity." },
    { href: `/api/export/movements?from=${monthAgo}&to=${today}`, title: "Movements – last 30 days", body: "Every in, out and adjustment with who, why, customer and ticket." },
    { href: "/api/export/movements", title: "Movements – full history", body: "Up to the latest 5,000 movements." },
    { href: "/api/export/devices", title: "Customer devices", body: "Asset tag, hostname, customer, status, warranty and replacement links. Change columns on the Customer devices list." },
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        description={canSeeCost ? "Stock value at cost, value at customer price, usage, and CSV exports for spreadsheets or accounting." : "Value at customer price, usage, and CSV exports for spreadsheets or accounting."}
        actions={<Link href="/movements" className="btn-secondary">Stock movements</Link>}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
        </Card>

        <Card title="Stock by location" padded={false}>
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
        </Card>

        {canSeeCost && (
          <Card title={`Below ${markupLabel}% above cost · ${belowMargin.length} item${belowMargin.length === 1 ? "" : "s"}`} padded={false}>
            {belowMargin.length === 0 ? (
              <EmptyState title={`Every item with a unit cost is at least ${markupLabel}% above what you paid`} />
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

        <Card title="Most used · last 30 days" padded={false}>
          <table className="data-table">
            <thead><tr><th>Item</th><th className="text-right">Units out</th>{canSeeCost && <th className="text-right">Cost</th>}<th className="text-right">Customer price</th></tr></thead>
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
        </Card>

        <Card title="Stock issued by customer · last 30 days" padded={false}>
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
        </Card>
      </div>
    </>
  );
}
