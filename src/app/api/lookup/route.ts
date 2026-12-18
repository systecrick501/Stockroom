import { sql } from "@/lib/db";
import { route } from "@/lib/route";

export const GET = route("viewer", async ({ request }) => {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().slice(0, 200);
  if (!code) return { items: [], devices: [] };
  const items = await sql(
    `select i.id, i.sku, i.name, i.quantity, i.reorder_threshold, i.barcode, l.name as location
     from items i left join locations l on l.id = i.location_id
     where not i.archived and (lower(i.barcode) = lower($1) or lower(i.sku) = lower($1))
     limit 5`,
    [code],
  );
  const devices = await sql(
    `select d.id, d.asset_tag, d.make, d.model, d.serial_number, d.status, c.name as customer_name
     from devices d left join customers c on c.id = d.customer_id
     where lower(d.asset_tag) = lower($1) or lower(d.serial_number) = lower($1)
     limit 5`,
    [code],
  );
  return { items, devices };
});
