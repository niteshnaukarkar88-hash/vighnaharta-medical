const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const path = require("node:path");

test("measure Firestore persistent cache visibility after Owner-to-Staff account switch", { timeout: 90000 }, async () => {
  const browser = await chromium.launch({ headless: true, timeout: 15000 });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto("file://" + path.join(__dirname, "browser-cache-harness.html"), { waitUntil: "load", timeout: 15000 });
    await page.waitForFunction(() => typeof window.runCacheProbe === "function", { timeout: 15000 });
    const result = await Promise.race([
      page.evaluate(() => window.runCacheProbe()),
      new Promise((_, reject) => setTimeout(() => reject(new Error("browser-cache-probe-timeout")), 45000))
    ]);
    assert.equal(result.status, "completed", JSON.stringify(result));
    assert.notEqual(result.ownerUid, result.staffUid, "test accounts must be distinct");
    console.log("BROWSER_CACHE_PROBE=" + JSON.stringify(result));
    // This is a measurement, not an assumption: both visible and not-visible are valid outcomes.
    assert.equal(typeof result.ownerDocumentVisibleInStaffCache, "boolean");
    assert.equal(typeof result.ownerDocumentVisibleAfterReturn, "boolean");
  } finally {
    await browser.close({ timeout: 10000 });
  }
});
