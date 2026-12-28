import { deleteCustomer, updateCustomer } from "@/lib/mutations";
import { getCustomer, listDevices } from "@/lib/queries";
import { idParam, route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("view", async ({ params }) => {
  const id = idParam(params);
  const customer = await getCustomer(id);
  if (!customer) throw new ValidationError("Customer not found");
  return { customer, devices: await listDevices({ customerId: id }) };
});

export const PATCH = route("manage_customers", ({ body, params }) => updateCustomer(idParam(params), body));
export const DELETE = route("manage_customers", ({ params }) => deleteCustomer(idParam(params)));
