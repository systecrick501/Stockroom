import { createItem } from "@/lib/mutations";
import { route } from "@/lib/route";

export const POST = route("manage_items", ({ body, viewer }) => createItem(body, viewer));
