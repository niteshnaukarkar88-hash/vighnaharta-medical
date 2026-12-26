# Dual Auth Runtime: Safe Host Integration Contract

Branch: `role-based-staff-access`

## Current verified state

- The composed runtime, host adapter, observer coordinator, role router, and Staff bundle factory exist as isolated modules.
- The CI workflow run that includes the host-adapter tests and cache probes completed successfully (run 51933334531).
- The existing `index.htm` still initializes one default Firebase app/Auth/Firestore instance, and its login, reset, logout, and observer still use that single Auth instance.
- Existing staff provisioning writes `authorizedStaff/{uid}` with `name`, `username`, and `role`; it does not currently write a `status` field. The adapter therefore preserves compatibility by treating missing status as active, while rejecting an explicit non-active status.
- The Staff role values currently used by the app are `ledgerStaff` and `attendanceOnly`.

## Non-negotiable integration boundaries

1. Keep the existing default Firebase app as the Owner app. Do not rename it, delete it, clear its persistence, or migrate its cache as part of this change.
2. Create the named Staff app with its own Auth, Firestore persistent cache, and independently initialized App Check provider. Do not reuse Owner Auth, Firestore, or App Check instances.
3. Do not change Firestore rules or deploy rules as part of the client integration. Verify the deployed rules separately before any production rollout.
4. Every session-bound read, write, listener, transaction, and snapshot callback must use the captured session token's `db`; no fallback to the module-level Owner `db` is permitted for Staff.
5. Staff authorization must be fetched from the Staff bundle's Firestore with `getDocFromServer` before creating the dashboard session. Missing records and explicit non-active status fail closed.
6. Preserve BillScan, OCR, ledger linking, all existing records, and backup formats. No destructive cache or database operation is permitted.

## Required host callbacks

The adapter's `onSessionStart` must be the only bridge that activates the existing dashboard UI. It must set the current user, Owner/Staff flags, and `sessionToken` from the supplied captured bundle/token; then initialize only the listeners allowed for that role. It must re-check the observer token and session token after every awaited initialization step.

The adapter's `onSessionEnd` must synchronously stop role-bound listeners and clear sensitive dashboard state before another role can activate. It must not clear Firestore persistence or pending writes. It must be safe to call when no session token was created.

The `onAccessDenied` callback should display a localized access error without exposing private Owner data.

## Ordered integration sequence

1. Extract the current auth-observer UI reset and dashboard-start logic from `index.htm` into named host callbacks without changing behavior.
2. Add the Staff bundle factory using the same Firebase project configuration and a separately constructed `ReCaptchaEnterpriseProvider` for the Staff app. Fail startup if App Check initialization fails.
3. Construct the runtime with the existing default Owner bundle, the Staff bundle factory, the existing login normalization function, Firebase Auth methods, and host adapter callbacks.
4. Start both Auth observers before accepting login. Route login and password reset through the role runtime; route logout through the runtime so the active Auth is signed out.
5. Keep Owner and Staff dashboard activation mutually exclusive. Do not permit an inactive Auth observer's initial null callback to reset the active dashboard.
6. Audit all session-scoped helpers and listeners for captured `token.db`, including BillScan, attendance, ledger, stockist, payroll, reports, backup inspection, and staff provisioning.
7. Run all unit, Firestore emulator, browser, pending-write, cache-switch, and offline-write tests.
8. Test on a separate Firebase test project or controlled test accounts with App Check enforcement enabled. Verify Owner-to-Staff and Staff-to-Owner switches, logout, password reset, suspended Staff, offline pending writes, and browser restart.
9. Only after the above pass, request explicit approval before any production deployment or main-branch merge.

## Stop conditions

Stop and do not activate the new runtime if Staff App Check cannot initialize, the Staff bundle is not distinct, the server authorization read fails, previous-session cleanup fails, any observer generation is stale, or any session-bound operation cannot prove it uses the captured role-specific Firestore instance.

## Test evidence limitations

The current CI tests use mocked Firebase SDKs and/or isolated emulator/browser harnesses. They verify module behavior and separate-cache harnesses; they do not prove that the live Firebase project's App Check enforcement, deployed Firestore rules, or real-device Owner/Staff cache isolation are correct.


## Concrete `index.htm` host audit (26 Dec 2026)

Audited the current test-branch file at blob `718e89adb9eb19ed75785e83ec42b34d54d59208`. The following are confirmed blockers to wiring the new runtime directly into the page:

- Firebase initialization is still a single default `app`, `auth=getAuth(app)`, and `db=initializeFirestore(app,...persistentLocalCache...)`. App Check is initialized only for that default app.
- Login calls `signInWithEmailAndPassword(auth,...)`; password reset calls `sendPasswordResetEmail(auth,...)`; the logout button calls `signOut(auth)`; and there is exactly one `onAuthStateChanged(auth,...)` observer.
- The observer's non-Owner authorization read still uses `getDocFromServer(doc(db,'authorizedStaff',uid))`, and the Staff status listener uses `doc(db,'authorizedStaff',uid)`. These must instead use the Staff bundle DB after role routing.
- The observer currently activates the session with the module-level `{app,auth,db}`. This would incorrectly bind Staff to the Owner bundle unless replaced with the verified bundle supplied by the host adapter.
- The existing role-specific data listeners and most transactions already use captured `token.db` (including ledger, attendance, requests, BillScan, and stockist operations). Preserve those guards; do not globally replace every `db` reference.
- The required UI reset is substantial: it clears listeners, report/finance/attendance state, navigation visibility, local dashboard arrays, and login/dashboard panels. This reset must become the serialized `onSessionEnd` callback before any new role is activated.

### Safe next edit boundary

Do not replace the existing observer in one large patch. First extract its synchronous UI-reset block into a named, idempotent host cleanup function and add focused tests for cleanup ordering and sensitive UI clearing. Then extract role activation into a callback that accepts the already server-verified `{role,user,token,bundle}`; only after those two pieces are independently tested should login/reset/logout and dual observers be switched to the runtime. Keep the current single-Auth path intact until the staged integration tests pass.
