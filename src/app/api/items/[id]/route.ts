import { updateItem } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("staff", ({ body, params }) => updateItem(idParam(params), body));
