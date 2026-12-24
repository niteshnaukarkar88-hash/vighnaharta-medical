const test=require("node:test");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const path=require("node:path");
test("measure same Firestore memory cache visibility after Owner-to-Staff auth switch",{timeout:90000},async()=>{
 const browser=await chromium.launch({headless:true,timeout:15000});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  await page.goto("file://"+path.join(__dirname,"same-instance-memory-cache-harness.html"),{waitUntil:"load",timeout:15000});
  await page.waitForFunction(()=>typeof window.runSameInstanceMemoryProbe==="function",{timeout:15000});
  const result=await Promise.race([page.evaluate(()=>window.runSameInstanceMemoryProbe()),new Promise((_,reject)=>setTimeout(()=>reject(new Error("same-instance-memory-probe-timeout")),45000))]);
  console.log("SAME_INSTANCE_MEMORY_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.notEqual(result.ownerUid,result.staffUid);
  assert.equal(result.ownerCacheHasDocument,true);
  assert.equal(typeof result.ownerDocumentVisibleInStaffMemoryCache,"boolean");
  assert.ok(result.staffServerCanReadOwnerDocument===true||result.serverReadError);
 }finally{await browser.close({timeout:10000});}
});
