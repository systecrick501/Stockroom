import { recordMovement } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

// Stock in, stock out, and counts are limited to Inventory Managers and Admins.
export const POST = route("manage_items", ({ body, params, viewer }) => recordMovement(idParam(params), body, viewer));
