import { createCustomer } from "@/lib/mutations";
import { route } from "@/lib/route";

export const POST = route("staff", ({ body }) => createCustomer(body));
