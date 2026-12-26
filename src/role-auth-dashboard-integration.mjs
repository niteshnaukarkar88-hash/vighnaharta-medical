import { createDashboardHostLifecycle } from "./dashboard-host-lifecycle.mjs";
import { createRoleAuthHostAdapter } from "./role-auth-host-adapter.mjs";
import { createRoleAuthRuntime } from "./role-auth-runtime.mjs";

/**
 * Tested composition boundary for wiring the dual-Auth runtime into the
 * existing dashboard. The page supplies its existing Owner bundle and UI
 * callbacks; this module never initializes Firebase or mutates app state.
 */
export function createRoleAuthDashboardIntegration({
  ownerBundle,
  createStaffBundle,
  normalizeLogin,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  sessionManager,
  ownerUid,
  doc,
  getDocFromServer,
  clearSessionUi,
  startSessionUi,
  onAccessDenied
} = {}) {
  const lifecycle = createDashboardHostLifecycle({
    clearSessionUi,
    startSessionUi
  });

  const host = createRoleAuthHostAdapter({
    sessionManager,
    ownerUid,
    doc,
    getDocFromServer,
    onSessionStart: context => lifecycle.onSessionStart(context),
    onSessionEnd: context => lifecycle.onSessionEnd(context),
    onAccessDenied
  });

  const runtime = createRoleAuthRuntime({
    ownerBundle,
    createStaffBundle,
    normalizeLogin,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    signOut,
    onAuthStateChanged,
    onActivate: context => host.onActivate(context),
    onDeactivate: (previous, reason) => host.onDeactivate(previous, reason)
  });

  return Object.freeze({
    start: () => runtime.start(),
    login: (identifier, password) => runtime.login(identifier, password),
    requestPasswordReset: identifier => runtime.requestPasswordReset(identifier),
    logout: () => runtime.logout(),
    stop: () => runtime.stop(),
    getSnapshot: () => Object.freeze({
      auth: runtime.getSnapshot(),
      dashboard: lifecycle.getSnapshot()
    })
  });
}
