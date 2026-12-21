import { one } from "@/lib/db";
import { route } from "@/lib/route";
import { integer, oneOf, text, ValidationError } from "@/lib/validate";

const TABLES = { category: "categories", location: "locations" } as const;

function table(body: Record<string, unknown>) {
  return TABLES[oneOf(body, "kind", ["category", "location"] as const, "Kind")];
}

export const POST = route("manage_taxonomy", async ({ body }) => {
  const name = text(body, "name", { required: true, max: 100, label: "Name" });
  const t = table(body);
  const description = t === "locations" ? text(body, "description", { max: 300 }) : null;
  const row = t === "locations"
    ? await one<{ id: number }>("insert into locations (name, description) values ($1, $2) returning id", [name, description])
    : await one<{ id: number }>("insert into categories (name) values ($1) returning id", [name]);
  return { id: row!.id };
});

export const PATCH = route("manage_taxonomy", async ({ body }) => {
  const id = integer(body, "id", { required: true, min: 1 });
  const name = text(body, "name", { required: true, max: 100, label: "Name" });
  const row = await one(`update ${table(body)} set name = $2 where id = $1 returning id`, [id, name]);
  if (!row) throw new ValidationError("Not found");
  return { id };
});

export const DELETE = route("manage_taxonomy", async ({ body }) => {
  const id = integer(body, "id", { required: true, min: 1 });
  const t = table(body);
  const column = t === "categories" ? "category_id" : "location_id";
  const used = await one<{ n: number }>(`select count(*)::int as n from items where ${column} = $1`, [id]);
  if (used && used.n > 0) throw new ValidationError(`Still used by ${used.n} item${used.n === 1 ? "" : "s"}; move them first`);
  await one(`delete from ${t} where id = $1 returning id`, [id]);
  return { id };
});
