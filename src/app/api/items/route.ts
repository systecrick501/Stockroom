import { createItem } from "@/lib/mutations";
import { route } from "@/lib/route";

export const POST = route("staff", ({ body, viewer }) => createItem(body, viewer));
