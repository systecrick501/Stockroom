import { lookupCheckoutItem } from "@/lib/checkout";
import { route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("staff", async ({ request }) => {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim();
  if (!code) throw new ValidationError("Scan an item barcode or SKU.");
  const item = await lookupCheckoutItem(code);
  if (!item) throw new ValidationError("No matching item in Stockroom.");
  return { item };
});
