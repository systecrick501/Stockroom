import { syncFromHalo } from "@/lib/halo";
import { route } from "@/lib/route";

export const maxDuration = 300;

export const POST = route("admin", ({ viewer }) => syncFromHalo(viewer.name));
