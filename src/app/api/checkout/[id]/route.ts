import { getCheckoutSession } from "@/lib/checkout";
import { idParam, route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("viewer", async ({ params }) => {
  const session = await getCheckoutSession(idParam(params));
  if (!session) throw new ValidationError("Checkout session not found");
  return session;
});
