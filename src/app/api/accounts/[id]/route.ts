import { deleteAccountInvite, updateAccountInvite } from "@/lib/accounts";
import { idParam, route } from "@/lib/route";

export const PATCH = route("admin", ({ body, params }) => updateAccountInvite(idParam(params), body));

export const DELETE = route("admin", ({ params }) => deleteAccountInvite(idParam(params)));
