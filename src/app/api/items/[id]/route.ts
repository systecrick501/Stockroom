import { updateItem } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("manage_items", ({ body, params }) => updateItem(idParam(params), body));
