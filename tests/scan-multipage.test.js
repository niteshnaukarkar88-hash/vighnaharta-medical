const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");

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
