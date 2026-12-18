import "server-only";
import type { Viewer } from "./auth";
import { one, sql, transaction } from "./db";
import { DEVICE_STATUSES, type DeviceStatus } from "./queries";
import { date, decimal, has, integer, oneOf, text, ValidationError } from "./validate";

type Body = Record<string, unknown>;

async function optionalRef(table: "categories" | "locations" | "customers" | "devices", id: number | null) {
  if (id === null) return null;
  if (!(await one(`select 1 from ${table} where id = $1`, [id]))) throw new ValidationError(`Unknown ${table} entry`);
  return id;
}

function itemFields(body: Body) {
  return {
    sku: text(body, "sku", { required: true, max: 64, label: "SKU" }).toUpperCase(),
    name: text(body, "name", { required: true, max: 200, label: "Name" }),
    description: text(body, "description", { max: 2000 }),
    category_id: integer(body, "category_id", { min: 1 }),
    location_id: integer(body, "location_id", { min: 1 }),
    reorder_threshold: integer(body, "reorder_threshold", { min: 0, label: "Reorder threshold" }) ?? 0,
    reorder_quantity: integer(body, "reorder_quantity", { min: 0, label: "Reorder quantity" }) ?? 0,
    unit_cost: decimal(body, "unit_cost", "Unit cost"),
    barcode: text(body, "barcode", { max: 128, label: "Barcode" }) || null,
    supplier: text(body, "supplier", { max: 200 }),
    halo_item_id: integer(body, "halo_item_id", { min: 1, label: "Halo item ID" }),
  };
}

export async function createItem(body: Body, viewer: Viewer) {
  const f = itemFields(body);
  await optionalRef("categories", f.category_id);
  await optionalRef("locations", f.location_id);
  const initial = integer(body, "quantity", { min: 0, label: "Starting quantity" }) ?? 0;
  return transaction(async (q) => {
    const [row] = await q<{ id: number }>(
      `insert into items (sku, name, description, category_id, location_id, quantity, reorder_threshold, reorder_quantity,
                          unit_cost, barcode, supplier, halo_item_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [f.sku, f.name, f.description, f.category_id, f.location_id, initial, f.reorder_threshold, f.reorder_quantity,
        f.unit_cost, f.barcode, f.supplier, f.halo_item_id],
    );
    if (initial > 0) {
      await q(
        `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, user_sub, user_name)
         values ($1, 'in', $2, $2, 'Initial stock', $3, $4)`,
        [row.id, initial, viewer.sub, viewer.name],
      );
    }
    return { id: row.id };
  });
}

export async function updateItem(id: number, body: Body) {
  if (has(body, "archived") && Object.keys(body).length === 1) {
    const row = await one("update items set archived = $2, updated_at = now() where id = $1 returning id", [
      id,
      body.archived === true,
    ]);
    if (!row) throw new ValidationError("Item not found");
    return { id };
  }
  const f = itemFields(body);
  await optionalRef("categories", f.category_id);
  await optionalRef("locations", f.location_id);
  const row = await one(
    `update items set sku = $2, name = $3, description = $4, category_id = $5, location_id = $6, reorder_threshold = $7,
       reorder_quantity = $8, unit_cost = $9, barcode = $10, supplier = $11, halo_item_id = $12, updated_at = now()
     where id = $1 returning id`,
    [id, f.sku, f.name, f.description, f.category_id, f.location_id, f.reorder_threshold, f.reorder_quantity,
      f.unit_cost, f.barcode, f.supplier, f.halo_item_id],
  );
  if (!row) throw new ValidationError("Item not found");
  return { id };
}

/**
 * Records a stock movement. `in`/`out` take a positive quantity; `adjust` takes the counted quantity
 * and logs the difference, which is how cycle counts are recorded.
 */
export async function recordMovement(itemId: number, body: Body, viewer: Viewer) {
  const type = oneOf(body, "movement_type", ["in", "out", "adjust"] as const, "Movement type");
  const quantity = integer(body, "quantity", { required: true, min: 0, max: 1_000_000, label: "Quantity" })!;
  const reason = text(body, "reason", { max: 500, label: "Reason" });
  const reference = text(body, "reference", { max: 100, label: "Reference" });
  const customerId = await optionalRef("customers", integer(body, "customer_id", { min: 1 }));
  const deviceId = await optionalRef("devices", integer(body, "device_id", { min: 1 }));
  if (type !== "adjust" && quantity === 0) throw new ValidationError("Quantity must be at least 1");
  if (type === "adjust" && reason === "") throw new ValidationError("Adjustments need a reason");
  if (type === "out" && reason === "" && !customerId) throw new ValidationError("Say why stock is going out, or pick a customer");

  return transaction(async (q) => {
    const [item] = await q<{ quantity: number; sku: string; name: string }>(
      "select quantity, sku, name from items where id = $1 for update",
      [itemId],
    );
    if (!item) throw new ValidationError("Item not found");
    const change = type === "in" ? quantity : type === "out" ? -quantity : quantity - item.quantity;
    if (change === 0) throw new ValidationError("The counted quantity matches what's on hand; nothing to adjust");
    const after = item.quantity + change;
    if (after < 0) throw new ValidationError(`Only ${item.quantity} on hand`);
    await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, after]);
    const [row] = await q<{ id: number }>(
      `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, reference, customer_id,
                                    device_id, user_sub, user_name)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [itemId, type, change, after, reason, reference, customerId, deviceId, viewer.sub, viewer.name],
    );
    if (deviceId) {
      await q(
        `insert into device_events (device_id, event_type, note, user_sub, user_name)
         values ($1, 'part_used', $2, $3, $4)`,
        [deviceId, `${Math.abs(change)} × ${item.name} (${item.sku}) ${change > 0 ? "returned to stock from" : "used on"} this device${reason ? `: ${reason}` : ""}`, viewer.sub, viewer.name],
      );
    }
    return { id: row.id, quantity: after };
  });
}

function deviceFields(body: Body) {
  return {
    asset_tag: text(body, "asset_tag", { required: true, max: 64, label: "Asset tag" }).toUpperCase(),
    customer_id: integer(body, "customer_id", { min: 1 }),
    device_type: text(body, "device_type", { max: 100 }),
    make: text(body, "make", { max: 100 }),
    model: text(body, "model", { max: 200 }),
    serial_number: text(body, "serial_number", { max: 128, label: "Serial number" }),
    hostname: text(body, "hostname", { max: 255, label: "Hostname" }),
    assigned_to: text(body, "assigned_to", { max: 200 }),
    site: text(body, "site", { max: 200 }),
    purchase_date: date(body, "purchase_date", "Purchase date"),
    warranty_expires: date(body, "warranty_expires", "Warranty expiry"),
    notes: text(body, "notes", { max: 4000 }),
    halo_asset_id: integer(body, "halo_asset_id", { min: 1, label: "Halo asset ID" }),
    ninja_device_id: integer(body, "ninja_device_id", { min: 1, label: "NinjaOne device ID" }),
  };
}

export async function createDevice(body: Body, viewer: Viewer) {
  const f = deviceFields(body);
  const status = oneOf(body, "status", DEVICE_STATUSES, "Status");
  await optionalRef("customers", f.customer_id);
  return transaction(async (q) => {
    const [row] = await q<{ id: number }>(
      `insert into devices (asset_tag, customer_id, device_type, make, model, serial_number, status, assigned_to, site,
                            purchase_date, warranty_expires, notes, halo_asset_id, hostname, ninja_device_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`,
      [f.asset_tag, f.customer_id, f.device_type, f.make, f.model, f.serial_number, status, f.assigned_to, f.site,
        f.purchase_date, f.warranty_expires, f.notes, f.halo_asset_id, f.hostname, f.ninja_device_id],
    );
    await q(
      `insert into device_events (device_id, event_type, to_status, note, user_sub, user_name)
       values ($1, 'created', $2, 'Device added', $3, $4)`,
      [row.id, status, viewer.sub, viewer.name],
    );
    return { id: row.id };
  });
}

const TRACKED_DEVICE_FIELDS: Record<string, string> = {
  asset_tag: "asset tag",
  customer_id: "customer",
  assigned_to: "assigned to",
  serial_number: "serial",
  site: "site",
  halo_asset_id: "Halo asset",
  hostname: "hostname",
  ninja_device_id: "NinjaOne device",
};

export async function updateDevice(id: number, body: Body, viewer: Viewer) {
  return transaction(async (q) => {
    const [current] = await q<Record<string, unknown> & { status: DeviceStatus }>(
      "select * from devices where id = $1 for update",
      [id],
    );
    if (!current) throw new ValidationError("Device not found");
    const note = text(body, "status_note", { max: 500, label: "Note" });

    if (has(body, "status") && !has(body, "asset_tag")) {
      const status = oneOf(body, "status", DEVICE_STATUSES, "Status");
      if (status === current.status) throw new ValidationError("Device already has that status");
      await q("update devices set status = $2, updated_at = now() where id = $1", [id, status]);
      await q(
        `insert into device_events (device_id, event_type, from_status, to_status, note, user_sub, user_name)
         values ($1, 'status_change', $2, $3, $4, $5, $6)`,
        [id, current.status, status, note, viewer.sub, viewer.name],
      );
      return { id };
    }

    const f = deviceFields(body);
    if (f.customer_id !== null) {
      const [c] = await q("select 1 from customers where id = $1", [f.customer_id]);
      if (!c) throw new ValidationError("Unknown customer");
    }
    await q(
      `update devices set asset_tag = $2, customer_id = $3, device_type = $4, make = $5, model = $6, serial_number = $7,
         assigned_to = $8, site = $9, purchase_date = $10, warranty_expires = $11, notes = $12, halo_asset_id = $13,
         hostname = $14, ninja_device_id = $15,
         ninja_tag_written = case when $15::int is distinct from ninja_device_id then null else ninja_tag_written end,
         updated_at = now()
       where id = $1`,
      [id, f.asset_tag, f.customer_id, f.device_type, f.make, f.model, f.serial_number, f.assigned_to, f.site,
        f.purchase_date, f.warranty_expires, f.notes, f.halo_asset_id, f.hostname, f.ninja_device_id],
    );
    const changed = Object.entries(TRACKED_DEVICE_FIELDS)
      .filter(([k]) => String(current[k] ?? "") !== String((f as Record<string, unknown>)[k] ?? ""))
      .map(([, label]) => label);
    if (changed.length > 0) {
      await q(
        `insert into device_events (device_id, event_type, note, user_sub, user_name)
         values ($1, 'updated', $2, $3, $4)`,
        [id, `Changed ${changed.join(", ")}`, viewer.sub, viewer.name],
      );
    }
    return { id };
  });
}

export async function addDeviceNote(id: number, body: Body, viewer: Viewer) {
  const note = text(body, "note", { required: true, max: 2000, label: "Note" });
  if (!(await one("select 1 from devices where id = $1", [id]))) throw new ValidationError("Device not found");
  await sql(
    `insert into device_events (device_id, event_type, note, user_sub, user_name) values ($1, 'note', $2, $3, $4)`,
    [id, note, viewer.sub, viewer.name],
  );
  return { id };
}

function customerFields(body: Body) {
  return {
    name: text(body, "name", { required: true, max: 200, label: "Name" }),
    contact_name: text(body, "contact_name", { max: 200 }),
    email: text(body, "email", { max: 200 }),
    phone: text(body, "phone", { max: 50 }),
    notes: text(body, "notes", { max: 4000 }),
    halo_client_id: integer(body, "halo_client_id", { min: 1, label: "Halo client ID" }),
    ninja_org_id: integer(body, "ninja_org_id", { min: 1, label: "NinjaOne organization ID" }),
  };
}

export async function createCustomer(body: Body) {
  const f = customerFields(body);
  const row = await one<{ id: number }>(
    `insert into customers (name, contact_name, email, phone, notes, halo_client_id, ninja_org_id)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [f.name, f.contact_name, f.email, f.phone, f.notes, f.halo_client_id, f.ninja_org_id],
  );
  return { id: row!.id };
}

export async function updateCustomer(id: number, body: Body) {
  const f = customerFields(body);
  const row = await one(
    `update customers set name = $2, contact_name = $3, email = $4, phone = $5, notes = $6, halo_client_id = $7,
       ninja_org_id = $8, updated_at = now()
     where id = $1 returning id`,
    [id, f.name, f.contact_name, f.email, f.phone, f.notes, f.halo_client_id, f.ninja_org_id],
  );
  if (!row) throw new ValidationError("Customer not found");
  return { id };
}
