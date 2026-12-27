import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard reset can clean UI without independently deactivating the session", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  const start = page.indexOf("function resetDashboardForAuthChange(");
  const end = page.indexOf("onAuthStateChanged(auth", start);
  assert.notEqual(start, -1, "dashboard reset function must exist");
  assert.ok(end > start, "dashboard reset function boundary must exist");
  const source = page.slice(start, end);
  assert.match(source, /function resetDashboardForAuthChange\(\{deactivateSession=true\}=\{\}\)/);
  assert.match(source, /if\(deactivateSession\)sessionManager\.deactivate\(sessionToken\)/);
  assert.match(source, /sessionToken=null/);
});

test("existing dashboard reset calls retain the legacy safe default", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  assert.match(page, /resetDashboardForAuthChange\(\)/);
  assert.doesNotMatch(page, /resetDashboardForAuthChange\(\{\s*deactivateSession\s*:\s*false\s*\}\)/);
});
