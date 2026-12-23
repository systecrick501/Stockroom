import { deleteItem, updateItem } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("manage_items", ({ body, params }) => updateItem(idParam(params), body));

// Inventory managers can delete an unused item. Admins can delete any item.
export const DELETE = route("manage_items", ({ params, viewer }) => deleteItem(idParam(params), viewer));
