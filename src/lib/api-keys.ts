import "server-only";
import type { Viewer } from "./request-auth";
import {
  apiKeyDisplayPrefix,
  generateApiKey,
  hashApiKey,
  looksLikeApiKey,
} from "./api-key-crypto";
import { one, sql } from "./db";
import { normalizeRole, roleCan, type Role } from "./roles";
import { integer, text, ValidationError } from "./validate";

export type ApiKeyRow = {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role: Role;
  name: string;
  key_prefix: string;
  created_by_name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

type KeyUserRow = {
  key_id: number;
  id: number;
  sub: string;
  name: string;
  email: string;
  kind: string;
  role: string;
  active: boolean;
  must_change_password: boolean;
};

function requireAdmin(viewer: Viewer) {
  if (!viewer.active || !roleCan(viewer.role, "admin")) throw new ValidationError("This needs the Admin role.");
}

export async function listApiKeys(viewer: Viewer): Promise<ApiKeyRow[]> {
  requireAdmin(viewer);
  const rows = await sql<Omit<ApiKeyRow, "user_role"> & { user_role: string }>(
    `select k.id, k.user_id, u.name as user_name, u.email as user_email, u.role as user_role,
            k.name, k.key_prefix, k.created_by_name, k.created_at::text, k.last_used_at::text, k.revoked_at::text
     from api_keys k
     join app_users u on u.id = k.user_id
     order by k.revoked_at is not null, k.created_at desc, k.id desc`,
  );
  return rows.map((row) => ({ ...row, user_role: normalizeRole(row.user_role) }));
}

export async function createApiKey(
  body: Record<string, unknown>,
  viewer: Viewer,
): Promise<{ key: string; record: ApiKeyRow }> {
  requireAdmin(viewer);
  const userId = integer(body, "user_id", { required: true, min: 1, label: "Account" });
  const name = text(body, "name", { required: true, max: 80, label: "Key name" });
  const user = await one<{ id: number; name: string; email: string; role: string; active: boolean }>(
    "select id, name, email, role, active from app_users where id = $1",
    [userId],
  );
  if (!user) throw new ValidationError("Account not found");
  if (!user.active) throw new ValidationError("That account is deactivated");

  const token = generateApiKey();
  const inserted = await one<{ id: number; created_at: string }>(
    `insert into api_keys (user_id, name, key_prefix, key_hash, created_by_id, created_by_name)
     values ($1, $2, $3, $4, $5, $6)
     returning id, created_at::text`,
    [user.id, name, apiKeyDisplayPrefix(token), hashApiKey(token), viewer.id, viewer.name],
  );
  return {
    key: token,
    record: {
      id: inserted!.id,
      user_id: user.id,
      user_name: user.name,
      user_email: user.email,
      user_role: normalizeRole(user.role),
      name,
      key_prefix: apiKeyDisplayPrefix(token),
      created_by_name: viewer.name,
      created_at: inserted!.created_at,
      last_used_at: null,
      revoked_at: null,
    },
  };
}

export async function revokeApiKey(id: number, viewer: Viewer): Promise<ApiKeyRow> {
  requireAdmin(viewer);
  const row = await one<Omit<ApiKeyRow, "user_role"> & { user_role: string }>(
    `update api_keys k
     set revoked_at = coalesce(k.revoked_at, now())
     from app_users u
     where k.id = $1 and u.id = k.user_id
     returning k.id, k.user_id, u.name as user_name, u.email as user_email, u.role as user_role,
               k.name, k.key_prefix, k.created_by_name, k.created_at::text, k.last_used_at::text, k.revoked_at::text`,
    [id],
  );
  if (!row) throw new ValidationError("API key not found");
  return { ...row, user_role: normalizeRole(row.user_role) };
}

/** Resolve a presented key to the owning Stockroom user. Revoked keys return null immediately. */
export async function resolveApiKeyViewer(token: string): Promise<Viewer | null> {
  if (!looksLikeApiKey(token)) return null;
  const row = await one<KeyUserRow>(
    `select k.id as key_id, u.id, u.sub, u.name, u.email, u.kind, u.role, u.active, u.must_change_password
     from api_keys k
     join app_users u on u.id = k.user_id
     where k.key_hash = $1 and k.revoked_at is null`,
    [hashApiKey(token)],
  );
  if (!row) return null;
  await sql("update api_keys set last_used_at = now() where id = $1 and revoked_at is null", [row.key_id]);
  const assignedRole = normalizeRole(row.role);
  return {
    id: row.id,
    sub: row.sub,
    name: row.name || row.email || "API key",
    email: row.email,
    kind: row.kind === "key" ? "key" : "person",
    assignedRole,
    role: assignedRole,
    active: row.active !== false,
    preview: false,
    simulated: false,
    authMethod: "api_key",
    mustChangePassword: row.must_change_password === true,
  };
}
