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
