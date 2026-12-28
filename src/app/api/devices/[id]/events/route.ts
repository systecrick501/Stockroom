import { addDeviceNote } from "@/lib/mutations";
import { deviceEvents } from "@/lib/queries";
import { idParam, route } from "@/lib/route";

export const GET = route("view", async ({ params }) => ({ events: await deviceEvents(idParam(params)) }));

export const POST = route("manage_assets", ({ body, params, viewer }) => addDeviceNote(idParam(params), body, viewer));
