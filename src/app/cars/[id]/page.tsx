import Link from "next/link";
import { notFound } from "next/navigation";
import { CarCountForm } from "@/components/car-count-form";
import { CarThresholdForm } from "@/components/car-threshold-form";
import { TransferForm } from "@/components/transfer-form";
import { Badge, Card, EmptyState, PageHeader, StockBadge } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { getCar, listCarLowStock, listCarStock, listCars } from "@/lib/car-stock";
import { sql } from "@/lib/db";

export default async function CarPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const car = await getCar(id);
  if (!car) notFound();
  const [stock, lowStock] = await Promise.all([listCarStock(id), listCarLowStock(id)]);
  const canTransfer = can(viewer, "checkout");
  const canCount = can(viewer, "manage_items");
  const canSetThreshold = can(viewer, "manage_taxonomy");
  const [cars, items] = await Promise.all([
    listCars(),
    canTransfer
      ? sql<{ id: number; sku: string; name: string; warehouse_quantity: number; car_quantity: number }>(
          `select i.id, i.sku, i.name,
                  (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity,
                  coalesce((select cs.quantity from car_stock cs where cs.item_id = i.id and cs.location_id = $1), 0)::int as car_quantity
           from items i where not i.archived order by i.name`,
          [id],
        )
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/cars", label: "Cars" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {car.name}
            {car.low_count > 0 && <Badge tone="amber">Low stock</Badge>}
          </span>
        }
        description={car.description || "Stock on this car. Transfers move units between the warehouse and this car."}
        actions={
          canTransfer && (
            <>
              <Link href={`/cars/restock?car=${car.id}`} className="btn-secondary">Restock car</Link>
              <Link href={`/cars/consolidate?car=${car.id}`} className="btn-secondary">Consolidate stock</Link>
            </>
          )
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <div className="text-xs text-slate-500">Items on this car</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{car.items}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">Units on this car</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{car.units}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">Low-stock alert at or below</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{car.low_stock_threshold}</div>
          <p className="mt-1 text-xs text-slate-500">This car is flagged when an item on it is at or below this number, even if warehouse stock is fine.</p>
          {canSetThreshold && (
            <div className="mt-3">
              <CarThresholdForm carId={car.id} threshold={car.low_stock_threshold} />
            </div>
          )}
        </div>
      </div>
      {lowStock.length > 0 && (
        <Card className="mb-6" title="Low stock on this car" padded={false}>
          <ul className="divide-y divide-slate-100">
            {lowStock.map((row) => (
              <li key={row.item_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <div className="font-medium">{row.name}</div>
                  <div className="font-mono text-xs text-slate-500">{row.sku} · {row.quantity} on car · {row.warehouse_quantity} in warehouse</div>
                </div>
                <div className="flex items-center gap-3">
                  <StockBadge quantity={row.quantity} threshold={car.low_stock_threshold} />
                  {canTransfer && (
                    <Link href={`/cars/restock?car=${car.id}&suggest=1`} className="text-xs font-medium text-indigo-600 hover:underline">Restock</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Card title="Stock on this car" padded={false}>
            {stock.length === 0 ? (
              <EmptyState title="This car has no stock yet">Transfer units from the warehouse to stock it.</EmptyState>
            ) : (
              <>
                <ul className="divide-y divide-slate-100 md:hidden">
                  {stock.map((row) => (
                    <li key={row.item_id} className="space-y-3 px-4 py-4">
                      <div>
                        <Link href={`/items/${row.item_id}`} className="font-medium hover:text-indigo-600">{row.name}</Link>
                        <div className="font-mono text-xs text-slate-500">{row.sku}</div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <div className="text-xs text-slate-500">On car</div>
                          <div className="font-semibold tabular-nums">{row.quantity}</div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Warehouse</div>
                          <div className="tabular-nums">{row.warehouse_quantity}</div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Total</div>
                          <div className="tabular-nums">{row.total_quantity}</div>
                        </div>
                      </div>
                      {canCount && (
                        <CarCountForm
                          carId={car.id}
                          itemId={row.item_id}
                          itemName={row.name}
                          recorded={row.quantity}
                          idPrefix="count-mobile"
                        />
                      )}
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>On car</th>
                        <th>Warehouse</th>
                        <th>Total</th>
                        {canCount && <th>Count</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {stock.map((row) => (
                        <tr key={row.item_id}>
                          <td>
                            <Link href={`/items/${row.item_id}`} className="font-medium hover:text-indigo-600">{row.name}</Link>
                            <div className="font-mono text-xs text-slate-500">{row.sku}</div>
                          </td>
                          <td className="tabular-nums font-semibold">{row.quantity}</td>
                          <td className="tabular-nums">{row.warehouse_quantity}</td>
                          <td className="tabular-nums">{row.total_quantity}</td>
                          {canCount && (
                            <td>
                              <CarCountForm carId={car.id} itemId={row.item_id} itemName={row.name} recorded={row.quantity} />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </div>
        {canTransfer && (
          <div className="min-w-0">
            <Card title="Transfer stock">
              <TransferForm items={items} cars={cars} defaultCarId={car.id} />
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
