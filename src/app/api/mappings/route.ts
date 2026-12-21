import { saveMapping } from "@/lib/mappings";
import { route } from "@/lib/route";

export const PATCH = route("admin", ({ body }) => saveMapping(body));
