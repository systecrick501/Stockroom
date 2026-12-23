import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getIdentity, type VerifiedIdentity } from "../../cursor/identity";
import { one, sql } from "./db";
import { generateSessionToken, hashSessionToken } from "./passwords";
import {
  normalizeEmail,
  normalizeRole,
  PERMISSION_MESSAGES,
  roleCan,
  type Permission,
  type Role,
} from "./roles";

export { ROLE_LABELS, type Permission, type Role } from "./roles";

export const SESSION_COOKIE = "stockroom_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

export type Viewer = {
  id: number;
  sub: string;
  name: string;
  email: string;
  kind: "person" | "key";
  role: Role;
  /** The stored role; `role` is capped to read-only on the preview host. */
  assignedRole: Role;
  active: boolean;
  preview: boolean;
  simulated: boolean;
  authMethod: "cursor" | "session";
  /** Self-hosted accounts created or reset by an admin must set a new password before using the app. */
  mustChangePassword: boolean;
};

export function isSelfHostedAuth(): boolean {
  return process.env.STOCKROOM_SELF_HOSTED?.trim() === "1";
}

export function can(viewer: Pick<Viewer, "role" | "active">, permission: Permission): boolean {
  if (!viewer.active) return false;
  return roleCan(viewer.role, permission);
}

function displayName(identity: VerifiedIdentity): string {
  if (identity.kind === "key") return `${identity.name || "API key"} (API key)`;
  return identity.name || identity.email || "Signed-in user";
}

async function resolveViewer(identity: VerifiedIdentity): Promise<Viewer> {
  const name = displayName(identity);
  const normalizedEmail = identity.kind === "person" ? normalizeEmail(identity.email) : "";
  const invite =
    normalizedEmail !== ""
      ? await one<{ id: number; role: string }>(
          "select id, role from account_invites where lower(email) = $1",
          [normalizedEmail],
        )
      : null;
  const invitedRole = invite ? normalizeRole(invite.role) : null;

  const row = await one<{ id: number; role: string; active: boolean }>(
    `insert into app_users (sub, email, name, kind, role)
     values ($1, $2, $3, $4,
       coalesce(
         $5,
         case when $4 = 'person' and not exists (select 1 from app_users where role = 'admin' and active) then 'admin' else 'viewer' end
       ))
     on conflict (sub) do update set email = excluded.email, name = excluded.name, last_seen_at = now()
     returning id, role, active`,
    [identity.sub, identity.email, name, identity.kind, invitedRole],
  );
  if (invite) {
    await sql("delete from account_invites where id = $1", [invite.id]);
  }
  const preview = identity.stage === "preview";
  const assignedRole = normalizeRole(row!.role);
  const active = row!.active !== false;
  return {
    id: row!.id,
    sub: identity.sub,
    name,
    email: identity.email,
    kind: identity.kind,
    assignedRole,
    // Preview builds may share production data, so they stay read-only.
    role: preview ? "viewer" : assignedRole,
    active,
    preview,
    simulated: identity.simulated,
    authMethod: "cursor",
    mustChangePassword: false,
  };
}

export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const value = part.slice(idx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function shouldUseSecureCookie(request: Request): boolean {
  if (process.env.STOCKROOM_COOKIE_SECURE?.trim() === "1") return true;
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]?.trim().toLowerCase() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function sessionCookieHeader(token: string, request: Request): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (shouldUseSecureCookie(request)) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookieHeader(request: Request): string {
  const parts = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (shouldUseSecureCookie(request)) parts.push("Secure");
  return parts.join("; ");
}

export async function createSession(userId: number): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  await sql(
    "insert into app_sessions (user_id, token_hash, expires_at) values ($1, $2, $3)",
    [userId, tokenHash, expiresAt],
  );
  await sql("update app_users set last_seen_at = now() where id = $1", [userId]);
  return token;
}

export async function deleteSession(token: string): Promise<void> {
  if (!token) return;
  await sql("delete from app_sessions where token_hash = $1", [hashSessionToken(token)]);
}

export async function deleteUserSessions(userId: number): Promise<void> {
  await sql("delete from app_sessions where user_id = $1", [userId]);
}

export async function resolveSessionViewer(cookieHeader: string | null | undefined): Promise<Viewer | null> {
  const token = readCookie(cookieHeader, SESSION_COOKIE);
  if (!token) return null;
  const row = await one<{
    id: number;
    sub: string;
    name: string;
    email: string;
    kind: string;
    role: string;
    active: boolean;
    must_change_password: boolean;
  }>(
    `select u.id, u.sub, u.name, u.email, u.kind, u.role, u.active, u.must_change_password
     from app_sessions s
     join app_users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashSessionToken(token)],
  );
  if (!row) return null;
  const assignedRole = normalizeRole(row.role);
  return {
    id: row.id,
    sub: row.sub,
    name: row.name || row.email || "Signed-in user",
    email: row.email,
    kind: row.kind === "key" ? "key" : "person",
    assignedRole,
    role: assignedRole,
    active: row.active !== false,
    preview: false,
    simulated: false,
    authMethod: "session",
    mustChangePassword: row.must_change_password === true,
  };
}

/** Simulated local viewers are for `npm run dev` only. Self-hosted Docker has no Grok Build gate. */
function acceptedIdentity(identity: Awaited<ReturnType<typeof getIdentity>>) {
  if (!identity.verified) return null;
  if (identity.simulated && isSelfHostedAuth()) return null;
  return identity;
}

/** The signed-in viewer for a server component, or null when nobody is signed in. */
export const currentViewer = cache(async (): Promise<Viewer | null> => {
  const hdrs = await headers();
  if (isSelfHostedAuth()) {
    return resolveSessionViewer(hdrs.get("cookie"));
  }
  const identity = acceptedIdentity(await getIdentity(hdrs));
  if (!identity) return null;
  return resolveViewer(identity);
});

/** For pages. With nobody signed in or a deactivated account, the root layout shows a notice in place of the page. */
export async function pageViewer(): Promise<Viewer> {
  const viewer = await currentViewer();
  if (!viewer || !viewer.active) notFound();
  if (viewer.mustChangePassword) notFound();
  return viewer;
}

const NO_STORE = { "cache-control": "private, no-store" };

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, { ...init, headers: { ...NO_STORE, ...(init.headers ?? {}) } });
}

export function errorResponse(status: number, error: string): Response {
  return json({ error }, { status });
}

export function isCrossSite(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  return origin === null || origin === "null";
}

/** For route handlers: the viewer if they hold `permission`, else an error Response to return. */
export async function authorize(request: Request, permission: Permission): Promise<Viewer | Response> {
  if (isCrossSite(request)) return errorResponse(403, "Cross-site request refused");
  let viewer: Viewer | null;
  if (isSelfHostedAuth()) {
    viewer = await resolveSessionViewer(request.headers.get("cookie"));
  } else {
    const identity = acceptedIdentity(await getIdentity(request));
    viewer = identity ? await resolveViewer(identity) : null;
  }
  if (!viewer) return errorResponse(401, "Sign in required");
  if (!viewer.active) {
    return errorResponse(403, "Your account is deactivated. Ask an admin to restore access.");
  }
  if (viewer.mustChangePassword) {
    return errorResponse(403, "Set a new password before continuing.");
  }
  if (!can(viewer, permission)) {
    return errorResponse(
      403,
      viewer.preview ? "The preview is read-only" : PERMISSION_MESSAGES[permission],
    );
  }
  return viewer;
}

export async function countActiveAdmins(): Promise<number> {
  const rows = await sql<{ n: number }>("select count(*)::int as n from app_users where role = 'admin' and active");
  return rows[0]?.n ?? 0;
}

export async function countActivePasswordAdmins(): Promise<number> {
  const rows = await sql<{ n: number }>(
    "select count(*)::int as n from app_users where role = 'admin' and active and password_hash is not null",
  );
  return rows[0]?.n ?? 0;
}
