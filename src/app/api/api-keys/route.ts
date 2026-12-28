import { createApiKey, listApiKeys } from "@/lib/api-keys";
import { route } from "@/lib/route";

export const GET = route("admin", async ({ viewer }) => ({ keys: await listApiKeys(viewer) }), { allowApiKey: false });

export const POST = route("admin", ({ body, viewer }) => createApiKey(body, viewer), { allowApiKey: false });
