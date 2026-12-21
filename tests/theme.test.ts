import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { APP_NAME, APP_TITLE, BRAND } from "../src/lib/theme";

test("theme keeps the Stockroom name and Systec logo colors in one place", async () => {
  assert.equal(APP_NAME, "Stockroom");
  assert.equal(APP_TITLE, "Stockroom – Inventory");
  assert.equal(BRAND.blue, "#1c4695");
  assert.equal(BRAND.gray, "#646567");
  const css = await readFile("src/app/globals.css", "utf8");
  const theme = await readFile("src/lib/theme.ts", "utf8");
  const labels = await readFile("src/app/labels/page.tsx", "utf8");
  const brand = await readFile("src/components/brand.tsx", "utf8");
  const nav = await readFile("src/components/nav.tsx", "utf8");
  assert.match(css, /--color-brand: #1c4695/);
  assert.match(css, /--color-brand-gray: #646567/);
  assert.match(theme, /src\/app\/labels\/systec-logo\.png/);
  assert.doesNotMatch(brand, /bg-black/);
  assert.match(nav, /bg-white/);
  assert.match(nav, /<header/);
  assert.match(labels, /w-\[1\.16in\]/);
  assert.match(labels, /grid-cols-\[minmax\(0,max-content\)_minmax\(0,max-content\)\]/);
});
