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

/** Fixed address for QR links from STOCKROOM_PUBLIC_URL, or null to use the address the browser is on. */
export function configuredOrigin(value = process.env.STOCKROOM_PUBLIC_URL): string | null {
  try {
    const url = new URL(value?.trim() ?? "");
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** Renders a Code 128 barcode as an SVG string, or null when the text can't be encoded. */
export function barcodeSvg(text: string): string | null {
  try {
    return bwipjs.toSVG({ bcid: "code128", text, scale: 2, height: 9, includetext: false, paddingwidth: 0, paddingheight: 0 });
  } catch {
    return null;
  }
}
