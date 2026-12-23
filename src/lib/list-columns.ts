export type ListColumn = { key: string; label: string; cost?: boolean };

export const ITEM_COLUMNS: ListColumn[] = [
  { key: "item", label: "Item" },
  { key: "sku", label: "SKU" },
  { key: "category", label: "Category" },
  { key: "location", label: "Location" },
  { key: "quantity", label: "Qty" },
  { key: "reorder_threshold", label: "Reorder at" },
  { key: "reorder_quantity", label: "Reorder qty" },
  { key: "unit_cost", label: "Unit cost", cost: true },
  { key: "customer_price", label: "Customer price" },
  { key: "stock_value", label: "Value at cost", cost: true },
  { key: "billable_value", label: "Value at customer price" },
  { key: "markup", label: "Above cost", cost: true },
  { key: "barcode", label: "Barcode" },
  { key: "supplier", label: "Supplier" },
  { key: "status", label: "Status" },
];

export const DEFAULT_ITEM_COLUMNS = [
  "item",
  "category",
  "location",
  "quantity",
  "reorder_threshold",
  "unit_cost",
  "customer_price",
  "stock_value",
  "status",
];

export const DEVICE_COLUMNS: ListColumn[] = [
  { key: "asset_tag", label: "Asset tag" },
  { key: "hostname", label: "Hostname" },
  { key: "make_model", label: "Make / model" },
  { key: "device_type", label: "Type" },
  { key: "make", label: "Make" },
  { key: "model", label: "Model" },
  { key: "serial_number", label: "Serial" },
  { key: "customer", label: "Customer" },
  { key: "assigned_to", label: "Assigned to" },
  { key: "site", label: "Site" },
  { key: "warranty", label: "Warranty" },
  { key: "purchase_date", label: "Purchased" },
  { key: "replacement", label: "Replacement" },
  { key: "status", label: "Status" },
  { key: "halo", label: "Halo ID" },
  { key: "ninja", label: "NinjaOne ID" },
];

export const DEFAULT_DEVICE_COLUMNS = [
  "asset_tag",
  "hostname",
  "customer",
  "assigned_to",
  "warranty",
  "replacement",
  "status",
];

export function availableColumns(columns: ListColumn[], includeCost: boolean): ListColumn[] {
  return columns.filter((column) => includeCost || !column.cost);
}

export function parseColumns(raw: string | undefined, columns: ListColumn[], defaults: string[], includeCost: boolean): string[] {
  const allowed = new Set(availableColumns(columns, includeCost).map((column) => column.key));
  const fallback = defaults.filter((key) => allowed.has(key));
  if (!raw?.trim()) return fallback;
  const selected = raw.split(",").map((key) => key.trim()).filter((key) => allowed.has(key));
  return selected.length ? [...new Set(selected)] : fallback;
}

export function columnsQuery(keys: string[]): string {
  return keys.join(",");
}
