import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultReportDates,
  parseReportFilters,
  parseReportKind,
  reportExportHref,
  reportQuery,
  usageMovementType,
} from "../src/lib/report-filters";

test("opening a movements report defaults dates to the last 30 days", () => {
  const now = new Date("2026-12-23T18:00:00Z");
  const filters = parseReportFilters({ report: "movements" }, now, { defaultDates: true });
  assert.deepEqual({ from: filters.from, to: filters.to }, defaultReportDates(now));
  assert.equal(usageMovementType(filters), "out");
});

test("stock reports do not invent a date range", () => {
  const filters = parseReportFilters({ report: "stock-levels" });
  assert.equal(filters.from, undefined);
  assert.equal(filters.to, undefined);
});

test("applied report filters keep chosen dates and drop unknown values", () => {
  const filters = parseReportFilters({
    from: "2026-12-01",
    to: "2026-12-15",
    customer: "4",
    category: "2",
    location: "nope",
    type: "in",
    status: "out_for_warranty",
    device_type: "Laptop",
    q: "  RBD-FRONT-01 ",
    low: "1",
    margin: "1",
    warranty: "1",
  });
  assert.equal(filters.from, "2026-12-01");
  assert.equal(filters.to, "2026-12-15");
  assert.equal(filters.customerId, 4);
  assert.equal(filters.categoryId, 2);
  assert.equal(filters.locationId, undefined);
  assert.equal(filters.movementType, "in");
  assert.equal(filters.deviceStatus, "out_for_warranty");
  assert.equal(filters.q, "RBD-FRONT-01");
  assert.equal(filters.low, true);
  assert.match(reportQuery(filters), /customer=4/);
  assert.match(reportQuery(filters), /device_type=Laptop/);
  assert.equal(usageMovementType(filters), "in");
});

test("clearing the date fields does not put the 30-day default back", () => {
  const filters = parseReportFilters({ from: "", to: "", customer: "4" }, new Date(), { defaultDates: true });
  assert.equal(filters.from, undefined);
  assert.equal(filters.to, undefined);
  assert.equal(filters.customerId, 4);
});

test("a device export uses device filters and ignores a movement type", () => {
  const filters = parseReportFilters({
    q: "RBD-FRONT-01",
    customer: "4",
    status: "active",
    device_type: "Laptop",
    type: "out",
    warranty: "1",
  });
  assert.equal(
    reportExportHref("devices", filters, true),
    "/api/export/devices?q=RBD-FRONT-01&customer=4&status=active&type=Laptop&warranty=1",
  );
});

test("the margin report is hidden without cost access", () => {
  assert.equal(parseReportKind("margin", false), null);
  assert.equal(parseReportKind("margin", true), "margin");
  assert.equal(parseReportKind("stock-levels", false), "stock-levels");
});
