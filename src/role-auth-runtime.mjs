import { createRoleSessionRouter } from "./role-session-router.mjs";
import { createRoleAuthController } from "./role-auth-controller.mjs";
import { createRoleAuthObserverCoordinator } from "./role-auth-observer-coordinator.mjs";

/**
 * Composes the isolated Owner/Staff Firebase bundles, Auth operations and
 * dual observers. The host owns UI/session activation and must use the
 * bundle supplied to onActivate for every Firestore operation.
 */
export function createRoleAuthRuntime({
  ownerBundle,
  createStaffBundle,
  normalizeLogin,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  onActivate,
  onDeactivate
} = {}) {
  if (typeof onAuthStateChanged !== "function") {
    throw new TypeError("onAuthStateChanged must be a function");
  }
  if (typeof onActivate !== "function") {
    throw new TypeError("onActivate must be a function");
  }
  if (typeof onDeactivate !== "function") {
    throw new TypeError("onDeactivate must be a function");
  }

  const router = createRoleSessionRouter({
    ownerBundle, createStaffBundle, normalizeLogin
  });
  // Both Auth instances must be observed from startup. This intentionally
  // initializes the named Staff app before any Staff login is attempted.
  const staffBundle = router.getBundleForRole("staff");
  const authController = createRoleAuthController({
    router, signInWithEmailAndPassword, sendPasswordResetEmail, signOut
  });
  const observers = createRoleAuthObserverCoordinator({
    subscribe: (auth, callback) => onAuthStateChanged(auth, callback),
    onActivate: context => {
      const bundle = router.getBundleForRole(context.role);
      // A restored Firebase session bypasses controller.login(); adopt its
      // Auth instance so the existing Logout action still signs it out.
      authController.adoptActiveAuth(bundle.auth);
      return onActivate({ ...context, bundle });
    },
    onDeactivate
  });

  let started = false;
  let stopping = false;
  let stopPromise = Promise.resolve();
  let operationTail = Promise.resolve();
  function enqueue(operation) {
    const result = operationTail.then(operation, operation);
    operationTail = result.catch(() => {});
    return result;
  }

  return Object.freeze({
    start() {
      if (started) throw new Error("ROLE_AUTH_RUNTIME_ALREADY_STARTED");
      if (stopping) throw new Error("ROLE_AUTH_RUNTIME_STOPPING");
      // Do not inspect currentUser here: Firebase may still be restoring
      // persisted Auth state. The two initial observer callbacks form the
      // authoritative startup barrier.
      const initialRole = null;
      observers.start({
        ownerAuth: ownerBundle.auth,
        staffAuth: staffBundle.auth,
        initialRole
      });
      started = true;
    },
    login(identifier, password) {
      if (!started) return Promise.reject(new Error("ROLE_AUTH_RUNTIME_NOT_STARTED"));
      return enqueue(async () => {
        const target = router.getBundleForLogin(identifier);
        if (observers.getSnapshot().ambiguousPersistedSessions) {
          // Resolve a legacy dual-persistence state before any new role can
          // activate. Both Auth instances are signed out, then the requested
          // role is explicitly selected and authenticated.
          await signOut(ownerBundle.auth);
          await signOut(staffBundle.auth);
        }
        await observers.selectRole(target.role);
        return authController.login(identifier, password);
      });
    },
    requestPasswordReset(identifier) {
      return authController.requestPasswordReset(identifier);
    },
    logout() {
      if (!started) return Promise.resolve(false);
      return enqueue(() => authController.logout());
    },
    stop() {
      if (!started) return stopPromise;
      started = false;
      stopping = true;
      stopPromise = Promise.resolve(observers.stop()).finally(() => {
        stopping = false;
      });
      return stopPromise;
    },
    getSnapshot() {
      return Object.freeze({
        ...observers.getSnapshot(),
        activeAuth: authController.getActiveAuth()
      });
    }
  });
}
