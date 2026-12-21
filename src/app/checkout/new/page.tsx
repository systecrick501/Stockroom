import { CheckoutForm } from "@/components/checkout-form";
import { PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function NewCheckoutPage() {
  const viewer = await pageViewer();
  const canEdit = can(viewer, "checkout");
  const [customers, devices, items] = canEdit
    ? await Promise.all([
        sql<{ id: number; name: string }>("select id, name from customers order by name"),
        sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          "select id, asset_tag, trim(make || ' ' || model) as label, customer_id from devices where status <> 'retired' order by asset_tag",
        ),
        sql<{ id: number; sku: string; name: string; barcode: string | null; quantity: number }>(
          "select id, sku, name, barcode, quantity from items where not archived and quantity > 0 order by name",
        ),
      ])
    : [[], [], []];

  return (
    <>
      <PageHeader
        back={{ href: "/checkout", label: "Checkouts" }}
        title="Start checkout"
        description="Choose the job, pick or scan every item leaving stock, then process the whole batch at once."
      />
      {canEdit ? <CheckoutForm customers={customers} devices={devices} items={items} /> : <ReadOnlyNotice />}
    </>
  );
}
