import { sql } from "@/lib/db";
import { route } from "@/lib/route";

export const GET = route("view", async () => ({
  locations: await sql<{ id: number; name: string; kind: string; description: string }>(
    "select id, name, kind, description from locations order by kind, name",
  ),
}));
