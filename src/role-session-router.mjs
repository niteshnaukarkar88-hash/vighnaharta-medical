/**
 * Role-aware Firebase bundle router.
 *
 * This module is deliberately Firebase-SDK agnostic: the caller supplies the
 * existing Owner bundle and a factory for a separately named Staff bundle.
 * It never signs users in/out, clears persistence, terminates Firestore, or
 * changes pending writes. Integrate only after the real app bootstrap is tested.
 */
const STAFF_EMAIL = /^staff-[a-f0-9]{16}@staff\.vighnaharta\.invalid$/i;

export function resolveLoginRole(value, normalizeLogin) {
  const email = typeof normalizeLogin === "function"
    ? normalizeLogin(value)
    : String(value ?? "").trim();
  if (typeof email !== "string" || !email) {
    throw new TypeError("A non-empty normalized login identifier is required");
  }
  return STAFF_EMAIL.test(email)
    ? Object.freeze({ role: "staff", email: email.toLowerCase() })
    : Object.freeze({ role: "owner", email });
}

function assertBundle(bundle, label) {
  if (!bundle || !bundle.app || !bundle.auth || !bundle.db) {
    throw new TypeError(label + " bundle must contain app, auth and db");
  }
  return bundle;
}

export function createRoleSessionRouter({ ownerBundle, createStaffBundle, normalizeLogin } = {}) {
  const owner = assertBundle(ownerBundle, "Owner");
  if (typeof createStaffBundle !== "function") {
    throw new TypeError("createStaffBundle must be a function");
  }
  let staff = null;

  function getBundleForLogin(value) {
    const identity = resolveLoginRole(value, normalizeLogin);
    if (identity.role === "owner") {
      return Object.freeze({ ...identity, ...owner });
    }
    if (!staff) {
      staff = assertBundle(createStaffBundle(), "Staff");
      if (staff.app === owner.app || staff.auth === owner.auth || staff.db === owner.db) {
        staff = null;
        throw new Error("ROLE_BUNDLE_NOT_ISOLATED: Staff app, auth and db must be distinct from Owner");
      }
    }
    return Object.freeze({ ...identity, ...staff });
  }

  function getBundleForRole(role) {
    if (role === "owner") return Object.freeze({ ...owner });
    if (role === "staff") return getBundleForLogin("staff-0123456789abcdef");
    throw new TypeError("Expected role must be owner or staff");
  }

  return Object.freeze({
    getBundleForLogin,
    getBundleForRole,
    hasStaffBundle() { return !!staff; }
  });
}


/**
 * Resolve the bundle for an Auth observer callback after the observer has
 * selected the expected role. Owner identity is UID-based, never inferred
 * from the login form or display state. Staff authorization still requires
 * a server-verified authorizedStaff/{uid} lookup by the caller.
 */
export function resolveAuthenticatedBundle({
  router,
  role,
  user,
  ownerUid
} = {}) {
  if (!router || typeof router.getBundleForRole !== "function") {
    throw new TypeError("A role session router is required");
  }
  if (!user || typeof user.uid !== "string" || !user.uid) {
    throw new TypeError("An authenticated Firebase user is required");
  }
  if (typeof ownerUid !== "string" || !ownerUid) {
    throw new TypeError("The configured Owner UID is required");
  }
  if (role !== "owner" && role !== "staff") {
    throw new TypeError("Expected role must be owner or staff");
  }
  const isOwnerUid = user.uid === ownerUid;
  if ((role === "owner") !== isOwnerUid) {
    throw new Error("AUTH_ROLE_UID_MISMATCH: Auth callback does not match selected role");
  }
  return Object.freeze({
    role,
    uid: user.uid,
    bundle: router.getBundleForRole(role)
  });
}
