import { Scanner } from "@/components/scanner";
import { PageHeader } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function ScanPage() {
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
        title="Scan"
        description="Scan an item barcode, label QR code or customer asset tag to look it up and record stock in or out."
      />
      <Scanner canEdit={canEdit} customers={customers} devices={devices} />
    </>
  );
}
