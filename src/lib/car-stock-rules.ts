export class CarStockError extends Error {}

export type StockSource = number | null;

export function warehouseQuantity(totalOnHand: number, carQuantities: number[]): number {
  const onCars = carQuantities.reduce((sum, quantity) => sum + quantity, 0);
  return totalOnHand - onCars;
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
