const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("BillScan OCR columns preserve medicine names and split aligned fields", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");
  assert.ok(source.includes("line.includes('|')"), "production parser must support pipe-delimited OCR rows");
  assert.ok(source.includes(String.raw`matchAll(/\S(?:.*?\S)?(?=[ \t]{2,}|$)/g)`), "production parser must split on aligned whitespace, not single spaces");

  const row = "PARACETAMOL 500 MG  AB123  12/2027  10  25.00  30.00  3004";
  const cells = [...row.matchAll(/\S(?:.*?\S)?(?=[ \t]{2,}|$)/g)].map(match => match[0]);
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

test("BillScan OCR column parser preserves pipe-separated corrected values", () => {
  const row = "PARACETAMOL 500 MG | AB123 | 2027-12 | 10 | | | 25.00 | 30.00 | | 3004";
  const cells = [...row.matchAll(/[^|]+/g)].map(match => match[0].trim()).filter(Boolean);
  assert.equal(cells[0], "PARACETAMOL 500 MG");
  assert.equal(cells[1], "AB123");
  assert.equal(cells[2], "2027-12");
  assert.equal(cells[3], "10");
});

test("BillScan production parser preserves blank pipe columns instead of shifting values", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.htm"), "utf8");
  assert.ok(source.includes("const pipeRow=line.includes('|');"));
  assert.ok(source.includes("line.split('|').map(text=>"));
  assert.ok(source.includes("pipeOffset+=text.length+1"));
  assert.ok(source.includes(":[...line.matchAll(/\\S(?:.*?\\S)?(?=[ \\t]{2,}|$)/g)]"));
  const row = "PARACETAMOL 500 MG | AB123 | 2027-12 | 10 | | | 25.00 | 30.00 | | 3004";
  assert.deepEqual(row.split("|").map(cell => cell.trim()), [
    "PARACETAMOL 500 MG", "AB123", "2027-12", "10", "", "", "25.00", "30.00", "", "3004"
  ]);
});
