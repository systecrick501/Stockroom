import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
async function migratedDb() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("shelf locations exclude cars so the Items filter is not a car-stock lookup", async () => {
  const db = await migratedDb();
  await db.query("insert into locations (name, kind) values ('Review Van', 'car')");
  const shelves = (
    await db.query<{ name: string }>("select name from locations where kind <> 'car' order by name")
  ).rows.map((row) => row.name);
  const cars = (
    await db.query<{ name: string }>("select name from locations where kind = 'car' order by name")
  ).rows.map((row) => row.name);
  assert.equal(cars.includes("Review Van"), true);
  assert.equal(shelves.includes("Review Van"), false);
  assert.equal(shelves.includes("Stockroom – Shelf A"), true);
});
