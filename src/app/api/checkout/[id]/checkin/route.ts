import { completeCheckin } from "@/lib/checkout";
import { idParam, route } from "@/lib/route";

export const POST = route("staff", ({ body, params, viewer }) => completeCheckin(idParam(params), body, viewer));
