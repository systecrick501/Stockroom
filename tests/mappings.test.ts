import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  customerIsMapped,
  mappedCustomerId,
  requireMappedIds,
  type CompanyMapping,
} from "../src/lib/mapping-rules";

const halo = (over: Partial<CompanyMapping> = {}): CompanyMapping => ({
  customerId: 1,
  provider: "halo",
  remoteId: 10,
  remoteName: "Riverbend",
  enabled: true,
  ...over,
});

test("no enabled mappings fail closed and disabled rows are ignored", () => {
  assert.throws(() => requireMappedIds("halo", []), /No HaloPSA company mappings/);
  assert.throws(
    () => requireMappedIds("halo", [halo({ enabled: false })]),
    /No HaloPSA company mappings/,
  );
  assert.throws(() => requireMappedIds("ninja", [halo()]), /No NinjaOne company mappings/);
});

test("enabled mappings fail closed when an ID is missing or a name or ID is ambiguous", () => {
  assert.throws(() => requireMappedIds("halo", [halo({ remoteId: null })]), /missing an ID/);
  assert.throws(
    () => requireMappedIds("halo", [halo(), halo({ customerId: 2, remoteName: "Other" })]),
    /mapped to more than one customer/,
  );
  assert.throws(
    () =>
      requireMappedIds("halo", [
        halo(),
        halo({ customerId: 2, remoteId: 11, remoteName: "riverbend" }),
      ]),
    /mapped to more than one customer/,
  );
});

test("in-scope checks only accept mapped remote IDs and customers", () => {
  const scope = requireMappedIds("halo", [
    halo(),
    halo({ customerId: 2, remoteId: 22, remoteName: "Harbor", enabled: false }),
  ]);
  assert.equal(mappedCustomerId(scope, 10), 1);
  assert.equal(mappedCustomerId(scope, 22), null);
  assert.equal(mappedCustomerId(scope, null), null);
  assert.equal(customerIsMapped(scope, 1), true);
  assert.equal(customerIsMapped(scope, 2), false);
});

test("mapping table starts empty and rejects duplicate remote IDs or enabled rows without an ID", async () => {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  const count = (await db.query<{ n: number }>("select count(*)::int as n from company_mappings")).rows[0];
  assert.equal(count.n, 0);
  const customer = (await db.query<{ id: number }>("insert into customers (name) values ('Riverbend') returning id")).rows[0];
  const other = (await db.query<{ id: number }>("insert into customers (name) values ('Harbor') returning id")).rows[0];
  await db.query(
    "insert into company_mappings (customer_id, provider, remote_id, remote_name, enabled) values ($1, 'halo', 10, 'Riverbend Halo', true)",
    [customer.id],
  );
  await assert.rejects(
    db.query(
      "insert into company_mappings (customer_id, provider, remote_id, remote_name, enabled) values ($1, 'halo', 10, 'Harbor Halo', true)",
      [other.id],
    ),
  );
  await assert.rejects(
    db.query(
      "insert into company_mappings (customer_id, provider, remote_name, enabled) values ($1, 'ninja', 'Harbor Ninja', true)",
      [other.id],
    ),
  );
  await db.close();
});
