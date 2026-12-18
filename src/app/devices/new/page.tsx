import { DeviceForm } from "@/components/device-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { nextAssetTag } from "@/lib/queries";

export default async function NewDevicePage({ searchParams }: { searchParams: Promise<{ customer?: string; tag?: string }> }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const [customers, suggested] = await Promise.all([
    sql<{ id: number; name: string }>("select id, name from customers order by name"),
    nextAssetTag(),
  ]);
  return (
    <>
      <PageHeader title="Add customer device" back={{ href: "/devices", label: "Customer devices" }} />
      {hasRole(viewer, "staff") ? (
        <Card className="max-w-3xl">
          <DeviceForm customers={customers} suggestedTag={sp.tag?.slice(0, 64) || suggested} defaultCustomerId={Number(sp.customer) || undefined} />
        </Card>
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
