const test=require("node:test");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const path=require("node:path");
test("Owner-only cache record must remain invisible after role-authorized Staff sign-in", {timeout:90000}, async()=>{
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
  assert.equal(result.ownerOnlyRecordVisibleToStaffCache,false,"Staff cache must not inherit Owner-only salary data");
  assert.equal(result.staffServerReadDenied,true,"Staff server access to Owner-only salary record must be denied");
 }finally{await browser.close({timeout:10000});}
});
