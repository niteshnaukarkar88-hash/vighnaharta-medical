import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const authBase="http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";

function startStaticServer(){
 const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
  const target=path.resolve(root,"."+pathname);
  if(!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(target,(error,data)=>{
   if(error){res.writeHead(404).end("Not found");return;}
   const ext=path.extname(target);
   const types={".htm":"text/html; charset=utf-8",".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml"};
   res.writeHead(200,{"Content-Type":types[ext]||"application/octet-stream","Cache-Control":"no-store"}).end(data);
  });
 });
 return new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",()=>resolve(server));});
}

test("real app Owner login uses only the local Auth and Firestore emulators",{timeout:120000},async()=>{
 const email="owner-test@example.test";
 const password="LocalOnly-ChangeMe-123!";
 const signup=await fetch(authBase+"/accounts:signUp?key=fake-api-key",{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({email,password,returnSecureToken:true})
 });
 const account=await signup.json();
 assert.equal(signup.ok,true,"Auth Emulator Owner account creation failed: "+JSON.stringify(account));
 assert.ok(account.localId,"Auth Emulator did not return a local UID");

 const server=await startStaticServer();
 let browser;
 try{
  browser=await chromium.launch({headless:true,timeout:20000});
  const page=await browser.newPage();
  await page.addInitScript(()=>{window.__scriptErrors=[];window.addEventListener("error",event=>window.__scriptErrors.push({message:event.message,filename:event.filename,lineno:event.lineno,colno:event.colno,stack:event.error?.stack||null}),true);});
  const pageErrors=[];
  const consoleErrors=[];
  const failedRequests=[];
  page.on("pageerror",error=>pageErrors.push({message:error.message,stack:error.stack}));
  page.on("console",message=>{if(message.type()==="error")consoleErrors.push({text:message.text(),location:message.location()});});
  page.on("requestfailed",request=>failedRequests.push({url:request.url(),error:request.failure()?.errorText}));
  const base="http://127.0.0.1:"+server.address().port;
  await page.goto(base+"/index.htm?firebaseEmulator=1&emulatorOwnerUid="+encodeURIComponent(account.localId),{waitUntil:"domcontentloaded",timeout:30000});
  try {
   await page.waitForFunction(()=>window.medicalAppReady===true,{timeout:30000});
  } catch(error) {
   throw new Error("App startup did not reach medicalAppReady. pageErrors="+JSON.stringify(pageErrors)+" scriptErrors="+JSON.stringify(await page.evaluate(()=>window.__scriptErrors||[]))+" consoleErrors="+JSON.stringify(consoleErrors)+" failedRequests="+JSON.stringify(failedRequests));
  }
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.locator("#login-btn").click();
  try {
   await page.waitForFunction(()=>{
    const panel=document.querySelector("#cloud-panel");
    return panel&&!panel.classList.contains("hidden");
   },{timeout:30000});
  } catch(error) {
   const roleAuthDebug=await page.evaluate(()=>window.__localRoleAuthDebug?.()??null).catch(error=>({debugReadError:error.message}));
   const authUser=await page.evaluate(()=>({currentUser:window.firebaseAuth?.currentUser?.uid||null,ready:window.medicalAppReady})).catch(error=>({stateReadError:error.message}));
   const seenDebugObjects=new WeakSet();
   const safeDebug=JSON.stringify(roleAuthDebug,(key,value)=>{
    if(key==="user"||key==="currentUser")return value?.uid?{uid:value.uid}:value;
    if(value&&typeof value==="object"){if(seenDebugObjects.has(value))return "[Circular]";seenDebugObjects.add(value);}
    return value;
   });
   throw new Error("Owner login did not open dashboard. loginError="+JSON.stringify(await page.locator("#login-error").innerText().catch(()=>null))+" roleAuthDebug="+safeDebug+" authState="+JSON.stringify(authUser)+" pageErrors="+JSON.stringify(pageErrors)+" consoleErrors="+JSON.stringify(consoleErrors)+" failedRequests="+JSON.stringify(failedRequests));
  }
  assert.equal((await page.locator("#cloud-identity").innerText()).includes(email),true);
  assert.equal(await page.locator("#login-panel").evaluate(el=>el.classList.contains("hidden")),true);
  assert.deepEqual(pageErrors,[],"App raised browser errors: "+pageErrors.join(" | "));
  assert.deepEqual(consoleErrors,[],"Browser console errors: "+consoleErrors.join(" | "));
  assert.deepEqual(failedRequests,[],"Browser requests failed: "+JSON.stringify(failedRequests));
  // Capture real rendered app screens at desktop and mobile widths for CI review.
  const screenshotDir=path.join(root,"artifacts","ui");
  fs.mkdirSync(screenshotDir,{recursive:true});
  for (const viewport of [
   {name:"desktop",width:1440,height:1000},
   {name:"mobile",width:390,height:844}
  ]) {
   await page.setViewportSize({width:viewport.width,height:viewport.height});
   await page.waitForTimeout(300);
   const layout=await page.evaluate(()=>({
    viewport:window.innerWidth,
    document:document.documentElement.scrollWidth,
    body:document.body.scrollWidth
   }));
   assert.ok(layout.document<=layout.viewport+2,
    viewport.name+" layout has horizontal overflow: "+JSON.stringify(layout));
   await page.screenshot({
    path:path.join(screenshotDir,"owner-dashboard-"+viewport.name+".png"),
    fullPage:true,
    animations:"disabled"
   });
  }

 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});