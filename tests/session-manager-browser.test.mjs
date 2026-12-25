import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));

test("browser imports the same session manager module used by the app", {timeout:30000}, async()=>{
 const browser=await chromium.launch({headless:true,timeout:10000});
 try{
  const page=await browser.newPage();
  await page.goto("file://"+path.join(here,"session-manager-browser-harness.html"),{waitUntil:"load",timeout:10000});
  await page.waitForFunction(()=>typeof window.runSessionManagerBrowserProbe==="function",{timeout:10000});
  const result=await page.evaluate(()=>window.runSessionManagerBrowserProbe());
  console.log("SESSION_MANAGER_BROWSER_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.equal(result.moduleImported,true);
  assert.equal(result.oldListenerUnsubscribed,true);
  assert.equal(result.staleSessionRejected,true);
  assert.equal(result.newSessionAccepted,true);
  assert.equal(result.logoutInvalidatesSession,true);
 }finally{await browser.close();}
});
