import test from 'node:test';
import assert from 'node:assert/strict';
import { planPurchaseBatchUpdates } from './billscan-inventory-plan.js';

const item = (overrides = {}) => ({
  name: 'Paracetamol 500',
  batch: 'PCM2401',
  expiry: '2027-06',
  quantity: 2,
  packFactor: 10,
  freePacks: 1,
  purchaseRate: 100,
  mrpUnit: 15,
  ...overrides,
});

test('plans billed and free packs as units and spreads cost across all received units', () => {
  const [row] = planPurchaseBatchUpdates([item()], 'scan-invoice-1');
  assert.equal(row.billedUnits, 20);
  assert.equal(row.freeUnits, 10);
  assert.equal(row.units, 30);
  assert.equal(row.purchaseValue, 200);
  assert.equal(row.unitCost, 200 / 30);
  assert.equal(row.sourceBillId, 'scan-invoice-1');
});

test('combines duplicate lines for the same normalized medicine, batch and expiry', () => {
  const rows = planPurchaseBatchUpdates([
    item({ name: 'Paracetamol 500', quantity: 1, freePacks: 0 }),
    item({ name: '  PARACETAMOL   500 ', quantity: 2, freePacks: 0 }),
  ], 'scan-invoice-2');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].units, 30);
  assert.equal(rows[0].purchaseValue, 300);
});

test('keeps different batches or expiries separate', () => {
  const rows = planPurchaseBatchUpdates([
    item(),
    item({ batch: 'PCM2402' }),
    item({ expiry: '2027-07' }),
  ], 'scan-invoice-3');
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(row => row.id)).size, 3);
});

test('rejects missing batch or invalid expiry instead of guessing', () => {
  assert.throws(() => planPurchaseBatchUpdates([item({ batch: '' })], 'bill'), /name, batch/);
  assert.throws(() => planPurchaseBatchUpdates([item({ expiry: '06/2027' })], 'bill'), /name, batch/);
});

test('rejects invalid quantities and inconsistent MRP on the same batch', () => {
  assert.throws(() => planPurchaseBatchUpdates([item({ quantity: 0 })], 'bill'), /Invalid quantity/);
  assert.throws(() => planPurchaseBatchUpdates([item(), item({ mrpUnit: 16 })], 'bill'), /conflicting MRP/);
});

test('requires a stable source bill ID', () => {
  assert.throws(() => planPurchaseBatchUpdates([item()], ''), /stable source bill ID/);
});
