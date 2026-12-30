import test from "node:test";
import assert from "node:assert/strict";
import { planMedicineStockMovements } from "../src/medicine-stock-plan.mjs";

test("purchase adds billed and free packs as individual units", () => {
  const [row] = planMedicineStockMovements([
    { name: "Paracetamol 500", quantity: 2, freePacks: 1, packFactor: 10 },
  ], "purchase", "bill-1");
  assert.equal(row.units, 30);
  assert.equal(row.delta, 30);
  assert.equal(row.sourceType, "billscan-purchase");
});

test("sale produces a negative quantity delta", () => {
  const [row] = planMedicineStockMovements([{ name: "ORS", units: 5 }], "sale", "bill-2");
  assert.equal(row.delta, -5);
  assert.equal(row.sourceType, "billscan-sale");
});

test("collection never changes stock", () => {
  assert.deepEqual(planMedicineStockMovements([], "collection", "bill-3"), []);
});

test("normalizes medicine names and combines repeated lines", () => {
  const rows = planMedicineStockMovements([
    { name: "Paracetamol 500", units: 10 },
    { name: "  PARACETAMOL   500 ", units: 5 },
  ], "purchase", "bill-4");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].units, 15);
  assert.deepEqual(rows[0].lineIndexes, [0, 1]);
});

test("same bill and medicine yields deterministic movement ID", () => {
  const a = planMedicineStockMovements([{ name: "ORS", units: 1 }], "purchase", "bill-5");
  const b = planMedicineStockMovements([{ name: "ORS", units: 1 }], "purchase", "bill-5");
  assert.equal(a[0].movementId, b[0].movementId);
});

test("rejects missing names, invalid quantities and fractional units", () => {
  assert.throws(() => planMedicineStockMovements([{ units: 2 }], "purchase", "bill"), /medicine name/);
  assert.throws(() => planMedicineStockMovements([{ name: "ORS", quantity: 0 }], "purchase", "bill"), /Invalid quantity/);
  assert.throws(() => planMedicineStockMovements([{ name: "ORS", units: 1.5 }], "sale", "bill"), /whole number/);
});

test("requires a stable source bill ID and supported bill kind", () => {
  assert.throws(() => planMedicineStockMovements([{ name: "ORS", units: 1 }], "purchase", ""), /stable source bill ID/);
  assert.throws(() => planMedicineStockMovements([], "refund", "bill"), /Unsupported/);
});


test("accepts BillScan parsed item shape and ignores batch and expiry for quantity-only stock", () => {
  const parsedBillScanItems = [
    { name: "Paracetamol 500 mg Tablet", batch: "B-101", expiry: "12/2027", quantity: 2, packFactor: 10, freePacks: 1, units: 30 },
    { name: " paracetamol 500 MG tablet ", batch: "B-202", expiry: "06/2028", quantity: 1, packFactor: 10, freePacks: 0, units: 10 },
  ];
  const rows = planMedicineStockMovements(parsedBillScanItems, "purchase", "billscan-compat-1");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].units, 40);
  assert.equal(rows[0].delta, 40);
  assert.equal(rows[0].normalizedName, "PARACETAMOL 500 MG TABLET");
  assert.equal("batch" in rows[0], false);
  assert.equal("expiry" in rows[0], false);
});

test("rejects combined duplicate-line quantities outside the safe integer range", () => {
  assert.throws(() => planMedicineStockMovements([
    { name: "ORS", units: Number.MAX_SAFE_INTEGER },
    { name: " ORS ", units: 1 },
  ], "purchase", "bill-overflow"), /safe integer range/);
});
