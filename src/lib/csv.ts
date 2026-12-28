import "server-only";
import {
  DEFAULT_DEVICE_COLUMNS,
  DEVICE_COLUMNS,
  ITEM_COLUMNS,
  parseColumns,
} from "./list-columns";
import { belowTargetMargin, formatMarkupPercent, markupPercent } from "./margin";
import { getTargetMarkupPercent } from "./margin-settings";
import { listDevices, listItems, listMovements, type DeviceRow, type ItemRow } from "./queries";

type Column<T> = [header: string, value: (row: T) => unknown];

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  let s = String(value);
  // Keep spreadsheet apps from evaluating text cells as formulas.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const lines = [columns.map(([h]) => cell(h)).join(",")];
  for (const row of rows) lines.push(columns.map(([, get]) => cell(get(row))).join(","));
  return lines.join("\r\n") + "\r\n";
}

export const REPORTS = {
  "stock-levels": "Stock levels",
  "low-stock": "Low stock",
  movements: "Stock movements",
  devices: "Customer devices",
} as const;

export type ReportKey = keyof typeof REPORTS;

export async function buildReport(report: ReportKey, params: URLSearchParams, includeCost = false): Promise<string> {
  switch (report) {
    case "stock-levels":
    case "low-stock": {
      const rows = await listItems({
        q: params.get("q")?.trim() || undefined,
        category: Number(params.get("category")) || undefined,
        location: Number(params.get("location")) || undefined,
        low: report === "low-stock" || params.get("low") === "1",
        margin: params.get("margin") === "1",
        archived: params.get("archived") === "1",
      });
      if (report === "low-stock") {
        rows.sort((a, b) => a.quantity / Math.max(a.reorder_threshold, 1) - b.quantity / Math.max(b.reorder_threshold, 1));
      }
      const keys = parseColumns(params.get("cols") ?? undefined, ITEM_COLUMNS, [
        "sku", "item", "category", "location", "quantity", "reorder_threshold", "reorder_quantity", "unit_cost", "stock_value", "markup", "customer_price", "billable_value", "barcode", "supplier",
      ], includeCost);
      const columns: Record<string, Column<ItemRow>> = {
        item: ["Name", (r) => r.name],
        sku: ["SKU", (r) => r.sku],
        category: ["Category", (r) => r.category],
        location: ["Location", (r) => r.location],
        quantity: ["Quantity", (r) => r.quantity],
        reorder_threshold: ["Reorder threshold", (r) => r.reorder_threshold],
        reorder_quantity: ["Reorder quantity", (r) => r.reorder_quantity],
        unit_cost: ["Unit cost", (r) => r.unit_cost.toFixed(2)],
        customer_price: ["Customer price", (r) => r.customer_price.toFixed(2)],
        stock_value: ["Stock value", (r) => (r.unit_cost * r.quantity).toFixed(2)],
        billable_value: ["Value at customer price", (r) => (r.customer_price * r.quantity).toFixed(2)],
        markup: ["Markup %", (r) => markupPercent(r.unit_cost, r.customer_price) ?? ""],
        barcode: ["Barcode", (r) => r.barcode],
        supplier: ["Supplier", (r) => r.supplier],
        status: ["Status", (r) => (r.quantity <= 0 ? "Out of stock" : r.quantity <= r.reorder_threshold ? "Low stock" : "In stock")],
      };
      const exportKeys = keys.includes("item") && !keys.includes("sku") ? ["sku", ...keys] : keys;
      const selected = exportKeys.map((key) => columns[key]).filter(Boolean);
      if (report === "low-stock" && !params.get("cols")) {
        selected.push(["Suggested order", (r) => Math.max(r.reorder_quantity, r.reorder_threshold - r.quantity + 1, 0)]);
      }
      if (!params.get("cols") && (report === "stock-levels" || report === "low-stock")) {
        const target = await getTargetMarkupPercent();
        if (includeCost && report === "stock-levels") {
          selected.push([`Below ${formatMarkupPercent(target)}%`, (r) => (belowTargetMargin(r.unit_cost, r.customer_price, target) ? "yes" : "")]);
        } else if (!includeCost) {
          selected.push(["Below margin", (r) => (belowTargetMargin(r.unit_cost, r.customer_price, target) ? "yes" : "no")]);
        }
      }
      return toCsv(rows, selected);
    }
    case "movements": {
      const rows = await listMovements({
        q: params.get("q")?.trim() || undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        type: params.get("type") ?? undefined,
        customerId: Number(params.get("customer")) || undefined,
        categoryId: Number(params.get("category")) || undefined,
        locationId: Number(params.get("location")) || undefined,
        limit: 5000,
      });
      return toCsv(rows, [
        ["Date (UTC)", (r) => new Date(r.created_at).toISOString()],
        ["SKU", (r) => r.sku],
        ["Item", (r) => r.item_name],
        ["Type", (r) => r.movement_type],
        ["Change", (r) => r.quantity_change],
        ["Quantity after", (r) => r.quantity_after],
        ["Reason", (r) => r.reason],
        ["Reference", (r) => r.reference],
        ...(includeCost ? [["Receipt total", (r) => (r.receipt_total == null ? "" : r.receipt_total.toFixed(2))], ["Unit cost", (r) => (r.unit_cost == null ? "" : r.unit_cost.toFixed(2))]] as [string, (r: (typeof rows)[number]) => unknown][] : []),
        ["Customer", (r) => r.customer_name],
        ["Device", (r) => r.asset_tag],
        ["Hostname", (r) => r.hostname],
        ["User", (r) => r.user_name],
      ]);
    }
    case "devices": {
      const rows = await listDevices({
        q: params.get("q")?.trim() || undefined,
        customerId: Number(params.get("customer")) || undefined,
        status: params.get("status") || undefined,
        type: params.get("type") || undefined,
        warranty: params.get("warranty") === "1",
      });
      const keys = parseColumns(params.get("cols") ?? undefined, DEVICE_COLUMNS, DEFAULT_DEVICE_COLUMNS, true);
      const columns: Record<string, Column<DeviceRow> | Column<DeviceRow>[]> = {
        asset_tag: ["Asset tag", (r) => r.asset_tag],
        hostname: ["Hostname", (r) => r.hostname],
        make_model: ["Make / model", (r) => [r.make, r.model].filter(Boolean).join(" ")],
        device_type: ["Type", (r) => r.device_type],
        make: ["Make", (r) => r.make],
        model: ["Model", (r) => r.model],
        serial_number: ["Serial", (r) => r.serial_number],
        customer: ["Customer", (r) => r.customer_name],
        assigned_to: ["Assigned to", (r) => r.assigned_to],
        site: ["Site", (r) => r.site],
        warranty: ["Warranty expires", (r) => r.warranty_expires],
        purchase_date: ["Purchased", (r) => r.purchase_date],
        replacement: [["Replaced by", (r) => r.replaced_by_tag], ["Replaces", (r) => r.replaces_tag]],
        status: ["Status", (r) => r.status],
        halo: ["Halo asset ID", (r) => r.halo_asset_id],
        ninja: ["NinjaOne device ID", (r) => r.ninja_device_id],
      };
      const selected = keys.flatMap((key) => {
        const column = columns[key];
        return Array.isArray(column?.[0]) ? column as Column<DeviceRow>[] : column ? [column as Column<DeviceRow>] : [];
      });
      return toCsv(rows, selected);
    }
  }
}
