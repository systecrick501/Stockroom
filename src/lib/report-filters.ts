export type ReportSearch = Record<string, string | undefined>;

export type ReportFilters = {
  q?: string;
  from?: string;
  to?: string;
  customerId?: number;
  categoryId?: number;
  locationId?: number;
  movementType?: "in" | "out" | "adjust";
  deviceStatus?: string;
  deviceType?: string;
  low: boolean;
  margin: boolean;
  warranty: boolean;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = new Set(["in", "out", "adjust"]);
const STATUSES = new Set(["active", "in_repair", "out_for_warranty", "in_stock", "loaned", "retired"]);

function id(value: string | undefined): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function date(value: string | undefined): string | undefined {
  return value && DATE.test(value) ? value : undefined;
}

/** True when the reports page was opened with no filter choices yet. */
export function reportFiltersUnset(search: ReportSearch): boolean {
  return Object.values(search).every((value) => !value);
}

export function defaultReportDates(now = new Date()): { from: string; to: string } {
  return {
    from: new Date(now.getTime() - 30 * 864e5).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}

export function parseReportFilters(search: ReportSearch, now = new Date()): ReportFilters {
  const defaults = reportFiltersUnset(search) ? defaultReportDates(now) : { from: undefined, to: undefined };
  const movementType = search.type && TYPES.has(search.type) ? (search.type as ReportFilters["movementType"]) : undefined;
  const deviceStatus = search.status && STATUSES.has(search.status) ? search.status : undefined;
  return {
    q: search.q?.trim() || undefined,
    from: date(search.from) ?? defaults.from,
    to: date(search.to) ?? defaults.to,
    customerId: id(search.customer),
    categoryId: id(search.category),
    locationId: id(search.location),
    movementType,
    deviceStatus,
    deviceType: search.device_type?.trim() || undefined,
    low: search.low === "1",
    margin: search.margin === "1",
    warranty: search.warranty === "1",
  };
}

export function reportQuery(filters: ReportFilters, extra: Record<string, string | undefined> = {}): string {
  const params = new URLSearchParams();
  const set = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  set("q", filters.q);
  set("from", filters.from);
  set("to", filters.to);
  set("customer", filters.customerId ? String(filters.customerId) : undefined);
  set("category", filters.categoryId ? String(filters.categoryId) : undefined);
  set("location", filters.locationId ? String(filters.locationId) : undefined);
  set("type", filters.movementType);
  set("status", filters.deviceStatus);
  set("device_type", filters.deviceType);
  if (filters.low) params.set("low", "1");
  if (filters.margin) params.set("margin", "1");
  if (filters.warranty) params.set("warranty", "1");
  for (const [key, value] of Object.entries(extra)) set(key, value);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function usageMovementType(filters: ReportFilters): "in" | "out" | "adjust" {
  return filters.movementType ?? "out";
}
