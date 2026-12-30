import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Staff provisioning is gated by a current Owner session", async () => {
  const page = await readFile(new URL("../index.htm", import.meta.url), "utf8");
  const formStart = page.indexOf("el('staff-provision-form').onsubmit");
  assert.notEqual(formStart, -1, "staff provisioning form handler must exist");
  const formEnd = page.indexOf("const staffAttendanceLink", formStart);
  assert.notEqual(formEnd, -1, "staff provisioning handler boundary must exist");
  const handler = page.slice(formStart, formEnd);

  assert.match(handler, /if\(!owner\|\|!user\|\|!sessionToken\)return;/);
  assert.match(handler, /sessionManager\.isCurrent\(token\)/);
  assert.match(handler, /token\.uid!==ownerId/);
  assert.match(handler, /token\.role!=='owner'/);
  assert.doesNotMatch(handler, /token\.role!=='none'/);
  assert.match(handler, /authorizedStaff',account\.uid\),\{name,username,role,status:'active'\}/, 'new Staff records must be explicitly active');
});
