import assert from "node:assert/strict";
import test from "node:test";
import { defaultReportDates, parseReportFilters, reportQuery, usageMovementType } from "../src/lib/report-filters";

test("a fresh reports page defaults usage dates to the last 30 days", () => {
  const now = new Date("2026-12-23T18:00:00Z");
  const filters = parseReportFilters({}, now);
  assert.deepEqual({ from: filters.from, to: filters.to }, defaultReportDates(now));
  assert.equal(usageMovementType(filters), "out");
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
  const filters = parseReportFilters({ from: "", to: "", customer: "4" });
  assert.equal(filters.from, undefined);
  assert.equal(filters.to, undefined);
  assert.equal(filters.customerId, 4);
});
