import assert from "node:assert/strict";
import test from "node:test";
import { parseStockroomUrl } from "../src/lib/scan";
import { configuredOrigin, printedHostname, validateSupportContact } from "../src/lib/labels";
import { computeNextAssetTag } from "../src/lib/queries";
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

test("STOCKROOM_PUBLIC_URL fixes the QR address, and anything else leaves it to the browser", () => {
  assert.equal(configuredOrigin("https://stockroom.example.com/labels"), "https://stockroom.example.com");
  for (const value of ["", "stockroom", "javascript:alert(1)"]) assert.equal(configuredOrigin(value), null);
});

test("scanned Stockroom links resolve to an item or device", () => {
  assert.deepEqual(parseStockroomUrl("https://stockroom.example.com/devices/42"), { kind: "device", id: 42 });
  assert.deepEqual(parseStockroomUrl("http://localhost:3000/items/7"), { kind: "item", id: 7 });
  assert.equal(parseStockroomUrl("AT-00101"), null);
  assert.equal(parseStockroomUrl("https://stockroom.example.com/settings"), null);
});

test("computeNextAssetTag keeps the highest sequence across prefix changes and ignores Halo fallback IDs", () => {
  assert.equal(computeNextAssetTag("AT-", []), "AT-00101");
  assert.equal(computeNextAssetTag("ST-", ["AT-00101", "AT-00115"]), "ST-00116");
  assert.equal(computeNextAssetTag("AT-", ["AT-00101", "ST-00116", "ST-00120"]), "AT-00121");
  assert.equal(computeNextAssetTag("AT-", ["at-00130", "HALO-99999", "DELL-2026"]), "AT-00131");
  assert.equal(computeNextAssetTag("AT-", ["AT-00101", "SN1234567"]), "AT-00102");
  assert.equal(computeNextAssetTag("AT-", ["AT-200"]), "AT-00201");
});
