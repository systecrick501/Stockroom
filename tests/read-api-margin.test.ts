import assert from "node:assert/strict";
import test from "node:test";
import { createApiKey, resolveApiKeyViewer } from "../src/lib/api-keys";
import { buildReport } from "../src/lib/csv";
import { sql } from "../src/lib/db";
import { listItems, lowStockItems, type ItemRow } from "../src/lib/queries";
import { publicItem, publicItems, publicLookupItems } from "../src/lib/read-api";
import type { Viewer } from "../src/lib/request-auth";

process.env.STOCKROOM_PGLITE_MEMORY = "1";

function viewer(partial: Partial<Viewer> & Pick<Viewer, "id" | "role">): Viewer {
  return {
    sub: `user:${partial.id}`,
    name: partial.name ?? "Test User",
    email: partial.email ?? `user${partial.id}@example.com`,
    kind: "person",
    assignedRole: partial.role,
    active: partial.active ?? true,
    preview: false,
    simulated: false,
    authMethod: "api_key",
    mustChangePassword: false,
    ...partial,
  };
}

async function insertUser(role: string, email: string): Promise<number> {
  const rows = await sql<{ id: number }>(
    `insert into app_users (sub, email, name, kind, role, active)
     values ($1, $2, $3, 'person', $4, true)
     returning id`,
    [`test:${email}`, email, email.split("@")[0], role],
  );
  return rows[0].id;
}

async function insertItem(fields: {
  sku: string;
  name: string;
  unit_cost: number;
  customer_price: number;
  quantity?: number;
  reorder_threshold?: number;
}): Promise<number> {
  const rows = await sql<{ id: number }>(
    `insert into items (sku, name, quantity, reorder_threshold, reorder_quantity, unit_cost, customer_price)
     values ($1, $2, $3, $4, 0, $5, $6)
     returning id`,
    [
      fields.sku,
      fields.name,
      fields.quantity ?? 10,
      fields.reorder_threshold ?? 1,
      fields.unit_cost,
      fields.customer_price,
    ],
  );
  return rows[0].id;
}

function assertNoCostOrPercent(row: Record<string, unknown>) {
  assert.equal("unit_cost" in row, false);
  assert.equal("markup" in row, false);
  assert.equal("markup_percent" in row, false);
  assert.equal("target_markup_percent" in row, false);
  assert.equal("margin_percent" in row, false);
}

test("read-only and technician item payloads include below_margin and omit unit cost and margin percent", async () => {
  const underId = await insertItem({
    sku: "MRG-UNDER",
    name: "Under margin cable",
    unit_cost: 10,
    customer_price: 11,
  });
  const okId = await insertItem({
    sku: "MRG-OK",
    name: "Healthy margin cable",
    unit_cost: 10,
    customer_price: 12,
  });
  const readerId = await insertUser("viewer", "reader-margin@example.com");
  const techId = await insertUser("technician", "tech-margin@example.com");
  const managerId = await insertUser("inventory_manager", "manager-margin@example.com");
  const reader = viewer({ id: readerId, role: "viewer" });
  const tech = viewer({ id: techId, role: "technician" });
  const manager = viewer({ id: managerId, role: "inventory_manager" });

  const items = await listItems({ q: "margin cable" });
  const under = items.find((item) => item.id === underId);
  const ok = items.find((item) => item.id === okId);
  assert.ok(under);
  assert.ok(ok);

  for (const roleViewer of [reader, tech]) {
    const flagged = await publicItems([under, ok], roleViewer);
    const underPublic = flagged.find((item) => item.id === underId)!;
    const okPublic = flagged.find((item) => item.id === okId)!;
    assert.equal(underPublic.below_margin, true);
    assert.equal(okPublic.below_margin, false);
    assert.equal(underPublic.customer_price, 11);
    assertNoCostOrPercent(underPublic as unknown as Record<string, unknown>);
    assertNoCostOrPercent(okPublic as unknown as Record<string, unknown>);
    const detail = await publicItem(under, roleViewer);
    assert.equal(detail.below_margin, true);
    assertNoCostOrPercent(detail as unknown as Record<string, unknown>);
  }

  const managerItems = await publicItems([under], manager);
  assert.equal(managerItems[0].below_margin, true);
  assert.equal("unit_cost" in managerItems[0], true);
});

test("a read-only key can list under-threshold items and still see low-stock alerts", async () => {
  const adminId = await insertUser("admin", "admin-margin-list@example.com");
  const readerId = await insertUser("viewer", "reader-margin-list@example.com");
  const admin = viewer({ id: adminId, role: "admin", authMethod: "session" });
  const created = await createApiKey({ user_id: readerId, name: "Margin bot" }, admin);
  const resolved = await resolveApiKeyViewer(created.key);
  assert.ok(resolved);
  assert.equal(resolved.role, "viewer");

  const underId = await insertItem({
    sku: "MRG-LIST-UNDER",
    name: "List under item",
    unit_cost: 20,
    customer_price: 21,
    quantity: 2,
    reorder_threshold: 5,
  });
  const lowOkId = await insertItem({
    sku: "MRG-LIST-LOW",
    name: "List low healthy item",
    unit_cost: 20,
    customer_price: 30,
    quantity: 1,
    reorder_threshold: 4,
  });
  await insertItem({
    sku: "MRG-LIST-OK",
    name: "List healthy item",
    unit_cost: 20,
    customer_price: 30,
    quantity: 20,
    reorder_threshold: 2,
  });

  const underList = await publicItems(await listItems({ margin: true, q: "List " }), resolved);
  assert.equal(underList.some((item) => item.id === underId), true);
  assert.equal(underList.every((item) => item.below_margin === true), true);
  assert.equal(underList.every((item) => !("unit_cost" in item)), true);

  const low = await publicItems(await lowStockItems(), resolved);
  assert.equal(low.some((item) => item.id === underId), true);
  assert.equal(low.some((item) => item.id === lowOkId), true);
  const lowHealthy = low.find((item) => item.id === lowOkId)!;
  assert.equal(lowHealthy.below_margin, false);
  assert.equal("unit_cost" in lowHealthy, false);

  const lookup = await publicLookupItems(
    [
      {
        id: underId,
        sku: "MRG-LIST-UNDER",
        name: "List under item",
        quantity: 2,
        reorder_threshold: 5,
        customer_price: 21,
        unit_cost: 20,
        barcode: null,
        location: null,
        warehouse_quantity: 2,
      },
    ],
    resolved,
  );
  assert.equal(lookup[0].below_margin, true);
  assert.equal("unit_cost" in lookup[0], false);
});

test("read-only CSV can filter under-threshold items without unit cost or the margin percent", async () => {
  await insertItem({
    sku: "MRG-CSV-UNDER",
    name: "CSV under item",
    unit_cost: 10,
    customer_price: 11,
  });
  await insertItem({
    sku: "MRG-CSV-OK",
    name: "CSV healthy item",
    unit_cost: 10,
    customer_price: 15,
  });

  const filtered = await buildReport("stock-levels", new URLSearchParams("margin=1&q=CSV "), false);
  const header = filtered.split("\r\n")[0];
  assert.match(header, /Customer price/);
  assert.match(header, /Below margin/);
  assert.doesNotMatch(header, /Unit cost/);
  assert.doesNotMatch(header, /Below 20%/);
  assert.doesNotMatch(header, /Markup/);
  assert.match(filtered, /MRG-CSV-UNDER/);
  assert.doesNotMatch(filtered, /MRG-CSV-OK/);
  assert.match(filtered, /,yes|,yes\r/);

  const all = await buildReport("stock-levels", new URLSearchParams("q=CSV "), false);
  assert.match(all, /MRG-CSV-UNDER/);
  assert.match(all, /MRG-CSV-OK/);
  assert.match(all, /Below margin/);
});

test("custom margin percent still flags items without returning the percent", async () => {
  await sql(
    `insert into app_settings (key, value) values ('target_markup_percent', '25')
     on conflict (key) do update set value = excluded.value`,
  );
  const id = await insertItem({
    sku: "MRG-CUSTOM",
    name: "Custom margin item",
    unit_cost: 10,
    customer_price: 12,
  });
  const readerId = await insertUser("viewer", "reader-custom-margin@example.com");
  const reader = viewer({ id: readerId, role: "viewer" });
  const item = (await listItems({ q: "Custom margin item" })).find((row: ItemRow) => row.id === id);
  assert.ok(item);
  const published = await publicItem(item, reader);
  assert.equal(published.below_margin, true);
  assertNoCostOrPercent(published as unknown as Record<string, unknown>);
  const encoded = JSON.stringify(published);
  assert.doesNotMatch(encoded, /target_markup/);
  assert.doesNotMatch(encoded, /"25"/);
  await sql(`update app_settings set value = '20' where key = 'target_markup_percent'`);
});
