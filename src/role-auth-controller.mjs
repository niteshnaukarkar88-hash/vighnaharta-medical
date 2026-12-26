/**
 * SDK-agnostic role-aware Firebase Auth operation controller.
 *
 * Login/logout operations are serialized so concurrent role logins cannot
 * leave both Auth instances active. No persistence/cache or pending-write
 * operations are performed here; observer coordination remains host-owned.
 */
export function createRoleAuthController({
  router,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
} = {}) {
  if (!router || typeof router.getBundleForLogin !== "function") {
    throw new TypeError("A role session router is required");
  }
  for (const [name, fn] of Object.entries({
    signInWithEmailAndPassword, sendPasswordResetEmail, signOut
  })) {
    if (typeof fn !== "function") throw new TypeError(name + " must be a function");
  }

  let activeAuth = null;
  let operationTail = Promise.resolve();

  function enqueue(operation) {
    const result = operationTail.then(operation, operation);
    operationTail = result.catch(() => {});
    return result;
  }

  function login(identifier, password) {
    if (typeof password !== "string" || !password) {
      return Promise.reject(new TypeError("A non-empty password is required"));
    }
    return enqueue(async () => {
      const bundle = router.getBundleForLogin(identifier);
      const previousAuth = activeAuth;
      const credential = await signInWithEmailAndPassword(bundle.auth, bundle.email, password);
      if (previousAuth && previousAuth !== bundle.auth) {
        try {
          await signOut(previousAuth);
        } catch (error) {
          // Do not report the new role active if old-session cleanup failed.
          try { await signOut(bundle.auth); } catch { /* fail closed */ }
          throw error;
        }
      }
      activeAuth = bundle.auth;
      return Object.freeze({ role: bundle.role, email: bundle.email, credential });
    });
  }

  async function requestPasswordReset(identifier) {
    const bundle = router.getBundleForLogin(identifier);
    await sendPasswordResetEmail(bundle.auth, bundle.email);
    return Object.freeze({ role: bundle.role, email: bundle.email });
  }

  function logout() {
    return enqueue(async () => {
      if (!activeAuth) return false;
      const auth = activeAuth;
      await signOut(auth);
      if (activeAuth === auth) activeAuth = null;
      return true;
    });
  }

  return Object.freeze({
    login,
    requestPasswordReset,
    logout,
    getActiveAuth() { return activeAuth; }
  });
}
