import assert from "node:assert/strict";
import test from "node:test";
import { deviceChoiceLabel } from "../src/lib/device-label";

test("device choices show the asset tag and hostname", () => {
  assert.equal(deviceChoiceLabel("AT-00901", "RBD-FRONT-01"), "AT-00901 · RBD-FRONT-01");
  assert.equal(deviceChoiceLabel("AT-00901", "  "), "AT-00901");
  assert.equal(deviceChoiceLabel("AT-00901", null), "AT-00901");
});
