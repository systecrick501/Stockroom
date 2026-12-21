import { recordMovement } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const POST = route("manage_items", ({ body, params, viewer }) => recordMovement(idParam(params), body, viewer));
