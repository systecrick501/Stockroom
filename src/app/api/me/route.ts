import { route } from "@/lib/route";

export const GET = route("view", async ({ viewer }) => ({
  id: viewer.id,
  name: viewer.name,
  email: viewer.email,
  role: viewer.role,
}));
