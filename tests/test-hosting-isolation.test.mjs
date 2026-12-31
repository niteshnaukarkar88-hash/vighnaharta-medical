import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'test-hosting');
const html = readFileSync(resolve(publicDir, 'index.htm'), 'utf8');
const hosting = JSON.parse(readFileSync(resolve(root, 'firebase.hosting.test.json'), 'utf8'));

test('Test Hosting serves the full app from an isolated public directory', () => {
  assert.equal(hosting.hosting.public, 'test-hosting');
  assert.match(html, /projectId:'vighnaharta-medical-test'/);
  assert.match(html, /authDomain:'vighnaharta-medical-test\\.firebaseapp\\.com'/);
  assert.match(html, /lsBO0X8G8HQQWej40FK2JT0DL6w1/);
  assert.doesNotMatch(html, /projectId:'vighnaharta-medical'/);
  assert.doesNotMatch(html, /daFV9pOYYqMs3C9APuPtGiOZvhD2/);
  assert.match(html, /BillScan|Bill Scan/);
});

test('all local modules and scripts referenced by the hosted app exist', () => {
  const refs = [
    ...[...html.matchAll(/(?:from\\s*|import\\s*)['"](\\.\\/[^'"]+)['"]/g)].map(m => m[1]),
    ...[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m => m[1])
  ];
  assert.ok(refs.length > 0);
  for (const ref of refs) assert.ok(existsSync(resolve(publicDir, ref)), `Missing hosted dependency: ${ref}`);
});
