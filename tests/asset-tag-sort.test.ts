import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { assetTagOrderSql, compareAssetTags } from "../src/lib/asset-tag-order";

async function migrate(db: PGlite) {
  const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) await db.exec(await readFile(`migrations/${file}`, "utf8"));
}

test("asset tags sort by prefix, then by the number after the prefix", () => {
  const tags = ["AT-100000", "AT-99999", "AT-00002", "AT-00010", "BT-00001", "AT-NOTE"];
  assert.deepEqual([...tags].sort(compareAssetTags), ["AT-00002", "AT-00010", "AT-99999", "AT-100000", "AT-NOTE", "BT-00001"]);
});

test("device lists order AT-100000 after AT-99999", async () => {
  const db = new PGlite();
  await migrate(db);
  await db.query("insert into devices (asset_tag) values ('AT-100000'), ('AT-99999'), ('AT-00010'), ('AT-00002')");
  const rows = await db.query<{ asset_tag: string }>(
    `select asset_tag from devices order by ${assetTagOrderSql("asset_tag")}`,
  );
  assert.deepEqual(rows.rows.map((row) => row.asset_tag), ["AT-00002", "AT-00010", "AT-99999", "AT-100000"]);
  await db.close();
});
