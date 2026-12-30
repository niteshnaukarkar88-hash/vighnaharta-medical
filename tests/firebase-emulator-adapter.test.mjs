import test from "node:test";
import assert from "node:assert/strict";
import { connectBundleToFirebaseEmulators, resolveLocalFirebaseEmulatorMode, resolveLocalEmulatorOwnerUid } from "../src/firebase-emulator-adapter.mjs";
import { createStaffFirebaseBundleFactory } from "../src/staff-firebase-bundle-factory.mjs";

test("emulator mode is opt-in and restricted to localhost", () => {
  assert.equal(resolveLocalFirebaseEmulatorMode({ search: "", hostname: "localhost" }), null);
  assert.deepEqual(
    resolveLocalFirebaseEmulatorMode({ search: "?firebaseEmulator=1", hostname: "localhost" }),
    { host: "127.0.0.1", authPort: 9099, firestorePort: 8080 }
  );
  assert.throws(
    () => resolveLocalFirebaseEmulatorMode({ search: "?firebaseEmulator=1", hostname: "vighnaharta-medical.github.io" }),
    /FIREBASE_EMULATOR_MODE_LOCALHOST_ONLY/
  );
});

test("Owner bundle connector targets only local Auth and Firestore emulators", () => {
  const calls = [];
  const auth = {}, db = {};
  const result = connectBundleToFirebaseEmulators({
    auth, db,
    connectAuthEmulator: (...args) => calls.push(["auth", ...args]),
    connectFirestoreEmulator: (...args) => calls.push(["firestore", ...args])
  });
  assert.deepEqual(result, { host: "127.0.0.1", authPort: 9099, firestorePort: 8080 });
  assert.deepEqual(calls, [
    ["auth", auth, "http://127.0.0.1:9099", { disableWarnings: true }],
    ["firestore", db, "127.0.0.1", 8080]
  ]);
});

test("Staff bundle connects its separate Auth and Firestore handles to emulators without App Check", () => {
  const calls = [];
  const owner = { app: {}, auth: {}, db: {} };
  const staffApp = { name: "staff" }, staffAuth = {}, staffDb = {};
  const create = createStaffFirebaseBundleFactory({
    config: { projectId: "vighnaharta-preview-disabled" },
    ownerBundle: owner,
    initializeApp: (_config, name) => { calls.push(["app", name]); return staffApp; },
    getAuth: app => { calls.push(["getAuth", app]); return staffAuth; },
    initializeFirestore: app => { calls.push(["getDb", app]); return staffDb; },
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    connectAuthEmulator: (...args) => calls.push(["authEmulator", ...args]),
    connectFirestoreEmulator: (...args) => calls.push(["firestoreEmulator", ...args]),
    deleteApp: () => {},
    emulatorConfig: { host: "127.0.0.1", authPort: 9099, firestorePort: 8080 }
  });
  const bundle = create();
  assert.equal(bundle.app, staffApp);
  assert.equal(bundle.auth, staffAuth);
  assert.equal(bundle.db, staffDb);
  assert.equal(bundle.appCheck, null);
  assert.ok(calls.some(call => call[0] === "authEmulator" && call[1] === staffAuth));
  assert.ok(calls.some(call => call[0] === "firestoreEmulator" && call[1] === staffDb));
  assert.equal(calls.some(call => call[0] === "appCheck"), false);
});

test("emulator adapter rejects non-local emulator hosts", () => {
  assert.throws(() => connectBundleToFirebaseEmulators({
    auth: {}, db: {}, host: "production.example.com",
    connectAuthEmulator() {}, connectFirestoreEmulator() {}
  }), /FIREBASE_EMULATOR_HOST_MUST_BE_LOCAL/);
});


test("Owner UID override is available only with explicit local emulator mode", () => {
  assert.equal(resolveLocalEmulatorOwnerUid({ productionOwnerUid: "production-owner" }), "production-owner");
  const emulatorConfig = { host: "127.0.0.1", authPort: 9099, firestorePort: 8080 };
  assert.equal(resolveLocalEmulatorOwnerUid({ emulatorConfig, search: "?emulatorOwnerUid=local-owner-123", productionOwnerUid: "production-owner" }), "local-owner-123");
  assert.throws(() => resolveLocalEmulatorOwnerUid({ emulatorConfig, search: "", productionOwnerUid: "production-owner" }), /LOCAL_EMULATOR_OWNER_UID_REQUIRED/);
  assert.throws(() => resolveLocalEmulatorOwnerUid({ emulatorConfig, search: "?emulatorOwnerUid=https%3A%2F%2Fremote.example", productionOwnerUid: "production-owner" }), /LOCAL_EMULATOR_OWNER_UID_REQUIRED/);
});
