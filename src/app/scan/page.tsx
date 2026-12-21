import Link from "next/link";
import { Scanner } from "@/components/scanner";
import { PageHeader } from "@/components/ui";
import { hasRole, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { haloStatus } from "@/lib/halo";
import { getIntegrationSettings } from "@/lib/integrations";
import { ninjaStatus } from "@/lib/ninja";
import { listOptions } from "@/lib/queries";

export default async function ScanPage() {
  const viewer = await pageViewer();
  const canEdit = hasRole(viewer, "staff");
  const [customers, devices, categories, locations, modes] = canEdit
    ? await Promise.all([
        sql<{ id: number; name: string }>("select id, name from customers order by name"),
        sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          "select id, asset_tag, trim(make || ' ' || model) as label, customer_id from devices where status <> 'retired' order by asset_tag",
        ),
        listOptions("categories"),
        listOptions("locations"),
        getIntegrationSettings(),
      ])
    : [[], [], [], [], { haloMode: "disabled" as const, ninjaMode: "disabled" as const, ninjaWriteEnabled: false }];
  return (
    <>
      <PageHeader
        title="Scan"
        description="Scan or type a barcode, SKU, serial number or asset tag to check Stockroom first."
        actions={
          <>
            <Link href="/checkout" className="btn-secondary">Open checkouts</Link>
            {canEdit && <Link href="/checkout/new" className="btn-primary">Start checkout</Link>}
          </>
        }
      />
      <Scanner
        customers={customers}
        devices={devices}
        options={canEdit ? {
          categories, locations,
          halo: haloStatus().configured && modes.haloMode === "read_only",
          ninja: ninjaStatus().configured && modes.ninjaMode === "read_only",
        } : null}
      />
    </>
  );
}
