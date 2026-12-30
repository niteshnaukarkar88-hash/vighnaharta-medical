/**
 * Coordinates Owner and Staff Firebase Auth observers.
 *
 * Initial null callbacks from an inactive Auth instance are ignored. A real
 * user event supersedes earlier async activation work. The coordinator only
 * manages observer generations; the host remains responsible for session
 * tokens, listeners, UI cleanup and Firebase operations.
 */
export function createRoleAuthObserverCoordinator({
  subscribe,
  onActivate,
  onDeactivate = () => {}
} = {}) {
  if (typeof subscribe !== "function") throw new TypeError("subscribe must be a function");
  if (typeof onActivate !== "function") throw new TypeError("onActivate must be a function");
  if (typeof onDeactivate !== "function") throw new TypeError("onDeactivate must be a function");

  let generation = 0;
  let activeRole = null;
  let activeUid = null;
  let expectedRole = null;
  let roleTransition = Promise.resolve();
  let transitionFailed = false;
  let activationFailed = false;
  let activationError = null;
  let ambiguousPersistedSessions = false;
  let initialAuthStates = new Map();
  let stopped = true;
  let unsubscribers = [];

  const isCurrent = (token) =>
    !stopped &&
    token?.generation === generation &&
    token.role === activeRole &&
    token.uid === activeUid;

  function queueDeactivation(previous, reason) {
    if (!previous) return roleTransition;
    roleTransition = roleTransition.then(() => onDeactivate(previous, reason)).catch(error => {
      // Cleanup failure is fail-closed: keep the rejected chain so no later
      // role can activate until the coordinator is rebuilt deliberately.
      transitionFailed = true;
      throw error;
    });
    return roleTransition;
  }

  async function handle(role, user) {
    if (stopped || role !== expectedRole || transitionFailed || activationFailed) return;
    if (!user) {
      // Ignore the initial/null event from the other, inactive Auth instance.
      if (activeRole !== role) return;
      const previous = { role: activeRole, uid: activeUid, generation };
      generation += 1;
      activeRole = null;
      activeUid = null;
      try { await queueDeactivation(previous, "signed-out"); } catch { /* fail closed */ }
      return;
    }

    const token = Object.freeze({ role, uid: user.uid, generation: ++generation });
    const previous = activeRole
      ? { role: activeRole, uid: activeUid, generation: token.generation - 1 }
      : null;
    activeRole = role;
    activeUid = user.uid;

    try {
      if (previous) await queueDeactivation(previous, "account-switch");
      await roleTransition;
    } catch {
      return; // Never activate a new role after failed session cleanup.
    }
    if (!isCurrent(token)) return;
    try {
      await onActivate({ role, user, token, isCurrent: () => isCurrent(token) });
    } catch (error) {
      activationError = String(error?.code || error?.message || error || "UNKNOWN_ACTIVATION_ERROR").slice(0, 240);
      // Activation may have partially attached listeners or exposed UI. Fail
      // closed and run host cleanup before allowing no further activation.
      activationFailed = true;
      if (isCurrent(token)) {
        activeRole = null;
        activeUid = null;
        generation += 1;
      }
      try { await queueDeactivation({ role, uid: user.uid, generation: token.generation }, "activation-failed"); }
      catch { /* transitionFailed is set by queueDeactivation */ }
    }
  }

  return Object.freeze({
    selectRole(role) {
      if (stopped) throw new Error("AUTH_OBSERVERS_NOT_STARTED");
      if (role !== "owner" && role !== "staff") throw new TypeError("Expected role must be owner or staff");
      const previous = activeRole
        ? { role: activeRole, uid: activeUid, generation }
        : null;
      generation += 1;
      expectedRole = role;
      ambiguousPersistedSessions = false;
      activeRole = null;
      activeUid = null;
      if (previous) return queueDeactivation(previous, "role-selected");
      return roleTransition;
    },
    start({ ownerAuth, staffAuth, initialRole = null } = {}) {
      if (!stopped) throw new Error("AUTH_OBSERVERS_ALREADY_STARTED");
      if (!ownerAuth || !staffAuth || ownerAuth === staffAuth) {
        throw new TypeError("Distinct Owner and Staff Auth instances are required");
      }
      if (initialRole !== null && initialRole !== "owner" && initialRole !== "staff") {
        throw new TypeError("Initial role must be owner, staff or null");
      }
      stopped = false;
      expectedRole = initialRole;
      ambiguousPersistedSessions = false;
      initialAuthStates = new Map();
      const receive = role => user => {
        if (stopped) return;
        if (!initialAuthStates.has(role)) {
          initialAuthStates.set(role, user ?? null);
          if (expectedRole !== null) {
            if (role === expectedRole) void handle(role, user).catch(() => { transitionFailed = true; });
            return;
          }
          if (initialAuthStates.size < 2) return;
          const ownerUser = initialAuthStates.get("owner");
          const staffUser = initialAuthStates.get("staff");
          if (ownerUser && staffUser) {
            ambiguousPersistedSessions = true;
            return;
          }
          if (ownerUser || staffUser) {
            expectedRole = ownerUser ? "owner" : "staff";
            void handle(expectedRole, ownerUser || staffUser).catch(() => { transitionFailed = true; });
          }
          return;
        }
        void handle(role, user).catch(() => { transitionFailed = true; });
      };
      try {
        unsubscribers = [
          subscribe(ownerAuth, receive("owner")),
          subscribe(staffAuth, receive("staff"))
        ];
      } catch (error) {
        stopped = true;
        unsubscribers.forEach(unsub => { if (typeof unsub === "function") unsub(); });
        unsubscribers = [];
        throw error;
      }
    },
    stop() {
      if (stopped) return roleTransition;
      stopped = true;
      generation += 1;
      const previous = activeRole
        ? { role: activeRole, uid: activeUid, generation: generation - 1 }
        : null;
      activeRole = null;
      activeUid = null;
      expectedRole = null;
      initialAuthStates = new Map();
      ambiguousPersistedSessions = false;
      unsubscribers.forEach(unsub => { if (typeof unsub === "function") unsub(); });
      unsubscribers = [];
      if (previous) return queueDeactivation(previous, "observer-stop");
      return roleTransition;
    },
    getSnapshot() {
      return Object.freeze({ generation, activeRole, activeUid, expectedRole, stopped, transitionFailed, activationFailed, activationError, ambiguousPersistedSessions, initialAuthStatesReceived: initialAuthStates.size });
    }
  });
}
