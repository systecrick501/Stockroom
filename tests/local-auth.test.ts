import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  validatePassword,
  verifyPassword,
} from "../src/lib/passwords";

test("password hashing uses per-password random salts and verifies accurately", async () => {
  const hashA = await hashPassword("Stockroom-2026!");
  const hashB = await hashPassword("Stockroom-2026!");
  assert.notEqual(hashA, hashB);
  assert.match(hashA, /^scrypt\$16384\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(await verifyPassword("Stockroom-2026!", hashA), true);
  assert.equal(await verifyPassword("Stockroom-2026!", hashB), true);
  assert.equal(await verifyPassword("wrong-password", hashA), false);
  assert.equal(await verifyPassword("", hashA), false);
  assert.equal(await verifyPassword("Stockroom-2026!", null), false);
  assert.equal(await verifyPassword("Stockroom-2026!", "invalid-format"), false);
});

test("validatePassword enforces minimum and maximum lengths", () => {
  assert.throws(() => validatePassword("short"), /at least 8 characters/);
  assert.throws(() => validatePassword(""), /at least 8 characters/);
  assert.throws(() => validatePassword("x".repeat(129)), /at most 128 characters/);
  assert.equal(validatePassword("validpass1"), "validpass1");
});

test("session tokens are high-entropy and hash deterministically", () => {
  const t1 = generateSessionToken();
  const t2 = generateSessionToken();
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 40);
  assert.equal(hashSessionToken(t1), hashSessionToken(t1));
  assert.notEqual(hashSessionToken(t1), hashSessionToken(t2));
});

test("008_local_auth migration adds password_hash and app_sessions cleanly", async () => {
  const db = new PGlite();
  try {
    const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      await db.exec(await readFile(`migrations/${file}`, "utf8"));
    }

    const hash = await hashPassword("FirstAdmin#1");
    const inserted = await db.query<{ id: number }>(
      `insert into app_users (sub, email, name, kind, role, active, password_hash)
       values ('local:test-admin', 'admin@example.com', 'Admin', 'person', 'admin', true, $1)
       returning id`,
      [hash],
    );
    const userId = inserted.rows[0].id;
    const tokenHash = hashSessionToken(generateSessionToken());
    await db.query(
      `insert into app_sessions (user_id, token_hash, expires_at)
       values ($1, $2, now() + interval '14 days')`,
      [userId, tokenHash],
    );

    const session = await db.query<{ email: string; role: string; must_change_password: boolean }>(
      `select u.email, u.role, u.must_change_password
       from app_sessions s
       join app_users u on u.id = s.user_id
       where s.token_hash = $1 and s.expires_at > now()`,
      [tokenHash],
    );
    assert.deepEqual(session.rows, [{ email: "admin@example.com", role: "admin", must_change_password: false }]);
  } finally {
    await db.close();
  }
});

test("016_must_change_password leaves existing accounts alone and can require a change", async () => {
  const db = new PGlite();
  try {
    const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      await db.exec(await readFile(`migrations/${file}`, "utf8"));
    }

    const existing = await db.query<{ must_change_password: boolean }>(
      `insert into app_users (sub, email, name, kind, role, active, password_hash)
       values ('local:existing', 'existing@example.com', 'Existing', 'person', 'admin', true, 'hash')
       returning must_change_password`,
    );
    assert.equal(existing.rows[0].must_change_password, false);

    const created = await db.query<{ must_change_password: boolean }>(
      `insert into app_users (sub, email, name, kind, role, active, password_hash, must_change_password)
       values ('local:new', 'new@example.com', 'New', 'person', 'technician', true, 'hash', true)
       returning must_change_password`,
    );
    assert.equal(created.rows[0].must_change_password, true);
  } finally {
    await db.close();
  }
});
