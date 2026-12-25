import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.htm", import.meta.url), "utf8");
const start = source.indexOf("async function migrateLocalAttendance()");
assert.notEqual(start, -1, "attendance migration function must exist");
const end = source.indexOf("\nel('attendance-migrate')", start);
assert.notEqual(end, -1, "attendance migration function boundary must exist");
const migration = source.slice(start, end);

test("migration revalidates the captured session after the async Cloud read", () => {
  const read = migration.indexOf("await transaction.get(ref)");
  const existingCheck = migration.indexOf("if(current.exists())return false", read);
  const guard = migration.indexOf("if(!sessionManager.isCurrent(token)||user?.uid!==uid||!owner)throw", read);
  assert.ok(read >= 0, "transaction must read the Cloud record");
  assert.ok(guard > read && guard < existingCheck,
    "session guard must run after the awaited read and before handling the Cloud record");
});

test("migration has a session guard immediately before queuing the Cloud write", () => {
  const write = migration.indexOf("transaction.set(ref,{key,value,updatedBy:uid,updatedAt:serverTimestamp()})");
  const guard = migration.lastIndexOf("if(!sessionManager.isCurrent(token)||user?.uid!==uid||!owner)throw", write);
  assert.ok(write >= 0, "migration Cloud write must exist");
  assert.ok(guard >= 0 && write - guard < 250,
    "a current-session and owner guard must be adjacent to the Cloud write");
});

test("migration skips existing Cloud records and does not delete local attendance", () => {
  assert.match(migration, /if\(current\.exists\(\)\)return false/);
  assert.doesNotMatch(migration, /removeItem|deleteDoc|attendanceCloud\.delete/);
});
