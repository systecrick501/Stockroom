import { ItemForm } from "@/components/item-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listOptions } from "@/lib/queries";
import { PERMISSION_MESSAGES } from "@/lib/roles";

export default async function NewItemPage({ searchParams }: { searchParams: Promise<{ barcode?: string }> }) {
  const viewer = await pageViewer();
  const { barcode } = await searchParams;
  const [categories, locations] = await Promise.all([listOptions("categories"), listOptions("locations")]);
  return (
    <>
      <PageHeader title="Add item" back={{ href: "/items", label: "Items" }} />
      {can(viewer, "manage_items") ? (
        <Card className="max-w-3xl">
          <ItemForm categories={categories} locations={locations} initialBarcode={barcode?.slice(0, 128)} />
        </Card>
      ) : (
        <ReadOnlyNotice message={PERMISSION_MESSAGES.manage_items} />
      )}
    </>
  );
}
