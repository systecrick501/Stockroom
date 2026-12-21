import { notFound } from "next/navigation";
import { DeviceForm } from "@/components/device-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getDevice } from "@/lib/queries";

export default async function EditDevicePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  const device = Number.isInteger(id) ? await getDevice(id) : null;
  if (!device) notFound();
  const customers = await sql<{ id: number; name: string }>("select id, name from customers order by name");
  return (
    <>
      <PageHeader title={`Edit ${device.asset_tag}`} back={{ href: `/devices/${device.id}`, label: device.asset_tag }} />
      {can(viewer, "manage_assets") ? (
        <Card className="max-w-3xl">
          <DeviceForm device={device} customers={customers} />
        </Card>
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
