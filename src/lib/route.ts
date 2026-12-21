import "server-only";
import { authorize, errorResponse, json, type Role, type Viewer } from "./auth";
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

/** Wraps a JSON route handler with sign-in, role and same-origin checks plus consistent error responses. */
export function route(min: Role, handler: Handler) {
  return async (request: Request, ctx: Ctx): Promise<Response> => {
    const viewer = await authorize(request, min);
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
      const code = (error as { code?: string }).code;
      if (code === "23505") return errorResponse(409, uniqueMessage(error as { detail?: string; constraint?: string }));
      if (code === "23503") return errorResponse(409, "That record is still in use");
      console.error("route error", request.method, new URL(request.url).pathname, (error as Error).message);
      return errorResponse(500, "Something went wrong");
    }
  };
}

function uniqueMessage(error: { constraint?: string; detail?: string }): string {
  const c = `${error.constraint ?? ""} ${error.detail ?? ""}`;
  if (c.includes("sku")) return "Another item already uses that SKU";
  if (c.includes("barcode")) return "Another item already uses that barcode";
  if (c.includes("asset_tag")) return "Another device already uses that asset tag";
  if (c.includes("halo_client_id")) return "Another customer is already linked to that Halo client";
  if (c.includes("halo_asset_id")) return "Another device is already linked to that Halo asset";
  if (c.includes("ninja_device_id")) return "Another device is already linked to that NinjaOne device";
  if (c.includes("ninja_org_id")) return "Another customer is already linked to that NinjaOne organization";
  if (c.includes("replaced_by_id")) return "That device already replaces another device";
  if (c.includes("company_mappings_remote_id")) return "That company ID is already mapped to another customer";
  if (c.includes("company_mappings_remote_name")) return "That company name is already mapped to another customer";
  if (c.includes("name")) return "That name is already taken";
  return "That value is already in use";
}

export function idParam(params: Record<string, string>, key = "id"): number {
  const n = Number(params[key]);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError("Invalid id");
  return n;
}
