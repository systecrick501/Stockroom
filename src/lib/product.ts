import "server-only";
import { barcodeVariants, isRetailCode, type ProductSuggestion } from "./scan";
import { ValidationError } from "./validate";

export class CatalogError extends Error {}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function lookupProduct(code: string): Promise<ProductSuggestion | null> {
  if (!isRetailCode(code)) throw new ValidationError("Check the digits on the UPC, EAN or GTIN.");
  const url = new URL("https://api.upcitemdb.com/prod/trial/lookup");
  url.searchParams.set("upc", code);
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  }).catch(() => null);
  if (response?.status === 429) {
    throw new CatalogError("UPCitemdb’s free lookup limit was reached. Try later or enter details manually.");
  }
  const data = response?.ok ? await response.json().catch(() => null) : null;
  if (data?.code !== "OK" || !Array.isArray(data.items)) {
    throw new CatalogError("UPCitemdb is unavailable. Try again or enter details manually.");
  }

  const variants = barcodeVariants(code);
  for (const item of data.items) {
    if (!item || ![item.upc, item.ean, item.gtin].some((id) => variants.includes(clean(id)))) continue;
    const model = [clean(item.brand), clean(item.model)].filter(Boolean).join(" ");
    const name = clean(item.title) || model;
    if (!name) continue;
    const description = [model !== name && model, clean(item.description)].filter(Boolean).join("\n");
    return { name: name.slice(0, 200), description: description.slice(0, 2000), barcode: code };
  }
  return null;
}
