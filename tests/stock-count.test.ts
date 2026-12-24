import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { warehouseCountChange, warehouseQuantity } from "../src/lib/car-stock-rules";

async function migratedDb() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("a nested settings read during a local transaction never finishes", async () => {
  const db = new PGlite();
  await db.exec("create table app_settings (key text primary key, value text not null)");
  const hung = db.transaction(async (tx) => {
    await tx.query("select value from app_settings where key = 'target_markup_percent'");
    const nested = db.query("select value from app_settings where key = 'target_markup_percent'");
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("nested query timed out")), 500));
    await Promise.race([nested, timeout]);
  });
  await assert.rejects(hung, /nested query timed out/);
  await db.close();
});

test("reading the margin setting before a count transaction still lets the count save", async () => {
  const db = await migratedDb();
  await db.query("insert into app_settings (key, value) values ('target_markup_percent', '20') on conflict (key) do update set value = excluded.value");
  const markup = (await db.query<{ value: string }>("select value from app_settings where key = 'target_markup_percent'")).rows[0];
  assert.equal(markup.value, "20");

  const item = (await db.query<{ id: number }>("insert into items (sku, name, quantity) values ('COUNT-1', 'Count probe', 0) returning id")).rows[0];
  const car = (await db.query<{ id: number }>("insert into locations (name, kind) values ('Count van', 'car') returning id")).rows[0];
  await db.query("update items set quantity = 10 where id = $1", [item.id]);
  await db.query("insert into car_stock (item_id, location_id, quantity) values ($1, $2, 4)", [item.id, car.id]);

  await db.transaction(async (tx) => {
    const current = (await tx.query<{ quantity: number }>("select quantity from items where id = $1", [item.id])).rows[0];
    const cars = (await tx.query<{ quantity: number }>("select quantity from car_stock where item_id = $1", [item.id])).rows;
    const warehouse = warehouseQuantity(current.quantity, cars.map((row) => row.quantity));
    const counted = warehouseCountChange(warehouse, 3);
    const after = current.quantity + counted.change;
    await tx.query("update items set quantity = $2 where id = $1", [item.id, after]);
    await tx.query(
      `insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason)
       values ($1, 'adjust', $2, $3, 'Cycle count')`,
      [item.id, counted.change, after],
    );
  });

  const split = (
    await db.query<{ quantity: number; car: number; warehouse: number }>(
      `select i.quantity, cs.quantity as car, (i.quantity - cs.quantity)::int as warehouse
       from items i join car_stock cs on cs.item_id = i.id
       where i.id = $1`,
      [item.id],
    )
  ).rows[0];
  assert.equal(split.warehouse, 3);
  assert.equal(split.car, 4);
  assert.equal(split.quantity, 7);

  const movement = (
    await db.query<{ movement_type: string; quantity_change: number; quantity_after: number; reason: string }>(
      "select movement_type, quantity_change, quantity_after, reason from stock_movements where item_id = $1",
      [item.id],
    )
  ).rows[0];
  assert.equal(movement.movement_type, "adjust");
  assert.equal(movement.quantity_change, -3);
  assert.equal(movement.quantity_after, 7);
  assert.equal(movement.reason, "Cycle count");
  await db.close();
});
