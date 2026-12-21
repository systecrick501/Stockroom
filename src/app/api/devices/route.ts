import { createDevice } from "@/lib/mutations";
import { route } from "@/lib/route";

export const POST = route("manage_assets", ({ body, viewer }) => createDevice(body, viewer));
