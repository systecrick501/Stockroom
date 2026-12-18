import { testNinjaConnection } from "@/lib/ninja";
import { route } from "@/lib/route";

export const POST = route("admin", () => testNinjaConnection());
