import { notFound } from "next/navigation";
import { ItemForm } from "@/components/item-form";
import { Card, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { getItem, listOptions } from "@/lib/queries";
import { PERMISSION_MESSAGES } from "@/lib/roles";

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  const item = Number.isInteger(id) ? await getItem(id) : null;
  if (!item) notFound();
  const [categories, locations, markupPercent] = await Promise.all([listOptions("categories"), listOptions("locations"), getTargetMarkupPercent()]);
  return (
    <>
      <PageHeader title={`Edit ${item.name}`} back={{ href: `/items/${item.id}`, label: item.name }} />
      {can(viewer, "manage_items") ? (
        <Card className="max-w-3xl">
          <p className="mb-4 text-sm text-slate-500">Quantity changes go through stock movements so every change is logged.</p>
          <ItemForm item={item} categories={categories} locations={locations} markupPercent={markupPercent} />
        </Card>
      ) : (
        <ReadOnlyNotice message={PERMISSION_MESSAGES.manage_items} />
      )}
    </>
  );
}
