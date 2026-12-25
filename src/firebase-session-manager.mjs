/**
 * Firebase-independent session lifecycle guard.
 * This module deliberately does not sign out, delete Firebase apps, clear caches,
 * or alter pending Firestore writes. The caller owns those Firebase operations.
 */
export function createSessionManager() {
  let generation = 0;
  let current = null;
  const cleanups = new Map();

  function runCleanups(token) {
    const key = token?.generation;
    if (!Number.isInteger(key)) return;
    const entries = cleanups.get(key);
    if (!entries) return;
    cleanups.delete(key);
    for (const unsubscribe of entries) {
      try { unsubscribe(); } catch { /* cleanup must continue */ }
    }
  }

  function isCurrent(token) {
    return !!current && !!token &&
      token.uid === current.uid &&
      token.generation === current.generation;
  }

  return Object.freeze({
    activate({ uid, role, app, auth, db } = {}) {
      if (![uid, role, app, auth, db].every(Boolean)) {
        throw new TypeError("uid, role, app, auth and db are required");
      }
      if (current) runCleanups(current);
      generation += 1;
      current = Object.freeze({ uid: String(uid), role: String(role), app, auth, db, generation });
      return current;
    },

    current() { return current; },

    isCurrent,

    registerUnsubscribe(unsubscribe, token = current) {
      if (typeof unsubscribe !== "function") {
        throw new TypeError("unsubscribe must be a function");
      }
      if (!isCurrent(token)) {
        unsubscribe();
        return false;
      }
      const list = cleanups.get(token.generation) || [];
      list.push(unsubscribe);
      cleanups.set(token.generation, list);
      return true;
    },

    clearListeners(token = current) {
      if (!token) return false;
      runCleanups(token);
      return true;
    },

    deactivate(token = current) {
      if (!isCurrent(token)) return false;
      runCleanups(current);
      current = null;
      generation += 1;
      return true;
    }
  });
}
