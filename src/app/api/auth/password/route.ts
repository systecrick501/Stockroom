import {
  errorResponse,
  isCrossSite,
  isSelfHostedAuth,
  json,
  resolveSessionViewer,
} from "@/lib/auth";
import { one } from "@/lib/db";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/passwords";

export async function POST(request: Request) {
  if (!isSelfHostedAuth()) {
    return errorResponse(404, "Built-in login is only enabled in self-hosted mode");
  }
  if (isCrossSite(request)) {
    return errorResponse(403, "Cross-site request refused");
  }

  const viewer = await resolveSessionViewer(request.headers.get("cookie"));
  if (!viewer) return errorResponse(401, "Sign in required");
  if (!viewer.active) {
    return errorResponse(403, "Your account is deactivated. Ask an admin to restore access.");
  }
  if (!viewer.mustChangePassword) {
    return errorResponse(403, "This account does not need a new password.");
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

  const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
  if (!currentPassword) {
    return errorResponse(400, "Enter your current password");
  }

  let nextPassword: string;
  try {
    nextPassword = validatePassword(body.password, "New password");
  } catch (err) {
    return errorResponse(400, (err as Error).message);
  }
  if (nextPassword === currentPassword) {
    return errorResponse(400, "Choose a password that is different from the current one");
  }

  const user = await one<{ password_hash: string | null }>(
    "select password_hash from app_users where id = $1",
    [viewer.id],
  );
  const valid = await verifyPassword(currentPassword, user?.password_hash);
  if (!valid) {
    return errorResponse(401, "Current password is incorrect");
  }

  const passwordHash = await hashPassword(nextPassword);
  await one(
    `update app_users
     set password_hash = $2, must_change_password = false
     where id = $1
     returning id`,
    [viewer.id, passwordHash],
  );
  return json({ ok: true });
}
