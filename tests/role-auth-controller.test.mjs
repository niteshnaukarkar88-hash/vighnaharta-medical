import test from "node:test";
import assert from "node:assert/strict";
import { createRoleAuthController } from "../src/role-auth-controller.mjs";

const makeBundle = (role, email) => ({
  role, email,
  app: { name: role + "-app" },
  auth: { name: role + "-auth" },
  db: { name: role + "-db" }
});

function fixture() {
  const owner = makeBundle("owner", "owner@example.com");
  const staff = makeBundle("staff", "staff-0123456789abcdef@staff.vighnaharta.invalid");
  const calls = [];
  const router = {
    getBundleForLogin(value) {
      return String(value).startsWith("staff-") ? staff : owner;
    }
  };
  const controller = createRoleAuthController({
    router,
    signInWithEmailAndPassword: async (...args) => { calls.push(["login", ...args]); return { user: { uid: "u1" } }; },
    sendPasswordResetEmail: async (...args) => { calls.push(["reset", ...args]); },
    signOut: async auth => { calls.push(["logout", auth]); }
  });
  return { owner, staff, calls, controller };
}

test("Owner login uses the existing Owner Auth and normalized email", async () => {
  const { owner, calls, controller } = fixture();
  const result = await controller.login("owner@example.com", "secret");
  assert.equal(calls[0][1], owner.auth);
  assert.equal(calls[0][2], owner.email);
  assert.equal(result.role, "owner");
  assert.equal(controller.getActiveAuth(), owner.auth);
});

test("Staff login uses isolated Staff Auth and canonical Staff email", async () => {
  const { staff, calls, controller } = fixture();
  const result = await controller.login("staff-0123456789abcdef", "secret");
  assert.equal(calls[0][1], staff.auth);
  assert.equal(calls[0][2], staff.email);
  assert.equal(result.role, "staff");
  assert.equal(controller.getActiveAuth(), staff.auth);
});

test("password reset is routed to the same role Auth as login", async () => {
  const { owner, staff, calls, controller } = fixture();
  await controller.requestPasswordReset("staff-0123456789abcdef");
  await controller.requestPasswordReset("owner@example.com");
  assert.deepEqual(calls.map(call => [call[0], call[1], call[2]]), [
    ["reset", staff.auth, staff.email],
    ["reset", owner.auth, owner.email]
  ]);
  assert.equal(controller.getActiveAuth(), null, "password reset must not change active login");
});

test("logout signs out the Auth instance used by the last successful login", async () => {
  const { owner, staff, calls, controller } = fixture();
  await controller.login("owner@example.com", "secret");
  await controller.login("staff-0123456789abcdef", "secret");
  assert.equal(await controller.logout(), true);
  assert.equal(calls.at(-1)[0], "logout");
  assert.equal(calls.at(-1)[1], staff.auth);
  assert.equal(controller.getActiveAuth(), null);
});

test("failed login does not replace the previously active Auth", async () => {
  const owner = makeBundle("owner", "owner@example.com");
  const staff = makeBundle("staff", "staff-0123456789abcdef@staff.vighnaharta.invalid");
  let fail = false;
  const controller = createRoleAuthController({
    router: { getBundleForLogin: value => String(value).startsWith("staff-") ? staff : owner },
    signInWithEmailAndPassword: async auth => {
      if (fail) throw new Error("AUTH_FAILED");
      return { user: { uid: auth.name } };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async () => {}
  });
  await controller.login("owner@example.com", "secret");
  fail = true;
  await assert.rejects(controller.login("staff-0123456789abcdef", "bad"), /AUTH_FAILED/);
  assert.equal(controller.getActiveAuth(), null, "previous Auth is signed out before the new login attempt");
});

test("logout with no active login is a no-op and does not call signOut", async () => {
  const { calls, controller } = fixture();
  assert.equal(await controller.logout(), false);
  assert.equal(calls.length, 0);
});

test("invalid controller dependencies fail closed", () => {
  assert.throws(() => createRoleAuthController({}), /role session router/);
  assert.throws(() => createRoleAuthController({
    router: { getBundleForLogin() {} },
    signInWithEmailAndPassword: () => {},
    sendPasswordResetEmail: () => {}
  }), /signOut must be a function/);
});


test("concurrent Owner and Staff logins serialize and deactivate the previous Auth", async () => {
  const owner = makeBundle("owner", "owner@example.com");
  const staff = makeBundle("staff", "staff-0123456789abcdef@staff.vighnaharta.invalid");
  const events = [];
  const controller = createRoleAuthController({
    router: { getBundleForLogin: value => String(value).startsWith("staff-") ? staff : owner },
    signInWithEmailAndPassword: async auth => {
      events.push("login:" + auth.name);
      return { user: { uid: auth.name } };
    },
    sendPasswordResetEmail: async () => {},
    signOut: async auth => { events.push("logout:" + auth.name); }
  });
  const ownerLogin = controller.login("owner@example.com", "secret");
  const staffLogin = controller.login("staff-0123456789abcdef", "secret");
  await Promise.all([ownerLogin, staffLogin]);
  assert.deepEqual(events, [
    "login:owner-auth",
    "logout:owner-auth",
    "login:staff-auth"
  ]);
  assert.equal(controller.getActiveAuth(), staff.auth);
});

test("failed previous-Auth cleanup prevents the new role from becoming active", async () => {
  const owner = makeBundle("owner", "owner@example.com");
  const staff = makeBundle("staff", "staff-0123456789abcdef@staff.vighnaharta.invalid");
  const controller = createRoleAuthController({
    router: { getBundleForLogin: value => String(value).startsWith("staff-") ? staff : owner },
    signInWithEmailAndPassword: async auth => ({ user: { uid: auth.name } }),
    sendPasswordResetEmail: async () => {},
    signOut: async auth => { if (auth === owner.auth) throw new Error("CLEANUP_FAILED"); }
  });
  await controller.login("owner@example.com", "secret");
  await assert.rejects(controller.login("staff-0123456789abcdef", "secret"), /CLEANUP_FAILED/);
  assert.equal(controller.getActiveAuth(), owner.auth);
});

test("adopted restored Auth can be logged out without a login call", async () => {
  const { owner, calls, controller } = fixture();
  assert.equal(controller.adoptActiveAuth(owner.auth), true);
  assert.equal(controller.getActiveAuth(), owner.auth);
  assert.equal(await controller.logout(), true);
  assert.equal(calls.at(-1)[0], "logout");
  assert.equal(calls.at(-1)[1], owner.auth);
  assert.equal(controller.getActiveAuth(), null);
});

test("adopting a different Auth while one is active fails closed", async () => {
  const { owner, staff, controller } = fixture();
  await controller.login("owner@example.com", "secret");
  assert.throws(() => controller.adoptActiveAuth(staff.auth), /ACTIVE_AUTH_CONFLICT/);
  assert.equal(controller.getActiveAuth(), owner.auth);
});

