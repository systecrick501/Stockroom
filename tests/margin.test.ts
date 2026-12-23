import assert from "node:assert/strict";
import test from "node:test";
import { belowTargetMargin, markupPercent, minCustomerPrice, projectedUnitCost } from "../src/lib/margin";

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

test("stock-in receipt total blends into the projected unit cost", () => {
  assert.equal(projectedUnitCost(2, 7.86, 4, 30), 7.62);
  assert.equal(belowTargetMargin(projectedUnitCost(6, 7.62, 1, 20), 9), true);
});
