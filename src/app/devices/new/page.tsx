import { DeviceForm } from "@/components/device-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getDevice, nextAssetTag } from "@/lib/queries";

export default async function NewDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; tag?: string; replaces?: string }>;
}) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const replacesId = Number(sp.replaces);
  const replacing = Number.isInteger(replacesId) && replacesId > 0 ? await getDevice(replacesId) : null;
  const [customers, suggested] = await Promise.all([
    sql<{ id: number; name: string }>("select id, name from customers order by name"),
    nextAssetTag(),
  ]);
  return (
    <>
      <PageHeader
        title={replacing ? `Add replacement for ${replacing.asset_tag}` : "Add customer device"}
        back={{ href: replacing ? `/devices/${replacing.id}` : "/devices", label: replacing ? replacing.asset_tag : "Customer devices" }}
        description={replacing ? "The new device stays in Stockroom. Saving it records the replacement on both devices and does not write to Halo or NinjaOne." : undefined}
      />
      {hasRole(viewer, "staff") ? (
        <Card className="max-w-3xl">
          <DeviceForm
            customers={customers}
            suggestedTag={sp.tag?.slice(0, 64) || suggested}
            defaultCustomerId={replacing?.customer_id ?? (Number(sp.customer) || undefined)}
            replaces={replacing ?? undefined}
          />
        </Card>
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
