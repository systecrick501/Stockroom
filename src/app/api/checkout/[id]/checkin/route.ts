import { completeCheckin } from "@/lib/checkout";
import { idParam, route } from "@/lib/route";

export const POST = route("checkout", ({ body, params, viewer }) => completeCheckin(idParam(params), body, viewer));
