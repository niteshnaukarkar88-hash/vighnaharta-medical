const test = require("node:test");
const assert = require("node:assert/strict");

test("production BillScan parser preserves blank pipe columns without shifting MRP or HSN", async () => {
  const { scanColumnRows } = await import("../src/scan-column-parser.mjs");
  const raw = [
    "PRODUCT NAME | BATCH NO | EXPIRY | QTY | FREE QTY | PURCHASE RATE | MRP | HSN",
    "PARACETAMOL 500 MG | AB123 | 2027-12 | 10 | | | 30.00 | 3004"
  ].join("\n");

  const rows = scanColumnRows(raw, true, () => "");
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], "PARACETAMOL 500 MG");
  assert.equal(rows[0][1], "AB123");
  assert.equal(rows[0][2], "2027-12");
  assert.equal(rows[0][3], "10");
  assert.equal(rows[0][5], "");
  assert.equal(rows[0][6], "");
  assert.equal(rows[0][7], "30.00");
  assert.equal(rows[0][9], "3004");
});

test("production BillScan parser retains medicine names containing spaces in aligned OCR", async () => {
  const { scanColumnRows } = await import("../src/scan-column-parser.mjs");
  const raw = [
    "PRODUCT NAME       BATCH NO    EXPIRY    QTY    PURCHASE RATE    MRP    HSN",
    "PARACETAMOL 500 MG  AB123       12/2027   10     25.00            30.00  3004"
  ].join("\n");

  const rows = scanColumnRows(raw, true, () => "");
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], "PARACETAMOL 500 MG");
  assert.equal(rows[0][1], "AB123");
  assert.equal(rows[0][2], "2027-12");
  assert.equal(rows[0][3], "10");
  assert.equal(rows[0][6], "25.00");
  assert.equal(rows[0][7], "30.00");
  assert.equal(rows[0][9], "3004");
});
