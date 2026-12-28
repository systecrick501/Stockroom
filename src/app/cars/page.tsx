import Link from "next/link";
import { TransferForm } from "@/components/transfer-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listCars } from "@/lib/car-stock";
import { sql } from "@/lib/db";

export default async function CarsPage() {
  const viewer = await pageViewer();
  const cars = await listCars();
  const canTransfer = can(viewer, "checkout");
  const items = canTransfer
    ? await sql<{ id: number; sku: string; name: string; warehouse_quantity: number }>(
        `select i.id, i.sku, i.name,
                (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity
         from items i where not i.archived order by i.name`,
      )
    : [];

  return (
    <>
      <PageHeader
        title="Cars"
        description="Each car is one stock location. Restock several items, or transfer one item from the warehouse onto a car or back. A transfer does not change total on-hand."
        actions={
          canTransfer && (
            <>
              <Link href="/cars/restock" className="btn-secondary">Restock car</Link>
              <Link href="/cars/consolidate" className="btn-secondary">Consolidate stock</Link>
            </>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {cars.length === 0 ? (
            <EmptyState title="No cars yet">
              Inventory managers can add a car location in Settings.
            </EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {cars.map((car) => (
                <Link key={car.id} href={`/cars/${car.id}`} className="card block p-5 hover:border-indigo-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-lg font-semibold text-slate-900">{car.name}</div>
                    {car.low_count > 0 && <Badge tone="amber">Low stock</Badge>}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">{car.description || "Car stock location"}</div>
                  <div className="mt-4 flex gap-6 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Items</div>
                      <div className="text-xl font-semibold tabular-nums">{car.items}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Units</div>
                      <div className="text-xl font-semibold tabular-nums">{car.units}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Alert at or below</div>
                      <div className="text-xl font-semibold tabular-nums">{car.low_stock_threshold}</div>
                    </div>
                  </div>
                  {car.low_count > 0 && (
                    <p className="mt-3 text-xs text-amber-700">
                      {car.low_count} item{car.low_count === 1 ? "" : "s"} on this car {car.low_count === 1 ? "is" : "are"} at or below the car threshold.
                    </p>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>
        {canTransfer && (
          <div className="min-w-0">
            <Card title="Transfer stock">
              <TransferForm items={items} cars={cars} />
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
