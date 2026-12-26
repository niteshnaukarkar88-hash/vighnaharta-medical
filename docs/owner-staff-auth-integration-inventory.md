# Owner/Staff Auth Integration Inventory

Branch: `role-based-staff-access`
Audited file: `index.htm`
Audited revision: `718e89adb9eb19ed75785e83ec42b34d54d59208`

## Verified current wiring

The production-facing app entry point still uses one shared Firebase runtime:

- `app = initializeApp(config)` creates the default app.
- `auth = getAuth(app)` is the single active Auth instance.
- `db = initializeFirestore(app, { localCache: persistentLocalCache(...) })` is the shared Firestore instance and persistent cache.
- Login calls `signInWithEmailAndPassword(auth, ...)`.
- Password reset calls `sendPasswordResetEmail(auth, ...)`.
- Logout calls `signOut(auth)`.
- One `onAuthStateChanged(auth, ...)` callback handles both Owner and Staff.
- Staff authorization is read through the shared `db` at `authorizedStaff/{uid}`.
- Session activation passes the same `app`, `auth`, and `db` handles for either role.
- Staff provisioning creates a temporary named app with in-memory Auth persistence, creates the account, writes the staff authorization record through the captured Owner session DB, then cleans up the temporary app.

## Verified reusable modules not yet wired into index.htm

The branch contains a role-aware Auth operation router, Staff Firebase bundle factory, and dual Auth observer coordinator with regression tests. The audited `index.htm` does not import or instantiate the observer coordinator. Its login, reset, logout, and observer call sites still point directly to the shared `auth` instance.

## Security consequence

The current runtime still shares Owner and Staff Auth/Firestore/cache identity. The isolated two-app cache tests are useful architectural probes, but they do not establish that the actual app has Owner/Staff cache isolation. Do not describe cache isolation as complete.

## Safe integration sequence

1. Preserve the default Firebase app and its existing Owner persistent cache identity.
2. Inventory every Auth and Firestore operation, including password reset, account provisioning, status listeners, logout, and all session-bound database references.
3. Introduce the named Staff runtime and its separate cache only after confirming App Check initialization and the deployed project's enforcement behavior for that app.
4. Route staff-ID login/reset to Staff Auth and normal Owner login/reset to default Owner Auth; never infer a role solely from UI state.
5. Wire both Auth observers through the coordinator. Select the intended role before sign-in and serialize teardown before activating the next role.
6. Perform Staff authorization lookup only with the Staff DB and rules that permit the authenticated staff member to read their own authorization record.
7. Keep provisioning writes on the captured Owner DB/session. Keep the temporary provisioning Auth app separate from the permanent Staff runtime.
8. Test account switching, sign-out, rejected activation/deactivation, App Check enforcement, persistent cache separation, and offline pending-write ownership in browser integration tests.
9. Only then consider the integration ready for device testing. Do not clear or delete existing persistence as a migration shortcut.

## Current decision

This commit documents the verified integration boundary only. It intentionally makes no runtime changes, does not alter Firestore rules or data, and does not touch the main branch or production.


## Additional App Check and Rules gate (verified)

- The current `index.htm` initializes App Check only on the default Owner app using `ReCaptchaEnterpriseProvider` and auto token refresh.
- The Staff bundle factory deliberately accepts an injected provider factory. The future integration must construct a separate `ReCaptchaEnterpriseProvider` for the named Staff app using the same approved site-key/configuration for this registered web app; it must not reuse the Owner app's App Check instance.
- Factory unit tests prove call ordering and fail-closed behavior with injected adapters. They do not prove that Firebase App Check enforcement accepts requests from the named Staff app. That requires a controlled test against the actual Firebase project/configuration and must be completed before release.
- `firebase.json` currently points the local emulator to `firestore.rules.draft`; that file is explicitly marked draft/not deployed. It allows a staff member to read their own `authorizedStaff/{uid}` document and restricts listing to Owner. Do not assume these draft rules are deployed production rules.
- The standalone account-switch emulator rules are test-only and cannot establish production authorization.

Release gate: do not enable Staff runtime on the live project until the Staff App Check token is accepted under the project's actual enforcement settings and the intended deployed Firestore rules have passed emulator tests. Keep all production rule deployment and data migration out of this test-branch work.
