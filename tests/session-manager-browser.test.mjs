import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,"..");

test("browser imports the same session manager module used by the app", {timeout:60000}, async()=>{
 const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
  const target=path.resolve(root,"."+pathname);
  if(!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(target,(error,data)=>{
   if(error){res.writeHead(404).end("Not found");return;}
   const type=target.endsWith(".mjs")?"text/javascript; charset=utf-8":target.endsWith(".html")?"text/html; charset=utf-8":"application/octet-stream";
   res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"}).end(data);
  });
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const address=server.address();
 let browser;
 try{
  browser=await chromium.launch({headless:true,timeout:15000});
  const page=await browser.newPage();
  page.on("pageerror",error=>console.error("BROWSER_PAGE_ERROR",error.message));
  await page.goto("http://127.0.0.1:"+address.port+"/tests/session-manager-browser-harness.html",{waitUntil:"load",timeout:15000});
  await page.waitForFunction(()=>typeof window.runSessionManagerBrowserProbe==="function",{timeout:15000});
  const result=await page.evaluate(()=>window.runSessionManagerBrowserProbe());
  console.log("SESSION_MANAGER_BROWSER_PROBE="+JSON.stringify(result));
  assert.equal(result.status,"completed",JSON.stringify(result));
  assert.equal(result.moduleImported,true);
  assert.equal(result.oldListenerUnsubscribed,true);
  assert.equal(result.staleSessionRejected,true);
  assert.equal(result.newSessionAccepted,true);
  assert.equal(result.logoutInvalidatesSession,true);
 }finally{
  if(browser) await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});
