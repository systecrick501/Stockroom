import { AlertTriangle, Boxes, ClipboardCheck, DollarSign, Laptop, Wrench } from "lucide-react";
import Link from "next/link";
import { Badge, Card, EmptyState, PageHeader, Stat, StockBadge } from "@/components/ui";
import { MovementBadge } from "@/components/movement-badge";
import { can, pageViewer } from "@/lib/auth";
import { listLowCars } from "@/lib/car-stock";
import { listCheckoutSessions } from "@/lib/checkout";
import { formatMoney, relativeTime, signed, STATUS_LABELS } from "@/lib/format";
import { dashboardStats, listDevices, listMovements, lowStockItems, movementTrend } from "@/lib/queries";

export default async function DashboardPage() {
  const viewer = await pageViewer();
  const [stats, low, recent, trend, repairs, warranty, openCheckouts, lowCars] = await Promise.all([
    dashboardStats(),
    lowStockItems(),
    listMovements({ limit: 8 }),
    movementTrend(14),
    listDevices({ status: "in_repair" }),
    listDevices({ status: "out_for_warranty" }),
    listCheckoutSessions("open"),
    listLowCars(),
  ]);
  const peak = Math.max(1, ...trend.map((d) => Math.max(d.stock_in, d.stock_out)));

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${viewer.name.split(" ")[0]}. Here's what needs attention.`}
        actions={
          (can(viewer, "manage_items") || can(viewer, "checkout") || can(viewer, "manage_assets")) && (
            <>
              <Link href="/scan" className="btn-secondary">Scan</Link>
              {can(viewer, "manage_items") && (
                <Link href="/items/new" className="btn-secondary">Add item</Link>
              )}
              {can(viewer, "checkout") && (
                <Link href="/checkout/new" className="btn-primary">Start checkout</Link>
              )}
            </>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Items tracked" value={stats.item_count} hint={`${stats.unit_count} units on hand`} icon={<Boxes className="h-4 w-4" />} href="/items" />
        {can(viewer, "manage_items") ? (
          <Stat label="Stock value" value={formatMoney(stats.stock_value)} hint={`At unit cost · ${formatMoney(stats.billable_value)} at customer price`} icon={<DollarSign className="h-4 w-4" />} href="/reports" />
        ) : (
          <Stat label="Customer price value" value={formatMoney(stats.billable_value)} hint="At customer price" icon={<DollarSign className="h-4 w-4" />} href="/reports" />
        )}
        <Stat
          label="Low stock"
          value={stats.low_count}
          hint={stats.out_count > 0 ? `${stats.out_count} out of stock` : "All above zero"}
          tone={stats.out_count > 0 ? "red" : stats.low_count > 0 ? "amber" : "slate"}
          icon={<AlertTriangle className="h-4 w-4" />}
          href="/items?low=1"
        />
        <Stat
          label="Customer devices"
          value={stats.device_count}
          hint={`${stats.repair_count} in repair · ${stats.warranty_count} out for warranty · ${stats.customer_count} customers`}
          icon={<Laptop className="h-4 w-4" />}
          href="/devices"
        />
      </div>

      {openCheckouts.length > 0 && (
        <Card
          className="mt-6"
          padded={false}
          title={
            <span className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-amber-500" />
              Open checkouts ({openCheckouts.length})
            </span>
          }
          actions={<Link href="/checkout" className="text-xs font-medium text-indigo-600 hover:underline">View all</Link>}
        >
          <ul className="divide-y divide-slate-100">
            {openCheckouts.slice(0, 5).map((session) => (
              <li key={session.id}>
                <Link
                  href={`/checkout/${session.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900">Checkout #{session.id}</span>
                      <Badge tone="amber">Open</Badge>
                      <span className="text-xs text-slate-500">
                        {session.kind === "other"
                          ? session.reason
                          : [session.customer_name, session.reference && `Ticket ${session.reference}`]
                              .filter(Boolean)
                              .join(" · ") || "Onsite job"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {session.checked_out_by_name} · {relativeTime(session.checked_out_at)} · {session.quantity_out} units out
                    </div>
                  </div>
                  <span className="text-xs font-medium text-indigo-600">Check in →</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          padded={false}
          title={<span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /> Low-stock alerts</span>}
          actions={<Link href="/reports" className="text-xs font-medium text-indigo-600 hover:underline">Export reorder list</Link>}
        >
          {low.length === 0 ? (
            <EmptyState title="Everything is above its reorder threshold" />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Location</th>
                    <th className="text-right">On hand</th>
                    <th className="text-right">Reorder at</th>
                    <th className="text-right">Suggested order</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {low.slice(0, 10).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <Link href={`/items/${item.id}`} className="font-medium text-slate-900 hover:text-indigo-600">{item.name}</Link>
                        <div className="font-mono text-xs text-slate-500">{item.sku}</div>
                      </td>
                      <td className="text-slate-600">{item.location ?? "—"}</td>
                      <td className="text-right font-semibold tabular-nums">{item.quantity}</td>
                      <td className="text-right tabular-nums text-slate-600">{item.reorder_threshold}</td>
                      <td className="text-right tabular-nums text-slate-600">
                        {Math.max(item.reorder_quantity, item.reorder_threshold - item.quantity + 1)}
                      </td>
                      <td className="text-right"><StockBadge quantity={item.quantity} threshold={item.reorder_threshold} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {low.length > 10 && (
                <div className="border-t border-slate-100 px-5 py-3 text-sm">
                  <Link href="/items?low=1" className="text-indigo-600 hover:underline">View all {low.length} low-stock items</Link>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card
          padded={false}
          title="Cars low on stock"
          actions={<Link href="/cars" className="text-xs font-medium text-indigo-600 hover:underline">View cars</Link>}
        >
          {lowCars.length === 0 ? (
            <EmptyState title="Every car is above its threshold" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {lowCars.map((car) => (
                <li key={car.id}>
                  <Link href={`/cars/${car.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                    <div>
                      <div className="font-medium text-slate-900">{car.name}</div>
                      <div className="text-xs text-slate-500">
                        {car.low_count} item{car.low_count === 1 ? "" : "s"} at or below {car.low_stock_threshold}
                      </div>
                    </div>
                    <Badge tone="amber">Low stock</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Stock flow · last 14 days" className="lg:col-span-2">
          <div className="flex h-40 items-end gap-1.5">
            {trend.map((d) => (
              <div key={d.day} className="group relative flex flex-1 flex-col justify-end gap-0.5" title={`${d.day}: +${d.stock_in} / −${d.stock_out}`}>
                <div className="rounded-sm bg-emerald-400" style={{ height: `${(d.stock_in / peak) * 70}px` }} />
                <div className="rounded-sm bg-indigo-400" style={{ height: `${(d.stock_out / peak) * 70}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-emerald-400" /> In</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-indigo-400" /> Out</span>
            <span className="ml-auto">{stats.moves_7d} movements this week</span>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          padded={false}
          title="Recent stock movements"
          actions={<Link href="/movements" className="text-xs font-medium text-indigo-600 hover:underline">View all</Link>}
        >
          <ul className="divide-y divide-slate-100">
            {recent.map((m) => (
              <li key={m.id} className="flex items-center gap-4 px-5 py-3">
                <MovementBadge type={m.movement_type} />
                <div className="min-w-0 flex-1">
                  <Link href={`/items/${m.item_id}`} className="truncate text-sm font-medium hover:text-indigo-600">{m.item_name}</Link>
                  <div className="truncate text-xs text-slate-500">
                    {m.reason || "No reason given"}
                    {m.customer_name && ` · ${m.customer_name}`} · {m.user_name}
                  </div>
                </div>
                <div className={`text-sm font-semibold tabular-nums ${m.quantity_change > 0 ? "text-emerald-600" : "text-slate-700"}`}>
                  {signed(m.quantity_change)}
                </div>
                <div className="w-16 text-right text-xs text-slate-400">{relativeTime(m.created_at)}</div>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          padded={false}
          title={<span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-slate-400" /> Repair and warranty</span>}
          actions={
            <span className="flex gap-3">
              <Link href="/devices?status=in_repair" className="text-xs font-medium text-indigo-600 hover:underline">In repair</Link>
              <Link href="/devices?status=out_for_warranty" className="text-xs font-medium text-indigo-600 hover:underline">Out for warranty</Link>
            </span>
          }
        >
          {repairs.length === 0 && warranty.length === 0 ? (
            <EmptyState title="No customer devices in repair or out for warranty" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {[...repairs, ...warranty].map((d) => (
                <li key={d.id} className="px-5 py-3">
                  <Link href={`/devices/${d.id}`} className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-medium">{d.asset_tag}</span>
                    <Badge tone="amber">{STATUS_LABELS[d.status]}</Badge>
                  </Link>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {d.hostname || "No hostname"} · {d.customer_name ?? "Unassigned"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
