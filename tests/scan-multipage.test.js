const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");
const billScanModule = fs.readFileSync(path.join(__dirname, "..", "src", "billscan-transaction.mjs"), "utf8");

test("BillScan gallery accepts multiple images", () => {
  assert.match(html, /<input id="scan-photo" type="file" accept="image\/\*" multiple>/);
});

test("BillScan keeps selected pages and creates one object URL per image", () => {
  assert.ok(html.includes("let scanFiles=[],scanObjectUrls=[],scanFile=null"));
  assert.ok(html.includes("scanFiles=files;"));
  assert.ok(html.includes("scanObjectUrls=files.map(file=>URL.createObjectURL(file));"));
});

test("BillScan OCR processes every selected page sequentially and combines editable text", () => {
  assert.ok(html.includes("for(let index=0;index<scanObjectUrls.length;index++)"));
  assert.ok(html.includes("scanJpeg(scanObjectUrls[index],scanRotation)"));
  assert.ok(html.includes("await scanWithOcr(canvas,run.signal)"));
  assert.ok(html.includes("scanEl('scan-raw').value=pageTexts.join"));
  assert.ok(html.includes("scanExtract();"));
});

test("BillScan clear revokes all page object URLs and clears selected pages", () => {
  assert.ok(html.includes("scanObjectUrls.forEach(url=>URL.revokeObjectURL(url));"));
  assert.ok(html.includes("scanObjectUrls=[];"));
  assert.ok(html.includes("scanFiles=[];"));
});


test("BillScan camera input requests the rear camera and gallery supports multiple pages", () => {
  assert.ok(html.includes('id="scan-camera" type="file" accept="image/*" capture="environment"'));
  assert.ok(html.includes('id="scan-photo" type="file" accept="image/*" multiple'));
  assert.ok(html.includes("for(const id of ['scan-photo','scan-camera'])"));
});

test("BillScan OCR stops applying results when the signed-in account changes", () => {
  const start = html.indexOf("async function scanPhoto()");
  const end = html.indexOf("scanEl('scan-ocr').onclick=scanPhoto", start);
  assert.ok(start >= 0 && end > start, "production scanPhoto handler must exist");
  const handler = html.slice(start, end);
  assert.ok(handler.includes("const account=user;"), "OCR must capture the initiating account");
  assert.ok(handler.includes("if(user!==account)return;"), "OCR must stop after account changes");
  assert.ok(handler.includes("const run=new AbortController()"), "OCR must support cancellation");
  assert.ok(handler.includes("finally{"), "OCR must restore controls after completion or cancellation");
});

test("BillScan Cloud Save delegates to the production transaction helper with session validation", () => {
  const start = html.indexOf("scanEl('scan-save').onclick=async()=>");
  assert.ok(start >= 0, "production BillScan save handler must exist");
  const handler = html.slice(start, start + 12000);
  assert.ok(handler.includes("await saveBillScanTransaction("), "BillScan save must use the shared production transaction helper");
  assert.ok(handler.includes("sessionManager") && handler.includes("ledgerCollection") && handler.includes("ledgerData"), "save handler must pass session and ledger context");
  assert.ok(billScanModule.includes("await runTransaction(db"), "production helper must use a Firestore transaction");
  assert.ok(billScanModule.includes("sessionManager?.isCurrent(token)"), "production helper must validate the session");
  assert.ok(billScanModule.includes("token.uid !== getCurrentUserUid()"), "production helper must stop if the signed-in account changes");
});


test("BillScan OCR is aborted immediately when the dashboard session is cleared", () => {
  const start = html.indexOf("function clearDashboardSessionUi()");
  const end = html.indexOf("roleAuthIntegration=createRoleAuthDashboardIntegration", start);
  assert.ok(start >= 0 && end > start, "dashboard session cleanup must exist");
  const cleanup = html.slice(start, end);
  assert.ok(
    cleanup.includes("scanRun?.abort(new Error('खाते बदलले किंवा लॉगआउट झाले.'))"),
    "account switch/logout must abort an in-flight OCR run before clearing user state"
  );
  assert.ok(cleanup.indexOf("scanRun?.abort") < cleanup.indexOf("user=null"), "OCR cancellation must happen before clearing the current user");
});
