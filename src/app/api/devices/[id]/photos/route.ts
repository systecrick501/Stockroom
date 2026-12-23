import { authorize, errorResponse, json } from "@/lib/auth";
import { addDevicePhoto, listDevicePhotos } from "@/lib/device-photos";
import { idParam } from "@/lib/route";
import { ValidationError } from "@/lib/validate";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await authorize(request, "view");
  if (viewer instanceof Response) return viewer;
  try {
    const deviceId = idParam(await ctx.params);
    return json({ photos: await listDevicePhotos(deviceId) });
  } catch (error) {
    if (error instanceof ValidationError) return errorResponse(400, error.message);
    console.error("API error:", error);
    return errorResponse(500, "Something went wrong");
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await authorize(request, "view");
  if (viewer instanceof Response) return viewer;
  try {
    const deviceId = idParam(await ctx.params);
    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File)) return errorResponse(400, "Choose a photo to upload.");
    const rawSession = form.get("checkout_session_id");
    let checkoutSessionId: number | null = null;
    if (typeof rawSession === "string" && rawSession.trim() !== "") {
      checkoutSessionId = Number(rawSession);
      if (!Number.isInteger(checkoutSessionId) || checkoutSessionId < 1) {
        return errorResponse(400, "Invalid checkout");
      }
    }
    const photo = await addDevicePhoto(deviceId, file, viewer, checkoutSessionId);
    return json({ photo });
  } catch (error) {
    if (error instanceof ValidationError) return errorResponse(400, error.message);
    console.error("API error:", error);
    return errorResponse(500, "Something went wrong");
  }
}
