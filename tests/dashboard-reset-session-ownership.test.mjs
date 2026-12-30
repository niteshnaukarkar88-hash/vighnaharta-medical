import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dual-auth integration owns dashboard session activation and cleanup", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  assert.match(page, /createRoleAuthDashboardIntegration/);
  assert.match(page, /createStaffFirebaseBundleFactory/);
  assert.match(page, /clearSessionUi:\(\)=>\{sessionToken=null;clearDashboardSessionUi\(\);\}/);
  assert.match(page, /startSessionUi:async\(\{user:authenticatedUser,role,staffRole:resolvedStaffRole,bundle,token\}\)/);
  assert.match(page, /sessionToken=token;user=authenticatedUser;owner=role==='owner'/);
});

test("legacy single-Auth observer and direct login controls are removed", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  assert.doesNotMatch(page, /onAuthStateChanged\(auth,async u=>/);
  assert.doesNotMatch(page, /signInWithEmailAndPassword\(auth,/);
  assert.doesNotMatch(page, /sendPasswordResetEmail\(auth,/);
  assert.match(page, /roleAuthIntegration\.login\(/);
  assert.match(page, /roleAuthIntegration\.requestPasswordReset\(/);
  assert.match(page, /roleAuthIntegration\.logout\(/);
});

test("Staff status listener uses Staff bundle and role-aware logout", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  const start = page.indexOf("startSessionUi:async");
  const end = page.indexOf("\n }\n});", start);
  const source = page.slice(start, end);
  assert.match(source, /doc\(token\.db,'authorizedStaff',authenticatedUser\.uid\)/);
  assert.match(source, /subscribeForSession\(sessionManager,token/);
  assert.match(source, /sessionManager\.isCurrent\(token\)/);
  assert.match(source, /roleAuthIntegration\.logout\(\)/);
  assert.doesNotMatch(source, /signOut\(auth\)/);
});


test("Quantity Stock listener is Owner-only and BillScan summary uses authoritative stock records", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  const start = page.indexOf("startSessionUi:async");
  const end = page.indexOf("\\n }\\n});", start);
  const source = page.slice(start, end);
  assert.match(source, /if\\(owner\\)\\{[\\s\\S]*?scanWatch\\(\\{includeStock:true\\}\\)/);
  assert.match(source, /else if\\(ledgerStaff\\)\\{[\\s\\S]*?scanWatch\\(\\)/);
  assert.doesNotMatch(source, /else if\\(ledgerStaff\\)\\{[\\s\\S]*?scanWatch\\(\\{includeStock:true\\}\\)/);
  const renderStart = page.indexOf("function scanRender()");
  const renderEnd = page.indexOf("\\nfunction scanWatch", renderStart);
  const render = page.slice(renderStart, renderEnd);
  assert.match(render, /owner\\?\\(medicineStockRows\\.length/);
  assert.match(render, /medicineStockRows\\.map/);
  assert.doesNotMatch(render, /for\\(const b of scanBills\\)[\\s\\S]*?summary\\.set/);
});
