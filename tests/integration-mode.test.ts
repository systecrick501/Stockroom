import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { modeAllowsRead, ninjaWriteAllowed, parseMode, parseWriteOptIn } from "../src/lib/integration-mode";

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

test("settings reject credential fields and never persist or echo secret values", async () => {
  const settings = await readFile("src/app/api/settings/route.ts", "utf8");
  const page = await readFile("src/app/settings/page.tsx", "utf8");
  const forms = await readFile("src/components/settings-forms.tsx", "utf8");
  assert.match(settings, /API credentials are entered in App Secrets/);
  assert.match(settings, /rejectSecrets/);
  assert.doesNotMatch(settings, /save\("HALO_CLIENT_SECRET"/);
  assert.doesNotMatch(page, /HALO_CLIENT_SECRET.*=/);
  assert.doesNotMatch(forms, /type="password"/);
  assert.doesNotMatch(forms, /client_secret/);
  for (const file of ["src/lib/halo.ts", "src/lib/ninja.ts", "src/lib/integrations.ts"]) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /console\.(log|info|debug|error)\([^)]*SECRET/);
    assert.doesNotMatch(source, /insert into app_settings[\s\S]*SECRET/);
  }
});
