import { Search } from "lucide-react";
import Link from "next/link";
import { ColumnPicker } from "@/components/column-picker";
import { Badge, Card, EmptyState, PageHeader, StockBadge } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import {
  availableColumns,
  columnsQuery,
  DEFAULT_ITEM_COLUMNS,
  ITEM_COLUMNS,
  parseColumns,
} from "@/lib/list-columns";
import { belowTargetMargin, formatMarkupPercent, markupPercent } from "@/lib/margin";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { listItems, listOptions, listShelfLocations, type ItemRow } from "@/lib/queries";

type Search = Promise<Record<string, string | undefined>>;

function itemCell(item: ItemRow, key: string, canSeeCost: boolean, targetMarkup: number) {
  switch (key) {
    case "item":
      return (
        <>
          <Link href={`/items/${item.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{item.name}</Link>
          <div className="font-mono text-xs text-slate-500">{item.sku}</div>
        </>
      );
    case "sku":
      return <span className="font-mono text-slate-600">{item.sku}</span>;
    case "category":
      return <span className="text-slate-600">{item.category ?? "—"}</span>;
    case "location":
      return <span className="text-slate-600">{item.location ?? "—"}</span>;
    case "quantity":
      return <span className="font-semibold tabular-nums">{item.quantity}</span>;
    case "reorder_threshold":
      return <span className="tabular-nums text-slate-500">{item.reorder_threshold}</span>;
    case "reorder_quantity":
      return <span className="tabular-nums text-slate-500">{item.reorder_quantity}</span>;
    case "unit_cost":
      return <span className="tabular-nums text-slate-600">{formatMoney(item.unit_cost)}</span>;
    case "customer_price":
      return (
        <>
          {formatMoney(item.customer_price)}
          {canSeeCost && belowTargetMargin(item.unit_cost, item.customer_price, targetMarkup) && (
            <div className="mt-1 flex justify-end"><Badge tone="amber">Below {formatMarkupPercent(targetMarkup)}%</Badge></div>
          )}
        </>
      );
    case "stock_value":
      return <span className="tabular-nums text-slate-600">{formatMoney(item.quantity * item.unit_cost)}</span>;
    case "billable_value":
      return <span className="tabular-nums text-slate-600">{formatMoney(item.quantity * item.customer_price)}</span>;
    case "markup":
      return <span className="tabular-nums text-slate-600">{markupPercent(item.unit_cost, item.customer_price) ?? "—"}{markupPercent(item.unit_cost, item.customer_price) != null ? "%" : ""}</span>;
    case "barcode":
      return <span className="font-mono text-slate-600">{item.barcode ?? "—"}</span>;
    case "supplier":
      return <span className="text-slate-600">{item.supplier || "—"}</span>;
    case "status":
      return <StockBadge quantity={item.quantity} threshold={item.reorder_threshold} />;
    default:
      return null;
  }
}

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
  const columns = parseColumns(sp.cols, ITEM_COLUMNS, DEFAULT_ITEM_COLUMNS, canSeeCost);
  const pickerColumns = availableColumns(ITEM_COLUMNS, canSeeCost);
  const [items, categories, locations, targetMarkup] = await Promise.all([
    listItems({ ...filter, margin: canSeeCost && filter.margin }),
    listOptions("categories"),
    listShelfLocations(),
    canSeeCost ? getTargetMarkupPercent() : Promise.resolve(20),
  ]);
  const markupLabel = formatMarkupPercent(targetMarkup);
  const total = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
  const billable = items.reduce((s, i) => s + i.quantity * i.customer_price, 0);
  const exportParams = new URLSearchParams();
  if (filter.q) exportParams.set("q", filter.q);
  if (filter.category) exportParams.set("category", String(filter.category));
  if (filter.location) exportParams.set("location", String(filter.location));
  if (filter.low) exportParams.set("low", "1");
  if (canSeeCost && filter.margin) exportParams.set("margin", "1");
  if (filter.archived) exportParams.set("archived", "1");
  exportParams.set("cols", columnsQuery(columns));
  const numeric = new Set(["quantity", "reorder_threshold", "reorder_quantity", "unit_cost", "customer_price", "stock_value", "billable_value", "markup"]);

  return (
    <>
      <PageHeader
        title="Items"
        description={`${items.length} item${items.length === 1 ? "" : "s"}${canSeeCost ? ` · ${formatMoney(total)} on hand at cost` : ""} · ${formatMoney(billable)} at customer price`}
        actions={
          <>
            <Link href="/movements" className="btn-secondary">Stock movements</Link>
            <Link href={`/labels?items=${items.map((i) => i.id).join(",")}`} className="btn-secondary">Print labels</Link>
            <a href={`/api/export/stock-levels?${exportParams}`} className="btn-secondary">Export CSV</a>
            <ColumnPicker columns={pickerColumns} selected={columns} defaults={parseColumns(undefined, ITEM_COLUMNS, DEFAULT_ITEM_COLUMNS, canSeeCost)} />
            {can(viewer, "manage_items") && <Link href="/items/new" className="btn-primary">Add item</Link>}
          </>
        }
      />
      <p className="mb-4 text-sm text-slate-500">
        <Link href="/labels" className="font-medium text-indigo-600 hover:underline">Choose labels</Link>
        {" "}to print a custom set of item or device tags.
      </p>

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_auto_auto]">
        {sp.cols && <input type="hidden" name="cols" value={columnsQuery(columns)} />}
        {filter.archived && <input type="hidden" name="archived" value="1" />}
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
              Below {markupLabel}% only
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
                  {columns.map((key) => (
                    <th key={key} className={numeric.has(key) ? "text-right" : undefined}>
                      {ITEM_COLUMNS.find((column) => column.key === key)?.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    {columns.map((key) => (
                      <td key={key} className={numeric.has(key) ? "text-right" : undefined}>{itemCell(item, key, canSeeCost, targetMarkup)}</td>
                    ))}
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
