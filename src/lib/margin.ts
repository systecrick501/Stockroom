/** Typical customer price is 20% above what SysTec paid, unless an admin changes the alert. */
export const DEFAULT_TARGET_MARKUP_PERCENT = 20;
export const MIN_TARGET_MARKUP_PERCENT = 0;
export const MAX_TARGET_MARKUP_PERCENT = 1000;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseTargetMarkupPercent(value: unknown): number {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+(\.\d)?$/.test(raw)) {
    throw new Error("Enter a margin percent from 0 to 1000, with at most one decimal place");
  }
  const percent = Number(raw);
  if (percent < MIN_TARGET_MARKUP_PERCENT || percent > MAX_TARGET_MARKUP_PERCENT) {
    throw new Error("Enter a margin percent from 0 to 1000, with at most one decimal place");
  }
  return percent;
}

export function formatMarkupPercent(percent: number): string {
  return Number.isInteger(percent) ? String(percent) : percent.toFixed(1);
}

export function minCustomerPrice(unitCost: number, markupPercent = DEFAULT_TARGET_MARKUP_PERCENT): number {
  return roundMoney(unitCost * (1 + markupPercent / 100));
}

export function belowTargetMargin(
  unitCost: number,
  customerPrice: number,
  markupPercent = DEFAULT_TARGET_MARKUP_PERCENT,
): boolean {
  return unitCost > 0 && customerPrice < minCustomerPrice(unitCost, markupPercent);
}

/** Markup on cost, as a percent. Null when there is no purchase cost to compare. */
export function markupPercent(unitCost: number, customerPrice: number): number | null {
  if (unitCost <= 0) return null;
  return Math.round(((customerPrice - unitCost) / unitCost) * 1000) / 10;
}

export function projectedUnitCost(onHand: number, unitCost: number, quantity: number, receiptTotal: number): number {
  const after = onHand + quantity;
  if (after <= 0) return unitCost;
  return roundMoney((onHand * unitCost + receiptTotal) / after);
}
