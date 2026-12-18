import { syncFromNinja } from "@/lib/ninja";
import { route } from "@/lib/route";

export const maxDuration = 300;

export const POST = route("admin", ({ viewer }) => syncFromNinja(viewer.name));
