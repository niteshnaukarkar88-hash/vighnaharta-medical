import test from "node:test";
import assert from "node:assert/strict";
import { createSessionManager } from "../src/firebase-session-manager.mjs";
import { createRoleAuthDashboardIntegration } from "../src/role-auth-dashboard-integration.mjs";

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function fixture() {
  const owner = { app: {}, auth: { name: "owner" }, db: { name: "owner-db" } };
  const staff = { app: {}, auth: { name: "staff" }, db: { name: "staff-db" } };
  const listeners = new Map();
  const events = [];
  const sessionManager = createSessionManager();
  const integration = createRoleAuthDashboardIntegration({
    ownerBundle: owner,
    createStaffBundle: () => staff,
    normalizeLogin: value => value,
    signInWithEmailAndPassword: async (auth, email) => {
      const user = { uid: auth === owner.auth ? "owner-uid" : "staff-uid", email };
      listeners.get(auth)?.(user);
      return { user };
    },
    sendPasswordResetEmail: async (auth, email) => events.push("reset:" + auth.name + ":" + email),
    signOut: async auth => {
      events.push("signOut:" + auth.name);
      listeners.get(auth)?.(null);
    },
    onAuthStateChanged: (auth, callback) => {
      listeners.set(auth, callback);
      callback(null);
      return () => listeners.delete(auth);
    },
    sessionManager,
    ownerUid: "owner-uid",
    doc: (db, collection, uid) => ({ db, collection, uid }),
    getDocFromServer: async ref => {
      events.push("verify:" + ref.db.name);
      return { exists: () => true, data: () => ({ role: "ledgerStaff", status: "active" }) };
    },
    clearSessionUi: async context => events.push("clear:" + context.reason),
    startSessionUi: async context => events.push("start:" + context.role + ":" + context.bundle.db.name)
  });
  return { integration, events, sessionManager, owner, staff };
}

test("integration starts both observers and activates Owner with original Owner bundle", async () => {
  const f = fixture();
  f.integration.start();
  await f.integration.login("owner@example.com", "pw");
  await tick();
  assert.deepEqual(f.events, ["start:owner:owner-db"]);
  assert.equal(f.sessionManager.current().db, f.owner.db);
});

test("integration serializes Owner-to-Staff switch, server-verifies on Staff DB, then activates Staff", async () => {
  const f = fixture();
  f.integration.start();
  await f.integration.login("owner@example.com", "pw");
  await tick();
  await f.integration.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw");
  await tick();
  assert.deepEqual(f.events, [
    "start:owner:owner-db",
    "clear:role-selected",
    "signOut:owner",
    "verify:staff-db",
    "start:staff:staff-db"
  ]);
  assert.equal(f.sessionManager.current().db, f.staff.db);
  assert.equal(f.sessionManager.current().role, "ledgerStaff");
});

test("integration logout tears down dashboard before session becomes inactive", async () => {
  const f = fixture();
  f.integration.start();
  await f.integration.login("owner@example.com", "pw");
  await tick();
  await f.integration.logout();
  await tick();
  assert.equal(f.sessionManager.current(), null);
  assert.ok(f.events.includes("clear:signed-out"));
});


test("integration routes password reset through the matching role Auth without switching the active session", async () => {
  const f = fixture();
  f.integration.start();
  await f.integration.login("owner@example.com", "pw");
  await tick();
  await f.integration.requestPasswordReset("staff-0123456789abcdef@staff.vighnaharta.invalid");
  assert.equal(f.sessionManager.current().role, "owner");
  assert.ok(f.events.includes("reset:staff:staff-0123456789abcdef@staff.vighnaharta.invalid"));
  assert.equal(f.events.filter(event => event.startsWith("clear:")).length, 0);
});

test("integration switches Staff back to Owner using the Owner bundle after Staff teardown", async () => {
  const f = fixture();
  f.integration.start();
  await f.integration.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw");
  await tick();
  await f.integration.login("owner@example.com", "pw");
  await tick();
  assert.deepEqual(f.events, [
    "verify:staff-db",
    "start:staff:staff-db",
    "clear:role-selected",
    "signOut:staff",
    "start:owner:owner-db"
  ]);
  assert.equal(f.sessionManager.current().db, f.owner.db);
  assert.equal(f.sessionManager.current().role, "owner");
});
