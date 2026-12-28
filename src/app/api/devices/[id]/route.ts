import { updateDevice } from "@/lib/mutations";
import { deviceEvents, getDevice } from "@/lib/queries";
import { idParam, route } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export const GET = route("view", async ({ params }) => {
  const id = idParam(params);
  const device = await getDevice(id);
  if (!device) throw new ValidationError("Device not found");
  return { device, events: await deviceEvents(id) };
});

export const PATCH = route("manage_assets", ({ body, params, viewer }) => updateDevice(idParam(params), body, viewer));
