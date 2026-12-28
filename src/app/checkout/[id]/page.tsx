import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckinForm } from "@/components/checkin-form";
import { RestockPanel } from "@/components/restock-panel";
import { Badge, Card, Field, PageHeader, ReadOnlyNotice } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { getCarRestockSuggestion, listAllCarStock, listCars, usedCarQuantities } from "@/lib/car-stock";
import { getCheckoutSession } from "@/lib/checkout";
import { deviceChoiceLabel } from "@/lib/device-label";
import { formatDate, formatDateTime } from "@/lib/format";

export default async function CheckoutSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const session = await getCheckoutSession(id);
  if (!session) notFound();
  const canEdit = can(viewer, "checkout");
  const open = session.status === "open";
  const [cars, carStock] = open && canEdit ? await Promise.all([listCars(), listAllCarStock()]) : [[], []];
  const restock = !open && session.car_location_id
    ? await getCarRestockSuggestion(session.car_location_id, usedCarQuantities(session.lines, session.car_location_id))
    : null;
  const showRestock = Boolean(restock?.used_car_stock && restock.lines.length > 0);

  return (
    <>
      <PageHeader
        back={{ href: "/checkout", label: "Checkouts" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {session.kind === "loan" ? `Loan #${session.id}` : `Checkout #${session.id}`}
            {session.kind === "loan" && <Badge tone="indigo">Customer loan</Badge>}
            <Badge tone={open ? "amber" : "green"}>{open ? "Open" : "Closed"}</Badge>
          </span>
        }
        description={session.kind === "onsite" ? "Onsite job" : session.reason}
      />
      <Card className="mb-6">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Checked out by">{session.checked_out_by_name}</Field>
          <Field label="Checked out">{formatDateTime(session.checked_out_at)}</Field>
          <Field label="Customer">{session.customer_name}</Field>
          <Field label="Ticket or PO">{session.reference}</Field>
          {session.loaner_device_id && (
            <Field label="Loaner device">
              <Link href={`/devices/${session.loaner_device_id}`} className="font-mono font-medium text-indigo-600 hover:underline">
                {session.loaner_asset_tag}
              </Link>
              {session.loaner_label ? ` · ${session.loaner_label}` : ""}
              {!open && (
                <span className="ml-1.5 text-xs text-slate-500">
                  ({session.loaner_returned ? "returned to stock" : "kept on customer"})
                </span>
              )}
            </Field>
          )}
          {session.due_date && <Field label="Expected return">{formatDate(session.due_date)}</Field>}
          <Field label={session.kind === "loan" ? "Covered device" : "Device"}>
            {session.asset_tag ? deviceChoiceLabel(session.asset_tag, session.hostname) : null}
          </Field>
          <Field label="Reason">{session.reason}</Field>
          <Field label="Car">{session.car_name}</Field>
          {!open && <Field label="Checked in by">{session.checked_in_by_name}</Field>}
          {!open && <Field label="Checked in">{formatDateTime(session.checked_in_at)}</Field>}
        </dl>
      </Card>

      {open ? (
        canEdit ? (
          <CheckinForm
            sessionId={session.id}
            lines={session.lines}
            cars={cars}
            carStock={carStock}
            carLocationId={session.car_location_id}
            loaner={
              session.loaner_device_id && session.loaner_asset_tag
                ? { id: session.loaner_device_id, asset_tag: session.loaner_asset_tag, label: session.loaner_label }
                : null
            }
            photoDevices={[
              ...(session.device_id && session.asset_tag
                ? [{ id: session.device_id, asset_tag: session.asset_tag, label: session.hostname }]
                : []),
              ...(session.loaner_device_id && session.loaner_asset_tag && session.loaner_device_id !== session.device_id
                ? [{ id: session.loaner_device_id, asset_tag: session.loaner_asset_tag, label: session.loaner_label }]
                : []),
            ]}
          />
        ) : (
          <>
            <ReadOnlyNotice />
            <ItemTable lines={session.lines} closed={false} />
          </>
        )
      ) : (
        <>
        {showRestock && restock && (
          <div className="mb-6">
            <RestockPanel
              carId={restock.car.id}
              carName={restock.car.name}
              threshold={restock.car.low_stock_threshold}
              lines={restock.lines}
              canSave={canEdit}
            />
          </div>
        )}
        <Card title="Used vs returned" padded={false}>
          <div className="grid gap-4 border-b border-slate-100 px-5 py-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-slate-500">Taken</div>
              <div className="text-2xl font-semibold tabular-nums">{session.quantity_out}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Used</div>
              <div className="text-2xl font-semibold tabular-nums text-amber-700">{session.quantity_used}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Returned</div>
              <div className="text-2xl font-semibold tabular-nums text-emerald-700">{session.quantity_returned}</div>
            </div>
          </div>
          <ItemTable lines={session.lines} closed />
        </Card>
        </>
      )}
    </>
  );
}

function ItemTable({
  lines,
  closed,
}: {
  lines: { id: number; item_id: number; sku: string; name: string; quantity_out: number; quantity_returned: number; quantity_used: number; source_name: string; added_at_checkin?: boolean }[];
  closed: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>From</th>
            <th>Taken</th>
            {closed && <th>Returned</th>}
            {closed && <th>Used</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id}>
              <td>
                <div className="font-medium">{line.name}</div>
                <div className="font-mono text-xs text-slate-500">{line.sku}{line.added_at_checkin ? " · added at check-in" : ""}</div>
              </td>
              <td>{line.source_name}</td>
              <td className="tabular-nums">{line.quantity_out}</td>
              {closed && <td className="tabular-nums">{line.quantity_returned}</td>}
              {closed && <td className="tabular-nums">{line.quantity_used}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
