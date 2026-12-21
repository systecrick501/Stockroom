import { testHaloConnection } from "@/lib/halo";
import { route } from "@/lib/route";

export const POST = route("admin", () => testHaloConnection());
