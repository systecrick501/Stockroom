import { pushAssetTag } from "@/lib/ninja";
import { idParam, route } from "@/lib/route";

export const POST = route("staff", ({ params }) => pushAssetTag(idParam(params)));
