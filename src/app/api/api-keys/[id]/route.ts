import { revokeApiKey } from "@/lib/api-keys";
import { idParam, route } from "@/lib/route";

export const DELETE = route("admin", ({ params, viewer }) => revokeApiKey(idParam(params), viewer), {
  allowApiKey: false,
});
