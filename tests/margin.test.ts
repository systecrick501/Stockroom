import assert from "node:assert/strict";
import test from "node:test";
import { belowTargetMargin, markupPercent, minCustomerPrice, parseTargetMarkupPercent, projectedUnitCost } from "../src/lib/margin";

test("typical customer price is 20% above unit cost, rounded to cents", () => {
  assert.equal(minCustomerPrice(7.62), 9.14);
  assert.equal(minCustomerPrice(10), 12);
  assert.equal(belowTargetMargin(7.62, 9.14), false);
  assert.equal(belowTargetMargin(7.62, 9.13), true);
  assert.equal(belowTargetMargin(7.62, 15), false);
  assert.equal(belowTargetMargin(0, 0), false);
  assert.equal(markupPercent(10, 12), 20);
  assert.equal(markupPercent(0, 15), null);
});

test("admins can set a different margin alert percent", () => {
  assert.equal(parseTargetMarkupPercent("25"), 25);
  assert.equal(parseTargetMarkupPercent("20.5"), 20.5);
  assert.equal(minCustomerPrice(10, 25), 12.5);
  assert.equal(belowTargetMargin(10, 12, 25), true);
  assert.equal(belowTargetMargin(10, 12.5, 25), false);
  assert.throws(() => parseTargetMarkupPercent("20.55"), /at most one decimal/);
  assert.throws(() => parseTargetMarkupPercent("-1"), /0 to 1000|decimal/);
  assert.throws(() => parseTargetMarkupPercent("1001"), /0 to 1000/);
});

test("stock-in receipt total blends into the projected unit cost", () => {
  assert.equal(projectedUnitCost(2, 7.86, 4, 30), 7.62);
  assert.equal(belowTargetMargin(projectedUnitCost(6, 7.62, 1, 20), 9), true);
});
