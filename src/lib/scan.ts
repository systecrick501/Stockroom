/** Only retail codes with a valid GS1 check digit may go to the public catalog. */
export function isRetailCode(code: string): boolean {
  if (!/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < code.length; i++) {
    sum += Number(code[code.length - 1 - i]) * (i % 2 ? 3 : 1);
  }
  return sum % 10 === 0;
}

/** A scanner may report a UPC-A as a zero-prefixed EAN-13. Never coerce IDs to numbers. */
export function barcodeVariants(code: string): string[] {
  if (!isRetailCode(code)) return [code];
  const gtin = code.padStart(14, "0");
  return [8, 12, 13, 14]
    .map((length) => gtin.slice(-length))
    .filter((value) => value.padStart(14, "0") === gtin);
}

export type ProductSuggestion = {
  name: string;
  description: string;
  barcode: string;
};

export type AssetMatch = {
  id: number;
  label: string;
  tag?: string;
  serial?: string;
  customer?: string;
  localId?: number;
};

export type AssetResults = {
  matches: AssetMatch[];
  warning?: string;
};

export function matchesCode(code: string, value: unknown): value is string {
  return typeof value === "string" && value.trim().toLowerCase() === code.toLowerCase();
}

/** Recognizes a Stockroom item or device URL scanned from a QR label. */
export function parseStockroomUrl(code: string): { kind: "item" | "device"; id: number } | null {
  if (!/^https?:\/\//i.test(code)) return null;
  try {
    const match = /^\/(items|devices)\/(\d+)\/?$/.exec(new URL(code).pathname);
    if (!match) return null;
    const id = Number(match[2]);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return { kind: match[1] === "items" ? "item" : "device", id };
  } catch {
    return null;
  }
}
