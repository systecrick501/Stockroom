import { updateAccount } from "@/lib/accounts";
import { idParam, route } from "@/lib/route";

export const PATCH = route("admin", ({ body, params, viewer }) => updateAccount(idParam(params), body, viewer));
