import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migrate(db: PGlite, upTo = "999") {
  const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql") && f < upTo).sort();
  for (const file of files) await db.exec(await readFile(`migrations/${file}`, "utf8"));
}

test("asset tags that differ only by letter case are refused", async () => {
  const db = new PGlite();
  await migrate(db);
  await db.query("insert into devices (asset_tag) values ('AT-00101')");
  await assert.rejects(db.query("insert into devices (asset_tag) values ('at-00101')"), /devices_asset_tag_lower_key/);
  await db.query("insert into devices (asset_tag) values ('AT-00102')");
  await db.close();
});

test("the case-insensitive index stops and names existing tags that differ only by case", async () => {
  const db = new PGlite();
  await migrate(db, "012");
  await db.query("insert into devices (asset_tag) values ('AT-00101'), ('at-00101')");
  await assert.rejects(
    db.exec(await readFile("migrations/012_asset_tag_case.sql", "utf8")),
    /Rename asset tags that differ only by letter case before this update: AT-00101/,
  );
  await db.close();
});
