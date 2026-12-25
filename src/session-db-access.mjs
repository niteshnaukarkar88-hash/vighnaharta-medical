/**
 * Session-scoped Firestore access guard.
 *
 * Callers must pass the immutable session token captured when an operation
 * starts. A stale token must never silently fall back to the current user's DB.
 */
export function getSessionDatabase(manager, token) {
  if (!manager || typeof manager.isCurrent !== "function") {
    throw new TypeError("A valid session manager is required");
  }
  if (!token || !manager.isCurrent(token)) {
    throw new Error("STALE_SESSION: database access rejected");
  }
  if (!token.db) {
    throw new Error("SESSION_DATABASE_MISSING: database access rejected");
  }
  return token.db;
}

export function runForSession(manager, token, operation) {
  if (typeof operation !== "function") {
    throw new TypeError("operation must be a function");
  }
  const db = getSessionDatabase(manager, token);
  const result = operation(db, token);
  if (result && typeof result.then === "function") {
    return result.then(value => {
      if (!manager.isCurrent(token)) {
        throw new Error("STALE_SESSION: asynchronous result discarded");
      }
      return value;
    });
  }
  if (!manager.isCurrent(token)) {
    throw new Error("STALE_SESSION: result discarded");
  }
  return result;
}
