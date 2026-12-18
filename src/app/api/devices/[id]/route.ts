import { updateDevice } from "@/lib/mutations";
import { idParam, route } from "@/lib/route";

export const PATCH = route("staff", ({ body, params, viewer }) => updateDevice(idParam(params), body, viewer));
