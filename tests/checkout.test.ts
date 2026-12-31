import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  carItemsForCheckin,
  checkoutReason,
  checkoutSearchPattern,
  customerIdAfterChoosingDevice,
  matchCheckoutQuery,
  mergeCheckoutLines,
  usedQuantity,
  validateReturnQuantity,
} from "../src/lib/checkout-rules";

async function migratedDb() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("checkout lines merge rescans and reject empty or invalid quantities", () => {
  assert.deepEqual(
    mergeCheckoutLines([
      { item_id: 1, quantity: 1 },
      { item_id: 2, quantity: 3 },
      { item_id: 1, quantity: 2 },
    ]),
    [
      { item_id: 1, quantity: 3, source_location_id: null },
      { item_id: 2, quantity: 3, source_location_id: null },
    ],
  );
  assert.throws(() => mergeCheckoutLines([]), /Scan at least one item/);
  assert.deepEqual(mergeCheckoutLines([], { allowEmpty: true }), []);
  assert.throws(() => mergeCheckoutLines([{ item_id: 1, quantity: 0 }]), /at least 1/);
});

test("checkout name search matches one item and lists several", () => {
  const items = [
    { name: "DisplayPort Cable 6ft", sku: "CAB-DP-6FT", barcode: "111" },
    { name: "Cat6 Patch Cable 7ft", sku: "CAB-C6-7FT", barcode: null },
    { name: "HDMI Cable", sku: "CAB-HDMI", barcode: "222" },
  ];
  assert.equal(checkoutSearchPattern("50%_off"), "%50\\%\\_off%");
  assert.equal(matchCheckoutQuery("cab-dp-6ft", items).exact?.sku, "CAB-DP-6FT");
  assert.equal(matchCheckoutQuery("111", items).exact?.name, "DisplayPort Cable 6ft");
  assert.equal(matchCheckoutQuery("HDMI Cable", items).exact?.sku, "CAB-HDMI");
  assert.equal(matchCheckoutQuery("hdmi", items).exact?.sku, "CAB-HDMI");
  assert.equal(matchCheckoutQuery("cable", items).exact, null);
  assert.deepEqual(
    matchCheckoutQuery("cable", items).matches.map((item) => item.sku),
    ["CAB-DP-6FT", "CAB-C6-7FT", "CAB-HDMI"],
  );
  assert.deepEqual(matchCheckoutQuery(" ", items).matches, []);
});

test("check-in can list remaining items on the car used for the job", () => {
  const stock = [
    { location_id: 7, item_id: 1, name: "HDMI Cable", sku: "CAB-HDMI", barcode: "222", quantity: 2 },
    { location_id: 7, item_id: 2, name: "Patch Cable", sku: "CAB-C6", barcode: "333", quantity: 4 },
    { location_id: 8, item_id: 2, name: "Patch Cable", sku: "CAB-C6", barcode: "333", quantity: 1 },
    { location_id: 7, item_id: 3, name: "Empty bin", sku: "EMPTY", barcode: null, quantity: 0 },
  ];
  assert.deepEqual(
    carItemsForCheckin(stock, 7).map((item) => item.sku),
    ["CAB-HDMI", "CAB-C6"],
  );
  assert.deepEqual(
    carItemsForCheckin(stock, 7, "patch").map((item) => item.item_id),
    [2],
  );
  assert.deepEqual(carItemsForCheckin(stock, 7, "CAB-C6").map((item) => item.sku), ["CAB-C6"]);
  assert.deepEqual(carItemsForCheckin(stock, null, "patch"), []);
  assert.deepEqual(carItemsForCheckin(stock, 8).map((item) => item.quantity), [1]);
});

test("choosing a customer device fills a blank checkout customer", () => {
  assert.equal(customerIdAfterChoosingDevice("", 12), "12");
  assert.equal(customerIdAfterChoosingDevice("7", 12), "7");
  assert.equal(customerIdAfterChoosingDevice("", null), "");
  assert.equal(customerIdAfterChoosingDevice("", undefined), "");
  assert.equal(customerIdAfterChoosingDevice("7", null), "7");
});

test("used quantity is the checkout remainder after returns", () => {
  assert.equal(usedQuantity(5, 2), 3);
  assert.equal(usedQuantity(4, 4), 0);
  assert.equal(checkoutReason("onsite", "", "Riverbend"), "Onsite job · Riverbend");
  assert.equal(checkoutReason("other", "Van restock"), "Van restock");
  assert.throws(() => validateReturnQuantity(2, 3), /Cannot return more/);
  validateReturnQuantity(2, 0);
});

test("checkout tables stay local and reject returning more than was taken", async () => {
  const db = await migratedDb();
  const item = (
    await db.query<{ id: number }>("insert into items (sku, name, quantity) values ('CAB-1', 'Cable', 10) returning id")
  ).rows[0];
  const session = (
    await db.query<{ id: number }>(
      `insert into checkout_sessions (kind, reason, checked_out_by_name)
       values ('other', 'Van restock', 'Dev Viewer') returning id`,
    )
  ).rows[0];
  await db.query(
    "insert into checkout_lines (session_id, item_id, quantity_out) values ($1, $2, 4)",
    [session.id, item.id],
  );
  await assert.rejects(
    db.query("update checkout_lines set quantity_returned = 5 where session_id = $1", [session.id]),
  );
  await db.query("update checkout_lines set quantity_returned = 1 where session_id = $1", [session.id]);
  const line = (
    await db.query<{ quantity_out: number; quantity_returned: number }>(
      "select quantity_out, quantity_returned from checkout_lines where session_id = $1",
      [session.id],
    )
  ).rows[0];
  assert.equal(usedQuantity(line.quantity_out, line.quantity_returned), 3);
  await db.close();
});

test("checkout and check-in write linked local stock movements", async () => {
  const db = await migratedDb();
  const item = (
    await db.query<{ id: number; quantity: number }>(
      "insert into items (sku, name, quantity, barcode) values ('CAB-2', 'HDMI', 6, '111') returning id, quantity",
    )
  ).rows[0];
  const session = (
    await db.query<{ id: number }>(
      `insert into checkout_sessions (kind, reason, reference, checked_out_by_name)
       values ('onsite', 'Onsite job', 'T-200', 'Dev Viewer') returning id`,
    )
  ).rows[0];
  await db.query("update items set quantity = quantity - 3 where id = $1", [item.id]);
  await db.query(
    `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, reference, checkout_session_id, user_name)
     values ($1, 'out', -3, 3, 'Onsite job', 'T-200', $2, 'Dev Viewer')`,
    [item.id, session.id],
  );
  await db.query("insert into checkout_lines (session_id, item_id, quantity_out) values ($1, $2, 3)", [session.id, item.id]);
  await db.query("update items set quantity = quantity + 1 where id = $1", [item.id]);
  await db.query(
    `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, checkout_session_id, user_name)
     values ($1, 'in', 1, 4, 'Returned from checkout', $2, 'Dev Viewer')`,
    [item.id, session.id],
  );
  await db.query("update checkout_lines set quantity_returned = 1 where session_id = $1", [session.id]);
  await db.query(
    "update checkout_sessions set status = 'closed', checked_in_at = now(), checked_in_by_name = 'Dev Viewer' where id = $1",
    [session.id],
  );
  const after = (await db.query<{ quantity: number }>("select quantity from items where id = $1", [item.id])).rows[0];
  const movements = (
    await db.query<{ n: number }>("select count(*)::int as n from stock_movements where checkout_session_id = $1", [session.id])
  ).rows[0];
  const line = (
    await db.query<{ quantity_out: number; quantity_returned: number }>(
      "select quantity_out, quantity_returned from checkout_lines where session_id = $1",
      [session.id],
    )
  ).rows[0];
  assert.equal(after.quantity, 4);
  assert.equal(movements.n, 2);
  assert.equal(usedQuantity(line.quantity_out, line.quantity_returned), 2);
  await db.close();
});
