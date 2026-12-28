const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "index.htm"), "utf8");
const lifecycle = fs.readFileSync(path.join(root, "src/dashboard-host-lifecycle.mjs"), "utf8");
const integration = fs.readFileSync(path.join(root, "src/role-auth-dashboard-integration.mjs"), "utf8");

test("Firestore offline persistence remains enabled", () => {
  assert.match(source, /persistentLocalCache\(\{tabManager:persistentMultipleTabManager\(\)\}\)/);
});

test("Account switching does not blindly clear IndexedDB persistence", () => {
  assert.doesNotMatch(source, /clearIndexedDbPersistence\s*\(/);
});

test("Role transition serializes teardown before starting the next dashboard session", () => {
  assert.match(integration, /onSessionEnd: context => lifecycle\.onSessionEnd\(context\)/);
  assert.match(integration, /onSessionStart: context => lifecycle\.onSessionStart\(context\)/);
  assert.match(lifecycle, /onSessionEnd\(context\)[\s\S]*?clearSessionUi/);
  assert.match(lifecycle, /onSessionStart\(context\)[\s\S]*?await startSessionUi/);
  assert.match(lifecycle, /let tail = Promise\.resolve\(\)/);
});

test("Dashboard teardown unsubscribes listeners and clears in-memory account data", () => {
  assert.match(source, /function clearDashboardSessionUi\(\)\{scanRun\?\.abort\(new Error\('खाते बदलले किंवा लॉगआउट झाले\.'\)\);clearSubs\(\)/);
  assert.match(source, /resetAttendanceCloud\(\)/);
  assert.match(source, /cloudMain=\[\],cloudStock=\[\]/);
  assert.match(source, /user=null;owner=false;staffRole='none';ledgerStaff=false;/);
});

test("Offline cache cleanup is not presented as a completed feature", () => {
  assert.doesNotMatch(source, /pending writes.*cleared/i);
});
