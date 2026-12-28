import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardHostLifecycle } from "../src/dashboard-host-lifecycle.mjs";

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("dashboard activation waits for prior session UI cleanup", async () => {
  const gate = deferred();
  const events = [];
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi: async () => { events.push("cleanup-start"); await gate.promise; events.push("cleanup-end"); },
    startSessionUi: async () => { events.push("activate"); }
  });
  const ending = lifecycle.onSessionEnd({ reason: "role-switch" });
  const starting = lifecycle.onSessionStart({ role: "staff" });
  await Promise.resolve();
  assert.deepEqual(events, ["cleanup-start"]);
  gate.resolve();
  await ending;
  assert.equal(await starting, true);
  assert.deepEqual(events, ["cleanup-start", "cleanup-end", "activate"]);
});

test("cleanup failure blocks later dashboard activation", async () => {
  const events = [];
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi: async () => { events.push("cleanup"); throw new Error("UI teardown failed"); },
    startSessionUi: async () => { events.push("activate"); }
  });
  await assert.rejects(lifecycle.onSessionEnd({ reason: "logout" }), /UI teardown failed/);
  await assert.rejects(lifecycle.onSessionStart({ role: "owner" }), /DASHBOARD_HOST_LIFECYCLE_FAILED/);
  assert.deepEqual(events, ["cleanup"]);
  assert.equal(lifecycle.getSnapshot().failed, true);
});

test("dashboard lifecycle preserves callback order across repeated role switches", async () => {
  const events = [];
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi: async ({ reason }) => { events.push("end:" + reason); },
    startSessionUi: async ({ role }) => { events.push("start:" + role); }
  });
  await lifecycle.onSessionStart({ role: "owner" });
  await lifecycle.onSessionEnd({ reason: "owner-to-staff" });
  await lifecycle.onSessionStart({ role: "staff" });
  await lifecycle.onSessionEnd({ reason: "staff-logout" });
  assert.deepEqual(events, ["start:owner", "end:owner-to-staff", "start:staff", "end:staff-logout"]);
});


test("dashboard activation reports stale when session end is requested during startup", async () => {
  const gate = deferred();
  const events = [];
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi: async ({ reason }) => { events.push("end:" + reason); },
    startSessionUi: async () => { events.push("start-begin"); await gate.promise; events.push("start-end"); }
  });
  const starting = lifecycle.onSessionStart({ role: "staff" });
  await Promise.resolve();
  await Promise.resolve();
  const ending = lifecycle.onSessionEnd({ reason: "observer-replaced" });
  gate.resolve();
  assert.equal(await starting, false);
  await ending;
  assert.deepEqual(events, ["start-begin", "start-end", "end:observer-replaced"]);
});

test("failed dashboard startup still permits best-effort UI cleanup", async () => {
  const events = [];
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi: async ({ reason }) => { events.push("cleanup:" + reason); },
    startSessionUi: async () => { events.push("start"); throw new Error("partial startup"); }
  });
  await assert.rejects(lifecycle.onSessionStart({ role: "staff" }), /partial startup/);
  await lifecycle.onSessionEnd({ reason: "activation-failed" });
  await assert.rejects(lifecycle.onSessionStart({ role: "owner" }), /DASHBOARD_HOST_LIFECYCLE_FAILED/);
  assert.deepEqual(events, ["start", "cleanup:activation-failed"]);
  assert.equal(lifecycle.getSnapshot().failed, true);
});
