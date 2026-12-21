import {
  clearSessionCookieHeader,
  deleteSession,
  errorResponse,
  isCrossSite,
  json,
  readCookie,
  SESSION_COOKIE,
} from "@/lib/auth";

export async function POST(request: Request) {
  if (isCrossSite(request)) {
    return errorResponse(403, "Cross-site request refused");
  }
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (token) {
    await deleteSession(token);
  }
  return json(
    { ok: true },
    { headers: { "set-cookie": clearSessionCookieHeader(request) } },
  );
}
