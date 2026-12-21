import {
  createSession,
  errorResponse,
  isCrossSite,
  isSelfHostedAuth,
  json,
  sessionCookieHeader,
} from "@/lib/auth";
import { one } from "@/lib/db";
import { verifyPassword } from "@/lib/passwords";
import { normalizeEmail, normalizeRole } from "@/lib/roles";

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
  const password = typeof body.password === "string" ? body.password : "";
  if (!rawEmail || !password) {
    return errorResponse(400, "Enter your email and password");
  }

  const email = normalizeEmail(rawEmail);
  const user = await one<{
    id: number;
    email: string;
    name: string;
    role: string;
    active: boolean;
    password_hash: string | null;
  }>(
    `select id, email, name, role, active, password_hash
     from app_users
     where lower(email) = $1 and kind = 'person'
     limit 1`,
    [email],
  );

  const valid = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !valid) {
    return errorResponse(401, "Invalid email or password");
  }
  if (!user.active) {
    return errorResponse(403, "Your account is deactivated. Ask an admin to restore access.");
  }

  const token = await createSession(user.id);
  return json(
    {
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: normalizeRole(user.role),
      },
    },
    { headers: { "set-cookie": sessionCookieHeader(token, request) } },
  );
}
