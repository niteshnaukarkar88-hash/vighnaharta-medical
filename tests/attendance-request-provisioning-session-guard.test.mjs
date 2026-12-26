import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.htm", import.meta.url), "utf8");

test("staff attendance request listener uses its captured session database", () => {
  const start = source.indexOf("function openSelfAttendance()");
  const end = source.indexOf("\nfunction attendanceLoginEmail", start);
  assert.ok(start >= 0 && end > start, "self attendance listener must exist");
  const block = source.slice(start, end);
  assert.match(block, /const token=sessionToken,uid=user\.uid/);
  assert.match(block, /requestRef\(uid,date,shift,token\.db\)/);
  assert.match(block, /!sessionManager\.isCurrent\(token\)/);
  assert.match(block, /token\.role==='owner'/);
});

test("staff attendance submission rejects stale sessions and writes through captured DB", () => {
  const start = source.indexOf("el('self-attendance-form').onsubmit=async event=>");
  const end = source.indexOf("\nfunction showAttendancePending", start);
  assert.ok(start >= 0 && end > start, "self attendance submit handler must exist");
  const block = source.slice(start, end);
  assert.match(block, /const token=sessionToken,uid=user\.uid/);
  assert.match(block, /if\(!sessionManager\.isCurrent\(token\)\)throw/);
  assert.match(block, /setDoc\(requestRef\(uid,date,shift,token\.db\)/);
  assert.match(block, /if\(sessionManager\.isCurrent\(token\)&&user\?\.uid===uid\)/);
});

test("staff provisioning is restricted to the captured Owner session", () => {
  const start = source.indexOf("el('staff-provision-form').onsubmit=async event=>");
  const end = source.indexOf("\nconst staffAttendanceLink", start);
  assert.ok(start >= 0 && end > start, "staff provisioning handler must exist");
  const block = source.slice(start, end);
  assert.match(block, /const token=sessionToken,ownerId=user\.uid/);
  assert.match(block, /token\.role!=='owner'/);
  assert.match(block, /setDoc\(doc\(token\.db,'authorizedStaff',account\.uid\)/);
  assert.match(block, /if\(!sessionManager\.isCurrent\(token\)\|\|!owner\|\|user\?\.uid!==ownerId\)/);
  assert.match(block, /deleteApp\(secondaryApp\)/);
});
