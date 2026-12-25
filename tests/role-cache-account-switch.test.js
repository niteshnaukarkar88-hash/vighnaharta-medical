const test=require("node:test");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const path=require("node:path");
test("NEGATIVE CONTROL: role-aware auth on one Firestore cache still leaks Owner-only cached data", {timeout:90000}, async()=>{
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  await page.goto("file://"+path.join(__dirname,"role-cache-account-switch-harness.html"),{waitUntil:"load",timeout:15000});
  await page.waitForFunction(()=>typeof window.runRoleCacheProbe==="function",{timeout:15000});
  const result=await Promise.race([page.evaluate(()=>window.runRoleCacheProbe()),new Promise((_,reject)=>setTimeout(()=>reject(new Error("role-cache-probe-timeout")),45000))]);
  console.log("ROLE_CACHE_ACCOUNT_SWITCH_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.notEqual(result.ownerUid,result.staffUid);
  assert.equal(result.ownerOnlyRecordCached,true);
  assert.equal(result.ownerOnlyRecordVisibleToStaffCache,true,"Expected negative-control finding: role-aware auth does not partition a shared Firestore cache");
  assert.equal(result.staffServerReadDenied,true,"Rules still deny Staff server reads; the demonstrated leak is from the shared local cache");
 }finally{await browser.close({timeout:10000});}
});
