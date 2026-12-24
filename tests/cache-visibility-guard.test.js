const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");

test("ledger listeners ignore cached snapshots until the server confirms access", () => {
  const start = source.indexOf("function watch(coll)");
  assert.notEqual(start, -1, "ledger watch function must exist");
  const end = source.indexOf("\nconst attendanceStatus", start);
  assert.notEqual(end, -1, "ledger watch function boundary must exist");
  const watch = source.slice(start, end);
  const cacheGuard = watch.indexOf("if(snap.metadata.fromCache)return;");
  const dataRead = watch.indexOf("const ds=[...snap.docs]");
  assert.notEqual(cacheGuard, -1, "cache guard must exist");
  assert.notEqual(dataRead, -1, "snapshot data mapping must exist");
  assert.ok(cacheGuard < dataRead, "cache guard must run before reading cached documents");
});
