import { pushAssetTag } from "@/lib/ninja";
import { idParam, route } from "@/lib/route";

export const POST = route("manage_assets", ({ params }) => pushAssetTag(idParam(params)));
