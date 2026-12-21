import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getIdentity, type VerifiedIdentity } from "../../cursor/identity";
import { one, sql } from "./db";
import {
  normalizeEmail,
  normalizeRole,
  PERMISSION_MESSAGES,
  ROLE_LABELS,
  roleCan,
  type Permission,
  type Role,
} from "./roles";

export { ROLE_LABELS, type Permission, type Role } from "./roles";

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
};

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
  };
}

function selfHosted(): boolean {
  return process.env.STOCKROOM_SELF_HOSTED?.trim() === "1";
}

/** Simulated local viewers are for `npm run dev` only. Self-hosted Docker has no Grok Build gate. */
function acceptedIdentity(identity: Awaited<ReturnType<typeof getIdentity>>) {
  if (!identity.verified) return null;
  if (identity.simulated && selfHosted()) return null;
  return identity;
}

/** The signed-in viewer for a server component, or null when nobody is signed in. */
export const currentViewer = cache(async (): Promise<Viewer | null> => {
  const identity = acceptedIdentity(await getIdentity(await headers()));
  if (!identity) return null;
  return resolveViewer(identity);
});

/** For pages. With nobody signed in or a deactivated account, the root layout shows a notice in place of the page. */
export async function pageViewer(): Promise<Viewer> {
  const viewer = await currentViewer();
  if (!viewer || !viewer.active) notFound();
  return viewer;
}

const NO_STORE = { "cache-control": "private, no-store" };

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, { ...init, headers: { ...NO_STORE, ...(init.headers ?? {}) } });
}

export function errorResponse(status: number, error: string): Response {
  return json({ error }, { status });
}

function crossSite(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  return origin === null || origin === "null";
}

/** For route handlers: the viewer if they hold `permission`, else an error Response to return. */
export async function authorize(request: Request, permission: Permission): Promise<Viewer | Response> {
  if (crossSite(request)) return errorResponse(403, "Cross-site request refused");
  const identity = acceptedIdentity(await getIdentity(request));
  if (!identity) return errorResponse(401, "Sign in required");
  const viewer = await resolveViewer(identity);
  if (!viewer.active) {
    return errorResponse(403, "Your account is deactivated. Ask an admin to restore access.");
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
