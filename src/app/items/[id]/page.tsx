import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveButton } from "@/components/archive-button";
import { DeleteItemButton } from "@/components/delete-item-button";
import { MovementForm } from "@/components/movement-form";
import { MovementTable } from "@/components/movement-table";
import { TransferForm } from "@/components/transfer-form";
import { Badge, Card, Field, PageHeader, StockBadge } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { belowTargetMargin, formatMarkupPercent, markupPercent, minCustomerPrice } from "@/lib/margin";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { assetTagOrderSql } from "@/lib/asset-tag-order";
import { getItemStockSplit, listCars } from "@/lib/car-stock";
import { getItem, listMovements } from "@/lib/queries";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const item = await getItem(id);
  if (!item) notFound();
  const canEdit = can(viewer, "manage_items");
  const canSeeCost = canEdit;
  const [movements, customers, devices, targetMarkup, split, cars] = await Promise.all([
    listMovements({ itemId: id, limit: 200 }),
    canEdit ? sql<{ id: number; name: string }>("select id, name from customers order by name") : [],
    canEdit
      ? sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          `select id, asset_tag, trim(hostname) as label, customer_id from devices
           where status <> 'retired' order by ${assetTagOrderSql("asset_tag")}`,
        )
      : [],
    canSeeCost ? getTargetMarkupPercent() : Promise.resolve(20),
    getItemStockSplit(id),
    listCars(),
  ]);
  const warehouseQty = split?.warehouse ?? item.warehouse_quantity;
  const markupLabel = formatMarkupPercent(targetMarkup);
  const belowMargin = canSeeCost && belowTargetMargin(item.unit_cost, item.customer_price, targetMarkup);

  return (
    <>
      <PageHeader
        back={{ href: "/items", label: "Items" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {item.name}
            <StockBadge quantity={item.quantity} threshold={item.reorder_threshold} />
            {item.archived && <Badge>Archived</Badge>}
            {belowMargin && <Badge tone="amber">Below {markupLabel}%</Badge>}
          </span>
        }
        description={<span className="font-mono">{item.sku}</span>}
        actions={
          <>
            <Link href={`/labels?items=${item.id}`} className="btn-secondary">Print label</Link>
            {canEdit && <Link href={`/items/${item.id}/edit`} className="btn-secondary">Edit</Link>}
            {canEdit && <ArchiveButton itemId={item.id} archived={item.archived} />}
            {canEdit && <DeleteItemButton itemId={item.id} name={item.name} quantity={item.quantity} admin={can(viewer, "admin")} />}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <div className={`grid grid-cols-2 gap-4 ${canSeeCost ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            <div className="card p-4">
              <div className="text-xs text-slate-500">On hand</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums">{item.quantity}</div>
              <div className="mt-1 text-xs text-slate-500">Warehouse {warehouseQty}</div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-500">Alert at or below</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums text-slate-600">{item.reorder_threshold}</div>
            </div>
            {canSeeCost && (
              <div className="card p-4">
                <div className="text-xs text-slate-500">Stock value</div>
                <div className="mt-1 text-3xl font-semibold tabular-nums text-slate-600">{formatMoney(item.quantity * item.unit_cost)}</div>
                <div className="mt-1 text-xs text-slate-500">{formatMoney(item.unit_cost)} each</div>
              </div>
            )}
            <div className="card p-4">
              <div className="text-xs text-slate-500">At customer price</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums text-slate-600">{formatMoney(item.quantity * item.customer_price)}</div>
            </div>
          </div>

          <Card title="Details">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Category">{item.category}</Field>
              <Field label="Location">{item.location}</Field>
              <Field label="Warehouse">{warehouseQty}</Field>
              {(split?.cars ?? []).map((car) => (
                <Field key={car.location_id} label={car.name}>{car.quantity}</Field>
              ))}
              <Field label="Supplier">{item.supplier}</Field>
              <Field label="Barcode"><span className="font-mono">{item.barcode ?? `${item.sku} (SKU)`}</span></Field>
              {canSeeCost && <Field label="Unit cost">{formatMoney(item.unit_cost)}</Field>}
              <Field label="Customer price">{formatMoney(item.customer_price)}</Field>
              {canSeeCost && markupPercent(item.unit_cost, item.customer_price) != null && (
                <Field label="Above cost">{markupPercent(item.unit_cost, item.customer_price)}%</Field>
              )}
              <Field label="Usual reorder qty">{item.reorder_quantity}</Field>
              <Field label="Halo item ID">{item.halo_item_id ? `#${item.halo_item_id}` : null}</Field>
              <div className="sm:col-span-2">
                <Field label="Description">{item.description}</Field>
              </div>
            </dl>
          </Card>

          {belowMargin && (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Customer price is below {markupLabel}% above unit cost. {formatMoney(minCustomerPrice(item.unit_cost, targetMarkup))} would cover the usual margin. You can still sell at the current price.
            </p>
          )}

          <Card title={`Movement history (${movements.length})`} padded={false}>
            <MovementTable rows={canSeeCost ? movements : movements.map((m) => ({ ...m, unit_cost: null, receipt_total: null }))} showItem={false} showCost={canSeeCost} />
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          {can(viewer, "checkout") && !item.archived && (
            <Card title="Transfer stock">
              <TransferForm
                items={[{ id: item.id, sku: item.sku, name: item.name, warehouse_quantity: warehouseQty }]}
                cars={cars}
                defaultItemId={item.id}
                lockItem
              />
            </Card>
          )}
          {canEdit && !item.archived ? (
            <Card title="Record warehouse movement" className="lg:sticky lg:top-6">
              <MovementForm itemId={item.id} onHand={warehouseQty} unitCost={item.unit_cost} customerPrice={item.customer_price} customers={customers} devices={devices} markupPercent={targetMarkup} compact />
            </Card>
          ) : (
            <Card title="Record warehouse movement">
              <p className="text-sm text-slate-500">
                {item.archived
                  ? "Restore this item to record movements."
                  : can(viewer, "checkout")
                    ? "Use Checkout to take stock for a job, or transfer stock to a car. Direct warehouse adjustments require Inventory Manager or Admin."
                    : "You have read-only access."}
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
