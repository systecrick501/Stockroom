import { Search } from "lucide-react";
import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, StockBadge } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { belowTargetMargin } from "@/lib/margin";
import { listItems, listOptions } from "@/lib/queries";

type Search = Promise<Record<string, string | undefined>>;

export default async function ItemsPage({ searchParams }: { searchParams: Search }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const filter = {
    q: sp.q?.trim() || undefined,
    category: Number(sp.category) || undefined,
    location: Number(sp.location) || undefined,
    low: sp.low === "1",
    margin: sp.margin === "1",
    archived: sp.archived === "1",
  };
  const canSeeCost = can(viewer, "manage_items");
  const [items, categories, locations] = await Promise.all([
    listItems({ ...filter, margin: canSeeCost && filter.margin }),
    listOptions("categories"),
    listOptions("locations"),
  ]);
  const total = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
  const billable = items.reduce((s, i) => s + i.quantity * i.customer_price, 0);

  return (
    <>
      <PageHeader
        title="Items"
        description={`${items.length} item${items.length === 1 ? "" : "s"}${canSeeCost ? ` · ${formatMoney(total)} on hand at cost` : ""} · ${formatMoney(billable)} at customer price`}
        actions={
          <>
            <Link href={`/labels?items=${items.map((i) => i.id).join(",")}`} className="btn-secondary">Print labels</Link>
            {can(viewer, "manage_items") && <Link href="/items/new" className="btn-primary">Add item</Link>}
          </>
        }
      />

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_auto_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input name="q" defaultValue={filter.q} placeholder="Search name, SKU, barcode, supplier…" className="input pl-9" />
        </div>
        <select name="category" defaultValue={filter.category ?? ""} className="input">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select name="location" defaultValue={filter.location ?? ""} className="input">
          <option value="">All locations</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <div className="flex flex-col justify-center gap-2 text-sm text-slate-600">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="low" value="1" defaultChecked={filter.low} className="h-4 w-4 rounded accent-indigo-600" />
            Low stock only
          </label>
          {canSeeCost && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="margin" value="1" defaultChecked={filter.margin} className="h-4 w-4 rounded accent-indigo-600" />
              Below 20% only
            </label>
          )}
        </div>
        <div className="flex gap-2">
          <button className="btn-primary">Filter</button>
          <Link href="/items" className="btn-ghost">Reset</Link>
        </div>
      </form>

      <Card padded={false}>
        {items.length === 0 ? (
          <EmptyState title="No items match">Try a different search, or add a new item.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Location</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Reorder at</th>
                  {canSeeCost && <th className="text-right">Unit cost</th>}
                  <th className="text-right">Customer price</th>
                  {canSeeCost && <th className="text-right">Value at cost</th>}
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/items/${item.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{item.name}</Link>
                      <div className="font-mono text-xs text-slate-500">{item.sku}</div>
                    </td>
                    <td className="text-slate-600">{item.category ?? "—"}</td>
                    <td className="text-slate-600">{item.location ?? "—"}</td>
                    <td className="text-right font-semibold tabular-nums">{item.quantity}</td>
                    <td className="text-right tabular-nums text-slate-500">{item.reorder_threshold}</td>
                    {canSeeCost && <td className="text-right tabular-nums text-slate-600">{formatMoney(item.unit_cost)}</td>}
                    <td className="text-right tabular-nums text-slate-600">
                      {formatMoney(item.customer_price)}
                      {canSeeCost && belowTargetMargin(item.unit_cost, item.customer_price) && (
                        <div className="mt-1 flex justify-end"><Badge tone="amber">Below 20%</Badge></div>
                      )}
                    </td>
                    {canSeeCost && <td className="text-right tabular-nums text-slate-600">{formatMoney(item.quantity * item.unit_cost)}</td>}
                    <td><StockBadge quantity={item.quantity} threshold={item.reorder_threshold} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="mt-3 text-right text-xs">
        <Link href={filter.archived ? "/items" : "/items?archived=1"} className="text-slate-500 hover:text-indigo-600">
          {filter.archived ? "Back to active items" : "Show archived items"}
        </Link>
      </div>
    </>
  );
}
