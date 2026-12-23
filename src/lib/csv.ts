import "server-only";
import { belowTargetMargin, markupPercent } from "./margin";
import { listDevices, listItems, listMovements, lowStockItems } from "./queries";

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
      const rows = report === "low-stock" ? await lowStockItems() : await listItems();
      return toCsv(rows, [
        ["SKU", (r) => r.sku],
        ["Name", (r) => r.name],
        ["Category", (r) => r.category],
        ["Location", (r) => r.location],
        ["Quantity", (r) => r.quantity],
        ["Reorder threshold", (r) => r.reorder_threshold],
        ["Reorder quantity", (r) => r.reorder_quantity],
        ["Suggested order", (r) => Math.max(r.reorder_quantity, r.reorder_threshold - r.quantity + 1, 0)],
        ...(includeCost ? [
          ["Unit cost", (r) => r.unit_cost.toFixed(2)],
          ["Stock value", (r) => (r.unit_cost * r.quantity).toFixed(2)],
          ["Markup %", (r) => markupPercent(r.unit_cost, r.customer_price) ?? ""],
          ["Below 20%", (r) => (belowTargetMargin(r.unit_cost, r.customer_price) ? "yes" : "")],
        ] as [string, (r: (typeof rows)[number]) => unknown][] : []),
        ["Customer price", (r) => r.customer_price.toFixed(2)],
        ["Value at customer price", (r) => (r.customer_price * r.quantity).toFixed(2)],
        ["Barcode", (r) => r.barcode],
        ["Supplier", (r) => r.supplier],
      ]);
    }
    case "movements": {
      const rows = await listMovements({
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        type: params.get("type") ?? undefined,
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
        ["User", (r) => r.user_name],
      ]);
    }
    case "devices": {
      const rows = await listDevices();
      return toCsv(rows, [
        ["Asset tag", (r) => r.asset_tag],
        ["Customer", (r) => r.customer_name],
        ["Type", (r) => r.device_type],
        ["Make", (r) => r.make],
        ["Model", (r) => r.model],
        ["Serial", (r) => r.serial_number],
        ["Hostname", (r) => r.hostname],
        ["Status", (r) => r.status],
        ["Assigned to", (r) => r.assigned_to],
        ["Site", (r) => r.site],
        ["Purchased", (r) => r.purchase_date],
        ["Warranty expires", (r) => r.warranty_expires],
        ["Halo asset ID", (r) => r.halo_asset_id],
        ["NinjaOne device ID", (r) => r.ninja_device_id],
        ["NinjaOne last contact (UTC)", (r) => r.ninja_last_contact && new Date(r.ninja_last_contact).toISOString()],
        ["Replaced by", (r) => r.replaced_by_tag],
        ["Replaces", (r) => r.replaces_tag],
      ]);
    }
  }
}
