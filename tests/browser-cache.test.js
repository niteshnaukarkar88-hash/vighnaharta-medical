const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const path = require("node:path");

test("measure Firestore persistent cache visibility after Owner-to-Staff account switch", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("file://" + path.join(__dirname, "browser-cache-harness.html"));
    await page.waitForFunction(() => typeof window.runCacheProbe === "function", { timeout: 30000 });
    const result = await page.evaluate(() => window.runCacheProbe());
    assert.equal(result.status, "completed", JSON.stringify(result));
    assert.notEqual(result.ownerUid, result.staffUid, "test accounts must be distinct");
    console.log("BROWSER_CACHE_PROBE=" + JSON.stringify(result));
    // This is a measurement, not an assumption: both visible and not-visible are valid outcomes.
    assert.equal(typeof result.ownerDocumentVisibleInStaffCache, "boolean");
  } finally {
    await browser.close();
  }
});
