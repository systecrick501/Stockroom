import assert from "node:assert/strict";
import test from "node:test";
import { printedHostname, validateSupportContact } from "../src/lib/labels";
import { ValidationError } from "../src/lib/validate";

test("customer tags use the computer name without a DNS suffix or invented fallback", () => {
  assert.equal(printedHostname("  RBD-FRONT-01  "), "RBD-FRONT-01");
  assert.equal(printedHostname("Office-PC-23.internal.example.org"), "Office-PC-23");
  assert.equal(printedHostname(" "), "");
});

test("long computer names fit the roll label and keep the distinguishing suffix", () => {
  const long = "WEST-BUILDING-ACCOUNTS-PAYABLE-01234";
  assert.equal(printedHostname(long.slice(0, 23)), long.slice(0, 23));
  assert.equal(printedHostname(long), "WEST-BUILDI…YABLE-01234");
});

test("Systec contacts allow phone, email or website without any required placeholders", () => {
  for (const [phone, address] of [
    ["(312) 555-0100 ext. 45", "support@example.org"],
    ["+1 312 555 0100", ""],
    ["", "https://example.org/support"],
    ["", "help.example.org"],
    ["", ""],
  ]) {
    assert.deepEqual(validateSupportContact({ support_phone: ` ${phone} `, support_address: address }), { phone, address });
  }
});

test("reject invalid, incomplete or overlong support contact updates before printing", () => {
  for (const body of [
    { support_phone: "312-555-0100" },
    { support_address: "help@example.org" },
    { support_phone: "call us", support_address: "" },
    { support_phone: "", support_address: "bad address" },
    { support_phone: "", support_address: "javascript:alert(1)" },
    { support_phone: "1".repeat(25), support_address: "" },
    { support_phone: "", support_address: `${"a".repeat(32)}@example.org` },
  ]) {
    assert.throws(() => validateSupportContact(body), ValidationError);
  }
});
