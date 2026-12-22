import "server-only";
import bwipjs from "bwip-js/node";
import { sql } from "./db";
import { text, ValidationError } from "./validate";

export type SupportContact = { phone: string; address: string };

// One line next to the QR code on the narrower roll. Preserve distinguishing number suffixes.
export function printedHostname(hostname: string): string {
  const name = hostname.trim().split(".")[0];
  return name.length > 23 ? `${name.slice(0, 11)}…${name.slice(-11)}` : name;
}

export async function getSupportContact(): Promise<SupportContact> {
  const rows = await sql<{ key: string; value: string }>(
    "select key, value from app_settings where key in ('support_phone', 'support_address')",
  );
  const values = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { phone: values.support_phone ?? "", address: values.support_address ?? "" };
}

export function validateSupportContact(body: Record<string, unknown>): SupportContact {
  if (typeof body.support_phone !== "string" || typeof body.support_address !== "string") {
    throw new ValidationError("Provide both support fields. Leave unused fields blank.");
  }
  const phone = text(body, "support_phone", { max: 24, label: "Support phone" });
  const address = text(body, "support_address", { max: 40, label: "Support email or website" });
  if (phone && (!/^\+?[\d ().-]+(?: *(?:ext\.?|x) *\d+)?$/i.test(phone) || phone.replace(/\D/g, "").length < 7)) {
    throw new ValidationError("Check the support phone number.");
  }
  if (address && !/^(?:[^\s@/:]+@|https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/[^\s@]*)?$/i.test(address)) {
    throw new ValidationError("Enter a support email or website, or leave the field blank.");
  }
  return { phone, address };
}

/** Resolves the public origin for QR code links, preferring STOCKROOM_PUBLIC_URL over request headers. */
export function publicOrigin(
  headers?: { get(name: string): string | null },
  configuredUrl = process.env.STOCKROOM_PUBLIC_URL,
): string | null {
  const configured = configuredUrl?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // Fall through to request headers.
    }
  }
  const rawHost = headers?.get("x-forwarded-host") || headers?.get("host") || "";
  const host = rawHost.split(",")[0]?.trim() ?? "";
  if (!host || !/^(?:[\w.-]+|\[[0-9a-fA-F:]+\])(?::\d+)?$/.test(host)) return null;
  const rawProto = (headers?.get("x-forwarded-proto") || "").split(",")[0]?.trim().toLowerCase();
  const isLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  const proto = rawProto === "http" || rawProto === "https" ? rawProto : isLocal ? "http" : "https";
  return `${proto}://${host}`;
}

export function qrPayload(origin: string | null, kind: "item" | "device", id: number, fallbackCode: string): string {
  return origin ? `${origin}/${kind === "item" ? "items" : "devices"}/${id}` : fallbackCode;
}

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
