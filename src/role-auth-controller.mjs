/**
 * SDK-agnostic role-aware Firebase Auth operation controller.
 *
 * This is a testable integration seam only. It does not observe Auth state,
 * initialize Firebase, clear persistence, terminate Firestore, or alter
 * pending writes. The caller must still wire both Auth observers safely.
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

  async function login(identifier, password) {
    if (typeof password !== "string" || !password) {
      throw new TypeError("A non-empty password is required");
    }
    const bundle = router.getBundleForLogin(identifier);
    const credential = await signInWithEmailAndPassword(bundle.auth, bundle.email, password);
    activeAuth = bundle.auth;
    return Object.freeze({ role: bundle.role, email: bundle.email, credential });
  }

  async function requestPasswordReset(identifier) {
    const bundle = router.getBundleForLogin(identifier);
    await sendPasswordResetEmail(bundle.auth, bundle.email);
    return Object.freeze({ role: bundle.role, email: bundle.email });
  }

  async function logout() {
    if (!activeAuth) return false;
    const auth = activeAuth;
    await signOut(auth);
    if (activeAuth === auth) activeAuth = null;
    return true;
  }

  return Object.freeze({
    login,
    requestPasswordReset,
    logout,
    getActiveAuth() { return activeAuth; }
  });
}
