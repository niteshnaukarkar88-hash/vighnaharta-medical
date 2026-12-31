/**
 * Explicit, local-only Firebase Emulator wiring for Owner and Staff bundles.
 * Callers must gate this behind a localhost-only opt-in; never infer emulator
 * mode from Firebase project IDs or credentials.
 */
export function connectBundleToFirebaseEmulators({
  auth,
  db,
  connectAuthEmulator,
  connectFirestoreEmulator,
  host = "127.0.0.1",
  authPort = 9099,
  firestorePort = 8080
} = {}) {
  if (!auth || !db) throw new TypeError("Both Auth and Firestore handles are required");
  if (typeof connectAuthEmulator !== "function" || typeof connectFirestoreEmulator !== "function") {
    throw new TypeError("Firebase Emulator connector functions are required");
  }
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("FIREBASE_EMULATOR_HOST_MUST_BE_LOCAL");
  }
  for (const [name, port] of [["authPort", authPort], ["firestorePort", firestorePort]]) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new TypeError(name + " must be a valid TCP port");
    }
  }
  connectAuthEmulator(auth, `http://${host}:${authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, firestorePort);
  return Object.freeze({ host, authPort, firestorePort });
}

export function resolveLocalFirebaseEmulatorMode({ search = "", hostname = "" } = {}) {
  const requested = new URLSearchParams(search).get("firebaseEmulator") === "1";
  if (!requested) return null;
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    throw new Error("FIREBASE_EMULATOR_MODE_LOCALHOST_ONLY");
  }
  return Object.freeze({ host: "127.0.0.1", authPort: 9099, firestorePort: 8080 });
}


/**
 * Local browser tests may supply the UID of an Owner account created in the
 * Auth Emulator. This override is ignored unless emulator mode was explicitly
 * enabled on localhost; production always uses the fixed production Owner UID.
 */
export function resolveLocalEmulatorOwnerUid({ emulatorConfig, search = "", productionOwnerUid } = {}) {
  if (!emulatorConfig) return productionOwnerUid;
  const uid = new URLSearchParams(search).get("emulatorOwnerUid") || "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    throw new Error("LOCAL_EMULATOR_OWNER_UID_REQUIRED");
  }
  return uid;
}
