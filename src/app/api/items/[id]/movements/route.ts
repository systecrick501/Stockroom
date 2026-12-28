import { recordMovement } from "@/lib/mutations";
import { listMovements } from "@/lib/queries";
import { publicMovements } from "@/lib/read-api";
import { idParam, route } from "@/lib/route";

export const GET = route("view", async ({ params, viewer }) => {
  const itemId = idParam(params);
  return { movements: publicMovements(await listMovements({ itemId, limit: 500 }), viewer) };
});

// Stock in, stock out, and counts are limited to Inventory Managers and Admins.
export const POST = route("manage_items", ({ body, params, viewer }) => recordMovement(idParam(params), body, viewer));
