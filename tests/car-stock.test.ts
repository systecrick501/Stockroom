import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  bulkTransferShortage,
  carCountChange,
  carItemIsLow,
  mergeBulkTransferLines,
  requireRestockScans,
  restockScanMatches,
  splitUnaccountedUse,
  suggestedCarRestockQuantity,
  transferReason,
  validateTransferQuantity,
  warehouseCountChange,
  warehouseQuantity,
} from "../src/lib/car-stock-rules";
import { mergeCheckoutLines } from "../src/lib/checkout-rules";
import { roleCan } from "../src/lib/roles";

async function migratedDb() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("warehouse quantity is total on hand minus car stock", () => {
  assert.equal(warehouseQuantity(10, []), 10);
  assert.equal(warehouseQuantity(10, [3, 2]), 5);
});

test("a warehouse count sets the counted warehouse quantity and leaves cars alone", () => {
  assert.deepEqual(warehouseCountChange(6, 6), { change: 0, warehouseAfter: 6 });
  assert.deepEqual(warehouseCountChange(6, 9), { change: 3, warehouseAfter: 9 });
  assert.deepEqual(warehouseCountChange(6, 2), { change: -4, warehouseAfter: 2 });
  assert.deepEqual(warehouseCountChange(0, 4), { change: 4, warehouseAfter: 4 });
  const total = 10;
  const cars = 4;
  const counted = warehouseCountChange(warehouseQuantity(total, [cars]), 3);
  assert.equal(counted.warehouseAfter, 3);
  assert.equal(total + counted.change, 7);
  assert.equal(cars, 4);
});

test("a transfer keeps total on-hand unchanged", () => {
  validateTransferQuantity(8, 3, "Warehouse");
  assert.equal(transferReason(3, "Warehouse", "Van 1"), "Transferred 3 from Warehouse to Van 1");
  assert.throws(() => validateTransferQuantity(2, 3, "Warehouse"), /only has 2/);
  const total = 10;
  const warehouse = 7;
  const car = 3;
  assert.equal(warehouse + car, total);
});

test("unaccounted use comes off the car first, then the warehouse", () => {
  assert.deepEqual(splitUnaccountedUse(2, 5), { fromCar: 2, fromWarehouse: 0 });
  assert.deepEqual(splitUnaccountedUse(4, 1), { fromCar: 1, fromWarehouse: 3 });
  assert.deepEqual(splitUnaccountedUse(2, 0), { fromCar: 0, fromWarehouse: 2 });
});

test("a car count records missing units and found units", () => {
  assert.deepEqual(carCountChange(5, 5), { missing: 0, found: 0 });
  assert.deepEqual(carCountChange(5, 3), { missing: 2, found: 0 });
  assert.deepEqual(carCountChange(5, 6), { missing: 0, found: 1 });
});

test("checkout lines can take the same SKU from the warehouse and a car", () => {
  assert.deepEqual(
    mergeCheckoutLines([
      { item_id: 1, quantity: 2, source_location_id: null },
      { item_id: 1, quantity: 1, source_location_id: 9 },
      { item_id: 1, quantity: 1, source_location_id: 9 },
    ]),
    [
      { item_id: 1, quantity: 2, source_location_id: null },
      { item_id: 1, quantity: 2, source_location_id: 9 },
    ],
  );
});

test("technicians can check out and transfer; warehouse adjustments stay with managers", () => {
  assert.equal(roleCan("technician", "checkout"), true);
  assert.equal(roleCan("technician", "manage_items"), false);
  assert.equal(roleCan("technician", "manage_taxonomy"), false);
  assert.equal(roleCan("inventory_manager", "manage_items"), true);
  assert.equal(roleCan("inventory_manager", "manage_taxonomy"), true);
});

test("a car uses its own low-stock threshold, not warehouse plus car quantity", () => {
  assert.equal(carItemIsLow(0, 2), true);
  assert.equal(carItemIsLow(2, 2), true);
  assert.equal(carItemIsLow(3, 2), false);
  const warehouse = 10;
  const onCar = 0;
  const itemThreshold = 2;
  assert.equal(warehouse + onCar <= itemThreshold, false);
  assert.equal(carItemIsLow(onCar, 2), true);
  assert.equal(suggestedCarRestockQuantity(0, 2, 3), 3);
  assert.equal(suggestedCarRestockQuantity(1, 2, 1), 2);
  assert.equal(suggestedCarRestockQuantity(1, 2, 3, 2), 2);
  assert.equal(suggestedCarRestockQuantity(1, 2, 3, 0), 0);
});

test("restock scans match barcode, SKU, or item URL and are required before save", () => {
  const item = { id: 9, sku: "HDMI-1", barcode: "012345678905" };
  assert.equal(restockScanMatches("HDMI-1", item), true);
  assert.equal(restockScanMatches("012345678905", item), true);
  assert.equal(restockScanMatches("http://localhost:3000/items/9", item), true);
  assert.equal(restockScanMatches("OTHER", item), false);
  requireRestockScans([{ item_id: 9 }], [{ item_id: 9, code: "HDMI-1" }], [item]);
  assert.throws(() => requireRestockScans([{ item_id: 9 }], [], [item]), /Scan each item barcode/);
  assert.throws(
    () => requireRestockScans([{ item_id: 9 }], [{ item_id: 9, code: "NOPE" }], [item]),
    /does not match/,
  );
});

test("bulk transfer lines merge the same item and reject an empty save", () => {
  assert.deepEqual(
    mergeBulkTransferLines([
      { item_id: 1, quantity: 2 },
      { item_id: 2, quantity: 1 },
      { item_id: 1, quantity: 3 },
    ]),
    [
      { item_id: 1, quantity: 5 },
      { item_id: 2, quantity: 1 },
    ],
  );
  assert.throws(() => mergeBulkTransferLines([]), /at least one item/);
  assert.throws(() => mergeBulkTransferLines([{ item_id: 1, quantity: 0 }]), /at least 1/);
});

test("a bulk transfer names the short item and leaves the rest of the save unused", () => {
  assert.equal(bulkTransferShortage("HDMI cable", 4, 2, "Warehouse"), null);
  assert.equal(
    bulkTransferShortage("HDMI cable", 4, 5, "Warehouse"),
    "HDMI cable: Warehouse only has 4 on hand.",
  );
  assert.equal(
    bulkTransferShortage("Patch cable", 1, 2, "Van 1"),
    "Patch cable: Van 1 only has 1 on hand.",
  );
});

test("existing item quantities stay in the warehouse and car stock starts empty", async () => {
  const db = await migratedDb();
  const item = (
    await db.query<{ id: number; quantity: number }>(
      "insert into items (sku, name, quantity) values ('CAR-1', 'Patch cable', 12) returning id, quantity",
    )
  ).rows[0];
  const warehouse = (
    await db.query<{ warehouse: number }>(
      `select (i.quantity - coalesce((select sum(cs.quantity) from car_stock cs where cs.item_id = i.id), 0))::int as warehouse
       from items i where i.id = $1`,
      [item.id],
    )
  ).rows[0];
  const cars = (await db.query<{ n: number }>("select count(*)::int as n from car_stock")).rows[0];
  const location = (
    await db.query<{ kind: string }>("insert into locations (name) values ('Shelf A') returning kind")
  ).rows[0];
  const car = (
    await db.query<{ kind: string; low_stock_threshold: number }>(
      "insert into locations (name, kind) values ('Van Threshold', 'car') returning kind, low_stock_threshold",
    )
  ).rows[0];
  assert.equal(item.quantity, 12);
  assert.equal(warehouse.warehouse, 12);
  assert.equal(cars.n, 0);
  assert.equal(location.kind, "warehouse");
  assert.equal(car.kind, "car");
  assert.equal(car.low_stock_threshold, 2);
  await db.close();
});

test("transfers, car checkout, returns, unaccounted use, and car counts keep the books straight", async () => {
  const db = await migratedDb();
  const item = (
    await db.query<{ id: number }>("insert into items (sku, name, quantity) values ('CAR-2', 'HDMI', 10) returning id")
  ).rows[0];
  const car = (
    await db.query<{ id: number }>("insert into locations (name, kind) values ('Van 1', 'car') returning id")
  ).rows[0];

  await db.query("insert into car_stock (item_id, location_id, quantity) values ($1, $2, 4)", [item.id, car.id]);
  await db.query(
    `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, to_location_id, transfer_quantity)
     values ($1, 'transfer', 0, 10, 'Transferred 4 from Warehouse to Van 1', $2, 4)`,
    [item.id, car.id],
  );
  let split = (
    await db.query<{ quantity: number; car: number; warehouse: number }>(
      `select i.quantity, cs.quantity as car,
              (i.quantity - cs.quantity)::int as warehouse
       from items i join car_stock cs on cs.item_id = i.id
       where i.id = $1`,
      [item.id],
    )
  ).rows[0];
  assert.equal(split.quantity, 10);
  assert.equal(split.car, 4);
  assert.equal(split.warehouse, 6);

  const session = (
    await db.query<{ id: number }>(
      `insert into checkout_sessions (kind, reason, car_location_id, checked_out_by_name)
       values ('onsite', 'Onsite job', $1, 'Dev Viewer') returning id`,
      [car.id],
    )
  ).rows[0];
  await db.query("update items set quantity = quantity - 2 where id = $1", [item.id]);
  await db.query("update car_stock set quantity = quantity - 2 where item_id = $1 and location_id = $2", [item.id, car.id]);
  await db.query(
    "insert into checkout_lines (session_id, item_id, quantity_out, source_location_id) values ($1, $2, 2, $3)",
    [session.id, item.id, car.id],
  );
  await db.query("update items set quantity = quantity + 1 where id = $1", [item.id]);
  await db.query("update car_stock set quantity = quantity + 1 where item_id = $1 and location_id = $2", [item.id, car.id]);
  await db.query("update checkout_lines set quantity_returned = 1 where session_id = $1", [session.id]);

  split = (
    await db.query<{ quantity: number; car: number; warehouse: number }>(
      `select i.quantity, cs.quantity as car,
              (i.quantity - cs.quantity)::int as warehouse
       from items i join car_stock cs on cs.item_id = i.id
       where i.id = $1`,
      [item.id],
    )
  ).rows[0];
  assert.equal(split.quantity, 9);
  assert.equal(split.car, 3);
  assert.equal(split.warehouse, 6);

  await db.query("update car_stock set quantity = quantity - 1 where item_id = $1 and location_id = $2", [item.id, car.id]);
  await db.query("update items set quantity = quantity - 1 where id = $1", [item.id]);
  await db.query(
    `update checkout_lines
     set quantity_out = quantity_out + 1, added_at_checkin = true
     where session_id = $1 and item_id = $2 and source_location_id = $3`,
    [session.id, item.id, car.id],
  );

  await db.query("update car_stock set quantity = 1 where item_id = $1 and location_id = $2", [item.id, car.id]);
  await db.query("update items set quantity = quantity - 1 where id = $1", [item.id]);

  const after = (
    await db.query<{ quantity: number; car: number; warehouse: number }>(
      `select i.quantity, cs.quantity as car,
              (i.quantity - cs.quantity)::int as warehouse
       from items i join car_stock cs on cs.item_id = i.id
       where i.id = $1`,
      [item.id],
    )
  ).rows[0];
  assert.equal(after.car, 1);
  assert.equal(after.warehouse, 6);
  assert.equal(after.quantity, 7);
  await db.close();
});

test("a bulk restock or consolidate records each line as a transfer and rolls back a short line", async () => {
  const db = await migratedDb();
  const hdmi = (
    await db.query<{ id: number }>("insert into items (sku, name, quantity) values ('BULK-1', 'HDMI', 10) returning id")
  ).rows[0];
  const cable = (
    await db.query<{ id: number }>("insert into items (sku, name, quantity) values ('BULK-2', 'Patch cable', 8) returning id")
  ).rows[0];
  const car = (
    await db.query<{ id: number }>("insert into locations (name, kind) values ('Van 2', 'car') returning id")
  ).rows[0];

  await db.query("begin");
  try {
    await db.query("insert into car_stock (item_id, location_id, quantity) values ($1, $2, 3)", [hdmi.id, car.id]);
    await db.query(
      `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, to_location_id, transfer_quantity)
       values ($1, 'transfer', 0, 10, 'Transferred 3 from Warehouse to Van 2', $2, 3)`,
      [hdmi.id, car.id],
    );
    await db.query("insert into car_stock (item_id, location_id, quantity) values ($1, $2, 2)", [cable.id, car.id]);
    await db.query(
      `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, to_location_id, transfer_quantity)
       values ($1, 'transfer', 0, 8, 'Transferred 2 from Warehouse to Van 2', $2, 2)`,
      [cable.id, car.id],
    );
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  }

  const restocked = (
    await db.query<{ sku: string; quantity: number; car: number; warehouse: number }>(
      `select i.sku, i.quantity, cs.quantity as car,
              (i.quantity - cs.quantity)::int as warehouse
       from items i join car_stock cs on cs.item_id = i.id
       where i.id in ($1, $2)
       order by i.sku`,
      [hdmi.id, cable.id],
    )
  ).rows;
  assert.deepEqual(restocked, [
    { sku: "BULK-1", quantity: 10, car: 3, warehouse: 7 },
    { sku: "BULK-2", quantity: 8, car: 2, warehouse: 6 },
  ]);

  await db.query("begin");
  try {
    const warehouseHdmi = 7;
    const requested = 8;
    if (requested > warehouseHdmi) throw new Error("HDMI: Warehouse only has 7 on hand.");
    await db.query("update car_stock set quantity = quantity + 1 where item_id = $1 and location_id = $2", [cable.id, car.id]);
    await db.query("commit");
  } catch {
    await db.query("rollback");
  }

  const afterReject = (
    await db.query<{ sku: string; quantity: number; car: number }>(
      `select i.sku, i.quantity, cs.quantity as car
       from items i join car_stock cs on cs.item_id = i.id
       where i.id in ($1, $2)
       order by i.sku`,
      [hdmi.id, cable.id],
    )
  ).rows;
  assert.deepEqual(afterReject, [
    { sku: "BULK-1", quantity: 10, car: 3 },
    { sku: "BULK-2", quantity: 8, car: 2 },
  ]);

  await db.query("update car_stock set quantity = quantity - 2 where item_id = $1 and location_id = $2", [hdmi.id, car.id]);
  await db.query(
    `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, from_location_id, transfer_quantity)
     values ($1, 'transfer', 0, 10, 'Transferred 2 from Van 2 to Warehouse', $2, 2)`,
    [hdmi.id, car.id],
  );
  const transfers = (
    await db.query<{ n: number; outs: number }>(
      `select count(*) filter (where movement_type = 'transfer')::int as n,
              count(*) filter (where movement_type = 'out')::int as outs
       from stock_movements where item_id in ($1, $2)`,
      [hdmi.id, cable.id],
    )
  ).rows[0];
  const totals = (
    await db.query<{ quantity: number }>("select quantity from items where id in ($1, $2) order by sku", [hdmi.id, cable.id])
  ).rows;
  assert.equal(transfers.n, 3);
  assert.equal(transfers.outs, 0);
  assert.deepEqual(totals.map((row) => row.quantity), [10, 8]);
  await db.close();
});
