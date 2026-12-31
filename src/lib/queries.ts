import "server-only";
import { assetTagOrderSql } from "./asset-tag-order";
import { one, sql } from "./db";
import { getTargetMarkupPercent } from "./margin-settings";

export type ItemRow = {
  id: number;
  sku: string;
  name: string;
  description: string;
  category_id: number | null;
  category: string | null;
  location_id: number | null;
  location: string | null;
  quantity: number;
  warehouse_quantity: number;
  reorder_threshold: number;
  reorder_quantity: number;
  unit_cost: number;
  customer_price: number;
  barcode: string | null;
  supplier: string;
  halo_item_id: number | null;
  archived: boolean;
  updated_at: string;
};

export type MovementRow = {
  id: number;
  item_id: number;
  sku: string;
  item_name: string;
  movement_type: "in" | "out" | "adjust" | "transfer";
  quantity_change: number;
  quantity_after: number;
  transfer_quantity: number | null;
  reason: string;
  reference: string;
  unit_cost: number | null;
  receipt_total: number | null;
  customer_id: number | null;
  customer_name: string | null;
  device_id: number | null;
  asset_tag: string | null;
  hostname: string | null;
  user_name: string;
  created_at: string;
};

export type CustomerRow = {
  id: number;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  notes: string;
  halo_client_id: number | null;
  halo_synced_at: string | null;
  ninja_org_id: number | null;
  device_count: number;
};

export type DeviceRow = {
  id: number;
  asset_tag: string;
  customer_id: number | null;
  customer_name: string | null;
  device_type: string;
  make: string;
  model: string;
  serial_number: string;
  hostname: string;
  status: DeviceStatus;
  assigned_to: string;
  site: string;
  purchase_date: string | null;
  warranty_expires: string | null;
  notes: string;
  halo_asset_id: number | null;
  halo_synced_at: string | null;
  ninja_device_id: number | null;
  ninja_synced_at: string | null;
  ninja_last_contact: string | null;
  ninja_offline: boolean | null;
  ninja_tag_written: string | null;
  ninja_tag_error: string | null;
  replaced_by_id: number | null;
  replaced_by_tag: string | null;
  replaces_id: number | null;
  replaces_tag: string | null;
  updated_at: string;
};

export type ReplacementCandidate = {
  id: number;
  asset_tag: string;
  make: string;
  model: string;
  hostname: string;
  status: DeviceStatus;
};

export type DeviceStatus = "active" | "in_repair" | "out_for_warranty" | "in_stock" | "loaned" | "retired";
export const DEVICE_STATUSES: DeviceStatus[] = ["active", "in_repair", "out_for_warranty", "in_stock", "loaned", "retired"];
/** Statuses a person can set by hand. A loan goes through checkout and check-in. */
export const MANUAL_DEVICE_STATUSES: DeviceStatus[] = DEVICE_STATUSES.filter((status) => status !== "loaned");

export type Option = { id: number; name: string };

const ITEM_SELECT = `
  select i.id, i.sku, i.name, i.description, i.category_id, c.name as category, i.location_id, l.name as location,
         i.quantity,
         (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_quantity,
         i.reorder_threshold, i.reorder_quantity, i.unit_cost::float8 as unit_cost, i.customer_price::float8 as customer_price, i.barcode, i.supplier,
         i.halo_item_id, i.archived, i.updated_at::text
  from items i
  left join categories c on c.id = i.category_id
  left join locations l on l.id = i.location_id`;

export type ItemFilter = {
  q?: string;
  category?: number;
  location?: number;
  low?: boolean;
  margin?: boolean;
  archived?: boolean;
};

export async function listItems(filter: ItemFilter = {}): Promise<ItemRow[]> {
  const where: string[] = [filter.archived ? "i.archived" : "not i.archived"];
  const params: unknown[] = [];
  if (filter.q) {
    params.push(`%${filter.q.toLowerCase()}%`);
    const p = `$${params.length}`;
    where.push(
      `(lower(i.name) like ${p} or lower(i.sku) like ${p} or lower(coalesce(i.barcode, '')) like ${p} or lower(i.supplier) like ${p} or lower(i.description) like ${p})`,
    );
  }
  if (filter.category) {
    params.push(filter.category);
    where.push(`i.category_id = $${params.length}`);
  }
  if (filter.location) {
    params.push(filter.location);
    where.push(`i.location_id = $${params.length}`);
  }
  if (filter.low) where.push("i.quantity <= i.reorder_threshold");
  if (filter.margin) {
    const markup = await getTargetMarkupPercent();
    params.push(1 + markup / 100);
    where.push(`i.unit_cost > 0 and i.customer_price < round(i.unit_cost * $${params.length}, 2)`);
  }
  return sql<ItemRow>(`${ITEM_SELECT} where ${where.join(" and ")} order by i.name`, params);
}

export async function getItem(id: number): Promise<ItemRow | null> {
  return one<ItemRow>(`${ITEM_SELECT} where i.id = $1`, [id]);
}

export async function lowStockItems(): Promise<ItemRow[]> {
  return sql<ItemRow>(
    `${ITEM_SELECT} where not i.archived and i.quantity <= i.reorder_threshold
     order by (i.quantity::float / greatest(i.reorder_threshold, 1)), i.name`,
  );
}

const MOVEMENT_SELECT = `
  select m.id, m.item_id, i.sku, i.name as item_name, m.movement_type, m.quantity_change, m.quantity_after,
         m.transfer_quantity, m.reason, m.reference, m.unit_cost::float8 as unit_cost, m.receipt_total::float8 as receipt_total, m.customer_id, c.name as customer_name, m.device_id, d.asset_tag, nullif(trim(d.hostname), '') as hostname, m.user_name,
         m.created_at::text
  from stock_movements m
  join items i on i.id = m.item_id
  left join customers c on c.id = m.customer_id
  left join devices d on d.id = m.device_id`;

export type MovementFilter = {
  itemId?: number;
  customerId?: number;
  deviceId?: number;
  categoryId?: number;
  locationId?: number;
  type?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
};

export async function listMovements(filter: MovementFilter = {}): Promise<MovementRow[]> {
  const where: string[] = ["true"];
  const params: unknown[] = [];
  const add = (clause: (p: string) => string, value: unknown) => {
    params.push(value);
    where.push(clause(`$${params.length}`));
  };
  if (filter.itemId) add((p) => `m.item_id = ${p}`, filter.itemId);
  if (filter.customerId) add((p) => `m.customer_id = ${p}`, filter.customerId);
  if (filter.deviceId) add((p) => `m.device_id = ${p}`, filter.deviceId);
  if (filter.categoryId) add((p) => `i.category_id = ${p}`, filter.categoryId);
  if (filter.locationId) add((p) => `i.location_id = ${p}`, filter.locationId);
  if (filter.type && ["in", "out", "adjust", "transfer"].includes(filter.type)) add((p) => `m.movement_type = ${p}`, filter.type);
  if (filter.from && /^\d{4}-\d{2}-\d{2}$/.test(filter.from)) add((p) => `m.created_at >= ${p}::date`, filter.from);
  if (filter.to && /^\d{4}-\d{2}-\d{2}$/.test(filter.to))
    add((p) => `m.created_at < ${p}::date + interval '1 day'`, filter.to);
  if (filter.q)
    add(
      (p) =>
        `(lower(i.name) like ${p} or lower(i.sku) like ${p} or lower(m.reason) like ${p} or lower(m.reference) like ${p} or lower(m.user_name) like ${p} or lower(coalesce(c.name, '')) like ${p} or lower(coalesce(d.asset_tag, '')) like ${p} or lower(coalesce(d.hostname, '')) like ${p})`,
      `%${filter.q.toLowerCase()}%`,
    );
  const limit = Math.min(Math.max(filter.limit ?? 500, 1), 5000);
  return sql<MovementRow>(
    `${MOVEMENT_SELECT} where ${where.join(" and ")} order by m.created_at desc, m.id desc limit ${limit}`,
    params,
  );
}

export async function listOptions(table: "categories" | "locations"): Promise<Option[]> {
  return sql<Option>(`select id, name from ${table} order by name`);
}

/** Shelf labels for the Items location filter. Cars are stock locations, not catalog shelves. */
export async function listShelfLocations(): Promise<Option[]> {
  return sql<Option>(`select id, name from locations where kind <> 'car' order by name`);
}

export async function listCustomers(q?: string): Promise<CustomerRow[]> {
  const params: unknown[] = [];
  let where = "true";
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where = "(lower(c.name) like $1 or lower(c.contact_name) like $1 or lower(c.email) like $1)";
  }
  return sql<CustomerRow>(
    `select c.id, c.name, c.contact_name, c.email, c.phone, c.notes, c.halo_client_id, c.halo_synced_at::text, c.ninja_org_id,
            (select count(*)::int from devices d where d.customer_id = c.id and d.status <> 'retired') as device_count
     from customers c where ${where} order by c.name`,
    params,
  );
}

export async function getCustomer(id: number): Promise<CustomerRow | null> {
  return one<CustomerRow>(
    `select c.id, c.name, c.contact_name, c.email, c.phone, c.notes, c.halo_client_id, c.halo_synced_at::text, c.ninja_org_id,
            (select count(*)::int from devices d where d.customer_id = c.id and d.status <> 'retired') as device_count
     from customers c where c.id = $1`,
    [id],
  );
}

const DEVICE_SELECT = `
  select d.id, d.asset_tag, d.customer_id, c.name as customer_name, d.device_type, d.make, d.model, d.serial_number,
         d.hostname, d.status, d.assigned_to, d.site, d.purchase_date::text, d.warranty_expires::text, d.notes, d.halo_asset_id,
         d.halo_synced_at::text, d.ninja_device_id, d.ninja_synced_at::text, d.ninja_last_contact::text, d.ninja_offline,
         d.ninja_tag_written, d.ninja_tag_error, d.replaced_by_id, rb.asset_tag as replaced_by_tag,
         pred.id as replaces_id, pred.asset_tag as replaces_tag, d.updated_at::text
  from devices d
  left join customers c on c.id = d.customer_id
  left join devices rb on rb.id = d.replaced_by_id
  left join devices pred on pred.replaced_by_id = d.id`;

export type DeviceFilter = { q?: string; customerId?: number; status?: string; type?: string; warranty?: boolean };

export async function listDevices(filter: DeviceFilter = {}): Promise<DeviceRow[]> {
  const where: string[] = ["true"];
  const params: unknown[] = [];
  if (filter.q) {
    params.push(`%${filter.q.toLowerCase()}%`);
    const p = `$${params.length}`;
    where.push(
      `(lower(d.asset_tag) like ${p} or lower(d.serial_number) like ${p} or lower(d.hostname) like ${p} or lower(d.model) like ${p} or lower(d.make) like ${p} or lower(d.assigned_to) like ${p} or lower(coalesce(c.name, '')) like ${p} or lower(coalesce(rb.asset_tag, '')) like ${p} or lower(coalesce(pred.asset_tag, '')) like ${p})`,
    );
  }
  if (filter.customerId) {
    params.push(filter.customerId);
    where.push(`d.customer_id = $${params.length}`);
  }
  if (filter.status && (DEVICE_STATUSES as string[]).includes(filter.status)) {
    params.push(filter.status);
    where.push(`d.status = $${params.length}`);
  }
  if (filter.type) {
    params.push(filter.type);
    where.push(`d.device_type = $${params.length}`);
  }
  if (filter.warranty) {
    where.push("d.warranty_expires is not null and d.warranty_expires < current_date and d.status <> 'retired'");
  }
  return sql<DeviceRow>(`${DEVICE_SELECT} where ${where.join(" and ")} order by ${assetTagOrderSql("d.asset_tag")}`, params);
}

export async function getDevice(id: number): Promise<DeviceRow | null> {
  return one<DeviceRow>(`${DEVICE_SELECT} where d.id = $1`, [id]);
}

/** Same-customer devices that can succeed a retired device. Excludes retired units and devices already replacing someone else. */
export async function listReplacementCandidates(
  customerId: number | null,
  excludeId: number,
  keepId?: number | null,
): Promise<ReplacementCandidate[]> {
  return sql<ReplacementCandidate>(
    `select d.id, d.asset_tag, d.make, d.model, d.hostname, d.status
     from devices d
     where d.id <> $1
       and d.customer_id is not distinct from $2
       and (d.id = $3 or (
         d.status <> 'retired'
         and not exists (select 1 from devices other where other.replaced_by_id = d.id)
       ))
     order by ${assetTagOrderSql("d.asset_tag")}`,
    [excludeId, customerId, keepId ?? null],
  );
}

export type DeviceEventRow = {
  id: number;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string;
  user_name: string;
  created_at: string;
};

export async function deviceEvents(deviceId: number): Promise<DeviceEventRow[]> {
  return sql<DeviceEventRow>(
    `select id, event_type, from_status, to_status, note, user_name, created_at::text
     from device_events where device_id = $1 order by created_at desc, id desc`,
    [deviceId],
  );
}

/** Other prefixes count only in Stockroom's five-digit format, so an imported serial can't inflate the sequence. */
export function computeNextAssetTag(prefix: string, existingTags: string[]): string {
  const lowerPrefix = prefix.toLowerCase();
  let max = 100;
  for (const raw of existingTags) {
    const tag = raw.trim();
    if (!tag) continue;
    let digits: string | null = null;
    if (tag.toLowerCase().startsWith(lowerPrefix)) {
      const rest = tag.slice(prefix.length);
      if (/^[0-9]{1,9}$/.test(rest)) digits = rest;
    } else if (!/^halo-/i.test(tag)) {
      const match = /^[A-Za-z](?:[A-Za-z0-9-]*[A-Za-z-])?([0-9]{5})$/.exec(tag);
      if (match) digits = match[1];
    }
    if (digits) {
      const n = Number(digits);
      if (Number.isSafeInteger(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(5, "0")}`;
}

export async function nextAssetTag(): Promise<string> {
  const prefix = (await one<{ value: string }>("select value from app_settings where key = 'asset_tag_prefix'"))?.value ?? "AT-";
  const rows = await sql<{ asset_tag: string }>("select asset_tag from devices");
  const taken = new Set(rows.map((r) => r.asset_tag.trim().toLowerCase()));
  let tag = computeNextAssetTag(prefix, rows.map((r) => r.asset_tag));
  // Never hand out a tag another device already has, even one typed in a different case.
  while (taken.has(tag.toLowerCase())) {
    tag = `${prefix}${String(Number(tag.slice(prefix.length)) + 1).padStart(5, "0")}`;
  }
  return tag;
}

export async function dashboardStats() {
  const row = await one<{
    item_count: number;
    unit_count: number;
    stock_value: number;
    billable_value: number;
    low_count: number;
    out_count: number;
    device_count: number;
    repair_count: number;
    warranty_count: number;
    customer_count: number;
    moves_7d: number;
  }>(
    `select
       (select count(*)::int from items where not archived) as item_count,
       (select coalesce(sum(quantity), 0)::int from items where not archived) as unit_count,
       (select coalesce(sum(quantity * unit_cost), 0)::float8 from items where not archived) as stock_value,
       (select coalesce(sum(quantity * customer_price), 0)::float8 from items where not archived) as billable_value,
       (select count(*)::int from items where not archived and quantity <= reorder_threshold) as low_count,
       (select count(*)::int from items where not archived and quantity <= 0) as out_count,
       (select count(*)::int from devices where status <> 'retired') as device_count,
       (select count(*)::int from devices where status = 'in_repair') as repair_count,
       (select count(*)::int from devices where status = 'out_for_warranty') as warranty_count,
       (select count(*)::int from customers) as customer_count,
       (select count(*)::int from stock_movements where created_at > now() - interval '7 days') as moves_7d`,
  );
  return row!;
}

export async function movementTrend(days = 14) {
  return sql<{ day: string; stock_in: number; stock_out: number }>(
    `select to_char(d, 'YYYY-MM-DD') as day,
            coalesce(sum(case when m.quantity_change > 0 then m.quantity_change end), 0)::int as stock_in,
            coalesce(sum(case when m.quantity_change < 0 then -m.quantity_change end), 0)::int as stock_out
     from generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d
     left join stock_movements m on m.created_at >= d and m.created_at < d + interval '1 day'
     group by d order by d`,
    [days],
  );
}

export type ReportStockFilter = {
  q?: string;
  categoryId?: number;
  locationId?: number;
  low?: boolean;
  margin?: boolean;
};

export type ReportUsageFilter = ReportStockFilter & {
  customerId?: number;
  from?: string;
  to?: string;
  type: "in" | "out" | "adjust";
};

async function stockWhere(filter: ReportStockFilter): Promise<{ where: string[]; params: unknown[] }> {
  const where = ["not i.archived"];
  const params: unknown[] = [];
  const add = (clause: (p: string) => string, value: unknown) => {
    params.push(value);
    where.push(clause(`$${params.length}`));
  };
  if (filter.q) {
    add(
      (p) =>
        `(lower(i.name) like ${p} or lower(i.sku) like ${p} or lower(coalesce(i.barcode, '')) like ${p} or lower(i.supplier) like ${p})`,
      `%${filter.q.toLowerCase()}%`,
    );
  }
  if (filter.categoryId) add((p) => `i.category_id = ${p}`, filter.categoryId);
  if (filter.locationId) add((p) => `i.location_id = ${p}`, filter.locationId);
  if (filter.low) where.push("i.quantity <= i.reorder_threshold");
  if (filter.margin) {
    const markup = await getTargetMarkupPercent();
    add((p) => `i.unit_cost > 0 and i.customer_price < round(i.unit_cost * ${p}, 2)`, 1 + markup / 100);
  }
  return { where, params };
}

export async function reportStockByCategory(filter: ReportStockFilter = {}) {
  const { where, params } = await stockWhere(filter);
  return sql<{ name: string; items: number; units: number; value: number; billable: number; low: number }>(
    `select coalesce(c.name, 'Uncategorised') as name, count(i.id)::int as items, coalesce(sum(i.quantity), 0)::int as units,
            coalesce(sum(i.quantity * i.unit_cost), 0)::float8 as value,
            coalesce(sum(i.quantity * i.customer_price), 0)::float8 as billable,
            count(*) filter (where i.quantity <= i.reorder_threshold)::int as low
     from items i left join categories c on c.id = i.category_id
     where ${where.join(" and ")}
     group by c.name order by value desc`,
    params,
  );
}

export async function reportStockByLocation(filter: ReportStockFilter = {}) {
  const { where, params } = await stockWhere(filter);
  const warehouse = await sql<{ name: string; items: number; units: number; value: number; billable: number }>(
    `select 'Warehouse' as name,
            count(*) filter (where warehouse_qty > 0)::int as items,
            coalesce(sum(warehouse_qty), 0)::int as units,
            coalesce(sum(warehouse_qty * unit_cost), 0)::float8 as value,
            coalesce(sum(warehouse_qty * customer_price), 0)::float8 as billable
     from (
       select i.unit_cost, i.customer_price,
              (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse_qty
       from items i
       where ${where.join(" and ")}
     ) stock`,
    params,
  );
  const cars = await sql<{ name: string; items: number; units: number; value: number; billable: number }>(
    `select l.name, count(*) filter (where cs.quantity > 0)::int as items,
            coalesce(sum(cs.quantity), 0)::int as units,
            coalesce(sum(cs.quantity * i.unit_cost), 0)::float8 as value,
            coalesce(sum(cs.quantity * i.customer_price), 0)::float8 as billable
     from locations l
     join car_stock cs on cs.location_id = l.id
     join items i on i.id = cs.item_id
     where l.kind = 'car' and ${where.join(" and ")}
     group by l.name
     order by value desc`,
    params,
  );
  return [...warehouse, ...cars].sort((a, b) => b.value - a.value);
}

async function usageWhere(filter: ReportUsageFilter): Promise<{ where: string[]; params: unknown[] }> {
  const { where, params } = await stockWhere({ ...filter, q: undefined });
  const add = (clause: (p: string) => string, value: unknown) => {
    params.push(value);
    where.push(clause(`$${params.length}`));
  };
  add((p) => `m.movement_type = ${p}`, filter.type);
  if (filter.customerId) add((p) => `m.customer_id = ${p}`, filter.customerId);
  if (filter.from) add((p) => `m.created_at >= ${p}::date`, filter.from);
  if (filter.to) add((p) => `m.created_at < ${p}::date + interval '1 day'`, filter.to);
  if (filter.q) {
    add(
      (p) =>
        `(lower(i.name) like ${p} or lower(i.sku) like ${p} or lower(coalesce(i.barcode, '')) like ${p} or lower(i.supplier) like ${p} or lower(m.reason) like ${p} or lower(m.reference) like ${p} or lower(coalesce(c.name, '')) like ${p} or lower(coalesce(d.asset_tag, '')) like ${p} or lower(coalesce(d.hostname, '')) like ${p})`,
      `%${filter.q.toLowerCase()}%`,
    );
  }
  return { where, params };
}

export async function reportUsageByItem(filter: ReportUsageFilter) {
  const { where, params } = await usageWhere(filter);
  return sql<{ id: number; name: string; sku: string; used: number; value: number; billable: number }>(
    `select i.id, i.name, i.sku, sum(abs(m.quantity_change))::int as used,
            (sum(abs(m.quantity_change)) * i.unit_cost)::float8 as value,
            (sum(abs(m.quantity_change)) * i.customer_price)::float8 as billable
     from stock_movements m
     join items i on i.id = m.item_id
     left join customers c on c.id = m.customer_id
     left join devices d on d.id = m.device_id
     where ${where.join(" and ")}
     group by i.id order by used desc limit 8`,
    params,
  );
}

export async function reportUsageByCustomer(filter: ReportUsageFilter) {
  const { where, params } = await usageWhere(filter);
  where.push("m.customer_id is not null");
  return sql<{ id: number; name: string; units: number; value: number; billable: number }>(
    `select c.id, c.name, sum(abs(m.quantity_change))::int as units,
            sum(abs(m.quantity_change) * i.unit_cost)::float8 as value,
            sum(abs(m.quantity_change) * i.customer_price)::float8 as billable
     from stock_movements m
     join items i on i.id = m.item_id
     join customers c on c.id = m.customer_id
     left join devices d on d.id = m.device_id
     where ${where.join(" and ")}
     group by c.id order by value desc limit 8`,
    params,
  );
}
