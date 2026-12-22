import assert from "node:assert/strict";
import test from "node:test";
import { printedHostname, publicOrigin, qrPayload, validateSupportContact } from "../src/lib/labels";
import { parseStockroomUrl } from "../src/lib/scan";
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

test("publicOrigin resolves configured URL or request headers for QR links", () => {
  const h = (entries: Record<string, string>) => new Headers(entries);
  assert.equal(publicOrigin(h({ host: "localhost:3000" }), "https://stockroom.systecitpros.com/labels"), "https://stockroom.systecitpros.com");
  assert.equal(publicOrigin(h({ "x-forwarded-host": "stockroom.example.com", "x-forwarded-proto": "https" }), ""), "https://stockroom.example.com");
  assert.equal(publicOrigin(h({ host: "localhost:3000" }), ""), "http://localhost:3000");
  assert.equal(publicOrigin(h({ host: "bad host/path" }), ""), null);
});

test("qrPayload builds Stockroom item/device URLs and parseStockroomUrl reads them back", () => {
  const deviceUrl = qrPayload("https://stockroom.systecitpros.com", "device", 42, "AT-00101");
  assert.equal(deviceUrl, "https://stockroom.systecitpros.com/devices/42");
  assert.deepEqual(parseStockroomUrl(deviceUrl), { kind: "device", id: 42 });

  const itemUrl = qrPayload("http://localhost:3000", "item", 7, "SKU-7");
  assert.equal(itemUrl, "http://localhost:3000/items/7");
  assert.deepEqual(parseStockroomUrl(itemUrl), { kind: "item", id: 7 });

  assert.equal(qrPayload(null, "device", 42, "AT-00101"), "AT-00101");
  assert.equal(parseStockroomUrl("AT-00101"), null);
  assert.equal(parseStockroomUrl("https://stockroom.systecitpros.com/settings"), null);
});
