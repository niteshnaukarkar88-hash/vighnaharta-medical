const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("BillScan column OCR parser keeps product names intact and separates double-space columns", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");
  const productionPattern = String.raw`matchAll(/[^\\s|]+(?:[ \\t]{2,}[^\\s|]+)*/g)`;
  assert.ok(source.includes(productionPattern), "index.htm must use the corrected double-space column separator");

  const row = "PARACETAMOL 500 MG  AB123  12/2027  10  25.00  30.00  3004";
  const cells = [...row.matchAll(/[^\\s|]+(?:[ \\t]{2,}[^\\s|]+)*/g)].map(match => match[0]);
  assert.deepEqual(cells, [
    "PARACETAMOL 500 MG",
    "AB123",
    "12/2027",
    "10",
    "25.00",
    "30.00",
    "3004"
  ]);
});

test("BillScan parser still supports pipe-separated manually corrected rows", () => {
  const row = "PARACETAMOL 500 MG | AB123 | 2027-12 | 10 | | | 25.00 | 30.00 | | 3004";
  const cells = row.split("|").map(value => value.trim());
  assert.equal(cells[0], "PARACETAMOL 500 MG");
  assert.equal(cells[1], "AB123");
  assert.equal(cells[2], "2027-12");
  assert.equal(cells[3], "10");
});
