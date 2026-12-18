import "server-only";
import bwipjs from "bwip-js/node";

/** Renders a QR code or Code 128 barcode as an SVG string, or null when the text can't be encoded. */
export function codeSvg(text: string, kind: "qr" | "barcode"): string | null {
  try {
    return bwipjs.toSVG(
      kind === "qr"
        ? { bcid: "qrcode", text, scale: 3, paddingwidth: 0, paddingheight: 0 }
        : { bcid: "code128", text, scale: 2, height: 9, includetext: false, paddingwidth: 0, paddingheight: 0 },
    );
  } catch {
    return null;
  }
}
