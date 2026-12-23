import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migrated() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("an unused item can be removed with its initial stock entry", async () => {
  const db = await migrated();
  const item = (await db.query<{ id: number }>("insert into items (sku, name) values ('DEL-1', 'Deletable') returning id")).rows[0];
  await db.query("insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason) values ($1, 'in', 2, 2, 'Initial stock')", [item.id]);
  await db.query("delete from stock_movements where item_id = $1", [item.id]);
  await db.query("delete from items where id = $1", [item.id]);
  const left = await db.query("select 1 from items where id = $1", [item.id]);
  assert.equal(left.rows.length, 0);
  await db.close();
});

test("checkout lines pin an item until those lines are removed", async () => {
  const db = await migrated();
  const kept = (await db.query<{ id: number }>("insert into items (sku, name) values ('KEEP-1', 'Checked out') returning id")).rows[0];
  const session = (await db.query<{ id: number }>("insert into checkout_sessions (kind, checked_out_by_name) values ('onsite', 'Tech') returning id")).rows[0];
  await db.query("insert into checkout_lines (session_id, item_id, quantity_out) values ($1, $2, 1)", [session.id, kept.id]);
  await assert.rejects(db.query("delete from items where id = $1", [kept.id]), /checkout_lines/);
  await db.query("delete from checkout_lines where item_id = $1", [kept.id]);
  await db.query(
    `delete from checkout_sessions
     where id = $1 and loaner_device_id is null
       and not exists (select 1 from checkout_lines where session_id = $1)`,
    [session.id],
  );
  await db.query("delete from items where id = $1", [kept.id]);
  const left = await db.query("select 1 from items where id = $1", [kept.id]);
  assert.equal(left.rows.length, 0);
  await db.close();
});
