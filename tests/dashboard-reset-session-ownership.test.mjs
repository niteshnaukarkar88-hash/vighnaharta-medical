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
  assert.ok(source.includes("scanWatch({includeStock:true})"), "Owner must subscribe to quantity stock");
  assert.ok(source.includes("else if(ledgerStaff){"), "Ledger Staff session branch must exist");
  const staffBranch = source.slice(source.indexOf("else if(ledgerStaff){"));
  assert.ok(staffBranch.includes("scanWatch()"), "Ledger Staff must use BillScan-only listener");
  assert.ok(!staffBranch.includes("scanWatch({includeStock:true})"), "Ledger Staff must not subscribe to quantity stock");
  const renderStart = page.indexOf("function scanRender()");
  const renderEnd = page.indexOf("\\nfunction scanWatch", renderStart);
  const render = page.slice(renderStart, renderEnd);
  assert.ok(render.includes("medicineStockRows.length"), "BillScan summary must use authoritative stock rows");
  assert.ok(render.includes("medicineStockRows.map"), "BillScan summary must render medicine stock rows");
  assert.ok(!/for\\s*\\(const b of scanBills\\)[\\s\\S]*?summary\\.set/.test(render), "BillScan summary must not aggregate bill history");
});
