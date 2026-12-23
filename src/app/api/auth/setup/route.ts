import { randomUUID } from "node:crypto";
import {
  createSession,
  errorResponse,
  isCrossSite,
  isSelfHostedAuth,
  json,
  sessionCookieHeader,
} from "@/lib/auth";
import { transaction } from "@/lib/db";
import { hashPassword, validatePassword } from "@/lib/passwords";
import { isValidEmail, normalizeEmail } from "@/lib/roles";

export async function POST(request: Request) {
  if (!isSelfHostedAuth()) {
    return errorResponse(404, "Built-in login is only enabled in self-hosted mode");
  }
  if (isCrossSite(request)) {
    return errorResponse(403, "Cross-site request refused");
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return errorResponse(400, "Expected a JSON object");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return errorResponse(400, "Invalid JSON body");
  }

  const rawEmail = typeof body.email === "string" ? body.email.trim() : "";
  if (!isValidEmail(rawEmail)) {
    return errorResponse(400, "Enter a valid email address");
  }
  const email = normalizeEmail(rawEmail);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";

  let password: string;
  try {
    password = validatePassword(body.password, "Password");
  } catch (err) {
    return errorResponse(400, (err as Error).message);
  }

  const passwordHash = await hashPassword(password);
  const displayName = name || email.split("@")[0] || "Admin";

  const created = await transaction(async (q) => {
    const existingAdmins = await q<{ n: number }>(
      "select count(*)::int as n from app_users where role = 'admin' and active and password_hash is not null",
    );
    if ((existingAdmins[0]?.n ?? 0) > 0) {
      return null;
    }
    const existing = await q<{ id: number }>(
      "select id from app_users where lower(email) = $1 and kind = 'person' limit 1",
      [email],
    );
    if (existing[0]) {
      const updated = await q<{ id: number; email: string; name: string }>(
        `update app_users
         set name = $2, role = 'admin', active = true, password_hash = $3,
             must_change_password = false, last_seen_at = now()
         where id = $1
         returning id, email, name`,
        [existing[0].id, displayName, passwordHash],
      );
      return updated[0] ?? null;
    }
    const inserted = await q<{ id: number; email: string; name: string }>(
      `insert into app_users (sub, email, name, kind, role, active, password_hash, must_change_password)
       values ($1, $2, $3, 'person', 'admin', true, $4, false)
       returning id, email, name`,
      [`local:${randomUUID()}`, email, displayName, passwordHash],
    );
    return inserted[0] ?? null;
  });

  if (!created) {
    return errorResponse(403, "An admin account already exists. Sign in instead.");
  }

  const token = await createSession(created.id);
  return json(
    { ok: true, user: { id: created.id, email: created.email, name: created.name, role: "admin" } },
    { status: 201, headers: { "set-cookie": sessionCookieHeader(token, request) } },
  );
}
