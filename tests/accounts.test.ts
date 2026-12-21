import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { isValidEmail, normalizeEmail, normalizeRole, roleCan } from "../src/lib/roles";

async function migratedDb() {
  const db = new PGlite();
  for (const file of (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

test("technician is limited to checkout/check-in and customer assets, not stock items", () => {
  assert.equal(roleCan("technician", "view"), true);
  assert.equal(roleCan("technician", "checkout"), true);
  assert.equal(roleCan("technician", "manage_assets"), true);
  assert.equal(roleCan("technician", "manage_items"), false);
  assert.equal(roleCan("technician", "manage_customers"), false);
  assert.equal(roleCan("technician", "manage_taxonomy"), false);
  assert.equal(roleCan("technician", "admin"), false);
});

test("inventory manager manages items, assets, customers, taxonomy and checkout, not admin", () => {
  assert.equal(roleCan("inventory_manager", "view"), true);
  assert.equal(roleCan("inventory_manager", "checkout"), true);
  assert.equal(roleCan("inventory_manager", "manage_assets"), true);
  assert.equal(roleCan("inventory_manager", "manage_items"), true);
  assert.equal(roleCan("inventory_manager", "manage_customers"), true);
  assert.equal(roleCan("inventory_manager", "manage_taxonomy"), true);
  assert.equal(roleCan("inventory_manager", "admin"), false);
});

test("admin has full access, viewer is read-only, and legacy staff maps to inventory manager", () => {
  for (const perm of ["view", "checkout", "manage_assets", "manage_items", "manage_customers", "manage_taxonomy", "admin"] as const) {
    assert.equal(roleCan("admin", perm), true);
  }
  assert.equal(roleCan("viewer", "view"), true);
  assert.equal(roleCan("viewer", "checkout"), false);
  assert.equal(roleCan("viewer", "manage_assets"), false);
  assert.equal(roleCan("viewer", "manage_items"), false);
  assert.equal(normalizeRole("staff"), "inventory_manager");
  assert.equal(normalizeRole("unknown"), "viewer");
  assert.equal(normalizeEmail("  Tech@Systec.Example "), "tech@systec.example");
  assert.equal(isValidEmail("tech@systec.example"), true);
  assert.equal(isValidEmail("not-an-email"), false);
});

test("roles and account_invites migration supports new roles, deactivation, and pre-assigned emails", async () => {
  const db = await migratedDb();
  await db.query(
    `insert into app_users (sub, email, name, kind, role) values
      ('u1', 'admin@example.com', 'Admin User', 'person', 'admin'),
      ('u2', 'mgr@example.com', 'Inv Mgr', 'person', 'inventory_manager'),
      ('u3', 'tech@example.com', 'Field Tech', 'person', 'technician'),
      ('u4', 'legacy@example.com', 'Legacy Staff', 'person', 'staff')`,
  );
  await assert.rejects(
    db.query("insert into app_users (sub, email, name, kind, role) values ('u5', 'bad@example.com', 'Bad', 'person', 'superadmin')"),
  );
  await db.query("update app_users set active = false where sub = 'u3'");
  const tech = (await db.query<{ active: boolean }>("select active from app_users where sub = 'u3'")).rows[0];
  assert.equal(tech.active, false);

  await db.query(
    "insert into account_invites (email, name, role, created_by_name) values ('newtech@example.com', 'New Tech', 'technician', 'Admin User')",
  );
  await assert.rejects(
    db.query("insert into account_invites (email, name, role) values ('newtech@example.com', 'Dup', 'technician')"),
  );
  await assert.rejects(
    db.query("insert into account_invites (email, name, role) values ('bad@example.com', 'Bad', 'staff')"),
  );
  await db.close();
});
