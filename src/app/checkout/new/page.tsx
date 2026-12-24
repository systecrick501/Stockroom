import { CheckoutForm } from "@/components/checkout-form";
import { PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { assetTagOrderSql } from "@/lib/asset-tag-order";
import { listCars } from "@/lib/car-stock";
import { sql } from "@/lib/db";

export default async function NewCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; customer?: string; loaner?: string }>;
}) {
  const viewer = await pageViewer();
  const canEdit = can(viewer, "checkout");
  const sp = await searchParams;
  const initialKind = sp.mode === "loan" ? "loan" : "onsite";
  const initialCustomerId = sp.customer && /^\d+$/.test(sp.customer) ? sp.customer : "";
  const initialLoanerId = sp.loaner && /^\d+$/.test(sp.loaner) ? sp.loaner : "";

  const [customers, devices, loanerDevices, items, cars] = canEdit
    ? await Promise.all([
        sql<{ id: number; name: string }>("select id, name from customers order by name"),
        sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          `select id, asset_tag, trim(hostname) as label, customer_id from devices where status <> 'retired' order by ${assetTagOrderSql("asset_tag")}`,
        ),
        sql<{ id: number; asset_tag: string; label: string }>(
          `select id, asset_tag, trim(hostname) as label from devices where status = 'in_stock' order by ${assetTagOrderSql("asset_tag")}`,
        ),
        sql<{
          id: number; sku: string; name: string; barcode: string | null; quantity: number; warehouse_quantity: number;
          car_quantities: Record<string, number>;
        }>(
          `select i.id, i.sku, i.name, i.barcode, i.quantity,
                  (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity,
                  coalesce((
                    select jsonb_object_agg(cs.location_id::text, cs.quantity)
                    from car_stock cs where cs.item_id = i.id and cs.quantity > 0
                  ), '{}'::jsonb) as car_quantities
           from items i where not i.archived and i.quantity > 0 order by i.name`,
        ),
        listCars(),
      ])
    : [[], [], [], [], []];

  return (
    <>
      <PageHeader
        back={{ href: "/checkout", label: "Checkouts" }}
        title={initialKind === "loan" ? "Start customer loan" : "Start checkout"}
        description="Choose the job or customer loan. Stock can come from the warehouse or a car. An onsite checkout can be a device alone, stock items, or both."
      />
      {canEdit ? (
        <CheckoutForm
          customers={customers}
          devices={devices}
          loanerDevices={loanerDevices}
          items={items}
          cars={cars}
          initialKind={initialKind}
          initialCustomerId={initialCustomerId}
          initialLoanerId={initialLoanerId}
        />
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
