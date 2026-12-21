import { lookupCheckoutItem, searchCheckoutItems } from "@/lib/checkout";
import { route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("checkout", async ({ request }) => {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim();
  if (!code) throw new ValidationError("Type an item name, barcode, or SKU.");
  const exact = await lookupCheckoutItem(code);
  if (exact) return { item: exact, matches: [exact] };
  if (code.length < 2) throw new ValidationError("Type a bit more of the item name, or enter the SKU.");
  const matches = await searchCheckoutItems(code);
  if (matches.length === 0) throw new ValidationError("No matching item in Stockroom.");
  return { item: matches.length === 1 ? matches[0] : null, matches };
});
