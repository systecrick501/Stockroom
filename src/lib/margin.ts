/** Typical customer price is 20% above what SysTec paid. */
export const TARGET_MARKUP = 0.2;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function minCustomerPrice(unitCost: number): number {
  return roundMoney(unitCost * (1 + TARGET_MARKUP));
}

export function belowTargetMargin(unitCost: number, customerPrice: number): boolean {
  return unitCost > 0 && customerPrice < minCustomerPrice(unitCost);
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
