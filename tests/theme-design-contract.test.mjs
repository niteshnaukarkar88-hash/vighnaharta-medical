import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");

test("medical theme exposes emerald and gold design tokens", () => {
  assert.match(page, /--vh-emerald-950\s*:\s*#063522/i);
  assert.match(page, /--vh-emerald-900\s*:\s*#07452f/i);
  assert.match(page, /--vh-gold\s*:\s*#d8b653/i);
  assert.match(page, /--medical-action\s*:\s*#10B981/i);
});

test("light and dark themes have explicit root palettes and a working toggle hook", () => {
  assert.match(page, /data-medical-theme=["']dark["']/);
  assert.match(page, /data-medical-theme=["']light["']/);
  assert.match(page, /id=["']medical-theme-toggle["']/);
  assert.match(page, /medical-theme-toggle/);
});

test("Marathi, English and Hindi language selector is present", () => {
  assert.match(page, /id=["']app-language["']/);
  for (const language of ["mr", "en", "hi"]) {
    assert.match(page, new RegExp(`<option value=["']${language}["']`));
  }
});

test("responsive layout breakpoints and dashboard navigation styles exist", () => {
  assert.match(page, /@media\s*\(max-width\s*:\s*\d+px\)/);
  assert.match(page, /@media\s*\(min-width\s*:\s*\d+px\)/);
  assert.match(page, /\.dashboard-hero/);
  assert.match(page, /#app-nav/);
  assert.match(page, /#compact-nav/);
});

test("design styles include core business modules", () => {
  for (const selector of ["#ledger-panel", "#stock-panel", "#bill-scanner-panel", "#attendance-panel", "#salary-payments-panel"]) {
    assert.ok(page.includes(selector), `Expected styling or layout hook for ${selector}`);
  }
});
