import assert from "node:assert/strict";
import test from "node:test";
import { lookupHaloAsset } from "../src/lib/halo";
import { lookupNinjaDevice } from "../src/lib/ninja";
import { lookupProduct } from "../src/lib/product";
import { barcodeVariants, isRetailCode } from "../src/lib/scan";

const upc = "888462079525";

test("UPC, EAN and GTIN check digits and leading zeros", () => {
  for (const code of ["96385074", upc, `0${upc}`, `00${upc}`]) assert.ok(isRetailCode(code));
  assert.deepEqual(barcodeVariants(`0${upc}`), [upc, `0${upc}`, `00${upc}`]);
  assert.deepEqual(barcodeVariants("AT-1234"), ["AT-1234"]);
});

test("invalid check digits, internal tags and arbitrary QR contents never leave Stockroom", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const value of ["00000000", "888462079526", "AT-10232", "https://example.org", `${upc},${upc}`]) {
    await assert.rejects(lookupProduct(value), /Check the digits/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("catalog projects a matching product into editable fields and keeps the scanned UPC", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.href, `https://api.upcitemdb.com/prod/trial/lookup?upc=${upc}`);
    return Response.json({
      code: "OK",
      items: [
        { title: "Wrong", upc: "012345678905" },
        { title: " Watch ", brand: "Acme", model: "M5", ean: `0${upc}`, description: "Black", offers: [{}] },
      ],
    });
  });
  assert.deepEqual(await lookupProduct(upc), { name: "Watch", description: "Acme M5\nBlack", barcode: upc });
});

test("no exact match, quota and provider failures are distinct", async (t) => {
  const replies = [
    Response.json({ code: "OK", items: [{ title: "Wrong", upc: "012345678905" }] }),
    new Response(null, { status: 429 }),
    new Response("not JSON"),
  ];
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  assert.equal(await lookupProduct(upc), null);
  await assert.rejects(lookupProduct(upc), /limit/);
  await assert.rejects(lookupProduct(upc), /unavailable/);
});

// No network or database access. Fixtures deliberately contain fuzzy hits and unrelated fields.
test("Halo checks exact tag, serial, and key fields, never a substring or an unrelated field", async (t) => {
  process.env.HALO_BASE_URL = "https://halo.example";
  process.env.HALO_CLIENT_ID = process.env.HALO_CLIENT_SECRET = "test";
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    if (url.pathname === "/auth/token") return Response.json({ access_token: "test" });
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(url.pathname, "/api/Asset");
    assert.equal(url.searchParams.get("search"), "ab/42");
    assert.equal(url.searchParams.get("includeassetfields"), "true");
    return Response.json({ assets: [
      { id: 1, inventory_number: " AB/42 ", client_id: 10 },
      { id: 2, inventory_number: "ab/420", client_id: 10 },
      { id: 3, key_field2: "ab/42", client_id: 10 },
      { id: 4, fields: [{ name: "Serial Number", value: "AB/42" }], client_id: 10 },
      { id: 5, fields: [{ name: "Notes", value: "ab/42" }], client_id: 10 },
      { id: 6, inventory_number: "ab/42", client_id: 99 },
    ] });
  });
  const { matches } = await lookupHaloAsset("ab/42", new Map([[10, 1]]));
  assert.deepEqual(matches.map((m) => m.id), [1, 3, 4]);
});

test("NinjaOne combines exact serial and configured tag results by device, with partial failure feedback", async (t) => {
  process.env.NINJA_BASE_URL = "https://ninja.example";
  process.env.NINJA_CLIENT_ID = process.env.NINJA_CLIENT_SECRET = "test";
  let failTags = false;
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/ws/oauth/token") return Response.json({ access_token: "test" });
    assert.equal(init.method ?? "GET", "GET");
    if (url.pathname === "/v2/queries/computer-systems") {
      return Response.json({ results: [
        { deviceId: 2, name: "PC2", serialNumber: "Other", biosSerialNumber: "ABC", organizationId: 7 },
        { deviceId: 3, serialNumber: "ABC123", organizationId: 7 },
      ] });
    }
    assert.equal(url.pathname, "/v2/queries/custom-fields");
    assert.equal(url.searchParams.get("fields"), "shopTag");
    assert.equal(url.searchParams.get("showSecureValues"), "false");
    if (failTags) return new Response(null, { status: 403 });
    return Response.json({ results: [
      { deviceId: 1, organizationId: 7, fields: { shopTag: "abc", private: "unrelated" } },
      { deviceId: 2, organizationId: 7, fields: { shopTag: "ABC" } },
      { deviceId: 4, organizationId: 99, fields: { assetTag: "ABC" } },
    ] });
  });
  const scope = new Map([[7, 1]]);
  const result = await lookupNinjaDevice("abc", "shopTag", scope);
  assert.deepEqual(result.matches.map((m) => m.id).sort(), [1, 2]);
  assert.equal(result.matches.find((m) => m.id === 2)?.serial, "ABC");
  assert.ok(!JSON.stringify(result).includes("unrelated"));
  failTags = true;
  const partial = await lookupNinjaDevice("abc", "shopTag", scope);
  assert.deepEqual(partial.matches.map((m) => m.id), [2]);
  assert.match(partial.warning ?? "", /tag field/);
});
