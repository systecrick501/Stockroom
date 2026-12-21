import { CheckoutForm } from "@/components/checkout-form";
import { PageHeader, ReadOnlyNotice } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function NewCheckoutPage() {
  const viewer = await pageViewer();
  const canEdit = hasRole(viewer, "staff");
  const [customers, devices] = canEdit
    ? await Promise.all([
        sql<{ id: number; name: string }>("select id, name from customers order by name"),
        sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          "select id, asset_tag, trim(make || ' ' || model) as label, customer_id from devices where status <> 'retired' order by asset_tag",
        ),
      ])
    : [[], []];

  return (
    <>
      <PageHeader
        back={{ href: "/checkout", label: "Checkouts" }}
        title="Start checkout"
        description="Choose the job, scan every item leaving the stockroom, then process the whole batch at once."
      />
      {canEdit ? <CheckoutForm customers={customers} devices={devices} /> : <ReadOnlyNotice />}
    </>
  );
}
