import { authorize, errorResponse } from "@/lib/auth";
import { readDevicePhoto, removeDevicePhoto } from "@/lib/device-photos";
import { idParam } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export async function GET(request: Request, ctx: { params: Promise<{ id: string; photoId: string }> }) {
  const viewer = await authorize(request, "view");
  if (viewer instanceof Response) return viewer;
  try {
    const params = await ctx.params;
    const photo = await readDevicePhoto(idParam(params), idParam(params, "photoId"));
    if (!photo) return errorResponse(404, "Photo not found");
    return new Response(new Uint8Array(photo.bytes), {
      headers: {
        "content-type": photo.contentType,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) return errorResponse(400, error.message);
    console.error("API error:", error);
    return errorResponse(500, "Something went wrong");
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string; photoId: string }> }) {
  const viewer = await authorize(request, "view");
  if (viewer instanceof Response) return viewer;
  try {
    const params = await ctx.params;
    await removeDevicePhoto(idParam(params), idParam(params, "photoId"), viewer);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ValidationError) return errorResponse(400, error.message);
    console.error("API error:", error);
    return errorResponse(500, "Something went wrong");
  }
}
