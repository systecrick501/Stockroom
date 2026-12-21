import { listCheckoutSessions, processCheckout } from "@/lib/checkout";
import { route } from "@/lib/route";

export const GET = route("view", async ({ request }) => {
  const status = new URL(request.url).searchParams.get("status");
  return { sessions: await listCheckoutSessions(status === "closed" ? "closed" : status === "open" ? "open" : undefined) };
});

export const POST = route("checkout", ({ body, viewer }) => processCheckout(body, viewer));
