import assert from "node:assert/strict";
import test from "node:test";
import { generateApiKey, hashApiKey, looksLikeApiKey, readBearerToken } from "../src/lib/api-key-crypto";
import { createApiKey, listApiKeys, resolveApiKeyViewer, revokeApiKey } from "../src/lib/api-keys";
import { sql } from "../src/lib/db";
import { authorize, type Viewer } from "../src/lib/request-auth";
import { roleCan } from "../src/lib/roles";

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
    authMethod: "session",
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

test("API keys are high-entropy, prefixed, and stored only as a hash", () => {
  const a = generateApiKey();
  const b = generateApiKey();
  assert.notEqual(a, b);
  assert.equal(looksLikeApiKey(a), true);
  assert.match(a, /^srk_[A-Za-z0-9_-]+$/);
  assert.equal(hashApiKey(a), hashApiKey(a));
  assert.notEqual(hashApiKey(a), hashApiKey(b));
  assert.equal(readBearerToken(`Bearer ${a}`), a);
  assert.equal(readBearerToken("Basic abc"), null);
});

test("admin can create a key and a non-admin cannot", async () => {
  const adminId = await insertUser("admin", "admin-keys@example.com");
  const managerId = await insertUser("inventory_manager", "manager-keys@example.com");
  const readerId = await insertUser("viewer", "reader-keys@example.com");
  const admin = viewer({ id: adminId, role: "admin", name: "Admin", email: "admin-keys@example.com" });
  const manager = viewer({
    id: managerId,
    role: "inventory_manager",
    name: "Manager",
    email: "manager-keys@example.com",
  });

  const created = await createApiKey({ user_id: readerId, name: "Grok bot" }, admin);
  assert.match(created.key, /^srk_/);
  assert.equal(created.record.user_id, readerId);
  assert.equal(created.record.name, "Grok bot");
  assert.equal("key_hash" in created.record, false);

  const stored = await sql<{ key_hash: string; key_prefix: string }>(
    "select key_hash, key_prefix from api_keys where id = $1",
    [created.record.id],
  );
  assert.equal(stored[0].key_hash, hashApiKey(created.key));
  assert.notEqual(stored[0].key_hash, created.key);
  assert.equal(stored[0].key_prefix, created.key.slice(0, 12));

  await assert.rejects(
    () => createApiKey({ user_id: readerId, name: "Nope" }, manager),
    /Admin role/,
  );
  await assert.rejects(() => listApiKeys(manager), /Admin role/);

  const listed = await listApiKeys(admin);
  assert.equal(listed.some((row) => row.id === created.record.id), true);
  assert.equal(listed.every((row) => !("key" in row) && !("key_hash" in row)), true);
});

test("a key reads as its user and a revoked key is rejected", async () => {
  const adminId = await insertUser("admin", "admin-resolve@example.com");
  const readerId = await insertUser("viewer", "reader-resolve@example.com");
  const admin = viewer({ id: adminId, role: "admin", name: "Admin", email: "admin-resolve@example.com" });
  const created = await createApiKey({ user_id: readerId, name: "Reader bot" }, admin);

  const resolved = await resolveApiKeyViewer(created.key);
  assert.ok(resolved);
  assert.equal(resolved.id, readerId);
  assert.equal(resolved.role, "viewer");
  assert.equal(resolved.authMethod, "api_key");
  assert.equal(roleCan(resolved.role, "view"), true);
  assert.equal(roleCan(resolved.role, "manage_items"), false);
  assert.equal(roleCan(resolved.role, "checkout"), false);

  await revokeApiKey(created.record.id, admin);
  assert.equal(await resolveApiKeyViewer(created.key), null);
  const rejected = await authorize(
    new Request("http://localhost/api/items", {
      headers: { authorization: `Bearer ${created.key}` },
    }),
    "view",
  );
  assert.ok(rejected instanceof Response);
  assert.equal(rejected.status, 401);
});

test("a read-only key cannot write if a write route is reachable", async () => {
  const adminId = await insertUser("admin", "admin-write@example.com");
  const readerId = await insertUser("viewer", "reader-write@example.com");
  const admin = viewer({ id: adminId, role: "admin", name: "Admin", email: "admin-write@example.com" });
  const created = await createApiKey({ user_id: readerId, name: "Read only bot" }, admin);
  const resolved = await resolveApiKeyViewer(created.key);
  assert.ok(resolved);

  const write = await authorize(
    new Request("http://localhost/api/items", {
      method: "POST",
      headers: {
        authorization: `Bearer ${created.key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sku: "NOPE-1", name: "Should not save" }),
    }),
    "manage_items",
  );
  assert.ok(write instanceof Response);
  assert.equal(write.status, 403);
  const body = (await write.json()) as { error?: string };
  assert.match(body.error ?? "", /Inventory Manager or Admin|Technicians cannot/);

  const read = await authorize(
    new Request("http://localhost/api/me", {
      headers: { authorization: `Bearer ${created.key}` },
    }),
    "view",
  );
  assert.ok(!(read instanceof Response));
  assert.equal(read.id, readerId);
  assert.equal(read.role, "viewer");
});

test("non-admin HTTP requests cannot create or list API keys", async () => {
  const managerId = await insertUser("inventory_manager", "manager-http@example.com");
  const adminId = await insertUser("admin", "admin-http@example.com");
  const admin = viewer({ id: adminId, role: "admin", name: "Admin", email: "admin-http@example.com" });
  const managerKey = await createApiKey({ user_id: managerId, name: "Manager bot" }, admin);

  const listed = await authorize(
    new Request("http://localhost/api/api-keys", {
      headers: { authorization: `Bearer ${managerKey.key}` },
    }),
    "admin",
    { allowApiKey: false },
  );
  assert.ok(listed instanceof Response);
  assert.equal(listed.status, 403);

  const created = await authorize(
    new Request("http://localhost/api/api-keys", {
      method: "POST",
      headers: {
        authorization: `Bearer ${managerKey.key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ user_id: managerId, name: "stolen" }),
    }),
    "admin",
    { allowApiKey: false },
  );
  assert.ok(created instanceof Response);
  assert.equal(created.status, 403);
});

