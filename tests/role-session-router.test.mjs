import test from "node:test";
import assert from "node:assert/strict";
import { attendanceLoginEmail } from "./staff-login-identity.js";
import { createRoleSessionRouter, resolveLoginRole } from "../src/role-session-router.mjs";

const bundle = name => ({ app: { name: name + "-app" }, auth: { name: name + "-auth" }, db: { name: name + "-db" } });

test("normal email routes to the existing Owner bundle without creating Staff app", () => {
  const owner = bundle("default-owner");
  let staffCreations = 0;
  const router = createRoleSessionRouter({ ownerBundle: owner, createStaffBundle: () => { staffCreations++; return bundle("named-staff"); }, normalizeLogin: attendanceLoginEmail });
  const result = router.getBundleForLogin(" owner@example.com ");
  assert.equal(result.role, "owner");
  assert.equal(result.email, "owner@example.com");
  assert.equal(result.app, owner.app);
  assert.equal(result.auth, owner.auth);
  assert.equal(result.db, owner.db);
  assert.equal(staffCreations, 0);
  assert.equal(router.hasStaffBundle(), false);
});

test("Staff ID routes to a lazily-created isolated Staff bundle", () => {
  const owner = bundle("default-owner");
  const staff = bundle("named-staff");
  let staffCreations = 0;
  const router = createRoleSessionRouter({ ownerBundle: owner, createStaffBundle: () => { staffCreations++; return staff; }, normalizeLogin: attendanceLoginEmail });
  const result = router.getBundleForLogin("staff-ABCDEF0123456789");
  assert.equal(result.role, "staff");
  assert.equal(result.email, "staff-abcdef0123456789@staff.vighnaharta.invalid");
  assert.equal(result.app, staff.app);
  assert.equal(result.auth, staff.auth);
  assert.equal(result.db, staff.db);
  assert.equal(staffCreations, 1);
  assert.equal(router.hasStaffBundle(), true);
});

test("Staff bundle is created once and reused for subsequent Staff logins", () => {
  const staff = bundle("named-staff");
  let creations = 0;
  const router = createRoleSessionRouter({ ownerBundle: bundle("owner"), createStaffBundle: () => { creations++; return staff; }, normalizeLogin: attendanceLoginEmail });
  router.getBundleForLogin("staff-0123456789abcdef");
  router.getBundleForLogin("staff-fedcba9876543210");
  assert.equal(creations, 1);
});

test("router rejects a Staff bundle that shares any Owner Firebase handle", () => {
  const owner = bundle("owner");
  const router = createRoleSessionRouter({ ownerBundle: owner, createStaffBundle: () => ({ app: {}, auth: {}, db: owner.db }), normalizeLogin: attendanceLoginEmail });
  assert.throws(() => router.getBundleForLogin("staff-0123456789abcdef"), /ROLE_BUNDLE_NOT_ISOLATED/);
  assert.equal(router.hasStaffBundle(), false);
});

test("invalid bundle and missing factory fail closed", () => {
  assert.throws(() => createRoleSessionRouter({ ownerBundle: { app: {}, auth: {} }, createStaffBundle: () => bundle("staff") }), /Owner bundle/);
  assert.throws(() => createRoleSessionRouter({ ownerBundle: bundle("owner") }), /createStaffBundle/);
});

test("role resolver recognizes only the exact normalized Staff identity pattern", () => {
  assert.equal(resolveLoginRole("staff-0123456789abcdef@staff.vighnaharta.invalid").role, "staff");
  assert.equal(resolveLoginRole("staff-123@staff.vighnaharta.invalid").role, "owner");
  assert.equal(resolveLoginRole("owner@example.com").role, "owner");
});
