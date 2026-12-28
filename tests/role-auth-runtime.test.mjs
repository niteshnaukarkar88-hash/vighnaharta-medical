import test from "node:test";
import assert from "node:assert/strict";
import { createRoleAuthRuntime } from "../src/role-auth-runtime.mjs";

function fixture() {
  const owner = { app: {}, auth: { name: "owner-auth" }, db: {} };
  const staff = { app: {}, auth: { name: "staff-auth" }, db: {} };
  const listeners = new Map();
  const events = [];
  const activations = [];
  const deactivations = [];
  const runtime = createRoleAuthRuntime({
    ownerBundle: owner,
    createStaffBundle: () => staff,
    normalizeLogin: value => value,
    onAuthStateChanged(auth, callback) {
      listeners.set(auth, callback);
      callback(auth.currentUser ?? null); // Firebase's first callback is the restored persisted state.
      return () => listeners.delete(auth);
    },
    signInWithEmailAndPassword: async (auth, email, password) => {
      events.push("signIn:" + auth.name);
      const user = { uid: auth.name === "owner-auth" ? "owner-uid" : "staff-uid", email };
      listeners.get(auth)?.(user);
      return { user };
    },
    sendPasswordResetEmail: async (auth, email) => events.push("reset:" + auth.name + ":" + email),
    signOut: async auth => {
      events.push("signOut:" + auth.name);
      listeners.get(auth)?.(null);
    },
    onActivate: async context => {
      activations.push({ role: context.role, bundle: context.bundle, uid: context.user.uid });
    },
    onDeactivate: async (session, reason) => deactivations.push({ ...session, reason })
  });
  return { runtime, owner, staff, listeners, events, activations, deactivations };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test("runtime requires start and creates one isolated Staff bundle for dual observers", async () => {
  const f = fixture();
  await assert.rejects(f.runtime.login("owner@example.com", "pw"), /NOT_STARTED/);
  f.runtime.start();
  assert.equal(f.listeners.size, 2);
  assert.equal(f.runtime.getSnapshot().expectedRole, null);
  assert.equal(f.runtime.getSnapshot().activeAuth, null);
});

test("runtime selects Staff role before login and activates with Staff bundle", async () => {
  const f = fixture();
  f.runtime.start();
  await f.runtime.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw");
  await tick();
  assert.deepEqual(f.events, ["signIn:staff-auth"]);
  assert.equal(f.activations.length, 1);
  assert.equal(f.activations[0].role, "staff");
  assert.equal(f.activations[0].bundle.db, f.staff.db);
  assert.equal(f.runtime.getSnapshot().activeAuth, f.staff.auth);
});

test("switching Owner to Staff deactivates prior session and signs out old Auth", async () => {
  const f = fixture();
  f.runtime.start();
  await f.runtime.login("owner@example.com", "pw");
  await tick();
  await f.runtime.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw");
  await tick();
  assert.deepEqual(f.events, [
    "signIn:owner-auth",
    "signOut:owner-auth",
    "signIn:staff-auth"
  ]);
  assert.equal(f.runtime.getSnapshot().activeAuth, f.staff.auth);
  assert.ok(f.deactivations.some(item => item.role === "owner" && item.reason === "role-selected"));
  assert.equal(f.activations.at(-1).bundle.db, f.staff.db);
});

test("password reset routes to the selected identifier bundle without changing active Auth", async () => {
  const f = fixture();
  f.runtime.start();
  await f.runtime.requestPasswordReset("staff-0123456789abcdef@staff.vighnaharta.invalid");
  assert.deepEqual(f.events, [
    "reset:staff-auth:staff-0123456789abcdef@staff.vighnaharta.invalid"
  ]);
  assert.equal(f.runtime.getSnapshot().activeAuth, null);
});


test("runtime stop awaits host cleanup and blocks restart until cleanup finishes", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const owner = { app: {}, auth: { name: "owner-auth" }, db: {} };
  const staff = { app: {}, auth: { name: "staff-auth" }, db: {} };
  const listeners = new Map();
  const runtime = createRoleAuthRuntime({
    ownerBundle: owner,
    createStaffBundle: () => staff,
    normalizeLogin: value => value,
    onAuthStateChanged(auth, callback) {
      listeners.set(auth, callback);
      callback(null);
      return () => listeners.delete(auth);
    },
    signInWithEmailAndPassword: async (auth, email) => {
      const user = { uid: auth === owner.auth ? "owner-uid" : "staff-uid", email };
      listeners.get(auth)?.(user);
      return { user };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async auth => listeners.get(auth)?.(null),
    onActivate: async () => {},
    onDeactivate: async (_session, reason) => {
      if (reason === "observer-stop") await gate;
    }
  });
  runtime.start();
  await runtime.login("owner@example.com", "pw");
  await tick();
  let settled = false;
  const stopping = runtime.stop().then(() => { settled = true; });
  await tick();
  assert.equal(settled, false);
  assert.throws(() => runtime.start(), /STOPPING/);
  release();
  await stopping;
  assert.equal(settled, true);
  runtime.start();
  assert.equal(listeners.size, 2);
});


test("runtime restores a persisted Staff session after startup without a login form action", async () => {
  const f = fixture();
  f.staff.auth.currentUser = { uid: "persisted-staff-uid", email: "staff-0123456789abcdef@staff.vighnaharta.invalid" };
  f.runtime.start();
  f.listeners.get(f.staff.auth)(f.staff.auth.currentUser);
  await tick();
  assert.equal(f.runtime.getSnapshot().expectedRole, "staff");
  assert.equal(f.runtime.getSnapshot().activeRole, "staff");
  assert.equal(f.activations.length, 1);
  assert.equal(f.activations[0].bundle.db, f.staff.db);
  assert.equal(f.activations[0].uid, "persisted-staff-uid");
  assert.deepEqual(f.events, []);

  // A restored session did not pass through runtime.login(); Logout must
  // nevertheless target the Auth instance that restored the session.
  assert.equal(await f.runtime.logout(), true);
  assert.deepEqual(f.events, ["signOut:staff-auth"]);
  assert.equal(f.runtime.getSnapshot().activeAuth, null);
});


test("runtime restores Owner session and routes Logout to Owner Auth", async () => {
  const f = fixture();
  f.owner.auth.currentUser = { uid: "owner-uid", email: "owner@example.com" };
  f.runtime.start();
  f.listeners.get(f.owner.auth)(f.owner.auth.currentUser);
  await tick();
  assert.equal(f.runtime.getSnapshot().activeRole, "owner");
  assert.equal(f.activations.length, 1);
  assert.equal(f.activations[0].bundle.db, f.owner.db);
  assert.equal(await f.runtime.logout(), true);
  assert.deepEqual(f.events, ["signOut:owner-auth"]);
  assert.equal(f.runtime.getSnapshot().activeAuth, null);
});

test("runtime fails closed when both Auth instances restore signed-in sessions", async () => {
  const f = fixture();
  f.owner.auth.currentUser = { uid: "persisted-owner" };
  f.staff.auth.currentUser = { uid: "persisted-staff" };
  f.runtime.start();
  await tick();
  assert.equal(f.runtime.getSnapshot().ambiguousPersistedSessions, true);
  assert.equal(f.runtime.getSnapshot().activeRole, null);
  assert.equal(f.activations.length, 0);
});

test("explicit login clears both conflicting persisted sessions before activating requested role", async () => {
  const f = fixture();
  f.owner.auth.currentUser = { uid: "persisted-owner" };
  f.staff.auth.currentUser = { uid: "persisted-staff" };
  f.runtime.start();
  await tick();
  await f.runtime.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw");
  await tick();
  assert.deepEqual(f.events.slice(0, 3), ["signOut:owner-auth", "signOut:staff-auth", "signIn:staff-auth"]);
  assert.equal(f.runtime.getSnapshot().ambiguousPersistedSessions, false);
  assert.equal(f.runtime.getSnapshot().activeRole, "staff");
  assert.equal(f.activations.at(-1).bundle.db, f.staff.db);
});


test("Owner login remains available when Staff Firebase/App Check initialization fails", async () => {
  const owner = { app: {}, auth: { name: "owner-auth" }, db: {} };
  const listeners = new Map();
  const events = [];
  const runtime = createRoleAuthRuntime({
    ownerBundle: owner,
    createStaffBundle: () => { throw new Error("Staff App Check unavailable"); },
    normalizeLogin: value => value,
    onAuthStateChanged(auth, callback) {
      listeners.set(auth, callback);
      callback(null);
      return () => listeners.delete(auth);
    },
    signInWithEmailAndPassword: async (auth, email) => {
      events.push("signIn:" + auth.name);
      const user = { uid: "owner-uid", email };
      listeners.get(auth)?.(user);
      return { user };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async auth => listeners.get(auth)?.(null),
    onActivate: async context => events.push("activate:" + context.role),
    onDeactivate: async () => {}
  });
  runtime.start();
  await runtime.login("owner@example.com", "pw");
  await tick();
  assert.deepEqual(events, ["signIn:owner-auth", "activate:owner"]);
  await assert.rejects(
    runtime.login("staff-0123456789abcdef@staff.vighnaharta.invalid", "pw"),
    /STAFF_AUTH_UNAVAILABLE/
  );
  await assert.rejects(
    runtime.requestPasswordReset("staff-0123456789abcdef@staff.vighnaharta.invalid"),
    /STAFF_AUTH_UNAVAILABLE/
  );
  assert.equal(runtime.getSnapshot().activeRole, "owner");
});


test("runtime stop waits for an in-flight login and signs its Auth back out", async () => {
  let releaseSignIn;
  const signInGate = new Promise(resolve => { releaseSignIn = resolve; });
  const owner = { app: {}, auth: { name: "owner-auth" }, db: {} };
  const staff = { app: {}, auth: { name: "staff-auth" }, db: {} };
  const listeners = new Map();
  const events = [];
  const runtime = createRoleAuthRuntime({
    ownerBundle: owner,
    createStaffBundle: () => staff,
    normalizeLogin: value => value,
    onAuthStateChanged(auth, callback) {
      listeners.set(auth, callback);
      callback(null);
      return () => listeners.delete(auth);
    },
    signInWithEmailAndPassword: async auth => {
      events.push("signIn-start:" + auth.name);
      await signInGate;
      events.push("signIn-finish:" + auth.name);
      return { user: { uid: "owner-uid" } };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async auth => {
      events.push("signOut:" + auth.name);
    },
    onActivate: async () => events.push("activate"),
    onDeactivate: async () => events.push("deactivate")
  });

  runtime.start();
  const login = runtime.login("owner@example.com", "pw");
  await new Promise(resolve => setTimeout(resolve, 0));
  const stopping = runtime.stop();
  releaseSignIn();
  await login;
  await stopping;

  assert.deepEqual(events, [
    "signIn-start:owner-auth",
    "signIn-finish:owner-auth",
    "signOut:owner-auth"
  ]);
  assert.equal(runtime.getSnapshot().activeAuth, null);
  assert.equal(runtime.getSnapshot().activeRole, null);
});

test("runtime rejects a queued login when stop begins before the operation runs", async () => {
  let releaseFirst;
  const gate = new Promise(resolve => { releaseFirst = resolve; });
  const owner = { app: {}, auth: { name: "owner-auth" }, db: {} };
  const staff = { app: {}, auth: { name: "staff-auth" }, db: {} };
  const listeners = new Map();
  const events = [];
  const runtime = createRoleAuthRuntime({
    ownerBundle: owner,
    createStaffBundle: () => staff,
    normalizeLogin: value => value,
    onAuthStateChanged(auth, callback) {
      listeners.set(auth, callback);
      callback(null);
      return () => listeners.delete(auth);
    },
    signInWithEmailAndPassword: async auth => {
      events.push("signIn:" + auth.name);
      return { user: { uid: "owner-uid" } };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async auth => events.push("signOut:" + auth.name),
    onActivate: async () => {},
    onDeactivate: async () => {}
  });

  runtime.start();
  // Occupy the runtime operation queue with an intentionally gated reset.
  // Password reset is not queued, so use a gated sign-in as the first op.
  const first = runtime.login("owner@example.com", "pw");
  await first;
  await new Promise(resolve => setTimeout(resolve, 0));
  const queued = runtime.login("owner@example.com", "pw");
  const stopping = runtime.stop();
  releaseFirst();
  await assert.rejects(queued, /STOPPING|NOT_STARTED/);
  await stopping;
  assert.equal(events.filter(event => event.startsWith("signIn:")).length, 1);
});
