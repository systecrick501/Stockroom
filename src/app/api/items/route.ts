import { createItem } from "@/lib/mutations";
import { listItems } from "@/lib/queries";
import { publicItems, queryFlag, queryInt, queryText } from "@/lib/read-api";
import { route } from "@/lib/route";

export const GET = route("view", async ({ request, viewer }) => {
  const url = new URL(request.url);
  const items = await listItems({
    q: queryText(url, "q"),
    category: queryInt(url, "category"),
    location: queryInt(url, "location"),
    low: queryFlag(url, "low"),
    margin: queryFlag(url, "margin"),
    archived: queryFlag(url, "archived"),
  });
  return { items: await publicItems(items, viewer) };
});

export const POST = route("manage_items", ({ body, viewer }) => createItem(body, viewer));
