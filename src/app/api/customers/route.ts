import { createCustomer } from "@/lib/mutations";
import { listCustomers } from "@/lib/queries";
import { queryText } from "@/lib/read-api";
import { route } from "@/lib/route";

export const GET = route("view", async ({ request }) => {
  const url = new URL(request.url);
  return { customers: await listCustomers(queryText(url, "q")) };
});

export const POST = route("manage_customers", ({ body }) => createCustomer(body));
