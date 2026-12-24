export class CarStockError extends Error {}

export type StockSource = number | null;

export function warehouseQuantity(totalOnHand: number, carQuantities: number[]): number {
  const onCars = carQuantities.reduce((sum, quantity) => sum + quantity, 0);
  return totalOnHand - onCars;
}

/** Count sets the warehouse quantity. Car quantities stay put, so total on-hand moves by the same difference. */
export function warehouseCountChange(warehouse: number, counted: number): { change: number; warehouseAfter: number } {
  if (!Number.isInteger(counted) || counted < 0) {
    throw new CarStockError("Counted quantity must be zero or more.");
  }
  if (!Number.isInteger(warehouse) || warehouse < 0) {
    throw new CarStockError("Warehouse quantity cannot be negative.");
  }
  return { change: counted - warehouse, warehouseAfter: counted };
}

export function sourceKey(sourceLocationId: StockSource): number {
  return sourceLocationId ?? 0;
}

export function transferReason(
  quantity: number,
  fromName: string,
  toName: string,
): string {
  return `Transferred ${quantity} from ${fromName} to ${toName}`;
}

export function splitUnaccountedUse(quantityUsed: number, carQuantity: number): { fromCar: number; fromWarehouse: number } {
  if (!Number.isInteger(quantityUsed) || quantityUsed < 1) {
    throw new CarStockError("Used quantity must be at least 1.");
  }
  if (!Number.isInteger(carQuantity) || carQuantity < 0) {
    throw new CarStockError("Car quantity cannot be negative.");
  }
  const fromCar = Math.min(quantityUsed, carQuantity);
  return { fromCar, fromWarehouse: quantityUsed - fromCar };
}

export function carCountChange(recorded: number, counted: number): { missing: number; found: number } {
  if (!Number.isInteger(counted) || counted < 0) {
    throw new CarStockError("Counted quantity must be zero or more.");
  }
  if (!Number.isInteger(recorded) || recorded < 0) {
    throw new CarStockError("Recorded car quantity cannot be negative.");
  }
  if (counted === recorded) return { missing: 0, found: 0 };
  if (counted < recorded) return { missing: recorded - counted, found: 0 };
  return { missing: 0, found: counted - recorded };
}

export function validateTransferQuantity(available: number, quantity: number, placeName: string) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new CarStockError("Transfer quantity must be at least 1.");
  }
  if (quantity > available) {
    throw new CarStockError(`${placeName} only has ${available} on hand.`);
  }
}

export type BulkTransferLine = { item_id: number; quantity: number };

export const MAX_BULK_TRANSFER_LINES = 100;

/** Merge duplicate item lines, then require at least one line. */
export function mergeBulkTransferLines(lines: BulkTransferLine[]): BulkTransferLine[] {
  if (lines.length > MAX_BULK_TRANSFER_LINES) {
    throw new CarStockError(`A bulk transfer can include at most ${MAX_BULK_TRANSFER_LINES} lines.`);
  }
  const merged = new Map<number, number>();
  for (const line of lines) {
    if (!Number.isInteger(line.item_id) || line.item_id < 1) {
      throw new CarStockError("Each transfer line needs an item.");
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new CarStockError("Transfer quantities must be at least 1.");
    }
    merged.set(line.item_id, (merged.get(line.item_id) ?? 0) + line.quantity);
  }
  if (merged.size === 0) {
    throw new CarStockError("Add at least one item.");
  }
  return [...merged.entries()].map(([item_id, quantity]) => ({ item_id, quantity }));
}

/** Name the item when a bulk line asks for more than that place has. */
export function bulkTransferShortage(
  itemName: string,
  available: number,
  quantity: number,
  placeName: string,
): string | null {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new CarStockError("Transfer quantities must be at least 1.");
  }
  if (quantity > available) {
    return `${itemName}: ${placeName} only has ${available} on hand.`;
  }
  return null;
}
