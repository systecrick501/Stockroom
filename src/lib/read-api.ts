import "server-only";
import { can, type Viewer } from "./auth";
import type { ItemRow, MovementRow } from "./queries";

export function canSeeCost(viewer: Viewer): boolean {
  return can(viewer, "manage_items");
}

export function publicItem(item: ItemRow, viewer: Viewer): ItemRow | Omit<ItemRow, "unit_cost"> {
  if (canSeeCost(viewer)) return item;
  const rest = { ...item };
  delete (rest as { unit_cost?: number }).unit_cost;
  return rest;
}

export function publicItems(items: ItemRow[], viewer: Viewer) {
  return items.map((item) => publicItem(item, viewer));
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
