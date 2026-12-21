import { updateDevice } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("manage_assets", ({ body, params, viewer }) => updateDevice(idParam(params), body, viewer));
