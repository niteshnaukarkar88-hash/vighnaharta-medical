import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceLoginEmail } from './staff-login-identity.js';

test('staff ID is normalized to the Firebase synthetic email', () => {
  assert.equal(attendanceLoginEmail('staff-ABCDEF0123456789'), 'staff-abcdef0123456789@staff.vighnaharta.invalid');
});

test('staff ID surrounding whitespace is ignored', () => {
  assert.equal(attendanceLoginEmail('  staff-0123456789abcdef  '), 'staff-0123456789abcdef@staff.vighnaharta.invalid');
});

test('ordinary email is trimmed but otherwise preserved', () => {
  assert.equal(attendanceLoginEmail('  owner@example.com  '), 'owner@example.com');
});

test('invalid or incomplete staff IDs are not silently converted', () => {
  assert.equal(attendanceLoginEmail('staff-123'), 'staff-123');
  assert.equal(attendanceLoginEmail('staff-0123456789abcdeg'), 'staff-0123456789abcdeg');
});

test('empty and null input are safe', () => {
  assert.equal(attendanceLoginEmail(''), '');
  assert.equal(attendanceLoginEmail(null), '');
});
