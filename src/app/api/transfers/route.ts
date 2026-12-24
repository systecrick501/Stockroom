import { transferStock } from "@/lib/car-stock";
import { route } from "@/lib/route";

export const POST = route("checkout", ({ body, viewer }) => transferStock(body, viewer));
