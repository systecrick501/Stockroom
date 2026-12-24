import { countCarStock } from "@/lib/car-stock";
import { idParam, route } from "@/lib/route";

export const POST = route("manage_items", ({ body, params, viewer }) => countCarStock(idParam(params), body, viewer));
