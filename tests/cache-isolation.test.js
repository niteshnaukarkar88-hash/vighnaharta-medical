const test=require("node:test");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const path=require("node:path");
test("measure Owner persistent cache isolation from separate Staff memory-cache Firestore instance",{timeout:90000},async()=>{
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  await page.goto("file://"+path.join(__dirname,"cache-isolation-harness.html"),{waitUntil:"load",timeout:15000});
  await page.waitForFunction(()=>typeof window.runCacheIsolationProbe==="function",{timeout:15000});
  const result=await Promise.race([page.evaluate(()=>window.runCacheIsolationProbe()),new Promise((_,reject)=>setTimeout(()=>reject(new Error("cache-isolation-timeout")),45000))]);
  console.log("CACHE_ISOLATION_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.notEqual(result.ownerUid,result.staffUid);
  assert.equal(result.ownerCacheHasDocument,true,"Owner persistent cache should retain Owner document");
  assert.equal(result.staffMemoryCacheHasOwnerDocument,false,"Staff memory cache must not inherit Owner cached document");
  assert.equal(result.staffServerCanReadOwnerDocument,true,"Staff server read is expected under test rules; this checks cache isolation only");
 }finally{await browser.close({timeout:10000});}
});