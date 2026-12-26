import test from "node:test";
import assert from "node:assert/strict";
import { createRoleAuthObserverCoordinator } from "../src/role-auth-observer-coordinator.mjs";

function harness(overrides = {}) {
  const listeners = new Map();
  const events = [];
  const ownerAuth = { name: "owner" }, staffAuth = { name: "staff" };
  const subscribe = (auth, callback) => {
    listeners.set(auth.name, callback);
    events.push(["subscribe", auth.name]);
    return () => events.push(["unsubscribe", auth.name]);
  };
  const coordinator = createRoleAuthObserverCoordinator({
    subscribe,
    onActivate: async context => {
      events.push(["activate", context.role, context.user.uid]);
      await overrides.activationGate?.(context);
      events.push(["activated", context.role, context.user.uid, context.isCurrent()]);
    },
    onDeactivate: async (previous, reason) => {
      events.push(["deactivate", previous.role, previous.uid, reason]);
      await overrides.deactivationGate?.(previous, reason);
    }
  });
  return { coordinator, listeners, events, ownerAuth, staffAuth };
}
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test("subscribes to two distinct Auth instances", () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  assert.deepEqual(h.events.slice(0, 2), [["subscribe", "owner"], ["subscribe", "staff"]]);
  h.coordinator.stop();
});

test("ignores initial null event from inactive observer", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.listeners.get("staff")(null);
  await flush();
  assert.equal(h.events.some(e => e[0] === "deactivate"), false);
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
});

test("activates only the observer that reports a signed-in user", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-1" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "staff-1");
  assert.equal(h.events.some(e => e[0] === "activated" && e[1] === "staff" && e[3] === true), true);
});

test("switching roles deactivates previous session before activating next", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-1" });
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-1" });
  await flush();
  const deactivateIndex = h.events.findIndex(e => e[0] === "deactivate" && e[1] === "owner");
  const activateIndex = h.events.findIndex(e => e[0] === "activate" && e[1] === "staff");
  assert.ok(deactivateIndex >= 0 && activateIndex > deactivateIndex);
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
});

test("stale async activation cannot become current after a newer login event", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ activationGate: async context => { if (context.user.uid === "owner-slow") await gate; } });
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-slow" });
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-fast" });
  await flush();
  release();
  await flush();
  const oldActivation = h.events.find(e => e[0] === "activated" && e[1] === "owner");
  assert.equal(oldActivation[3], false);
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
});

test("inactive observer sign-out does not clear active account", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-1" });
  await flush();
  h.listeners.get("staff")(null);
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, "owner");
  assert.equal(h.coordinator.getSnapshot().activeUid, "owner-1");
});

test("active observer sign-out invalidates the active session", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-1" });
  await flush();
  h.listeners.get("staff")(null);
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  assert.equal(h.events.some(e => e[0] === "deactivate" && e[3] === "signed-out"), true);
});

test("stop unsubscribes both observers and invalidates pending callbacks", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-1" });
  await flush();
  h.coordinator.stop();
  h.listeners.get("staff")({ uid: "staff-late" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().stopped, true);
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  assert.equal(h.events.filter(e => e[0] === "unsubscribe").length, 2);
});

test("rejects identical Auth instances and duplicate start", () => {
  const h = harness();
  assert.throws(() => h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.ownerAuth }), /Distinct/);
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  assert.throws(() => h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth }), /ALREADY_STARTED/);
  h.coordinator.stop();
});


test("ignores stale signed-in callbacks from the non-selected Auth instance", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("staff");
  h.listeners.get("owner")({ uid: "persisted-owner" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  h.listeners.get("staff")({ uid: "staff-current" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "staff-current");
});

test("role must be selected before callbacks can activate a dashboard session", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.listeners.get("owner")({ uid: "owner-1" });
  h.listeners.get("staff")({ uid: "staff-1" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-1" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, "owner");
});

test("selecting another role deactivates the old session and invalidates its callback", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-1" });
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("owner")({ uid: "owner-1" });
  h.listeners.get("staff")({ uid: "staff-2" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "staff-2");
  assert.equal(h.events.some(e => e[0] === "deactivate" && e[1] === "owner" && e[3] === "role-selected"), true);
});

test("role activation waits for prior session deactivation to finish", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "role-selected") await gate;
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-before-switch" });
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-after-switch" });
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), false);
  release();
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), true);
  const deactivated = h.events.findIndex(e => e[0] === "deactivate" && e[1] === "owner" && e[3] === "role-selected");
  const activated = h.events.findIndex(e => e[0] === "activate" && e[1] === "staff");
  assert.ok(deactivated >= 0 && activated > deactivated);
});

test("rejects invalid role selection", () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  assert.throws(() => h.coordinator.selectRole("admin"), /Expected role/);
  h.coordinator.stop();
});


test("new role activation waits for active sign-out cleanup to finish", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "signed-out") await gate;
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-signing-out" });
  await flush();
  h.listeners.get("owner")(null);
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-after-signout" });
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), false);
  release();
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), true);
  const deactivated = h.events.findIndex(e => e[0] === "deactivate" && e[1] === "owner" && e[3] === "signed-out");
  const activated = h.events.findIndex(e => e[0] === "activate" && e[1] === "staff");
  assert.ok(deactivated >= 0 && activated > deactivated);
});


test("restarted observers wait for prior stop cleanup before activating", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "observer-stop") await gate;
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-before-stop" });
  await flush();
  h.coordinator.stop();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-after-restart" });
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), false);
  release();
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), true);
  const stopped = h.events.findIndex(e => e[0] === "deactivate" && e[1] === "owner" && e[3] === "observer-stop");
  const activated = h.events.findIndex(e => e[0] === "activate" && e[1] === "staff");
  assert.ok(stopped >= 0 && activated > stopped);
  h.coordinator.stop();
});


test("deactivation failure fails closed and blocks subsequent role activation", async () => {
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "role-selected") throw new Error("cleanup failed");
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-before-failed-cleanup" });
  await flush();
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-must-not-activate" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().transitionFailed, true);
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), false);
  await assert.rejects(h.coordinator.stop(), /cleanup failed/);
});


test("activation failure cleans up and blocks later role activation", async () => {
  const h = harness({ activationGate: async context => {
    if (context.user.uid === "owner-activation-fails") throw new Error("activation failed");
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-activation-fails" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activationFailed, true);
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  assert.equal(h.events.some(e => e[0] === "deactivate" && e[3] === "activation-failed"), true);
  h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-must-not-activate-after-failure" });
  await flush();
  assert.equal(h.events.some(e => e[0] === "activate" && e[1] === "staff"), false);
  h.coordinator.stop();
});


test("selectRole returns a promise that resolves only after old-session cleanup", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "role-selected") await gate;
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-await-cleanup" });
  await flush();
  let settled = false;
  const transition = h.coordinator.selectRole("staff").then(() => { settled = true; });
  await flush();
  assert.equal(settled, false);
  release();
  await transition;
  assert.equal(settled, true);
  h.coordinator.stop();
});


test("stop returns a promise that resolves only after active-session cleanup", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ deactivationGate: async (_previous, reason) => {
    if (reason === "observer-stop") await gate;
  }});
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("owner");
  h.listeners.get("owner")({ uid: "owner-stop-await" });
  await flush();
  let settled = false;
  const stopping = h.coordinator.stop().then(() => { settled = true; });
  await flush();
  assert.equal(settled, false);
  release();
  await stopping;
  assert.equal(settled, true);
});


test("startup role is selected before observers receive persisted Auth callbacks", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth, initialRole: "staff" });
  h.listeners.get("owner")({ uid: "persisted-owner" });
  h.listeners.get("staff")({ uid: "persisted-staff" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().expectedRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "persisted-staff");
});

test("explicit login role selection overrides any previously selected role", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.coordinator.selectRole("staff");
  h.listeners.get("owner")({ uid: "persisted-owner" });
  h.listeners.get("staff")({ uid: "new-staff-login" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().expectedRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "new-staff-login");
});


test("startup restores the sole persisted role only after both initial Auth states arrive", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.listeners.get("staff")({ uid: "persisted-staff" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  assert.equal(h.coordinator.getSnapshot().initialAuthStatesReceived, 1);
  h.listeners.get("owner")(null);
  await flush();
  assert.equal(h.coordinator.getSnapshot().expectedRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
  assert.equal(h.coordinator.getSnapshot().activeUid, "persisted-staff");
});

test("startup refuses to guess when both Owner and Staff have persisted sessions", async () => {
  const h = harness();
  h.coordinator.start({ ownerAuth: h.ownerAuth, staffAuth: h.staffAuth });
  h.listeners.get("owner")({ uid: "persisted-owner" });
  h.listeners.get("staff")({ uid: "persisted-staff" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().ambiguousPersistedSessions, true);
  assert.equal(h.coordinator.getSnapshot().activeRole, null);
  assert.equal(h.events.some(event => event[0] === "activate"), false);
  await h.coordinator.selectRole("staff");
  h.listeners.get("staff")({ uid: "staff-explicit" });
  await flush();
  assert.equal(h.coordinator.getSnapshot().ambiguousPersistedSessions, false);
  assert.equal(h.coordinator.getSnapshot().activeRole, "staff");
});
