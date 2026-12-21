import { listAccountInvites, listAccounts, upsertAccountInvite } from "@/lib/accounts";
import { route } from "@/lib/route";

export const GET = route("admin", async () => ({
  accounts: await listAccounts(),
  invites: await listAccountInvites(),
}));

export const POST = route("admin", ({ body, viewer }) => upsertAccountInvite(body, viewer));
