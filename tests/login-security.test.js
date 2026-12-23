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
