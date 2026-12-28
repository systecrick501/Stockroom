import { BulkTransferForm } from "@/components/bulk-transfer-form";
import { PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { getCarLowRestockSuggestion, listCars } from "@/lib/car-stock";
import { sql } from "@/lib/db";

export default async function RestockCarPage({
  searchParams,
}: {
  searchParams: Promise<{ car?: string; suggest?: string }>;
}) {
  const viewer = await pageViewer();
  const canTransfer = can(viewer, "checkout");
  const sp = await searchParams;
  const defaultCarId = sp.car && /^\d+$/.test(sp.car) ? Number(sp.car) : undefined;
  const [cars, items] = canTransfer
    ? await Promise.all([
        listCars(),
        sql<{
          id: number;
          sku: string;
          name: string;
          barcode: string | null;
          warehouse_quantity: number;
          car_quantities: Record<string, number>;
        }>(
          `select i.id, i.sku, i.name, i.barcode,
                  (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity,
                  coalesce((
                    select jsonb_object_agg(cs.location_id::text, cs.quantity)
                    from car_stock cs where cs.item_id = i.id and cs.quantity > 0
                  ), '{}'::jsonb) as car_quantities
           from items i where not i.archived order by i.name`,
        ),
      ])
    : [[], []];
  const suggestion = canTransfer && defaultCarId && sp.suggest === "1"
    ? await getCarLowRestockSuggestion(defaultCarId)
    : null;
  const initialLines = suggestion?.lines.map((line) => ({
    item_id: line.item_id,
    sku: line.sku,
    name: line.name,
    barcode: line.barcode,
    quantity: line.suggested_quantity,
  })) ?? [];

  return (
    <>
      <PageHeader
        back={{ href: "/cars", label: "Cars" }}
        title="Restock car"
        description="Pick one car, add items and quantities from the warehouse, print the list, scan each item barcode, then save once. Each line is a transfer. Total on-hand stays the same, and nothing is recorded as used."
      />
      {canTransfer ? (
        <BulkTransferForm
          mode="restock"
          items={items}
          cars={cars}
          defaultCarId={defaultCarId}
          initialLines={initialLines}
        />
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
