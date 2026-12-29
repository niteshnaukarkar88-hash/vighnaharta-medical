/**
 * Creates a separately named Staff Firebase bundle without touching Owner.
 *
 * All Firebase SDK functions are injected so this factory can be unit-tested
 * without a live project. The caller must pass the existing default Owner
 * bundle and must not call this factory until Staff App Check configuration
 * is ready. No sign-in/out, cache clearing, app deletion or pending-write
 * management is performed here. A partially initialized Staff app is deleted on failure.
 */
export function createStaffFirebaseBundleFactory({
  config,
  ownerBundle,
  initializeApp,
  initializeAppCheck,
  createAppCheckProvider,
  getAuth,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  deleteApp,
  emulatorConfig = null,
  connectAuthEmulator,
  connectFirestoreEmulator,
  appName = "vighnaharta-staff-runtime"
} = {}) {
  if (!config || typeof config !== "object") throw new TypeError("Firebase config is required");
  if (!ownerBundle?.app || !ownerBundle?.auth || !ownerBundle?.db) {
    throw new TypeError("Existing Owner app, auth and db bundle is required");
  }
  const required = {
    initializeApp, getAuth, initializeFirestore,
    persistentLocalCache, persistentMultipleTabManager, deleteApp
  };
  if (emulatorConfig) {
    required.connectAuthEmulator = connectAuthEmulator;
    required.connectFirestoreEmulator = connectFirestoreEmulator;
    if (emulatorConfig.host !== "127.0.0.1" && emulatorConfig.host !== "localhost") {
      throw new Error("FIREBASE_EMULATOR_HOST_MUST_BE_LOCAL");
    }
  } else {
    required.initializeAppCheck = initializeAppCheck;
    required.createAppCheckProvider = createAppCheckProvider;
  }
  for (const [name, fn] of Object.entries(required)) {
    if (typeof fn !== "function") throw new TypeError(name + " must be a function");
  }
  if (typeof appName !== "string" || !appName.trim() || appName === "[DEFAULT]") {
    throw new TypeError("A distinct named Staff Firebase app name is required");
  }

  let bundle = null;
  return function createStaffBundle() {
    if (bundle) return bundle;
    let app = null;
    try {
      app = initializeApp(config, appName);
      if (!app || app === ownerBundle.app) {
        throw new Error("STAFF_APP_NOT_ISOLATED: named Staff app must differ from Owner app");
      }
      let appCheck = null;
      if (!emulatorConfig) {
        const provider = createAppCheckProvider();
        if (!provider) throw new Error("STAFF_APP_CHECK_PROVIDER_MISSING");
        appCheck = initializeAppCheck(app, {
          provider,
          isTokenAutoRefreshEnabled: true
        });
        if (!appCheck) throw new Error("STAFF_APP_CHECK_INITIALIZATION_FAILED");
      }
      const auth = getAuth(app);
      const db = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        })
      });
      if (emulatorConfig) {
        connectAuthEmulator(auth, `http://${emulatorConfig.host}:${emulatorConfig.authPort}`, { disableWarnings: true });
        connectFirestoreEmulator(db, emulatorConfig.host, emulatorConfig.firestorePort);
      }
      if (!auth || !db || auth === ownerBundle.auth || db === ownerBundle.db) {
        throw new Error("STAFF_FIREBASE_HANDLES_NOT_ISOLATED");
      }
      bundle = Object.freeze({ app, auth, db, appCheck });
      return bundle;
    } catch (error) {
      if (app && app !== ownerBundle.app) {
        try { deleteApp(app); } catch { /* Preserve the initialization error. */ }
      }
      throw error;
    }
  };
}
