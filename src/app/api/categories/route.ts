import { listOptions } from "@/lib/queries";
import { route } from "@/lib/route";

export const GET = route("view", async () => ({ categories: await listOptions("categories") }));
