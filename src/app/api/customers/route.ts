import { createCustomer } from "@/lib/mutations";
import { route } from "@/lib/route";

export const POST = route("manage_customers", ({ body }) => createCustomer(body));
