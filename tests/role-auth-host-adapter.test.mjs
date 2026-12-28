import test from "node:test";
import assert from "node:assert/strict";
import { createSessionManager } from "../src/firebase-session-manager.mjs";
import { createRoleAuthHostAdapter } from "../src/role-auth-host-adapter.mjs";

function fixture({ staffRecord = { role: "ledgerStaff", status: "active" }, onSessionStart = async () => {}, onSessionEnd = async () => {} } = {}) {
  const sessionManager = createSessionManager();
  const owner = { app: {}, auth: {}, db: {} };
  const staff = { app: {}, auth: {}, db: {} };
  const reads = [];
  const denied = [];
  const adapter = createRoleAuthHostAdapter({
    sessionManager, ownerUid: "owner-uid",
    doc: (db, collection, uid) => ({ db, collection, uid }),
    getDocFromServer: async ref => {
      reads.push(ref);
      return { exists: () => !!staffRecord, data: () => staffRecord };
    },
    onSessionStart, onSessionEnd,
    onAccessDenied: event => denied.push(event)
  });
  return { adapter, sessionManager, owner, staff, reads, denied };
}
const context = (role, user, bundle, generation = 1, current = () => true) => ({
  role, user, bundle, token: { role, uid: user.uid, generation }, isCurrent: current
});

test("activates Owner with the exact Owner bundle and session token", async () => {
  const f = fixture();
  const user = { uid: "owner-uid" };
  assert.equal(await f.adapter.onActivate(context("owner", user, f.owner)), true);
  const active = f.sessionManager.current();
  assert.equal(active.uid, user.uid);
  assert.equal(active.role, "owner");
  assert.equal(active.db, f.owner.db);
  assert.equal(f.reads.length, 0);
});

test("server-verifies Staff on the Staff database before activating a session", async () => {
  const f = fixture();
  const user = { uid: "staff-uid" };
  assert.equal(await f.adapter.onActivate(context("staff", user, f.staff)), true);
  assert.equal(f.reads.length, 1);
  assert.equal(f.reads[0].db, f.staff.db);
  assert.equal(f.sessionManager.current().db, f.staff.db);
  assert.equal(f.sessionManager.current().role, "ledgerStaff");
});

test("maps an authorized non-ledger Staff account to attendanceOnly", async () => {
  const f = fixture({ staffRecord: { role: "unknown", status: "active" } });
  await f.adapter.onActivate(context("staff", { uid: "staff-uid" }, f.staff));
  assert.equal(f.sessionManager.current().role, "attendanceOnly");
});

test("does not activate Staff when server authorization is missing", async () => {
  const f = fixture({ staffRecord: null });
  await assert.rejects(f.adapter.onActivate(context("staff", { uid: "staff-uid" }, f.staff)), /STAFF_NOT_AUTHORIZED/);
  assert.equal(f.sessionManager.current(), null);
  assert.deepEqual(f.denied, [{ role: "staff", uid: "staff-uid", reason: "not-authorized" }]);
});

test("does not activate a Staff session if its role changes during server read", async () => {
  const f = fixture();
  let current = true;
  const promise = f.adapter.onActivate(context("staff", { uid: "staff-uid" }, f.staff, 1, () => current));
  current = false;
  assert.equal(await promise, false);
  assert.equal(f.sessionManager.current(), null);
});

test("deactivation clears only the matching session and invokes host cleanup", async () => {
  const ended = [];
  const f = fixture({ onSessionEnd: async event => ended.push(event) });
  const user = { uid: "owner-uid" };
  const observerToken = { role: "owner", uid: user.uid, generation: 4 };
  await f.adapter.onActivate({ ...context("owner", user, f.owner, 4), token: observerToken });
  await f.adapter.onDeactivate(observerToken, "role-selected");
  assert.equal(f.sessionManager.current(), null);
  assert.equal(ended.length, 1);
  assert.equal(ended[0].reason, "role-selected");
});

test("fails closed when Staff server authorization read times out", async () => {
  const sessionManager = createSessionManager();
  const staff = { app: {}, auth: {}, db: {} };
  const adapter = createRoleAuthHostAdapter({
    sessionManager,
    ownerUid: "owner-uid",
    authorizationTimeoutMs: 10,
    doc: (db, collection, uid) => ({ db, collection, uid }),
    getDocFromServer: () => new Promise(() => {}),
    onSessionStart: async () => {},
    onSessionEnd: async () => {}
  });
  await assert.rejects(
    adapter.onActivate(context("staff", { uid: "staff-uid" }, staff)),
    /STAFF_AUTHORIZATION_TIMEOUT/
  );
  assert.equal(sessionManager.current(), null);
});

test("deactivates the newly created session when dashboard startup fails", async () => {
  const ended = [];
  const f = fixture({
    onSessionStart: async () => { throw new Error("DASHBOARD_START_FAILED"); },
    onSessionEnd: async event => ended.push(event)
  });
  const user = { uid: "owner-uid" };
  const observerToken = { role: "owner", uid: user.uid, generation: 9 };

  await assert.rejects(
    f.adapter.onActivate({ ...context("owner", user, f.owner, 9), token: observerToken }),
    /DASHBOARD_START_FAILED/
  );
  assert.equal(f.sessionManager.current(), null);

  await f.adapter.onDeactivate(observerToken, "activation-failed");
  assert.equal(f.sessionManager.current(), null);
  assert.equal(ended.length, 1);
  assert.equal(ended[0].reason, "activation-failed");
  assert.equal(ended[0].token, null);
});
