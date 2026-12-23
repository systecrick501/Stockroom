import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("devices can be marked out for warranty", async () => {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  await db.query("insert into devices (asset_tag, status) values ('AT-00910', 'in_repair')");
  await db.query("update devices set status = 'out_for_warranty' where asset_tag = 'AT-00910'");
  const row = (await db.query<{ status: string }>("select status from devices where asset_tag = 'AT-00910'")).rows[0];
  assert.equal(row.status, "out_for_warranty");
  await assert.rejects(db.query("update devices set status = 'at_vendor' where asset_tag = 'AT-00910'"));
  await db.close();
});
