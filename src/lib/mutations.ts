import "server-only";
import { can, type Viewer } from "./auth";
import { lockItemStock } from "./car-stock";
import { CarStockError, warehouseCountChange } from "./car-stock-rules";
import { one, sql, transaction } from "./db";
import { MANUAL_DEVICE_STATUSES, type DeviceStatus } from "./queries";
import { belowTargetMargin } from "./margin";
import { getTargetMarkupPercent } from "./margin-settings";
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
    customer_price: decimal(body, "customer_price", "Customer price"),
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
                          unit_cost, customer_price, barcode, supplier, halo_item_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
      [f.sku, f.name, f.description, f.category_id, f.location_id, initial, f.reorder_threshold, f.reorder_quantity,
        f.unit_cost, f.customer_price, f.barcode, f.supplier, f.halo_item_id],
    );
    if (initial > 0) {
      await q(
        `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, unit_cost, receipt_total, user_sub, user_name)
         values ($1, 'in', $2, $2, 'Initial stock', $3, $4, $5, $6)`,
        [row.id, initial, f.unit_cost, Math.round(f.unit_cost * initial * 100) / 100, viewer.sub, viewer.name],
      );
    }
    return { id: row.id };
  });
}

/**
 * Deletes an item. Inventory managers can delete an item that was never used; its own "Initial stock"
 * entry goes with it. Admins can delete any item, including checkout lines and stock history.
 */
export async function deleteItem(id: number, viewer: Viewer) {
  return transaction(async (q) => {
    const [item] = await q<{ name: string }>(
      "select name from items where id = $1 for update",
      [id],
    );
    if (!item) throw new ValidationError("Item not found");
    const [used] = await q<{ checkouts: number; movements: number }>(
      `select (select count(*)::int from checkout_lines where item_id = $1) as checkouts,
              (select count(*)::int from stock_movements where item_id = $1 and reason <> 'Initial stock') as movements`,
      [id],
    );
    const admin = can(viewer, "admin");
    if (!admin && (used.checkouts || used.movements)) {
      throw new ValidationError(`${item.name} has checkout or stock history, so it can't be deleted. Archive it instead to hide it and keep the history.`);
    }
    if (admin) {
      const sessions = await q<{ session_id: number }>(
        "select distinct session_id from checkout_lines where item_id = $1",
        [id],
      );
      await q("delete from checkout_lines where item_id = $1", [id]);
      for (const session of sessions) {
        await q(
          `delete from checkout_sessions
           where id = $1
             and loaner_device_id is null
             and not exists (select 1 from checkout_lines where session_id = $1)`,
          [session.session_id],
        );
      }
    }
    await q("delete from stock_movements where item_id = $1", [id]);
    await q("delete from items where id = $1", [id]);
    return { id };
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
       reorder_quantity = $8, unit_cost = $9, customer_price = $10, barcode = $11, supplier = $12, halo_item_id = $13, updated_at = now()
     where id = $1 returning id`,
    [id, f.sku, f.name, f.description, f.category_id, f.location_id, f.reorder_threshold, f.reorder_quantity,
      f.unit_cost, f.customer_price, f.barcode, f.supplier, f.halo_item_id],
  );
  if (!row) throw new ValidationError("Item not found");
  return { id };
}

/**
 * Records a warehouse stock movement. `in`/`out` take a positive quantity; `adjust` takes the counted
 * warehouse quantity and logs the difference. Car quantities stay put.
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
  const receiptTotal = type === "in" && body.receipt_total !== undefined && body.receipt_total !== null && body.receipt_total !== ""
    ? decimal(body, "receipt_total", "Receipt total")
    : null;
  const purchasePrice = receiptTotal === null ? null : Math.round((receiptTotal / quantity) * 100) / 100;
  // Read settings before the transaction. A nested local query would wait on PGlite and freeze Count.
  const markupPercent = await getTargetMarkupPercent();

  return transaction(async (q) => {
    const stock = await lockItemStock(q, itemId);
    const [priced] = await q<{ unit_cost: number; customer_price: number }>(
      "select unit_cost::float8 as unit_cost, customer_price::float8 as customer_price from items where id = $1",
      [itemId],
    );
    if (!priced) throw new ValidationError("Item not found");
    let change: number;
    if (type === "adjust") {
      try {
        change = warehouseCountChange(stock.warehouse, quantity).change;
      } catch (error) {
        throw error instanceof CarStockError ? new ValidationError(error.message) : error;
      }
    } else {
      change = type === "in" ? quantity : -quantity;
    }
    if (change === 0) throw new ValidationError("The counted quantity matches what's in the warehouse; nothing to adjust");
    const warehouseAfter = stock.warehouse + change;
    if (warehouseAfter < 0) throw new ValidationError(`Warehouse only has ${stock.warehouse} on hand`);
    const after = stock.item.quantity + change;
    // Blend the receipt into unit cost so stock value stays quantity times what was paid.
    const nextCost = receiptTotal === null
      ? priced.unit_cost
      : Math.round((((stock.item.quantity * priced.unit_cost) + receiptTotal) / after) * 100) / 100;
    await q("update items set quantity = $2, unit_cost = $3, updated_at = now() where id = $1", [itemId, after, nextCost]);
    const [row] = await q<{ id: number }>(
      `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, reference, customer_id,
                                    device_id, unit_cost, receipt_total, user_sub, user_name)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [itemId, type, change, after, reason, reference, customerId, deviceId, purchasePrice, receiptTotal, viewer.sub, viewer.name],
    );
    if (deviceId) {
      await q(
        `insert into device_events (device_id, event_type, note, user_sub, user_name)
         values ($1, 'part_used', $2, $3, $4)`,
        [deviceId, `${Math.abs(change)} × ${stock.item.name} (${stock.item.sku}) ${change > 0 ? "returned to stock from" : "used on"} this device${reason ? `: ${reason}` : ""}`, viewer.sub, viewer.name],
      );
    }
    return {
      id: row.id,
      quantity: after,
      warehouse: warehouseAfter,
      unit_cost: nextCost,
      customer_price: priced.customer_price,
      below_margin: belowTargetMargin(nextCost, priced.customer_price, markupPercent),
    };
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

type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

type DeviceLock = {
  id: number;
  asset_tag: string;
  customer_id: number | null;
  status: DeviceStatus;
  replaced_by_id: number | null;
};

async function lockDevice(q: Query, id: number): Promise<DeviceLock> {
  const [row] = await q<DeviceLock>(
    "select id, asset_tag, customer_id, status, replaced_by_id from devices where id = $1 for update",
    [id],
  );
  if (!row) throw new ValidationError("Device not found");
  return row;
}

async function logDeviceEvent(
  q: Query,
  deviceId: number,
  eventType: string,
  note: string,
  viewer: Viewer,
  statuses?: { from?: string | null; to?: string | null },
) {
  await q(
    `insert into device_events (device_id, event_type, from_status, to_status, note, user_sub, user_name)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [deviceId, eventType, statuses?.from ?? null, statuses?.to ?? null, note, viewer.sub, viewer.name],
  );
}

async function unlinkReplacement(q: Query, retired: DeviceLock, viewer: Viewer) {
  if (!retired.replaced_by_id) return;
  const [successor] = await q<{ id: number; asset_tag: string }>(
    "select id, asset_tag from devices where id = $1",
    [retired.replaced_by_id],
  );
  await q("update devices set replaced_by_id = null, updated_at = now() where id = $1", [retired.id]);
  await logDeviceEvent(q, retired.id, "replacement", `Replacement link to ${successor?.asset_tag ?? "another device"} removed`, viewer);
  if (successor) {
    await logDeviceEvent(q, successor.id, "replacement", `No longer replaces ${retired.asset_tag}`, viewer);
  }
  retired.replaced_by_id = null;
}

async function linkReplacement(q: Query, retiredId: number, successorId: number, viewer: Viewer) {
  if (retiredId === successorId) throw new ValidationError("A device cannot replace itself");
  const first = Math.min(retiredId, successorId);
  const second = Math.max(retiredId, successorId);
  await lockDevice(q, first);
  await lockDevice(q, second);
  const retired = await lockDevice(q, retiredId);
  const successor = await lockDevice(q, successorId);
  if (retired.status !== "retired") throw new ValidationError("Only a retired device can have a replacement");
  if (successor.status === "retired") throw new ValidationError("Pick a device that is not retired");
  if (retired.customer_id !== successor.customer_id) {
    throw new ValidationError("The replacement must belong to the same customer");
  }
  const [taken] = await q<{ asset_tag: string }>(
    "select asset_tag from devices where replaced_by_id = $1 and id <> $2",
    [successorId, retiredId],
  );
  if (taken) throw new ValidationError(`${successor.asset_tag} already replaces ${taken.asset_tag}`);
  if (retired.replaced_by_id === successorId) return;
  if (retired.replaced_by_id) await unlinkReplacement(q, retired, viewer);
  await q("update devices set replaced_by_id = $2, updated_at = now() where id = $1", [retiredId, successorId]);
  await logDeviceEvent(q, retiredId, "replacement", `Replaced by ${successor.asset_tag}`, viewer);
  await logDeviceEvent(q, successorId, "replacement", `Replaces ${retired.asset_tag}`, viewer);
}

/** Rejects a tag another device already uses, ignoring letter case. The unique index still guards races. */
async function requireFreeAssetTag(q: Query, tag: string, exceptId: number | null) {
  const [taken] = await q<{ asset_tag: string }>(
    "select asset_tag from devices where lower(asset_tag) = lower($1) and ($2::int is null or id <> $2) limit 1",
    [tag, exceptId],
  );
  if (taken) throw new ValidationError(`Asset tag ${taken.asset_tag} is already used by another device`);
}

export async function createDevice(body: Body, viewer: Viewer) {
  const f = deviceFields(body);
  if (String(body.status ?? "") === "loaned") {
    throw new ValidationError("Loan a device with Loan to customer so it can be checked in and returned.");
  }
  const status = oneOf(body, "status", MANUAL_DEVICE_STATUSES, "Status");
  const replacesId = integer(body, "replaces_id", { min: 1, label: "Replaces" });
  await optionalRef("customers", f.customer_id);
  return transaction(async (q) => {
    await requireFreeAssetTag(q, f.asset_tag, null);
    let predecessor: DeviceLock | null = null;
    if (replacesId) {
      predecessor = await lockDevice(q, replacesId);
      if (predecessor.customer_id !== f.customer_id) {
        throw new ValidationError("The replacement must belong to the same customer");
      }
      if (status === "retired") throw new ValidationError("A replacement device cannot be created as retired");
    }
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
    if (predecessor) {
      if (predecessor.status !== "retired") {
        await q("update devices set status = 'retired', updated_at = now() where id = $1", [predecessor.id]);
        await logDeviceEvent(q, predecessor.id, "status_change", "Retired for replacement", viewer, {
          from: predecessor.status,
          to: "retired",
        });
      }
      await linkReplacement(q, predecessor.id, row.id, viewer);
    }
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

    if (has(body, "replaced_by_id") && !has(body, "status") && !has(body, "asset_tag")) {
      if (current.status !== "retired") throw new ValidationError("Only a retired device can have a replacement");
      const successorId = integer(body, "replaced_by_id", { min: 1, label: "Replaced by" });
      const retired = await lockDevice(q, id);
      if (successorId === null) await unlinkReplacement(q, retired, viewer);
      else await linkReplacement(q, id, successorId, viewer);
      return { id };
    }

    if (has(body, "status") && !has(body, "asset_tag")) {
      if (String(body.status ?? "") === "loaned") {
        throw new ValidationError("Loan a device with Loan to customer so it can be checked in and returned.");
      }
      const status = oneOf(body, "status", MANUAL_DEVICE_STATUSES, "Status");
      if (status === current.status) throw new ValidationError("Device already has that status");
      const successorId = status === "retired" ? integer(body, "replaced_by_id", { min: 1, label: "Replaced by" }) : null;
      if (has(body, "replaced_by_id") && status !== "retired") {
        throw new ValidationError("A replacement can only be set when retiring a device");
      }
      await q("update devices set status = $2, updated_at = now() where id = $1", [id, status]);
      await q(
        `insert into device_events (device_id, event_type, from_status, to_status, note, user_sub, user_name)
         values ($1, 'status_change', $2, $3, $4, $5, $6)`,
        [id, current.status, status, note, viewer.sub, viewer.name],
      );
      if (current.status === "retired" && status !== "retired") {
        await unlinkReplacement(q, await lockDevice(q, id), viewer);
      }
      if (successorId) await linkReplacement(q, id, successorId, viewer);
      return { id };
    }

    const f = deviceFields(body);
    await requireFreeAssetTag(q, f.asset_tag, id);
    if (f.customer_id !== null) {
      const [c] = await q("select 1 from customers where id = $1", [f.customer_id]);
      if (!c) throw new ValidationError("Unknown customer");
    }
    if (f.customer_id !== (current.customer_id as number | null)) {
      const retired = await lockDevice(q, id);
      if (retired.replaced_by_id) await unlinkReplacement(q, retired, viewer);
      const [asSuccessor] = await q<{ id: number; asset_tag: string }>(
        "select id, asset_tag from devices where replaced_by_id = $1",
        [id],
      );
      if (asSuccessor) await unlinkReplacement(q, await lockDevice(q, asSuccessor.id), viewer);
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
  };
}

export async function createCustomer(body: Body) {
  const f = customerFields(body);
  const row = await one<{ id: number }>(
    `insert into customers (name, contact_name, email, phone, notes)
     values ($1, $2, $3, $4, $5) returning id`,
    [f.name, f.contact_name, f.email, f.phone, f.notes],
  );
  return { id: row!.id };
}

export async function updateCustomer(id: number, body: Body) {
  const f = customerFields(body);
  const row = await one(
    `update customers set name = $2, contact_name = $3, email = $4, phone = $5, notes = $6, updated_at = now()
     where id = $1 returning id`,
    [id, f.name, f.contact_name, f.email, f.phone, f.notes],
  );
  if (!row) throw new ValidationError("Customer not found");
  return { id };
}

export async function deleteCustomer(id: number) {
  const row = await one<{ id: number }>("delete from customers where id = $1 returning id", [id]);
  if (!row) throw new ValidationError("Customer not found");
  return { ok: true, id: row.id };
}
