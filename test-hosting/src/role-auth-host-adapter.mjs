/**
 * Host adapter between the dual-Auth runtime and the existing dashboard.
 *
 * It is the only place that turns an authenticated observer event into the
 * app's session token. Staff access is verified against the Staff Firestore
 * bundle using a server read before any dashboard session is activated.
 * UI wiring remains injected so this module does not mutate the page itself.
 */
export function createRoleAuthHostAdapter({
  sessionManager,
  ownerUid,
  doc,
  getDocFromServer,
  onSessionStart,
  onSessionEnd,
  onAccessDenied = () => {},
  authorizationTimeoutMs = 12000
} = {}) {
  if (!sessionManager || typeof sessionManager.activate !== "function" ||
      typeof sessionManager.deactivate !== "function" ||
      typeof sessionManager.isCurrent !== "function") {
    throw new TypeError("A compatible sessionManager is required");
  }
  if (typeof ownerUid !== "string" || !ownerUid) throw new TypeError("ownerUid is required");
  for (const [name, fn] of Object.entries({ doc, getDocFromServer, onSessionStart, onSessionEnd })) {
    if (typeof fn !== "function") throw new TypeError(name + " must be a function");
  }

  if (!Number.isFinite(authorizationTimeoutMs) || authorizationTimeoutMs <= 0) {
    throw new TypeError("authorizationTimeoutMs must be a positive number");
  }

  const sessions = new Map();
  const keyOf = value => [value.role, value.uid, value.generation].join(":");

  async function onActivate({ role, user, token, isCurrent, bundle } = {}) {
    if (!user?.uid || !token || typeof isCurrent !== "function" || !bundle?.app || !bundle?.auth || !bundle?.db) {
      throw new TypeError("A complete authenticated role context is required");
    }
    if ((role === "owner") !== (user.uid === ownerUid) || !["owner", "staff"].includes(role)) {
      throw new Error("AUTH_ROLE_UID_MISMATCH");
    }
    if (!isCurrent()) return false;

    let staffRole = "owner";
    if (role === "staff") {
      const staffRef = doc(bundle.db, "authorizedStaff", user.uid);
      let timeoutId;
      let snapshot;
      try {
        snapshot = await Promise.race([
          getDocFromServer(staffRef),
          new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("STAFF_AUTHORIZATION_TIMEOUT")), authorizationTimeoutMs);
          })
        ]);
      } finally {
        clearTimeout(timeoutId);
      }
      if (!isCurrent()) return false;
      if (!snapshot?.exists?.()) {
        onAccessDenied({ role, uid: user.uid, reason: "not-authorized" });
        throw new Error("STAFF_NOT_AUTHORIZED");
      }
      const data = snapshot.data?.() ?? {};
      if (data.status != null && data.status !== "active") {
        onAccessDenied({ role, uid: user.uid, reason: "inactive" });
        throw new Error("STAFF_ACCOUNT_INACTIVE");
      }
      staffRole = data.role === "ledgerStaff" ? "ledgerStaff" : "attendanceOnly";
    }

    if (!isCurrent()) return false;
    const session = sessionManager.activate({
      uid: user.uid,
      role: staffRole,
      app: bundle.app,
      auth: bundle.auth,
      db: bundle.db
    });
    const key = keyOf(token);
    sessions.set(key, session);
    try {
      await onSessionStart({ user, role, staffRole, bundle, token: session, observerToken: token });
      if (!isCurrent() || !sessionManager.isCurrent(session)) {
        sessionManager.deactivate(session);
        sessions.delete(key);
        return false;
      }
      return true;
    } catch (error) {
      sessionManager.deactivate(session);
      sessions.delete(key);
      throw error;
    }
  }

  async function onDeactivate(previous, reason) {
    const key = keyOf(previous);
    const session = sessions.get(key) ?? null;
    sessions.delete(key);
    if (session && sessionManager.isCurrent(session)) sessionManager.deactivate(session);
    await onSessionEnd({ previous, reason, token: session });
  }

  return Object.freeze({ onActivate, onDeactivate });
}
