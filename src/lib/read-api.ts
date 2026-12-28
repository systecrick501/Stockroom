import "server-only";
import { can, type Viewer } from "./request-auth";
import { belowTargetMargin } from "./margin";
import { getTargetMarkupPercent } from "./margin-settings";
import type { ItemRow, MovementRow } from "./queries";

export function canSeeCost(viewer: Viewer): boolean {
  return can(viewer, "manage_items");
}

export type PublicItem = (ItemRow | Omit<ItemRow, "unit_cost">) & { below_margin: boolean };

type LookupItem = {
  id: number;
  sku: string;
  name: string;
  quantity: number;
  reorder_threshold: number;
  customer_price: number;
  unit_cost: number;
  barcode: string | null;
  location: string | null;
  warehouse_quantity: number;
};

function withMarginFlag(item: ItemRow, markupPercent: number): ItemRow & { below_margin: boolean } {
  return {
    ...item,
    below_margin: belowTargetMargin(item.unit_cost, item.customer_price, markupPercent),
  };
}

function stripCost<T extends { unit_cost?: number }>(item: T, viewer: Viewer): T | Omit<T, "unit_cost"> {
  if (canSeeCost(viewer)) return item;
  const rest = { ...item };
  delete rest.unit_cost;
  return rest;
}

export async function publicItem(item: ItemRow, viewer: Viewer): Promise<PublicItem> {
  return stripCost(withMarginFlag(item, await getTargetMarkupPercent()), viewer);
}

export async function publicItems(items: ItemRow[], viewer: Viewer): Promise<PublicItem[]> {
  const markup = await getTargetMarkupPercent();
  return items.map((item) => stripCost(withMarginFlag(item, markup), viewer));
}

export async function publicLookupItems(items: LookupItem[], viewer: Viewer) {
  const markup = await getTargetMarkupPercent();
  return items.map((item) =>
    stripCost(
      {
        ...item,
        below_margin: belowTargetMargin(item.unit_cost, item.customer_price, markup),
      },
      viewer,
    ),
  );
}

export function publicMovement(row: MovementRow, viewer: Viewer): MovementRow {
  if (canSeeCost(viewer)) return row;
  return { ...row, unit_cost: null, receipt_total: null };
}

export function publicMovements(rows: MovementRow[], viewer: Viewer): MovementRow[] {
  return rows.map((row) => publicMovement(row, viewer));
}

export function queryFlag(url: URL, key: string): boolean {
  const value = url.searchParams.get(key);
  return value === "1" || value === "true";
}

export function queryInt(url: URL, key: string): number | undefined {
  const raw = url.searchParams.get(key);
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export function queryText(url: URL, key: string): string | undefined {
  const value = url.searchParams.get(key)?.trim();
  return value ? value : undefined;
}
