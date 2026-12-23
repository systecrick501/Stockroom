import Link from "next/link";
import { notFound } from "next/navigation";
import { DeviceNoteForm, DeviceReplacementForm, DeviceStatusForm, NinjaPushButton } from "@/components/device-actions";
import { DevicePhotos } from "@/components/device-photos";
import { MovementTable } from "@/components/movement-table";
import { Badge, Card, DEVICE_STATUS_TONE, Field, PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { getIntegrationSettings } from "@/lib/integrations";
import { NINJA_WRITES_AVAILABLE, ninjaWriteAllowed } from "@/lib/integration-mode";
import { assetTagField, ninjaStatus } from "@/lib/ninja";
import { formatDate, formatDateTime, STATUS_LABELS } from "@/lib/format";
import { canManageDevicePhotos } from "@/lib/device-photo-rules";
import { listDevicePhotos } from "@/lib/device-photos";
import { deviceEvents, getDevice, listMovements, listReplacementCandidates } from "@/lib/queries";

export default async function DevicePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await pageViewer();
  const id = Number((await params).id);
  const device = Number.isInteger(id) ? await getDevice(id) : null;
  if (!device) notFound();
  const [events, parts, candidates, photos] = await Promise.all([
    deviceEvents(id),
    listMovements({ deviceId: id, limit: 200 }),
    listReplacementCandidates(device.customer_id, device.id, device.replaced_by_id),
    listDevicePhotos(id),
  ]);
  const canEdit = can(viewer, "manage_assets");
  const modes = await getIntegrationSettings();
  const ninjaWriteOn = ninjaWriteAllowed(modes.ninjaMode, modes.ninjaWriteEnabled) && (await ninjaStatus()).configured;
  const ninjaField = device.ninja_device_id ? await assetTagField() : "";
  const today = new Date().toISOString().slice(0, 10);
  const warrantyExpired = device.warranty_expires && device.warranty_expires < today;

  return (
    <>
      <PageHeader
        back={{ href: "/devices", label: "Customer devices" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono">{device.asset_tag}</span>
            {device.hostname.trim() ? <span className="font-mono text-lg text-slate-600">{device.hostname}</span> : null}
            <Badge tone={DEVICE_STATUS_TONE[device.status]}>{STATUS_LABELS[device.status]}</Badge>
            {device.halo_asset_id && <Badge tone="indigo">Halo #{device.halo_asset_id}</Badge>}
            {device.ninja_device_id && (
              <Badge tone={device.ninja_offline ? "slate" : "green"}>NinjaOne #{device.ninja_device_id} · {device.ninja_offline ? "offline" : "online"}</Badge>
            )}
          </span>
        }
        description={[device.device_type, device.make, device.model].filter(Boolean).join(" · ")}
        actions={
          <>
            {device.status === "in_stock" && can(viewer, "checkout") && (
              <Link href={`/checkout/new?mode=loan&loaner=${device.id}`} className="btn-primary">
                Loan to customer
              </Link>
            )}
            <Link href={`/labels?devices=${device.id}`} className="btn-secondary">Print asset tag</Link>
            {canEdit && <Link href={`/devices/${device.id}/edit`} className="btn-secondary">Edit</Link>}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Details">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Customer">
                {device.customer_id ? <Link className="text-indigo-600 hover:underline" href={`/customers/${device.customer_id}`}>{device.customer_name}</Link> : "Our stock"}
              </Field>
              <Field label="Assigned to">{device.assigned_to}</Field>
              <Field label="Site">{device.site}</Field>
              <Field label="Serial number"><span className="font-mono">{device.serial_number}</span></Field>
              <Field label="Hostname"><span className="font-mono">{device.hostname}</span></Field>
              {device.replaced_by_id && (
                <Field label="Replaced by">
                  <Link className="font-mono text-indigo-600 hover:underline" href={`/devices/${device.replaced_by_id}`}>{device.replaced_by_tag}</Link>
                </Field>
              )}
              {device.replaces_id && (
                <Field label="Replaces">
                  <Link className="font-mono text-indigo-600 hover:underline" href={`/devices/${device.replaces_id}`}>{device.replaces_tag}</Link>
                </Field>
              )}
              <Field label="Purchased">{formatDate(device.purchase_date)}</Field>
              <Field label="Warranty expires">
                <span className={warrantyExpired ? "text-rose-600" : ""}>
                  {formatDate(device.warranty_expires)}{warrantyExpired && " (expired)"}
                </span>
              </Field>
              <Field label="Halo asset">{device.halo_asset_id ? `#${device.halo_asset_id}${device.halo_synced_at ? ` · synced ${formatDate(device.halo_synced_at)}` : ""}` : "Not linked"}</Field>
              <Field label="NinjaOne device">
                {device.ninja_device_id ? `#${device.ninja_device_id}${device.ninja_last_contact ? ` · last seen ${formatDateTime(device.ninja_last_contact)}` : ""}` : "Not linked"}
              </Field>
              <div className="sm:col-span-3"><Field label="Notes">{device.notes}</Field></div>
            </dl>
          </Card>

          <Card title="Photos">
            <DevicePhotos deviceId={device.id} photos={photos} canManage={canManageDevicePhotos(viewer.role)} />
          </Card>

          <Card title="History">
            {canEdit && <div className="mb-5"><DeviceNoteForm deviceId={device.id} /></div>}
            <ol className="relative space-y-5 border-l border-slate-200 pl-6">
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute top-1.5 -left-[29px] h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium capitalize">{e.event_type.replace(/_/g, " ")}</span>
                    {e.to_status && (
                      <span className="text-slate-500">
                        {e.from_status ? `${STATUS_LABELS[e.from_status]} → ` : ""}
                        <Badge tone={DEVICE_STATUS_TONE[e.to_status]}>{STATUS_LABELS[e.to_status]}</Badge>
                      </span>
                    )}
                  </div>
                  {e.note && <p className="mt-0.5 text-sm text-slate-600">{e.note}</p>}
                  <p className="mt-0.5 text-xs text-slate-400">{e.user_name || "System"} · {formatDateTime(e.created_at)}</p>
                </li>
              ))}
            </ol>
          </Card>

          {parts.length > 0 && (
            <Card title="Parts used from stock" padded={false}>
              <MovementTable
                rows={can(viewer, "manage_items") ? parts : parts.map((m) => ({ ...m, unit_cost: null, receipt_total: null }))}
                showCost={can(viewer, "manage_items")}
              />
            </Card>
          )}
        </div>
        <div>
          <div className="space-y-6">
            <Card title="Change status">
              {canEdit ? <DeviceStatusForm deviceId={device.id} status={device.status} candidates={candidates} /> : <p className="text-sm text-slate-500">You have read-only access.</p>}
            </Card>
            {device.status === "retired" && (
              <Card title="Replacement">
                {device.replaced_by_id ? (
                  <p className="mb-3 text-sm text-slate-600">
                    Replaced by{" "}
                    <Link href={`/devices/${device.replaced_by_id}`} className="font-mono text-indigo-600 hover:underline">{device.replaced_by_tag}</Link>
                  </p>
                ) : (
                  <p className="mb-3 text-sm text-slate-600">No replacement recorded yet.</p>
                )}
                {canEdit ? (
                  <DeviceReplacementForm deviceId={device.id} currentId={device.replaced_by_id} candidates={candidates} />
                ) : (
                  <p className="text-sm text-slate-500">You have read-only access.</p>
                )}
              </Card>
            )}
            {NINJA_WRITES_AVAILABLE && device.ninja_device_id && (
              <Card title="NinjaOne asset tag">
                <p className="text-sm text-slate-600">
                  Field <code className="rounded bg-slate-100 px-1 font-mono text-xs">{ninjaField}</code>:{" "}
                  {device.ninja_tag_written === device.asset_tag ? (
                    <span className="text-emerald-700">up to date ({device.ninja_tag_written})</span>
                  ) : device.ninja_tag_written ? (
                    <span className="text-amber-700">NinjaOne has {device.ninja_tag_written}; will update on next sync</span>
                  ) : (
                    <span className="text-amber-700">not written yet</span>
                  )}
                </p>
                {device.ninja_tag_error && <p className="mt-2 text-xs text-rose-600">{device.ninja_tag_error}</p>}
                {canEdit && ninjaWriteOn && <div className="mt-3"><NinjaPushButton deviceId={device.id} /></div>}
                {canEdit && device.ninja_device_id && !ninjaWriteOn && (
                  <p className="mt-2 text-xs text-slate-500">NinjaOne tag writes stay off until an admin opts in under Settings.</p>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
