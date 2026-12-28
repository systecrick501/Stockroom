import "server-only";
import { authorize, errorResponse, json, type Permission, type Viewer } from "./request-auth";
import { HaloError } from "./halo";
import { IntegrationError } from "./integrations";
import { MappingError } from "./mapping-rules";
import { NinjaError } from "./ninja";
import { ValidationError } from "./validate";

type Ctx = { params: Promise<Record<string, string>> };
type Handler = (args: {
  viewer: Viewer;
  body: Record<string, unknown>;
  params: Record<string, string>;
  request: Request;
}) => Promise<unknown>;

/** Wraps a JSON route handler with sign-in, permission and same-origin checks plus consistent error responses. */
export function route(permission: Permission, handler: Handler, opts: { allowApiKey?: boolean } = {}) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    const viewer = await authorize(request, permission, opts);
    if (viewer instanceof Response) return viewer;
    let body: Record<string, unknown> = {};
    if (request.method !== "GET" && request.method !== "HEAD") {
      const raw = await request.text();
      if (raw.length > 100_000) return errorResponse(413, "Request too large");
      try {
        body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        return errorResponse(400, "Invalid JSON");
      }
      if (typeof body !== "object" || body === null || Array.isArray(body)) return errorResponse(400, "Invalid body");
    }
    try {
      const result = await handler({ viewer, body, params: (await ctx.params) ?? {}, request });
      if (result instanceof Response) return result;
      return json(result ?? { ok: true });
    } catch (error) {
      if (error instanceof ValidationError) return errorResponse(400, error.message);
      if (error instanceof HaloError || error instanceof NinjaError) return errorResponse(502, error.message);
      if (error instanceof MappingError || error instanceof IntegrationError) return errorResponse(409, error.message);
      const code = (error as { code?: string })?.code;
      if (code === "23505") return errorResponse(409, "That value already exists");
      if (code === "23503") return errorResponse(400, "Referenced record does not exist");
      if (code === "23514") return errorResponse(400, "Value fails a database check");
      console.error("API error:", error);
      return errorResponse(500, "Something went wrong");
    }
  };
}

export function idParam(params: Record<string, string>, key = "id"): number {
  const n = Number(params[key]);
  if (!Number.isInteger(n) || n < 1) throw new ValidationError("Invalid ID");
  return n;
}
