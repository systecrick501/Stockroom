import "server-only";
import { randomUUID } from "node:crypto";
import { countActiveAdmins, deleteUserSessions, isSelfHostedAuth, type Role, type Viewer } from "./auth";
import { one, sql } from "./db";
import { hashPassword, validatePassword } from "./passwords";
import { isValidEmail, normalizeEmail, normalizeRole, ROLES } from "./roles";
import { oneOf, text, ValidationError } from "./validate";

export type AccountRow = {
  id: number;
  name: string;
  email: string;
  kind: string;
  role: Role;
  active: boolean;
  has_password: boolean;
  last_seen_at: string;
  created_at: string;
};

export type AccountInviteRow = {
  id: number;
  email: string;
  name: string;
  role: Role;
  created_by_name: string;
  created_at: string;
};

export async function listAccounts(): Promise<AccountRow[]> {
  const passwordSelect = isSelfHostedAuth()
    ? "(password_hash is not null) as has_password"
    : "false as has_password";
  const rows = await sql<Omit<AccountRow, "role"> & { role: string }>(
    `select id, name, email, kind, role, active, ${passwordSelect},
            last_seen_at::text, created_at::text
     from app_users
     order by active desc, role = 'admin' desc, name, email`,
  );
  return rows.map((row) => ({ ...row, role: normalizeRole(row.role) }));
}

export async function listAccountInvites(): Promise<AccountInviteRow[]> {
  const rows = await sql<Omit<AccountInviteRow, "role"> & { role: string }>(
    `select id, email, name, role, created_by_name, created_at::text
     from account_invites
     order by created_at desc, id desc`,
  );
  return rows.map((row) => ({ ...row, role: normalizeRole(row.role) }));
}

export async function updateAccount(id: number, body: Record<string, unknown>, viewer: Viewer) {
  const target = await one<{ id: number; role: string; kind: string; active: boolean }>(
    "select id, role, kind, active from app_users where id = $1",
    [id],
  );
  if (!target) throw new ValidationError("Account not found");

  const currentRole = normalizeRole(target.role);
  const nextRole = body.role !== undefined ? oneOf(body, "role", ROLES, "Role") : currentRole;
  const nextActive =
    body.active !== undefined
      ? typeof body.active === "boolean"
        ? body.active
        : (() => {
            throw new ValidationError("Active must be true or false");
          })()
      : target.active;

  let nextPasswordHash: string | null = null;
  if (body.password !== undefined && body.password !== "") {
    if (target.kind === "key") {
      throw new ValidationError("API keys cannot have a password");
    }
    try {
      const valid = validatePassword(body.password, "Password");
      nextPasswordHash = await hashPassword(valid);
    } catch (err) {
      throw new ValidationError((err as Error).message);
    }
  }

  if (target.kind === "key" && nextRole === "admin") {
    throw new ValidationError("API keys can't be admins");
  }
  if (target.id === viewer.id && !nextActive) {
    throw new ValidationError("You cannot deactivate your own account");
  }
  const losingAdmin = currentRole === "admin" && target.active && (nextRole !== "admin" || !nextActive);
  if (losingAdmin && (await countActiveAdmins()) <= 1) {
    throw new ValidationError("Keep at least one active admin");
  }

  if (nextPasswordHash) {
    await one(
      `update app_users
       set role = $2, active = $3, password_hash = $4, must_change_password = true
       where id = $1
       returning id`,
      [id, nextRole, nextActive, nextPasswordHash],
    );
    await deleteUserSessions(id);
  } else {
    await one("update app_users set role = $2, active = $3 where id = $1 returning id", [id, nextRole, nextActive]);
    if (!nextActive) {
      await deleteUserSessions(id);
    }
  }
  return { id, role: nextRole, active: nextActive, passwordUpdated: Boolean(nextPasswordHash) };
}

export async function upsertAccountInvite(body: Record<string, unknown>, viewer: Viewer) {
  const rawEmail = text(body, "email", { required: true, max: 254, label: "Email" });
  if (!isValidEmail(rawEmail)) throw new ValidationError("Enter a valid email address");
  const email = normalizeEmail(rawEmail);
  const name = text(body, "name", { max: 120, label: "Name" });
  const role = oneOf(body, "role", ROLES, "Role");
  const rawPassword = typeof body.password === "string" ? body.password : "";

  const existing = await one<{ id: number; role: string; kind: string; active: boolean }>(
    "select id, role, kind, active from app_users where lower(email) = $1 and kind = 'person' limit 1",
    [email],
  );
  if (existing) {
    const updated = await updateAccount(
      existing.id,
      rawPassword ? { role, active: true, password: rawPassword } : { role, active: true },
      viewer,
    );
    return { kind: "user" as const, ...updated };
  }

  if (rawPassword || isSelfHostedAuth()) {
    let passwordHash: string;
    try {
      passwordHash = await hashPassword(validatePassword(rawPassword, "Password"));
    } catch (err) {
      throw new ValidationError((err as Error).message);
    }
    const displayName = name || email.split("@")[0] || email;
    const created = await one<{ id: number; email: string; name: string; role: string }>(
      `insert into app_users (sub, email, name, kind, role, active, password_hash, must_change_password)
       values ($1, $2, $3, 'person', $4, true, $5, true)
       returning id, email, name, role`,
      [`local:${randomUUID()}`, email, displayName, role, passwordHash],
    );
    await sql("delete from account_invites where lower(email) = $1", [email]);
    return { kind: "created" as const, ...created!, role: normalizeRole(created!.role) };
  }

  const invite = await one<{ id: number; email: string; name: string; role: string }>(
    `insert into account_invites (email, name, role, created_by_name)
     values ($1, $2, $3, $4)
     on conflict (email) do update
       set name = case when excluded.name <> '' then excluded.name else account_invites.name end,
           role = excluded.role,
           updated_at = now()
     returning id, email, name, role`,
    [email, name, role, viewer.name],
  );
  return { kind: "invite" as const, ...invite!, role: normalizeRole(invite!.role) };
}

export async function updateAccountInvite(id: number, body: Record<string, unknown>) {
  const role = oneOf(body, "role", ROLES, "Role");
  const row = await one<{ id: number; role: string }>(
    "update account_invites set role = $2, updated_at = now() where id = $1 returning id, role",
    [id, role],
  );
  if (!row) throw new ValidationError("Pre-assigned account not found");
  return { id: row.id, role: normalizeRole(row.role) };
}

export async function deleteAccountInvite(id: number) {
  const row = await one<{ id: number }>("delete from account_invites where id = $1 returning id", [id]);
  if (!row) throw new ValidationError("Pre-assigned account not found");
  return { id: row.id, deleted: true };
}
