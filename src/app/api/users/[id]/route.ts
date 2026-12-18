import { countAdmins } from "@/lib/auth";
import { one } from "@/lib/db";
import { idParam, route } from "@/lib/route";
import { oneOf, ValidationError } from "@/lib/validate";

export const PATCH = route("admin", async ({ body, params }) => {
  const id = idParam(params);
  const role = oneOf(body, "role", ["admin", "staff", "viewer"] as const, "Role");
  const target = await one<{ role: string; kind: string }>("select role, kind from app_users where id = $1", [id]);
  if (!target) throw new ValidationError("User not found");
  if (target.kind === "key" && role === "admin") throw new ValidationError("API keys can't be admins");
  if (target.role === "admin" && role !== "admin" && (await countAdmins()) <= 1)
    throw new ValidationError("Keep at least one admin");
  await one("update app_users set role = $2 where id = $1 returning id", [id, role]);
  return { id, role };
});
