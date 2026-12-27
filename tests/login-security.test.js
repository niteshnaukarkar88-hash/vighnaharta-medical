const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");

test("Staff authorization is fetched from Firestore server, not cache", () => {
  assert.match(source, /getDocFromServer\(doc\(db,'authorizedStaff',u\.uid\)\)/);
});

test("Explicit non-active staff status is rejected during login", () => {
  assert.match(source, /staffData\?\.status!=null&&staffData\.status!=='active'/);
});

test("Existing staff session listens for authorization document changes", () => {
  assert.match(source, /onSnapshot\(staffRef,snap=>/);
  assert.match(source, /statusUnsub\);/);
  assert.match(source, /कर्मचारी खाते निलंबित किंवा बंद आहे/);
});

test("Owner login path is kept separate from staff status checks", () => {
  assert.match(source, /if\(owner\)\{staffRole='owner';ledgerStaff=false;\}/);
});

test("Account changes invalidate the old session and clear in-memory ledger state", () => {
  assert.match(source, /onAuthStateChanged\(auth,async u=>\{const sessionGeneration=\+\+authSessionGeneration;try\{/);
  assert.match(source, /onAuthStateChanged\(auth,async u=>\{const sessionGeneration=\+\+authSessionGeneration;try\{resetDashboardForAuthChange\(\);/);
  assert.ok(source.includes("function resetDashboardForAuthChange({deactivateSession=true}={}){"));
  assert.ok(source.includes("clearDashboardSessionUi();"));
  assert.ok(source.includes("function clearDashboardSessionUi(){clearSubs();"));
  assert.match(source, /cloudMain=\[\],cloudStock=\[\]/);
  assert.match(source, /user=null;owner=false;staffRole='none';ledgerStaff=false;/);
  assert.match(source, /if\(sessionToken\)\{if\(deactivateSession\)sessionManager\.deactivate\(sessionToken\);sessionToken=null;\}/);
});

test("Attendance local-storage keys are namespaced by the signed-in UID", () => {
  assert.match(source, /\['vighnaharta-attendance-v1',\s*user\.uid,\s*kind/);
  assert.ok(source.includes("const prefix=['vighnaharta-attendance-v1',uid,''].join(':')"));
});

test("A delayed authorization response cannot overwrite a newer account session", () => {
  assert.match(source, /let authSessionGeneration=0/);
  assert.match(source, /onAuthStateChanged\(auth,async u=>\{const sessionGeneration=\+\+authSessionGeneration;/);
  assert.match(source, /if\(sessionGeneration!==authSessionGeneration\|\|auth\.currentUser\?\.uid!==u\.uid\)return/);
});
