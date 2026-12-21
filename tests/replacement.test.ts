import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migratedDb() {
  const db = new PGlite();
  const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) await db.exec(await readFile(`migrations/${file}`, "utf8"));
  return db;
}

test("replacement links are unique, cannot point at the same device, and stay on the devices table", async () => {
  const db = await migratedDb();
  const customer = (await db.query<{ id: number }>("insert into customers (name) values ('Riverbend') returning id")).rows[0];
  const retired = (
    await db.query<{ id: number }>(
      "insert into devices (asset_tag, customer_id, status) values ('AT-00901', $1, 'retired') returning id",
      [customer.id],
    )
  ).rows[0];
  const successor = (
    await db.query<{ id: number }>(
      "insert into devices (asset_tag, customer_id, status) values ('AT-00902', $1, 'active') returning id",
      [customer.id],
    )
  ).rows[0];
  const other = (
    await db.query<{ id: number }>(
      "insert into devices (asset_tag, customer_id, status) values ('AT-00903', $1, 'retired') returning id",
      [customer.id],
    )
  ).rows[0];

  await db.query("update devices set replaced_by_id = $2 where id = $1", [retired.id, successor.id]);
  const linked = (
    await db.query<{ replaced_by_id: number }>("select replaced_by_id from devices where id = $1", [retired.id])
  ).rows[0];
  assert.equal(linked.replaced_by_id, successor.id);

  await assert.rejects(db.query("update devices set replaced_by_id = $2 where id = $1", [other.id, successor.id]));
  await assert.rejects(db.query("update devices set replaced_by_id = id where id = $1", [retired.id]));

  const columns = (
    await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'devices' and column_name = 'replaced_by_id'",
    )
  ).rows;
  assert.equal(columns.length, 1);
  await db.close();
});
