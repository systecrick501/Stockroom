import { ItemForm } from "@/components/item-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { listOptions } from "@/lib/queries";

export default async function NewItemPage({ searchParams }: { searchParams: Promise<{ barcode?: string }> }) {
  const viewer = await pageViewer();
  const { barcode } = await searchParams;
  const [categories, locations] = await Promise.all([listOptions("categories"), listOptions("locations")]);
  return (
    <>
      <PageHeader title="Add item" back={{ href: "/items", label: "Items" }} />
      {hasRole(viewer, "staff") ? (
        <Card className="max-w-3xl">
          <ItemForm categories={categories} locations={locations} initialBarcode={barcode?.slice(0, 128)} />
        </Card>
      ) : (
        <ReadOnlyNotice />
      )}
    </>
  );
}
