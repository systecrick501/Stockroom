import { can, errorResponse } from "@/lib/auth";
import { sql } from "@/lib/db";
import { haloStatus, lookupHaloAsset } from "@/lib/halo";
import { NINJA_WRITES_AVAILABLE } from "@/lib/integration-mode";
import { requireHaloRead, requireNinjaRead } from "@/lib/integrations";
import { MappingError } from "@/lib/mapping-rules";
import { requireProviderScope } from "@/lib/mappings";
import { assetTagField, lookupNinjaDevice, ninjaStatus } from "@/lib/ninja";
import { CatalogError, lookupProduct } from "@/lib/product";
import { publicLookupItems } from "@/lib/read-api";
import { PERMISSION_MESSAGES } from "@/lib/roles";
import { route } from "@/lib/route";
import { barcodeVariants, parseStockroomUrl } from "@/lib/scan";
import { oneOf, text, ValidationError } from "@/lib/validate";

type LookupItem = {
  id: number;
  sku: string;
  name: string;
  quantity: number;
  reorder_threshold: number;
  customer_price: number;
  unit_cost: number;
  barcode: string | null;
  location: string | null;
  warehouse_quantity: number;
};

export const GET = route("view", async ({ request, viewer }) => {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().slice(0, 200);
  if (!code) return { items: [], devices: [] };
  const target = parseStockroomUrl(code);
  if (target?.kind === "item") {
    const items = await sql<LookupItem>(
      `select i.id, i.sku, i.name, i.quantity, i.reorder_threshold, i.customer_price::float8 as customer_price, i.unit_cost::float8 as unit_cost, i.barcode, l.name as location,
              (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity
       from items i left join locations l on l.id = i.location_id
       where not i.archived and i.id = $1
       limit 1`,
      [target.id],
    );
    return { items: await publicLookupItems(items, viewer), devices: [] };
  }
  if (target?.kind === "device") {
    const devices = await sql(
      `select d.id, d.asset_tag, d.hostname, d.make, d.model, d.serial_number, d.status, c.name as customer_name,
              d.halo_asset_id, d.ninja_device_id
       from devices d left join customers c on c.id = d.customer_id
       where d.id = $1
       limit 1`,
      [target.id],
    );
    return { items: [], devices };
  }
  const items = await sql<LookupItem>(
    `select i.id, i.sku, i.name, i.quantity, i.reorder_threshold, i.customer_price::float8 as customer_price, i.unit_cost::float8 as unit_cost, i.barcode, l.name as location,
            (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity
     from items i left join locations l on l.id = i.location_id
     where not i.archived and (lower(i.barcode) = any($2::text[]) or lower(i.sku) = lower($1))
     limit 5`,
    [code, barcodeVariants(code.toLowerCase())],
  );
  const devices = await sql(
    `select d.id, d.asset_tag, d.hostname, d.make, d.model, d.serial_number, d.status, c.name as customer_name,
            d.halo_asset_id, d.ninja_device_id
     from devices d left join customers c on c.id = d.customer_id
     where lower(d.asset_tag) = lower($1) or lower(d.serial_number) = lower($1) or lower(d.hostname) = lower($1)
     limit 5`,
    [code],
  );
  return { items: await publicLookupItems(items, viewer), devices };
});

// External calls require a deliberate action after the local scan. Never send arbitrary
// QR payloads or private asset identifiers to a public product directory.
export const POST = route("view", async ({ body, viewer }) => {
  const source = oneOf(body, "source", ["product", "halo", "ninja"] as const);
  if (typeof body.code !== "string") throw new ValidationError("Enter a barcode or asset identifier.");
  const code = text(body, "code", { required: true, max: 128 });
  if (source === "product") {
    if (!can(viewer, "manage_items")) {
      return errorResponse(403, viewer.preview ? "The preview is read-only" : PERMISSION_MESSAGES.manage_items);
    }
    try {
      return { product: await lookupProduct(code) };
    } catch (error) {
      if (error instanceof CatalogError) return errorResponse(502, error.message);
      throw error;
    }
  }
  if (!can(viewer, "manage_assets")) {
    return errorResponse(403, viewer.preview ? "The preview is read-only" : PERMISSION_MESSAGES.manage_assets);
  }

  if (!/^[\p{L}\p{N} ._/#:+-]+$/u.test(code) || code.includes("://")) {
    throw new ValidationError("Enter a serial number or asset tag, not a URL or QR payload.");
  }
  const halo = source === "halo";
  const provider = halo ? "HaloPSA" : "NinjaOne";
  try {
    await (halo ? requireHaloRead() : requireNinjaRead());
  } catch (error) {
    return errorResponse(409, (error as Error).message);
  }
  if (!(await (halo ? haloStatus() : ninjaStatus())).configured) {
    return errorResponse(409, `${provider} is not configured.`);
  }
  let results;
  try {
    const scope = await requireProviderScope(halo ? "halo" : "ninja");
    results = await (halo ? lookupHaloAsset(code, scope) : lookupNinjaDevice(code, NINJA_WRITES_AVAILABLE ? await assetTagField() : null, scope));
  } catch (error) {
    if (error instanceof MappingError) return errorResponse(409, error.message);
    return errorResponse(502, `Could not search ${provider}. Check the connection in Settings.`);
  }
  if (results.matches.length) {
    const column = halo ? "halo_asset_id" : "ninja_device_id";
    const links = await sql<{ id: number; remote_id: number }>(
      `select id, ${column} as remote_id from devices where ${column} = any($1::int[])`,
      [results.matches.map((match) => match.id)],
    );
    for (const match of results.matches) match.localId = links.find((link) => link.remote_id === match.id)?.id;
  }
  return results;
});
