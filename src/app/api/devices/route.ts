import { createDevice } from "@/lib/mutations";
import { listDevices } from "@/lib/queries";
import { queryFlag, queryInt, queryText } from "@/lib/read-api";
import { route } from "@/lib/route";

export const GET = route("view", async ({ request }) => {
  const url = new URL(request.url);
  return {
    devices: await listDevices({
      q: queryText(url, "q"),
      customerId: queryInt(url, "customer"),
      status: queryText(url, "status"),
      type: queryText(url, "type"),
      warranty: queryFlag(url, "warranty"),
    }),
  };
});

export const POST = route("manage_assets", ({ body, viewer }) => createDevice(body, viewer));
