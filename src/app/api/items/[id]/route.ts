import { getItemStockSplit } from "@/lib/car-stock";
import { deleteItem, updateItem } from "@/lib/mutations";
import { getItem } from "@/lib/queries";
import { publicItem } from "@/lib/read-api";
import { idParam, route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("view", async ({ params, viewer }) => {
  const id = idParam(params);
  const item = await getItem(id);
  if (!item) throw new ValidationError("Item not found");
  return { item: await publicItem(item, viewer), stock: await getItemStockSplit(id) };
});

export const PATCH = route("manage_items", ({ body, params }) => updateItem(idParam(params), body));

// Inventory managers can delete an unused item. Admins can delete any item.
export const DELETE = route("manage_items", ({ params, viewer }) => deleteItem(idParam(params), viewer));
