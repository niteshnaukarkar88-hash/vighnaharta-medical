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
      if (previousAuth && previousAuth !== bundle.auth) {
        // Sign out the previous role before triggering the new Auth observer.
        // This prevents even a brief overlap of authenticated Owner and Staff
        // sessions while the new role is being server-verified.
        await signOut(previousAuth);
        if (activeAuth === previousAuth) activeAuth = null;
      }
      const credential = await signInWithEmailAndPassword(bundle.auth, bundle.email, password);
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

  function adoptActiveAuth(auth) {
    if (!auth) throw new TypeError("An authenticated Firebase Auth instance is required");
    if (activeAuth && activeAuth !== auth) {
      throw new Error("ACTIVE_AUTH_CONFLICT: cannot adopt a different Auth instance");
    }
    activeAuth = auth;
    return true;
  }

  return Object.freeze({
    login,
    requestPasswordReset,
    logout,
    adoptActiveAuth,
    getActiveAuth() { return activeAuth; }
  });
}
