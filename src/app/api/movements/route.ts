import { listMovements } from "@/lib/queries";
import { publicMovements, queryInt, queryText } from "@/lib/read-api";
import { route } from "@/lib/route";

export const GET = route("view", async ({ request, viewer }) => {
  const url = new URL(request.url);
  const limitRaw = Number(url.searchParams.get("limit"));
  const movements = await listMovements({
    q: queryText(url, "q"),
    itemId: queryInt(url, "item"),
    customerId: queryInt(url, "customer"),
    deviceId: queryInt(url, "device"),
    categoryId: queryInt(url, "category"),
    locationId: queryInt(url, "location"),
    type: queryText(url, "type"),
    from: queryText(url, "from"),
    to: queryText(url, "to"),
    limit: Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : 500,
  });
  return { movements: publicMovements(movements, viewer) };
});
