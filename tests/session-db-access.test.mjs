import test from "node:test";
import assert from "node:assert/strict";
import { createSessionManager } from "../src/firebase-session-manager.mjs";
import { getSessionDatabase, runForSession } from "../src/session-db-access.mjs";

const make = (uid, role) => ({uid,role,app:{name:uid},auth:{uid},db:{owner:uid}});

test("database accessor returns only the database bound to the captured session", () => {
  const manager=createSessionManager();
  const owner=manager.activate(make("owner","owner"));
  const ownerDb=getSessionDatabase(manager,owner);
  const staff=manager.activate(make("staff","attendanceOnly"));
  const staffDb=getSessionDatabase(manager,staff);
  assert.notEqual(ownerDb,staffDb);
  assert.equal(staffDb.owner,"staff");
  assert.throws(()=>getSessionDatabase(manager,owner),/STALE_SESSION/);
});

test("stale operation is rejected before its database callback runs", () => {
  const manager=createSessionManager();
  const owner=manager.activate(make("owner","owner"));
  manager.activate(make("staff","ledgerStaff"));
  let called=false;
  assert.throws(()=>runForSession(manager,owner,()=>{called=true}),/STALE_SESSION/);
  assert.equal(called,false);
});

test("asynchronous result completing after account switch is discarded", async () => {
  const manager=createSessionManager();
  const owner=manager.activate(make("owner","owner"));
  let finish;
  const pending=runForSession(manager,owner,()=>new Promise(resolve=>{finish=resolve;}));
  manager.activate(make("staff","attendanceOnly"));
  finish({secret:"owner-only"});
  await assert.rejects(pending,/STALE_SESSION/);
});

test("current session operation receives its own db and token", async () => {
  const manager=createSessionManager();
  const staff=manager.activate(make("staff","ledgerStaff"));
  const result=await runForSession(manager,staff,(db,token)=>({uid:token.uid,db:db.owner}));
  assert.deepEqual(result,{uid:"staff",db:"staff"});
});
