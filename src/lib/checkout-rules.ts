export type CheckoutKind = "onsite" | "other";

export type CheckoutLineInput = { item_id: number; quantity: number };

export class CheckoutError extends Error {}

export function usedQuantity(quantityOut: number, quantityReturned: number): number {
  return quantityOut - quantityReturned;
}

export function checkoutReason(kind: CheckoutKind, reason: string, customerName?: string | null): string {
  if (kind === "other") return reason;
  return customerName ? `Onsite job · ${customerName}` : "Onsite job";
}

export function mergeCheckoutLines(lines: CheckoutLineInput[]): CheckoutLineInput[] {
  const merged = new Map<number, number>();
  for (const line of lines) {
    if (!Number.isInteger(line.item_id) || line.item_id < 1) {
      throw new CheckoutError("Each checkout line needs an item.");
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new CheckoutError("Checkout quantities must be at least 1.");
    }
    merged.set(line.item_id, (merged.get(line.item_id) ?? 0) + line.quantity);
  }
  if (merged.size === 0) throw new CheckoutError("Scan at least one item before processing checkout.");
  return [...merged.entries()].map(([item_id, quantity]) => ({ item_id, quantity }));
}

export function validateReturnQuantity(quantityOut: number, quantityReturned: number) {
  if (!Number.isInteger(quantityReturned) || quantityReturned < 0) {
    throw new CheckoutError("Returned quantity must be zero or more.");
  }
  if (quantityReturned > quantityOut) {
    throw new CheckoutError("Cannot return more than was checked out.");
  }
}
