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
  const fields = rows[0].split(" | ");
  assert.equal(fields[0], "PARACETAMOL 500 MG");
  assert.equal(fields[1], "AB123");
  assert.equal(fields[2], "2027-12");
  assert.equal(fields[3], "10");
  assert.equal(fields[5], "");
  assert.equal(fields[6], "");
  assert.equal(fields[7], "30.00");
  assert.equal(fields[9], "3004");
});

test("production BillScan parser retains medicine names containing spaces in aligned OCR", async () => {
  const { scanColumnRows } = await import("../src/scan-column-parser.mjs");
  const raw = [
    "PRODUCT NAME       BATCH NO    EXPIRY    QTY    PURCHASE RATE    MRP    HSN",
    "PARACETAMOL 500 MG  AB123       12/2027   10     25.00            30.00  3004"
  ].join("\n");

  const rows = scanColumnRows(raw, true, () => "");
  assert.equal(rows.length, 1);
  const fields = rows[0].split(" | ");
  assert.equal(fields[0], "PARACETAMOL 500 MG");
  assert.equal(fields[1], "AB123");
  assert.equal(fields[2], "2027-12");
  assert.equal(fields[3], "10");
  assert.equal(fields[6], "25.00");
  assert.equal(fields[7], "30.00");
  assert.equal(fields[9], "3004");
});
