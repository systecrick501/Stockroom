import "server-only";
import type { Viewer } from "./auth";
import { one, sql, transaction } from "./db";
import {
  CarStockError,
  bulkTransferShortage,
  carCountChange,
  carItemIsLow,
  mergeBulkTransferLines,
  requireRestockScans,
  splitUnaccountedUse,
  suggestedCarRestockQuantity,
  transferReason,
  validateTransferQuantity,
  warehouseQuantity,
  type RestockScan,
} from "./car-stock-rules";
import { integer, text, ValidationError } from "./validate";

type Body = Record<string, unknown>;
export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export type CarRow = {
  id: number;
  name: string;
  description: string;
  units: number;
  items: number;
  low_stock_threshold: number;
  low_count: number;
};

export type CarStockRow = {
  item_id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity: number;
  warehouse_quantity: number;
  total_quantity: number;
};

export type CarLowStockRow = CarStockRow & { suggested_quantity: number };

export type CarRestockSuggestion = {
  car: CarRow;
  used_car_stock: boolean;
  lines: {
    item_id: number;
    sku: string;
    name: string;
    barcode: string | null;
    quantity: number;
    warehouse_quantity: number;
    suggested_quantity: number;
    used: number;
  }[];
};

export type CheckinCarStockRow = {
  location_id: number;
  item_id: number;
  sku: string;
  name: string;
  barcode: string | null;
  quantity: number;
};

export type ItemCarQuantity = { location_id: number; name: string; quantity: number };

export type ItemStockSplit = {
  total: number;
  warehouse: number;
  cars: ItemCarQuantity[];
};

function asValidation(error: unknown): never {
  throw error instanceof CarStockError ? new ValidationError(error.message) : error;
}

const CAR_SELECT = `
  select l.id, l.name, l.description, l.low_stock_threshold,
         coalesce(sum(cs.quantity) filter (where not coalesce(i.archived, false)), 0)::int as units,
         count(cs.item_id) filter (where cs.quantity > 0 and not coalesce(i.archived, false))::int as items,
         count(cs.item_id) filter (
           where cs.item_id is not null
             and not coalesce(i.archived, false)
             and cs.quantity <= l.low_stock_threshold
         )::int as low_count
  from locations l
  left join car_stock cs on cs.location_id = l.id
  left join items i on i.id = cs.item_id`;

export async function listCars(): Promise<CarRow[]> {
  return sql<CarRow>(
    `${CAR_SELECT}
     where l.kind = 'car'
     group by l.id
     order by l.name`,
  );
}

export async function getCar(id: number): Promise<CarRow | null> {
  return one<CarRow>(
    `${CAR_SELECT}
     where l.id = $1 and l.kind = 'car'
     group by l.id`,
    [id],
  );
}

export async function countLowCars(): Promise<number> {
  const row = await one<{ n: number }>(
    `select count(*)::int as n from (
       ${CAR_SELECT}
       where l.kind = 'car'
       group by l.id
     ) cars
     where low_count > 0`,
  );
  return row?.n ?? 0;
}

const CAR_STOCK_SELECT = `
  select i.id as item_id, i.sku, i.name, i.barcode, cs.quantity,
         (i.quantity - coalesce((select sum(other.quantity) from car_stock other where other.item_id = i.id), 0))::int as warehouse_quantity,
         i.quantity as total_quantity
  from car_stock cs
  join items i on i.id = cs.item_id`;

export async function listCarStock(locationId: number): Promise<CarStockRow[]> {
  return sql<CarStockRow>(
    `${CAR_STOCK_SELECT}
     where cs.location_id = $1 and cs.quantity > 0 and not i.archived
     order by i.name`,
    [locationId],
  );
}

export async function listCarLowStock(locationId: number): Promise<CarLowStockRow[]> {
  const car = await getCar(locationId);
  if (!car) return [];
  const rows = await sql<CarStockRow>(
    `${CAR_STOCK_SELECT}
     where cs.location_id = $1 and not i.archived and cs.quantity <= $2
     order by cs.quantity, i.name`,
    [locationId, car.low_stock_threshold],
  );
  return rows.map((row) => ({
    ...row,
    suggested_quantity: suggestedCarRestockQuantity(row.quantity, car.low_stock_threshold, 0, row.warehouse_quantity),
  }));
}

export async function listLowCars(): Promise<CarRow[]> {
  return (await listCars()).filter((car) => car.low_count > 0);
}

export async function getCarLowRestockSuggestion(carId: number): Promise<CarRestockSuggestion | null> {
  const car = await getCar(carId);
  if (!car) return null;
  const rows = await listCarLowStock(carId);
  return {
    car,
    used_car_stock: rows.length > 0,
    lines: rows.map((row) => ({
      item_id: row.item_id,
      sku: row.sku,
      name: row.name,
      barcode: row.barcode,
      quantity: row.quantity,
      warehouse_quantity: row.warehouse_quantity,
      suggested_quantity: row.suggested_quantity,
      used: 0,
    })),
  };
}

/** Remaining units on every car, so check-in can add items used from the car on that job. */
export async function listAllCarStock(): Promise<CheckinCarStockRow[]> {
  return sql<CheckinCarStockRow>(
    `select cs.location_id, i.id as item_id, i.sku, i.name, i.barcode, cs.quantity
     from car_stock cs
     join items i on i.id = cs.item_id
     join locations l on l.id = cs.location_id
     where l.kind = 'car' and cs.quantity > 0 and not i.archived
     order by i.name`,
  );
}

export async function getItemStockSplit(itemId: number): Promise<ItemStockSplit | null> {
  const item = await one<{ quantity: number }>("select quantity from items where id = $1", [itemId]);
  if (!item) return null;
  const cars = await sql<ItemCarQuantity>(
    `select l.id as location_id, l.name, coalesce(cs.quantity, 0)::int as quantity
     from locations l
     left join car_stock cs on cs.location_id = l.id and cs.item_id = $1
     where l.kind = 'car'
     order by l.name`,
    [itemId],
  );
  return {
    total: item.quantity,
    warehouse: warehouseQuantity(item.quantity, cars.map((car) => car.quantity)),
    cars,
  };
}

export async function requireCar(q: Query, locationId: number) {
  const [car] = await q<{ id: number; name: string; kind: string; low_stock_threshold: number }>(
    "select id, name, kind, low_stock_threshold from locations where id = $1",
    [locationId],
  );
  if (!car) throw new ValidationError("Car not found");
  if (car.kind !== "car") throw new ValidationError(`${car.name} is not a car stock location.`);
  return car;
}

export async function updateCarThreshold(carId: number, body: Body) {
  const threshold = integer(body, "low_stock_threshold", {
    required: true,
    min: 0,
    max: 1_000_000,
    label: "Car low-stock threshold",
  })!;
  const car = await getCar(carId);
  if (!car) throw new ValidationError("Car not found");
  await sql("update locations set low_stock_threshold = $2 where id = $1 and kind = 'car'", [carId, threshold]);
  return { id: carId, low_stock_threshold: threshold };
}

export async function getCarRestockSuggestion(
  carId: number,
  usedByItem: Record<number, number> = {},
): Promise<CarRestockSuggestion | null> {
  const car = await getCar(carId);
  if (!car) return null;
  const usedIds = Object.entries(usedByItem)
    .filter(([, used]) => used > 0)
    .map(([id]) => Number(id));
  const usedCarStock = usedIds.length > 0;
  if (!usedCarStock) {
    return { car, used_car_stock: false, lines: [] };
  }
  const rows = await sql<CarStockRow>(
    `${CAR_STOCK_SELECT}
     where cs.location_id = $1 and not i.archived and (cs.quantity <= $2 or cs.item_id = any($3::int[]))
     order by i.name`,
    [carId, car.low_stock_threshold, usedIds],
  );
  const lines = rows
    .filter((row) => carItemIsLow(row.quantity, car.low_stock_threshold))
    .map((row) => {
      const used = usedByItem[row.item_id] ?? 0;
      return {
        item_id: row.item_id,
        sku: row.sku,
        name: row.name,
        barcode: row.barcode,
        quantity: row.quantity,
        warehouse_quantity: row.warehouse_quantity,
        suggested_quantity: suggestedCarRestockQuantity(
          row.quantity,
          car.low_stock_threshold,
          used,
          row.warehouse_quantity,
        ),
        used,
      };
    })
    .filter((line) => line.suggested_quantity > 0);
  return { car, used_car_stock: true, lines };
}

export function usedCarQuantities(
  lines: { item_id: number; source_location_id: number | null; quantity_used: number }[],
  carId: number,
): Record<number, number> {
  const used: Record<number, number> = {};
  for (const line of lines) {
    if (line.source_location_id !== carId || line.quantity_used <= 0) continue;
    used[line.item_id] = (used[line.item_id] ?? 0) + line.quantity_used;
  }
  return used;
}

export async function lockItemStock(q: Query, itemId: number) {
  const [item] = await q<{ id: number; quantity: number; sku: string; name: string; archived: boolean }>(
    "select id, quantity, sku, name, archived from items where id = $1 for update",
    [itemId],
  );
  if (!item || item.archived) throw new ValidationError("Item not found");
  const cars = await q<{ location_id: number; quantity: number }>(
    "select location_id, quantity from car_stock where item_id = $1 for update",
    [itemId],
  );
  const warehouse = warehouseQuantity(item.quantity, cars.map((row) => row.quantity));
  if (warehouse < 0) throw new ValidationError(`${item.name} car stock is higher than total on hand.`);
  return { item, cars, warehouse };
}

export async function carQuantity(q: Query, itemId: number, locationId: number): Promise<number> {
  const [row] = await q<{ quantity: number }>(
    "select quantity from car_stock where item_id = $1 and location_id = $2",
    [itemId, locationId],
  );
  return row?.quantity ?? 0;
}

async function setCarQuantity(q: Query, itemId: number, locationId: number, quantity: number) {
  if (quantity < 0) throw new ValidationError("Car quantity cannot go below zero.");
  await q(
    `insert into car_stock (item_id, location_id, quantity) values ($1, $2, $3)
     on conflict (item_id, location_id) do update set quantity = excluded.quantity`,
    [itemId, locationId, quantity],
  );
}

export async function changeCarQuantity(q: Query, itemId: number, locationId: number, delta: number) {
  const current = await carQuantity(q, itemId, locationId);
  await setCarQuantity(q, itemId, locationId, current + delta);
  return current + delta;
}

type TransferDirection = "to_car" | "to_warehouse";

function parseTransferDirection(body: Body): TransferDirection {
  const direction = text(body, "direction", { required: true, max: 20, label: "Direction" });
  if (direction !== "to_car" && direction !== "to_warehouse") {
    throw new ValidationError("Transfer direction must be to a car or back to the warehouse.");
  }
  return direction;
}

async function recordTransfer(
  q: Query,
  itemId: number,
  carId: number,
  quantity: number,
  direction: TransferDirection,
  carName: string,
  totalQuantity: number,
  viewer: Viewer,
) {
  if (direction === "to_car") await changeCarQuantity(q, itemId, carId, quantity);
  else await changeCarQuantity(q, itemId, carId, -quantity);
  const fromName = direction === "to_car" ? "Warehouse" : carName;
  const toName = direction === "to_car" ? carName : "Warehouse";
  const [row] = await q<{ id: number }>(
    `insert into stock_movements
       (item_id, movement_type, quantity_change, quantity_after, reason, from_location_id, to_location_id,
        transfer_quantity, user_sub, user_name)
     values ($1, 'transfer', 0, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      itemId,
      totalQuantity,
      transferReason(quantity, fromName, toName),
      direction === "to_car" ? null : carId,
      direction === "to_car" ? carId : null,
      quantity,
      viewer.sub,
      viewer.name,
    ],
  );
  return row.id;
}

export async function transferStock(body: Body, viewer: Viewer) {
  const itemId = integer(body, "item_id", { required: true, min: 1, label: "Item" })!;
  const carId = integer(body, "car_location_id", { required: true, min: 1, label: "Car" })!;
  const quantity = integer(body, "quantity", { required: true, min: 1, max: 1_000_000, label: "Quantity" })!;
  const direction = parseTransferDirection(body);

  return transaction(async (q) => {
    const car = await requireCar(q, carId);
    const stock = await lockItemStock(q, itemId);
    const onCar = stock.cars.find((row) => row.location_id === carId)?.quantity ?? 0;
    try {
      if (direction === "to_car") validateTransferQuantity(stock.warehouse, quantity, "Warehouse");
      else validateTransferQuantity(onCar, quantity, car.name);
    } catch (error) {
      asValidation(error);
    }
    const id = await recordTransfer(q, itemId, carId, quantity, direction, car.name, stock.item.quantity, viewer);
    const next = await lockItemStock(q, itemId);
    return {
      id,
      quantity: next.item.quantity,
      warehouse: next.warehouse,
      car: next.cars.find((entry) => entry.location_id === carId)?.quantity ?? 0,
    };
  });
}

/** Restock a car or consolidate it: each line is a transfer, and one short line rejects the whole save. */
export async function transferStockBulk(body: Body, viewer: Viewer) {
  const carId = integer(body, "car_location_id", { required: true, min: 1, label: "Car" })!;
  const direction = parseTransferDirection(body);
  const rawLines = Array.isArray(body.lines) ? body.lines : [];
  let lines;
  try {
    lines = mergeBulkTransferLines(
      rawLines.map((line) => {
        const row = line as Record<string, unknown>;
        return {
          item_id: integer(row, "item_id", { required: true, min: 1, label: "Item" })!,
          quantity: integer(row, "quantity", { required: true, min: 1, max: 1_000_000, label: "Quantity" })!,
        };
      }),
    );
  } catch (error) {
    asValidation(error);
  }
  if (direction === "to_car") {
    const rawScans = Array.isArray(body.scans) ? body.scans : [];
    const scans: RestockScan[] = rawScans.map((scan) => {
      const row = scan as Record<string, unknown>;
      return {
        item_id: integer(row, "item_id", { required: true, min: 1, label: "Item" })!,
        code: text(row, "code", { required: true, max: 200, label: "Scan" }),
      };
    });
    const items = await sql<{ id: number; sku: string; barcode: string | null }>(
      "select id, sku, barcode from items where id = any($1::int[])",
      [lines.map((line) => line.item_id)],
    );
    try {
      requireRestockScans(lines, scans, items);
    } catch (error) {
      asValidation(error);
    }
  }

  return transaction(async (q) => {
    const car = await requireCar(q, carId);
    const locked = [];
    for (const line of [...lines].sort((a, b) => a.item_id - b.item_id)) {
      const stock = await lockItemStock(q, line.item_id);
      const onCar = stock.cars.find((row) => row.location_id === carId)?.quantity ?? 0;
      locked.push({ line, stock, onCar });
    }
    const placeName = direction === "to_car" ? "Warehouse" : car.name;
    for (const row of locked) {
      const available = direction === "to_car" ? row.stock.warehouse : row.onCar;
      const shortage = bulkTransferShortage(row.stock.item.name, available, row.line.quantity, placeName);
      if (shortage) throw new ValidationError(shortage);
    }
    const saved = [];
    for (const row of locked) {
      const id = await recordTransfer(
        q,
        row.line.item_id,
        carId,
        row.line.quantity,
        direction,
        car.name,
        row.stock.item.quantity,
        viewer,
      );
      saved.push({
        id,
        item_id: row.line.item_id,
        name: row.stock.item.name,
        quantity: row.line.quantity,
      });
    }
    return {
      car_id: carId,
      car_name: car.name,
      direction,
      lines: saved,
      units: saved.reduce((sum, line) => sum + line.quantity, 0),
    };
  });
}

export async function countCarStock(carId: number, body: Body, viewer: Viewer) {
  const itemId = integer(body, "item_id", { required: true, min: 1, label: "Item" })!;
  const counted = integer(body, "counted_quantity", { required: true, min: 0, max: 1_000_000, label: "Counted quantity" })!;
  const reason = text(body, "reason", { max: 500, label: "Reason" });
  if (reason === "") throw new ValidationError("Car counts need a reason.");

  return transaction(async (q) => {
    const car = await requireCar(q, carId);
    const stock = await lockItemStock(q, itemId);
    const recorded = stock.cars.find((row) => row.location_id === carId)?.quantity ?? 0;
    let change;
    try {
      change = carCountChange(recorded, counted);
    } catch (error) {
      asValidation(error);
    }
    if (change.missing === 0 && change.found === 0) {
      throw new ValidationError("The counted quantity matches what's on the car; nothing to adjust");
    }
    if (change.missing > 0) {
      await changeCarQuantity(q, itemId, carId, -change.missing);
      const after = stock.item.quantity - change.missing;
      await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, after]);
      await q(
        `insert into stock_movements
           (item_id, movement_type, quantity_change, quantity_after, reason, from_location_id, user_sub, user_name)
         values ($1, 'out', $2, $3, $4, $5, $6, $7)`,
        [itemId, -change.missing, after, `${reason} · Missing from ${car.name} recorded as used`, carId, viewer.sub, viewer.name],
      );
      return { quantity: after, car: counted, warehouse: stock.warehouse, missing: change.missing, found: 0 };
    }
    await changeCarQuantity(q, itemId, carId, change.found);
    const after = stock.item.quantity + change.found;
    await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, after]);
    await q(
      `insert into stock_movements
         (item_id, movement_type, quantity_change, quantity_after, reason, to_location_id, user_sub, user_name)
       values ($1, 'in', $2, $3, $4, $5, $6, $7)`,
      [itemId, change.found, after, `${reason} · Found on ${car.name}`, carId, viewer.sub, viewer.name],
    );
    return { quantity: after, car: counted, warehouse: stock.warehouse, missing: 0, found: change.found };
  });
}

/** Take used units that were never checked out: car first, then warehouse for any shortfall. */
export async function takeUnaccountedUse(
  q: Query,
  itemId: number,
  quantityUsed: number,
  carId: number,
  reason: string,
  reference: string,
  customerId: number | null,
  deviceId: number | null,
  sessionId: number,
  viewer: Viewer,
) {
  const car = await requireCar(q, carId);
  const stock = await lockItemStock(q, itemId);
  const onCar = stock.cars.find((row) => row.location_id === carId)?.quantity ?? 0;
  let split;
  try {
    split = splitUnaccountedUse(quantityUsed, onCar);
  } catch (error) {
    asValidation(error);
  }
  if (split.fromWarehouse > stock.warehouse) {
    throw new ValidationError(
      `${stock.item.name} only has ${onCar} on ${car.name} and ${stock.warehouse} in the warehouse.`,
    );
  }
  if (split.fromCar > 0) {
    await changeCarQuantity(q, itemId, carId, -split.fromCar);
    const afterCar = stock.item.quantity - split.fromCar;
    await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, afterCar]);
    await q(
      `insert into stock_movements
         (item_id, movement_type, quantity_change, quantity_after, reason, reference, customer_id, device_id,
          checkout_session_id, from_location_id, user_sub, user_name)
       values ($1, 'out', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        itemId, -split.fromCar, afterCar, `${reason} · Used from ${car.name} without checkout`,
        reference, customerId, deviceId, sessionId, carId, viewer.sub, viewer.name,
      ],
    );
    stock.item.quantity = afterCar;
  }
  if (split.fromWarehouse > 0) {
    const afterWarehouse = stock.item.quantity - split.fromWarehouse;
    await q("update items set quantity = $2, updated_at = now() where id = $1", [itemId, afterWarehouse]);
    await q(
      `insert into stock_movements
         (item_id, movement_type, quantity_change, quantity_after, reason, reference, customer_id, device_id,
          checkout_session_id, user_sub, user_name)
       values ($1, 'out', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        itemId, -split.fromWarehouse, afterWarehouse,
        `${reason} · Taken from warehouse at check-in because ${car.name} did not have them`,
        reference, customerId, deviceId, sessionId, viewer.sub, viewer.name,
      ],
    );
    stock.item.quantity = afterWarehouse;
  }
  return { ...split, carName: car.name, item: stock.item };
}
