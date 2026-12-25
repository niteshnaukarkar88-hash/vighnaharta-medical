import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Verify the real browser helper in index.htm, not only the test-side copy.
const html = readFileSync(new URL('../index.htm', import.meta.url), 'utf8');
const match = html.match(/function attendanceLoginEmail\(value\)\s*\{([\s\S]*?)\n \}/);
assert.ok(match, 'index.htm must define attendanceLoginEmail(value)');
const appAttendanceLoginEmail = vm.runInNewContext('(function attendanceLoginEmail(value){' + match[1] + '})');

test('app converts mixed-case staff IDs to the canonical Firebase email', () => {
  assert.equal(appAttendanceLoginEmail('staff-ABCDEF0123456789'), 'staff-abcdef0123456789@staff.vighnaharta.invalid');
});

test('app trims input and preserves normal email addresses', () => {
  assert.equal(appAttendanceLoginEmail('  staff-0123456789abcdef  '), 'staff-0123456789abcdef@staff.vighnaharta.invalid');
  assert.equal(appAttendanceLoginEmail('  owner@example.com  '), 'owner@example.com');
});

test('app does not convert malformed staff IDs', () => {
  assert.equal(appAttendanceLoginEmail('staff-123'), 'staff-123');
  assert.equal(appAttendanceLoginEmail('staff-0123456789abcdeg'), 'staff-0123456789abcdeg');
});
