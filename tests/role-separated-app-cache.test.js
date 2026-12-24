const test=require("node:test");const assert=require("node:assert/strict");const {chromium}=require("playwright");const path=require("node:path");
test("role-aware separate Firebase apps isolate Owner private cache from Staff", {timeout:90000}, async()=>{
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  await page.goto("file://"+path.join(__dirname,"role-separated-app-cache-harness.html"),{waitUntil:"load",timeout:15000});
  await page.waitForFunction(()=>typeof window.runSeparatedRoleProbe==="function",{timeout:15000});
  const result=await Promise.race([page.evaluate(()=>window.runSeparatedRoleProbe()),new Promise((_,reject)=>setTimeout(()=>reject(new Error("role-separated-probe-timeout")),45000))]);
  console.log("ROLE_SEPARATED_APP_CACHE_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));assert.notEqual(result.ownerUid,result.staffUid);
  assert.equal(result.ownerPrivateCached,true);assert.equal(result.staffCacheCanSeeOwnerRecord,false,"Staff app must not inherit Owner private cache");
  assert.equal(result.staffServerReadDenied,true,"Staff server access to Owner-only salary record must be denied");
  assert.equal(result.ownerCacheRetainedAfterStaffProbe,true,"Owner cache must remain available after Staff session");
 }finally{await browser.close({timeout:10000});}
});