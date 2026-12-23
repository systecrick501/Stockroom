import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_DEVICE_COLUMNS,
  DEFAULT_ITEM_COLUMNS,
  DEVICE_COLUMNS,
  ITEM_COLUMNS,
  parseColumns,
} from "../src/lib/list-columns";

test("customer devices default to hostname and omit make/model", () => {
  assert.deepEqual(parseColumns(undefined, DEVICE_COLUMNS, DEFAULT_DEVICE_COLUMNS, true), DEFAULT_DEVICE_COLUMNS);
  assert.equal(DEFAULT_DEVICE_COLUMNS.includes("hostname"), true);
  assert.equal(DEFAULT_DEVICE_COLUMNS.includes("make_model"), false);
});

test("column picker keeps known keys, drops cost columns without permission, and falls back to defaults", () => {
  assert.deepEqual(parseColumns("hostname,serial_number,nope", DEVICE_COLUMNS, DEFAULT_DEVICE_COLUMNS, true), ["hostname", "serial_number"]);
  assert.deepEqual(parseColumns("item,unit_cost,customer_price", ITEM_COLUMNS, DEFAULT_ITEM_COLUMNS, false), ["item", "customer_price"]);
  assert.deepEqual(parseColumns("unknown", ITEM_COLUMNS, DEFAULT_ITEM_COLUMNS, true), DEFAULT_ITEM_COLUMNS.filter((key) => ITEM_COLUMNS.some((column) => column.key === key)));
});
