import { deleteCustomer, updateCustomer } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("manage_customers", ({ body, params }) => updateCustomer(idParam(params), body));
export const DELETE = route("manage_customers", ({ params }) => deleteCustomer(idParam(params)));
