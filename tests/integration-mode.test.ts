import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { modeAllowsRead, NINJA_WRITES_AVAILABLE, ninjaWriteAllowed, parseMode, parseWriteOptIn } from "../src/lib/integration-mode";

test("integrations default to disabled and writes stay off unless separately opted in", () => {
  assert.equal(parseMode(undefined), "disabled");
  assert.equal(parseMode("enabled"), "disabled");
  assert.equal(parseMode("read_only"), "read_only");
  assert.equal(modeAllowsRead("disabled"), false);
  assert.equal(modeAllowsRead("read_only"), true);
  assert.equal(parseWriteOptIn(undefined), false);
  assert.equal(parseWriteOptIn("true"), true);
  assert.equal(ninjaWriteAllowed("disabled", true), false);
  assert.equal(ninjaWriteAllowed("read_only", false), false);
  assert.equal(ninjaWriteAllowed("read_only", true), true);
});

test("NinjaOne stays read-only: no write opt-in, and no management scope on tokens", async () => {
  assert.equal(NINJA_WRITES_AVAILABLE, false);
  const ninja = await readFile("src/lib/ninja.ts", "utf8");
  assert.match(ninja, /NINJA_WRITES_AVAILABLE \? "monitoring management" : "monitoring"/);
});

test("general settings reject credentials, and no client component receives a secret", async () => {
  const settings = await readFile("src/app/api/settings/route.ts", "utf8");
  assert.match(settings, /rejectSecrets\(body\)/);
  const credentials = await readFile("src/lib/credentials.ts", "utf8");
  const shown = credentials.match(/export type SavedConnection = .*/)?.[0] ?? "";
  assert.match(shown, /hasSecret: boolean/);
  assert.doesNotMatch(shown, /clientSecret/);
  for (const file of ["src/lib/halo.ts", "src/lib/ninja.ts", "src/lib/credentials.ts"]) {
    assert.doesNotMatch(await readFile(file, "utf8"), /console\./);
  }
});
