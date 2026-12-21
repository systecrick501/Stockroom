import { updateCustomer } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("manage_customers", ({ body, params }) => updateCustomer(idParam(params), body));
