import { addDeviceNote } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const POST = route("manage_assets", ({ body, params, viewer }) => addDeviceNote(idParam(params), body, viewer));
