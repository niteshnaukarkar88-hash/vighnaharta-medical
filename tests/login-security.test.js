const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "index.htm"), "utf8");
const adapter = fs.readFileSync(path.join(root, "src/role-auth-host-adapter.mjs"), "utf8");
const runtime = fs.readFileSync(path.join(root, "src/role-auth-runtime.mjs"), "utf8");

test("Staff authorization is fetched from the active Staff Firestore bundle on the server", () => {
  assert.match(adapter, /doc\(bundle\.db,\s*"authorizedStaff",\s*user\.uid\)/);
  assert.match(adapter, /getDocFromServer\(staffRef\)/);
  assert.doesNotMatch(adapter, /getDoc\(staffRef\)/);
});

test("Explicit non-active staff status is rejected before dashboard activation", () => {
  assert.match(adapter, /data\.status != null && data\.status !== "active"/);
  assert.match(adapter, /onAccessDenied\(\{ role, uid: user\.uid, reason: "inactive" \}\)/);
  assert.match(adapter, /throw new Error\("STAFF_ACCOUNT_INACTIVE"\)/);
});

test("Existing staff session listens for authorization document changes in its own bundle", () => {
  assert.match(source, /const staffRef=doc\(token\.db,'authorizedStaff',authenticatedUser\.uid\)/);
  assert.match(source, /subscribeForSession\(sessionManager,token/);
  assert.match(source, /sessionManager\.isCurrent\(token\)/);
  assert.match(source, /\(onValue,onError\)=>onSnapshot\(staffRef,onValue,onError\)/);
  assert.match(source, /statusUnsub\);/);
  assert.match(source, /roleAuthIntegration\.logout\(\)/);
});

test("Owner login path remains separate from staff authorization checks", () => {
  assert.match(adapter, /let staffRole = "owner";[\s\S]*?if \(role === "staff"\)/);
  assert.match(adapter, /if \(role === "staff"\) \{[\s\S]*?getDocFromServer\(staffRef\)/);
  assert.match(source, /ownerBundle:\{app,auth,db\}/);
});

test("Dual Auth runtime routes restored and interactive sessions through role-specific bundles", () => {
  assert.match(runtime, /ownerAuth: ownerBundle\.auth/);
  assert.match(runtime, /staffAuth: staffBundle\.auth/);
  assert.match(runtime, /const bundle = router\.getBundleForRole\(context\.role\)/);
  assert.match(runtime, /onActivate\(\{ \.\.\.context, bundle \}\)/);
  assert.match(source, /roleAuthIntegration\.start\(\)/);
});

test("Account transitions clear dashboard data through the serialized lifecycle", () => {
  assert.match(source, /clearSessionUi:\(\)=>\{sessionToken=null;clearDashboardSessionUi\(\);\}/);
  assert.match(source, /function clearDashboardSessionUi\(\)\{scanRun\?\.abort\(new Error\('खाते बदलले किंवा लॉगआउट झाले\.'\)\);clearSubs\(\)/);
  assert.match(source, /cloudMain=\[\],cloudStock=\[\]/);
  assert.match(source, /user=null;owner=false;staffRole='none';ledgerStaff=false;/);
});

test("Attendance local-storage keys are namespaced by the signed-in UID", () => {
  assert.match(source, /\['vighnaharta-attendance-v1',\s*user\.uid,\s*kind/);
  assert.ok(source.includes("const prefix=['vighnaharta-attendance-v1',uid,''].join(':')"));
});
