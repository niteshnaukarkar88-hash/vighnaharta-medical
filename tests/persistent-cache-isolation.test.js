const test=require("node:test");const assert=require("node:assert/strict");const {chromium}=require("playwright");const path=require("node:path");
test("separate persistent Owner and Staff caches isolate two-way offline pending writes", {timeout:120000}, async()=>{
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(20000);
  await page.goto("file://"+path.join(__dirname,"persistent-cache-isolation-harness.html"),{waitUntil:"load",timeout:20000});
  await page.waitForFunction(()=>typeof window.runPersistentIsolationProbe==="function",{timeout:20000});
  const result=await Promise.race([page.evaluate(()=>window.runPersistentIsolationProbe()),new Promise((_,reject)=>setTimeout(()=>reject(new Error("persistent-isolation-probe-timeout")),90000))]);
  console.log("PERSISTENT_CACHE_OFFLINE_ISOLATION_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.equal(result.ownerCachePersistent,true);
  assert.equal(result.offlineWriteQueued,true,"Owner write must be visible in Owner's local cache while offline");
  assert.equal(result.staffCacheIndependent,true,"Staff persistent cache must not inherit Owner's private cached record");
  assert.equal(result.staffCannotSeePendingOwnerWrite,true,"Staff must not see Owner's pending offline write");
  assert.equal(result.staffServerReadDenied,true,"Staff server access to Owner-only data must be denied");
  assert.equal(result.ownerWriteSyncedAfterReauth,true,"Owner pending write must sync after Owner re-authenticates and network returns");
  assert.equal(result.staffOfflineWriteQueued,true,"Staff write must queue only in Staff's offline cache");
  assert.equal(result.ownerCannotSeeStaffPendingWrite,true,"Owner cache must not inherit Staff's pending offline write");
  assert.equal(result.ownerCannotFlushStaffPendingWrite,true,"Owner session must not flush Staff's pending write");
  assert.equal(result.staffWriteSyncedAfterStaffReauth,true,"Staff pending write must sync only after Staff re-authenticates and reconnects");
 }finally{await browser.close({timeout:10000});}
});