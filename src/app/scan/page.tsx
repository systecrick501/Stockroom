import Link from "next/link";
import { Scanner } from "@/components/scanner";
import { PageHeader } from "@/components/ui";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { haloStatus } from "@/lib/halo";
import { getIntegrationSettings } from "@/lib/integrations";
import { ninjaStatus } from "@/lib/ninja";
import { getTargetMarkupPercent } from "@/lib/margin-settings";
import { assetTagOrderSql } from "@/lib/asset-tag-order";
import { listOptions } from "@/lib/queries";

export default async function ScanPage() {
  const viewer = await pageViewer();
  const canManageItems = can(viewer, "manage_items");
  const canManageAssets = can(viewer, "manage_assets");
  const canCheckout = can(viewer, "checkout");
  const [halo, ninja] = canManageAssets ? await Promise.all([haloStatus(), ninjaStatus()]) : [null, null];
  const [customers, devices, categories, locations, modes, markupPercent] = await Promise.all([
    canManageItems ? sql<{ id: number; name: string }>("select id, name from customers order by name") : [],
    canManageItems
      ? sql<{ id: number; asset_tag: string; label: string; customer_id: number | null }>(
          `select id, asset_tag, trim(make || ' ' || model) as label, customer_id from devices where status <> 'retired' order by ${assetTagOrderSql("asset_tag")}`,
        )
      : [],
    canManageItems ? listOptions("categories") : [],
    canManageItems ? listOptions("locations") : [],
    canManageAssets
      ? getIntegrationSettings()
      : { haloMode: "disabled" as const, ninjaMode: "disabled" as const, ninjaWriteEnabled: false },
    canManageItems ? getTargetMarkupPercent() : Promise.resolve(20),
  ]);
  return (
    <>
      <PageHeader
        title="Scan"
        description="Scan or type a barcode, SKU, serial number or asset tag to check Stockroom first."
        actions={
          <>
            <Link href="/checkout" className="btn-secondary">Open checkouts</Link>
            {canCheckout && <Link href="/checkout/new" className="btn-primary">Start checkout</Link>}
          </>
        }
      />
      <Scanner
        customers={customers}
        devices={devices}
        canManageItems={canManageItems}
        canManageAssets={canManageAssets}
        canCheckout={canCheckout}
        markupPercent={markupPercent}
        options={
          canManageItems || canManageAssets
            ? {
                categories,
                locations,
                halo: halo?.configured === true && modes.haloMode === "read_only",
                ninja: ninja?.configured === true && modes.ninjaMode === "read_only",
                markupPercent,
              }
            : null
        }
      />
    </>
  );
}
