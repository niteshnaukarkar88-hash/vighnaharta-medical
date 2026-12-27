const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");

test("Firestore offline persistence remains enabled", () => {
  assert.match(source, /persistentLocalCache\(\{tabManager:persistentMultipleTabManager\(\)\}\)/);
});

test("Account switching does not blindly clear IndexedDB persistence", () => {
  assert.doesNotMatch(source, /clearIndexedDbPersistence\s*\(/);
});

test("Account transition unsubscribes old listeners before resetting session state", () => {
  const callback = source.indexOf("onAuthStateChanged(auth,async u=>");
  assert.notEqual(callback, -1, "auth state callback must exist");
  const cleanup = source.indexOf("function clearDashboardSessionUi(){");
  assert.notEqual(cleanup, -1, "dashboard UI cleanup helper must exist");
  const section = source.slice(cleanup, cleanup + 12000);
  assert.match(source, /function resetDashboardForAuthChange\(\{deactivateSession=true\}=\{\}\)\{[\s\S]*?clearDashboardSessionUi\(\);/);
  assert.match(section, /clearSubs\(\)/);
  assert.match(section, /cloudMain=\[\]/);
  assert.match(section, /cloudStock=\[\]/);
  assert.match(section, /resetAttendanceCloud\(\)/);
  assert.match(section, /sessionGeneration=\+\+authSessionGeneration/);
});

test("Offline cache cleanup is not presented as a completed feature", () => {
  assert.doesNotMatch(source, /pending writes.*cleared/i);
});
