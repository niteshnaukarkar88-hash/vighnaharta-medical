import test from "node:test";
import assert from "node:assert/strict";
import { createSessionManager } from "../src/firebase-session-manager.mjs";

const make = (uid="u1", role="owner") => ({
  uid, role, app:{name:uid}, auth:{uid}, db:{uid}
});

test("activates an immutable session with a generation token", () => {
  const manager=createSessionManager();
  const session=manager.activate(make());
  assert.equal(manager.current(), session);
  assert.equal(session.uid, "u1");
  assert.equal(session.role, "owner");
  assert.equal(manager.isCurrent(session), true);
  assert.equal(Object.isFrozen(session), true);
});

test("switching sessions unsubscribes listeners from the previous session", () => {
  const manager=createSessionManager();
  const first=manager.activate(make("owner"));
  let calls=0;
  manager.registerUnsubscribe(()=>calls++, first);
  const second=manager.activate(make("staff","attendanceOnly"));
  assert.equal(calls,1);
  assert.equal(manager.isCurrent(first),false);
  assert.equal(manager.isCurrent(second),true);
});

test("stale callbacks are rejected after account switch", () => {
  const manager=createSessionManager();
  const old=manager.activate(make("owner"));
  manager.activate(make("staff","ledgerStaff"));
  assert.equal(manager.isCurrent(old),false);
});

test("stale session cannot clear current session listeners", () => {
  const manager=createSessionManager();
  const old=manager.activate(make("owner"));
  const current=manager.activate(make("staff","attendanceOnly"));
  let calls=0;
  manager.registerUnsubscribe(()=>calls++,current);
  manager.clearListeners(old);
  assert.equal(calls,0);
  manager.clearListeners(current);
  assert.equal(calls,1);
});

test("deactivate cleans listeners and invalidates the session", () => {
  const manager=createSessionManager();
  const session=manager.activate(make());
  let calls=0;
  manager.registerUnsubscribe(()=>calls++,session);
  assert.equal(manager.deactivate(session),true);
  assert.equal(calls,1);
  assert.equal(manager.current(),null);
  assert.equal(manager.isCurrent(session),false);
});

test("same UID re-login receives a new generation", () => {
  const manager=createSessionManager();
  const first=manager.activate(make("same"));
  const second=manager.activate(make("same"));
  assert.notEqual(first.generation,second.generation);
  assert.equal(manager.isCurrent(first),false);
  assert.equal(manager.isCurrent(second),true);
});

test("rejects incomplete session configuration", () => {
  const manager=createSessionManager();
  assert.throws(()=>manager.activate({uid:"u1",role:"owner"}),TypeError);
});
