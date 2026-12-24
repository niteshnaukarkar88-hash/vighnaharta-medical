const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const path = require("node:path");

test("measure pending Firestore write behavior across Owner-to-Staff account switch", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("console", message => {
      if (message.text().includes("PENDING_WRITE_PROBE")) console.log(message.text());
    });
    await page.goto("file://" + path.join(__dirname, "pending-write-account-switch-harness.html"));
    await page.waitForFunction(() => typeof window.runPendingWriteProbe === "function", { timeout: 15000 });
    const result = await page.evaluate(() => window.runPendingWriteProbe());
    console.log("PENDING_WRITE_PROBE=" + JSON.stringify(result));
    assert.equal(result.status, "completed");
    assert.ok(result.ownerUid && result.staffUid && result.ownerUid !== result.staffUid);
    assert.equal(result.writeQueuedOffline, true);
    assert.ok(["resolved", "permission-denied", "firestore/permission-denied", "pending-write-timeout"].includes(result.flushOutcome) ||
      String(result.flushOutcome).includes("permission-denied"),
      "flush should resolve, be denied, or time out with an explicit measured outcome");
    assert.ok(Array.isArray(result.serverDocsVisibleToStaff) || result.serverReadError,
      "server-side visibility or read error must be recorded");
  } finally {
    await browser.close();
  }
});
