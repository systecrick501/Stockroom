import { updateCustomer } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("staff", ({ body, params }) => updateCustomer(idParam(params), body));
