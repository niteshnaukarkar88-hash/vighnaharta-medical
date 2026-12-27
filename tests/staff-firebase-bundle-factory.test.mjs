import test from "node:test";
import assert from "node:assert/strict";
import { createStaffFirebaseBundleFactory } from "../src/staff-firebase-bundle-factory.mjs";

function fixture(overrides = {}) {
  const owner = { app: { name: "[DEFAULT]" }, auth: { name: "owner-auth" }, db: { name: "owner-db" } };
  const calls = [];
  const staffApp = { name: "vighnaharta-staff-runtime" };
  const staffAuth = { name: "staff-auth" };
  const staffDb = { name: "staff-db" };
  const appCheck = { name: "staff-app-check" };
  const deletedApps = [];
  const adapters = {
    config: { projectId: "vighnaharta-medical" },
    ownerBundle: owner,
    initializeApp: (config, name) => { calls.push(["initializeApp", config, name]); return staffApp; },
    deleteApp: app => { calls.push(["deleteApp", app]); deletedApps.push(app); return Promise.resolve(); },
    createAppCheckProvider: () => { calls.push(["provider"]); return { provider: true }; },
    initializeAppCheck: (app, options) => { calls.push(["appCheck", app, options]); return appCheck; },
    getAuth: app => { calls.push(["getAuth", app]); return staffAuth; },
    persistentMultipleTabManager: () => { calls.push(["tabManager"]); return { tabs: true }; },
    persistentLocalCache: options => { calls.push(["persistentCache", options]); return { cache: true }; },
    initializeFirestore: (app, options) => { calls.push(["firestore", app, options]); return staffDb; },
    ...overrides
  };
  return { owner, calls, staffApp, staffAuth, staffDb, appCheck, deletedApps, adapters };
}

test("creates a distinct named Staff app, App Check, Auth and persistent Firestore cache", () => {
  const f = fixture();
  const create = createStaffFirebaseBundleFactory(f.adapters);
  const bundle = create();
  assert.equal(bundle.app, f.staffApp);
  assert.equal(bundle.auth, f.staffAuth);
  assert.equal(bundle.db, f.staffDb);
  assert.equal(bundle.appCheck, f.appCheck);
  assert.notEqual(bundle.app, f.owner.app);
  assert.notEqual(bundle.auth, f.owner.auth);
  assert.notEqual(bundle.db, f.owner.db);
  assert.deepEqual(f.calls.map(call => call[0]), [
    "initializeApp", "provider", "appCheck", "getAuth", "tabManager", "persistentCache", "firestore"
  ]);
  const check = f.calls.find(call => call[0] === "appCheck");
  assert.equal(check[1], f.staffApp);
  assert.equal(check[2].isTokenAutoRefreshEnabled, true);
  assert.equal(f.calls.find(call => call[0] === "firestore")[1], f.staffApp);
});

test("returns the same Staff bundle on repeated factory calls", () => {
  const f = fixture();
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.equal(create(), create());
  assert.equal(f.calls.filter(call => call[0] === "initializeApp").length, 1);
});

test("does not mutate or replace the existing Owner bundle", () => {
  const f = fixture();
  const before = { ...f.owner };
  createStaffFirebaseBundleFactory(f.adapters)();
  assert.deepEqual(f.owner, before);
});

test("fails closed if App Check provider is unavailable", () => {
  const f = fixture({ createAppCheckProvider: () => null });
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /STAFF_APP_CHECK_PROVIDER_MISSING/);
  assert.equal(f.calls.some(call => call[0] === "getAuth"), false);
  assert.equal(f.calls.some(call => call[0] === "firestore"), false);
});

test("fails closed if Staff App Check initialization fails", () => {
  const f = fixture({ initializeAppCheck: () => null });
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /STAFF_APP_CHECK_INITIALIZATION_FAILED/);
  assert.equal(f.calls.some(call => call[0] === "getAuth"), false);
});

test("rejects accidental reuse of Owner app, Auth or Firestore", () => {
  const f = fixture({ getAuth: () => f.owner.auth });
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /STAFF_FIREBASE_HANDLES_NOT_ISOLATED/);
});

test("rejects invalid configuration and default app name", () => {
  const f = fixture();
  assert.throws(() => createStaffFirebaseBundleFactory({ ...f.adapters, appName: "[DEFAULT]" }), /distinct named Staff/);
  assert.throws(() => createStaffFirebaseBundleFactory({ ...f.adapters, config: null }), /config is required/);
});

test("deletes only the partial Staff app when App Check setup fails", () => {
  const f = fixture({ initializeAppCheck: () => null });
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /STAFF_APP_CHECK_INITIALIZATION_FAILED/);
  assert.deepEqual(f.deletedApps, [f.staffApp]);
  assert.equal(f.deletedApps.includes(f.owner.app), false);
});

test("cleans up after a later Firestore initialization failure without deleting Owner", () => {
  const f = fixture({ initializeFirestore: () => { throw new Error("firestore failed"); } });
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /firestore failed/);
  assert.deepEqual(f.deletedApps, [f.staffApp]);
  assert.deepEqual(f.owner, { app: { name: "[DEFAULT]" }, auth: { name: "owner-auth" }, db: { name: "owner-db" } });
});

test("allows retry after failed initialization cleanup", () => {
  const f = fixture();
  let attempts = 0;
  f.adapters.initializeAppCheck = () => {
    attempts += 1;
    if (attempts === 1) return null;
    return f.appCheck;
  };
  const create = createStaffFirebaseBundleFactory(f.adapters);
  assert.throws(() => create(), /STAFF_APP_CHECK_INITIALIZATION_FAILED/);
  assert.deepEqual(f.deletedApps, [f.staffApp]);
  const bundle = create();
  assert.equal(bundle.app, f.staffApp);
  assert.equal(bundle.appCheck, f.appCheck);
  assert.equal(attempts, 2);
});
