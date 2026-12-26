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


test("authenticated Owner callback resolves only to the default Owner bundle", async () => {
  const owner = bundle("default-owner");
  const router = createRoleSessionRouter({ ownerBundle: owner, createStaffBundle: () => bundle("named-staff"), normalizeLogin: attendanceLoginEmail });
  const result = (await import("../src/role-session-router.mjs")).resolveAuthenticatedBundle({
    router, role: "owner", user: { uid: "owner-uid" }, ownerUid: "owner-uid"
  });
  assert.equal(result.role, "owner");
  assert.equal(result.uid, "owner-uid");
  assert.equal(result.bundle.app, owner.app);
  assert.equal(router.hasStaffBundle(), false);
});

test("authenticated Staff callback resolves only to isolated Staff bundle", async () => {
  const owner = bundle("default-owner"), staff = bundle("named-staff");
  const router = createRoleSessionRouter({ ownerBundle: owner, createStaffBundle: () => staff, normalizeLogin: attendanceLoginEmail });
  const { resolveAuthenticatedBundle } = await import("../src/role-session-router.mjs");
  const result = resolveAuthenticatedBundle({ router, role: "staff", user: { uid: "staff-uid" }, ownerUid: "owner-uid" });
  assert.equal(result.bundle.app, staff.app);
  assert.equal(result.bundle.auth, staff.auth);
  assert.equal(result.bundle.db, staff.db);
});

test("selected Auth role cannot claim the other role's UID", async () => {
  const router = createRoleSessionRouter({ ownerBundle: bundle("owner"), createStaffBundle: () => bundle("staff"), normalizeLogin: attendanceLoginEmail });
  const { resolveAuthenticatedBundle } = await import("../src/role-session-router.mjs");
  assert.throws(() => resolveAuthenticatedBundle({ router, role: "staff", user: { uid: "owner-uid" }, ownerUid: "owner-uid" }), /AUTH_ROLE_UID_MISMATCH/);
  assert.throws(() => resolveAuthenticatedBundle({ router, role: "owner", user: { uid: "staff-uid" }, ownerUid: "owner-uid" }), /AUTH_ROLE_UID_MISMATCH/);
});

test("authenticated bundle resolver rejects missing user, UID or invalid selected role", async () => {
  const router = createRoleSessionRouter({ ownerBundle: bundle("owner"), createStaffBundle: () => bundle("staff") });
  const { resolveAuthenticatedBundle } = await import("../src/role-session-router.mjs");
  assert.throws(() => resolveAuthenticatedBundle({ router, role: "owner", user: null, ownerUid: "owner-uid" }), /authenticated Firebase user/);
  assert.throws(() => resolveAuthenticatedBundle({ router, role: "owner", user: { uid: "owner-uid" }, ownerUid: "" }), /Owner UID/);
  assert.throws(() => resolveAuthenticatedBundle({ router, role: "admin", user: { uid: "owner-uid" }, ownerUid: "owner-uid" }), /Expected role/);
});


test("observer role lookup creates Staff bundle without fabricating a login identity", () => {
  const owner = bundle("owner"), staff = bundle("staff");
  let normalized = 0, created = 0;
  const router = createRoleSessionRouter({
    ownerBundle: owner,
    createStaffBundle: () => { created++; return staff; },
    normalizeLogin: value => { normalized++; return attendanceLoginEmail(value); }
  });
  const result = router.getBundleForRole("staff");
  assert.equal(result.app, staff.app);
  assert.equal(created, 1);
  assert.equal(normalized, 0);
  assert.throws(() => router.getBundleForRole("unknown"), /Expected role/);
});
