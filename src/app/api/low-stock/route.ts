import { lowStockItems } from "@/lib/queries";
import { publicItems } from "@/lib/read-api";
import { route } from "@/lib/route";

export const GET = route("view", async ({ viewer }) => ({
  items: publicItems(await lowStockItems(), viewer),
}));
