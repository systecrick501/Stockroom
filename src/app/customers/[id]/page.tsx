import Link from "next/link";
import { notFound } from "next/navigation";
import { CustomerForm } from "@/components/customer-form";
import { DeleteCustomerButton } from "@/components/delete-customer-button";
import { MovementTable } from "@/components/movement-table";
import { Badge, Card, DEVICE_STATUS_TONE, EmptyState, Field, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { listCheckoutSessions } from "@/lib/checkout";
import { deviceChoiceLabel } from "@/lib/device-label";
import { formatDate, STATUS_LABELS } from "@/lib/format";
import { getCustomer, listDevices, listMovements } from "@/lib/queries";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  const customer = Number.isInteger(id) ? await getCustomer(id) : null;
  if (!customer) notFound();
  const canEditCustomer = can(viewer, "manage_customers");
  const canAddDevice = can(viewer, "manage_assets");
  const canCheckout = can(viewer, "checkout");
  const editing = (await searchParams).edit === "1" && canEditCustomer;
  const [devices, movements, openSessions] = await Promise.all([
    listDevices({ customerId: id }),
    listMovements({ customerId: id, limit: 100 }),
    listCheckoutSessions("open", id),
  ]);

  return (
    <>
      <PageHeader
        back={{ href: "/customers", label: "Customers" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {customer.name}
            {customer.halo_client_id && <Badge tone="indigo">Halo client #{customer.halo_client_id}</Badge>}
            {customer.ninja_org_id && <Badge tone="green">NinjaOne org #{customer.ninja_org_id}</Badge>}
          </span>
        }
        actions={
          (canAddDevice || canEditCustomer || canCheckout) && (
            <>
              {canCheckout && (
                <Link href={`/checkout/new?mode=loan&customer=${customer.id}`} className="btn-primary">
                  Loan to customer
                </Link>
              )}
              {canAddDevice && <Link href={`/devices/new?customer=${customer.id}`} className="btn-secondary">Add device</Link>}
              {canEditCustomer && (
                <>
                  <Link href={editing ? `/customers/${customer.id}` : `/customers/${customer.id}?edit=1`} className="btn-secondary">
                    {editing ? "Done" : "Edit"}
                  </Link>
                  <DeleteCustomerButton
                    customerId={customer.id}
                    customerName={customer.name}
                    deviceCount={devices.length}
                  />
                </>
              )}
            </>
          )
        }
      />

      <Card title="Customer" className="mb-6">
        {editing ? (
          <CustomerForm customer={customer} />
        ) : (
          <dl className="grid gap-4 sm:grid-cols-4">
            <Field label="Primary contact">{customer.contact_name}</Field>
            <Field label="Email">{customer.email}</Field>
            <Field label="Phone">{customer.phone}</Field>
            <Field label="Halo sync">{customer.halo_synced_at ? formatDate(customer.halo_synced_at) : customer.halo_client_id ? "Linked manually" : "Not linked"}</Field>
            <div className="sm:col-span-4"><Field label="Notes">{customer.notes}</Field></div>
          </dl>
        )}
      </Card>

      {openSessions.length > 0 && (
        <Card title={`Open checkouts & loans (${openSessions.length})`} padded={false} className="mb-6">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Loaner / items</th>
                  <th>Due</th>
                  <th>Checked out by</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {openSessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/checkout/${s.id}`} className="font-medium hover:text-indigo-600">
                        {s.kind === "loan" ? `Loan #${s.id}` : `Checkout #${s.id}`}
                      </Link>
                      {s.kind === "loan" && <span className="ml-2"><Badge tone="indigo">Loan</Badge></span>}
                    </td>
                    <td className="text-slate-600">
                      {s.loaner_asset_tag && <span className="font-mono font-medium text-slate-800">{deviceChoiceLabel(s.loaner_asset_tag, s.loaner_label)}</span>}
                      {s.loaner_asset_tag && s.asset_tag && " · "}
                      {s.asset_tag && <span className="font-mono font-medium text-slate-800">{deviceChoiceLabel(s.asset_tag, s.hostname)}</span>}
                      {(s.loaner_asset_tag || s.asset_tag) && s.quantity_out > 0 && " + "}
                      {s.quantity_out > 0 && `${s.quantity_out} stock unit${s.quantity_out === 1 ? "" : "s"}`}
                    </td>
                    <td className="text-slate-600">{s.due_date ? formatDate(s.due_date) : "—"}</td>
                    <td className="text-slate-600">{s.checked_out_by_name}</td>
                    <td className="text-right">
                      <Link href={`/checkout/${s.id}`} className="btn-secondary text-xs">Check in</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title={`Devices (${devices.length})`} padded={false} className="mb-6" actions={
        devices.length > 0 && <Link href={`/labels?devices=${devices.map((d) => d.id).join(",")}`} className="text-xs font-medium text-indigo-600 hover:underline">Print all asset tags</Link>
      }>
        {devices.length === 0 ? (
          <EmptyState title="No devices for this customer yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Asset tag</th><th>Hostname</th><th>Assigned to</th><th>Warranty</th><th>Status</th></tr></thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td><Link href={`/devices/${d.id}`} className="font-mono font-medium hover:text-indigo-600">{d.asset_tag}</Link></td>
                    <td><span className="font-mono">{d.hostname || "—"}</span><div className="text-xs text-slate-500">{[d.make, d.model].filter(Boolean).join(" ") || d.device_type}</div></td>
                    <td className="text-slate-600">{d.assigned_to || "—"}</td>
                    <td className="text-slate-600">{formatDate(d.warranty_expires)}</td>
                    <td><Badge tone={DEVICE_STATUS_TONE[d.status]}>{STATUS_LABELS[d.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Stock issued to this customer" padded={false}>
        <MovementTable
          rows={can(viewer, "manage_items") ? movements : movements.map((m) => ({ ...m, unit_cost: null, receipt_total: null }))}
          showCost={can(viewer, "manage_items")}
        />
      </Card>
    </>
  );
}
