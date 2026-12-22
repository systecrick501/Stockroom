import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseInstanceUrl } from "../src/lib/instance-url";
import { deriveKey, open, seal } from "../src/lib/secret-box";

test("API secrets round-trip only with the same key and provider, and tampering fails", () => {
  const key = deriveKey(randomBytes(32).toString("hex"));
  const sealed = seal("s3cret-value", key, "ninja");
  assert.ok(!sealed.includes("s3cret-value"));
  assert.notEqual(sealed, seal("s3cret-value", key, "ninja"));
  assert.equal(open(sealed, key, "ninja"), "s3cret-value");
  assert.throws(() => open(sealed, key, "halo"));
  assert.throws(() => open(sealed, deriveKey(randomBytes(32).toString("hex")), "ninja"));
  const parts = sealed.split(".");
  parts[3] = Buffer.from("other").toString("base64url");
  assert.throws(() => open(parts.join("."), key, "ninja"));
  assert.throws(() => deriveKey("short"));
});

test("instance URLs accept regions and public HTTPS hosts, never internal addresses", () => {
  assert.equal(parseInstanceUrl("ninja", "US2"), "https://us2.ninjarmm.com");
  assert.equal(parseInstanceUrl("ninja", "app.ninjarmm.com"), "https://app.ninjarmm.com");
  assert.equal(parseInstanceUrl("halo", "https://systec.halopsa.com/api/"), "https://systec.halopsa.com");
  for (const bad of ["http://app.ninjarmm.com", "localhost", "https://127.0.0.1", "https://169.254.169.254", "https://[::1]", "db", "https://db.internal", "https://a:b@app.ninjarmm.com", ""]) {
    assert.throws(() => parseInstanceUrl("ninja", bad), bad);
  }
  assert.equal(parseInstanceUrl("ninja", "http://localhost:4011", true), "http://localhost:4011");
});

test("demo cleanup removes seeded records and keeps everything added later", async () => {
  const db = new PGlite();
  const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
  const run = async (file: string) => {
    const migration = await readFile(`migrations/${file}`, "utf8");
    await db.transaction((tx) => tx.exec(migration));
  };
  for (const file of files.filter((f) => f < "010")) await run(file);
  await db.exec(`
    insert into customers (name) values ('Real Customer');
    insert into items (sku, name, quantity) values ('REAL-1', 'Real item', 5);
    insert into devices (asset_tag, customer_id, make) values ('AT-90001', (select id from customers where name = 'Real Customer'), 'Dell');
    insert into checkout_sessions (kind) values ('onsite'), ('onsite');
    insert into checkout_lines (session_id, item_id, quantity_out) values
      (1, (select id from items where sku = 'NET-U6-PRO'), 1),
      (2, (select id from items where sku = 'NET-U6-PRO'), 1),
      (2, (select id from items where sku = 'REAL-1'), 1);
    update customers set ninja_org_id = 7 where name = 'Harbor Law Partners';
  `);
  for (const file of files.filter((f) => f >= "010")) await run(file);
  const names = async (query: string) => (await db.query<{ v: string }>(query)).rows.map((r) => r.v);
  assert.deepEqual(await names("select name as v from customers order by name"), ["Harbor Law Partners", "Real Customer"]);
  assert.deepEqual(await names("select sku as v from items"), ["REAL-1"]);
  assert.deepEqual(await names("select asset_tag as v from devices"), ["AT-90001"]);
  assert.deepEqual(await names("select id::text as v from checkout_sessions"), ["2"]);
  assert.deepEqual(await names("select count(*)::text as v from stock_movements"), ["0"]);
  assert.equal((await names("select name as v from categories")).length, 8);
  await db.close();
});
