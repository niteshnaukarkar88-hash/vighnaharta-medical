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

## Follow-up integration boundary audit (2026-12-26)

The exact current entry-point locations were rechecked on this branch. The runtime is still single-bundle; no integration has been applied.

| Concern | Current location | Required change before dual-runtime release |
|---|---:|---|
| Firebase imports | index.htm:3406-3407 | Import the tested role router, observer coordinator and Staff bundle factory; retain Owner default-app identity. |
| Owner default app + App Check | index.htm:3422-3430 | Keep this app/cache untouched. Create a separate named Staff app and a distinct App Check provider instance before Staff Auth/Firestore. |
| Shared Auth and Firestore | index.htm:3429-3430 | Replace the single auth/db assumptions with explicit Owner and Staff bundles plus an active-session bundle. |
| Login | index.htm:3434 | Select role from the normalized identifier, select coordinator role before sign-in, and sign in only through that role's Auth. |
| Password reset | index.htm:3435 | Route reset through the same identifier-to-bundle mapping as login. |
| Logout | index.htm:3436 | Sign out only the currently active Auth instance and await session teardown before allowing another role. |
| Staff authorization check | index.htm:6605 | Read authorizedStaff/{uid} through the Staff DB; preserve the Owner provisioning write on the captured Owner DB. |
| Single Auth observer | index.htm:6604-6613 | Replace with both observers coordinated by createRoleAuthObserverCoordinator; handle initial null events and serialized teardown. |
| Session activation | index.htm:6605 | Activate session with the matching bundle's app/auth/db; do not let a stale callback initialize UI or listeners. |
| Staff provisioning | index.htm:4511-4525 | Keep the temporary in-memory provisioning Auth separate; authorization grant must continue through captured Owner token DB. |

### Critical integration blockers confirmed

1. The current Auth observer does a full UI/session reset and then performs Staff authorization lookup with global db. Simply adding a second observer would cause competing callbacks and could reset or activate the wrong role.
2. The current session activation passes the one shared runtime's app/auth/db. Every active-session Firestore operation must resolve through the captured session DB or a validated session accessor; replacing only the login call is insufficient.
3. Password reset and logout are direct global-Auth operations and must be routed alongside login. Staff identifier normalization currently occurs in attendanceLoginEmail() at index.htm:4471; keep this normalization identical for both login and reset.
4. Owner identity is determined by the fixed Owner UID, while Owner session-manager role is intentionally none. The observer's owner role and session-manager's none role must be mapped deliberately, not conflated.
5. The Staff status listener must subscribe through Staff DB. The staff provisioning setDoc(doc(token.db,'authorizedStaff',...)) at index.htm:4523 must remain Owner-session-bound.
6. App Check enforcement and deployed Firestore rules are still external release gates. The local draft rules are not proof of production rules. Do not test by deploying rules or changing production data.

### Safe next implementation slice

Before changing the live entry point, add a small adapter layer that exposes explicit ownerBundle, staffBundle, getBundleForLogin(identifier), and getActiveSessionBundle(); unit-test identifier routing (including staff-<16 hex>), owner UID/role mapping, and stale-session rejection. Then integrate one vertical slice at a time, starting with login/reset/logout and observer lifecycle, followed by the Staff authorization/status listener. Keep all work on this test branch and preserve existing Owner cache identity.
