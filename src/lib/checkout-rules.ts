export type CheckoutKind = "onsite" | "other" | "loan";

export type CheckoutLineInput = { item_id: number; quantity: number; source_location_id?: number | null };

export class CheckoutError extends Error {}

export function usedQuantity(quantityOut: number, quantityReturned: number): number {
  return quantityOut - quantityReturned;
}

export function checkoutReason(kind: CheckoutKind, reason: string, customerName?: string | null): string {
  if (kind === "other") return reason;
  if (kind === "loan") return reason || (customerName ? `Customer loan · ${customerName}` : "Customer loan");
  return customerName ? `Onsite job · ${customerName}` : "Onsite job";
}

/**
 * Choosing a device fills a blank checkout customer with that device's company.
 * A customer the person already picked stays put. Devices with no company, including Our stock, leave the customer blank.
 */
export function customerIdAfterChoosingDevice(
  currentCustomerId: string,
  deviceCustomerId: number | null | undefined,
): string {
  if (currentCustomerId) return currentCustomerId;
  if (deviceCustomerId) return String(deviceCustomerId);
  return "";
}

export function mergeCheckoutLines(
  lines: CheckoutLineInput[],
  options: { allowEmpty?: boolean } = {},
): CheckoutLineInput[] {
  const merged = new Map<string, CheckoutLineInput>();
  for (const line of lines) {
    if (!Number.isInteger(line.item_id) || line.item_id < 1) {
      throw new CheckoutError("Each checkout line needs an item.");
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new CheckoutError("Checkout quantities must be at least 1.");
    }
    const source = line.source_location_id ?? null;
    if (source !== null && (!Number.isInteger(source) || source < 1)) {
      throw new CheckoutError("Checkout source must be the warehouse or a car.");
    }
    const key = `${line.item_id}:${source ?? 0}`;
    const current = merged.get(key);
    merged.set(key, {
      item_id: line.item_id,
      quantity: (current?.quantity ?? 0) + line.quantity,
      source_location_id: source,
    });
  }
  if (merged.size === 0 && !options.allowEmpty) {
    throw new CheckoutError("Scan at least one item before processing checkout.");
  }
  return [...merged.values()];
}

export function validateReturnQuantity(quantityOut: number, quantityReturned: number) {
  if (!Number.isInteger(quantityReturned) || quantityReturned < 0) {
    throw new CheckoutError("Returned quantity must be zero or more.");
  }
  if (quantityReturned > quantityOut) {
    throw new CheckoutError("Cannot return more than was checked out.");
  }
}

export type NamedItem = { name: string; sku: string; barcode?: string | null };

/** LIKE pattern for a typed name, with % and _ treated as ordinary characters. */
export function checkoutSearchPattern(query: string): string {
  const escaped = query.trim().slice(0, 200).toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`);
  return `%${escaped}%`;
}

/**
 * Exact barcode or SKU wins. A typed name adds the item when only one row matches,
 * and otherwise returns the list so the person can pick.
 */
export function matchCheckoutQuery<T extends NamedItem>(query: string, items: T[]): { exact: T | null; matches: T[] } {
  const q = query.trim().toLowerCase().slice(0, 200);
  if (!q) return { exact: null, matches: [] };
  const codeHits = items.filter(
    (item) => item.sku.toLowerCase() === q || (item.barcode ?? "").toLowerCase() === q,
  );
  if (codeHits.length === 1) return { exact: codeHits[0], matches: codeHits };
  if (codeHits.length > 1) return { exact: null, matches: codeHits };
  const nameHits = items.filter((item) => item.name.toLowerCase() === q);
  if (nameHits.length === 1) return { exact: nameHits[0], matches: nameHits };
  const matches = items.filter((item) => {
    const barcode = (item.barcode ?? "").toLowerCase();
    return item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q) || barcode.includes(q);
  });
  return { exact: matches.length === 1 ? matches[0] : null, matches };
}

export type CheckinCarItem = NamedItem & { location_id: number; item_id: number; quantity: number };

/** Remaining stock on the car chosen for this check-in, optionally narrowed by the search box. */
export function carItemsForCheckin<T extends CheckinCarItem>(
  stock: T[],
  carId: number | null,
  query = "",
): T[] {
  if (!carId) return [];
  const onCar = stock.filter((row) => row.location_id === carId && row.quantity > 0);
  const trimmed = query.trim();
  if (!trimmed) return onCar;
  return matchCheckoutQuery(trimmed, onCar).matches;
}
