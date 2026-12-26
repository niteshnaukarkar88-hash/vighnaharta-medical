# Owner / Staff Cache Isolation — Architecture Audit

Date: 2026-12-26
Target branch: `role-based-staff-access`
Scope: read-only audit of the app wiring in `index.htm`; no Firebase data, backup, or production configuration changed.

## Verified current application wiring

- The application initializes one default Firebase app with `initializeApp(config)`.
- It creates one Auth instance with `getAuth(app)`.
- It creates one Firestore instance with `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`.
- Both Owner and Staff are authenticated through that same Auth instance.
- The Staff authorization lookup (`authorizedStaff/{uid}`) and the Staff status listener are created from the same global Firestore instance.
- The session token is activated with the same `app`, `auth`, and `db` for either role.
- The source audit found 20 explicit `token.db` document/collection access call sites, while the auth callback has two direct global-`db` document references. Those token-scoped calls prevent stale-session writes but still point to the same underlying Firestore cache.
- A separate embedded demo later in the HTML uses a localStorage object named `db`; it is not the Firebase database and is not evidence of role isolation.

## What the passing CI does and does not prove

Workflow Run `51846893076` completed successfully. All listed steps passed, including the isolated Owner/Staff app-cache and persistent offline-cache harnesses.

The isolated harnesses instantiate separate Firebase app/cache contexts. They prove that the proposed separation can work in the test harness. They do **not** prove that the production application wiring in `index.htm` has been migrated.

The existing browser cache visibility probe is a measurement-only test: it accepts either boolean outcome for Owner-document visibility. It is not a security assertion that visibility is false.

## Security conclusion

**Owner/Staff persistent-cache isolation is not yet implemented in the actual application.** Session-generation checks and listener cleanup are useful protections against stale asynchronous work, but they do not partition Firestore's persistent cache between roles. Treat cached Owner data visibility after account switching as an unresolved security risk until the real app uses distinct Firebase app/Firestore instances and the integrated browser test proves separation.

## Safe migration sequence

1. Keep the current implementation intact while mapping every Firebase Auth and Firestore call site, including login, password reset, staff provisioning, listeners, backup/restore, BillScan, attendance, payroll, ledger, and offline writes.
2. Introduce an explicit role-session factory that returns a matched `{ app, auth, db }` bundle. Never pass a Staff session the Owner Firestore instance.
3. Preserve the existing Owner persistent-cache identity so existing Owner offline data is not casually discarded. Give Staff a distinct cache identity; choose persistent or memory cache only after validating offline requirements.
4. Resolve the Staff account bootstrap flow: staff credentials are established first, then authorization is checked through the Staff-scoped Firestore instance. Ensure no Owner database handle is used for Staff reads.
5. Keep staff provisioning on its isolated secondary Auth app, and ensure the Owner write uses only the captured Owner session bundle.
6. Define account-switch and sign-out handling without clearing IndexedDB or deleting apps while pending writes may exist. Pending writes must remain bound to the originating role/account and must never be flushed by the other role.
7. Integrate the existing browser harness against the actual application bootstrap (not only a standalone harness). Assert Staff cannot read Owner cached private documents or pending Owner writes, and that Owner cache remains available after returning to Owner.
8. Run Firestore Rules, BillScan, attendance, payroll, ledger, backup compatibility, and offline recovery regressions before considering merge. Do not merge to `main` or touch production data without explicit approval.

## Change boundary

This audit is documentation only. No application code, Firestore rules, user records, backups, or `main` branch were changed. BillScan remains in scope and must be preserved.


## Additional migration blockers verified in the source

- Staff usernames are transformed by `attendanceLoginEmail()`: the `staff-<16 hex chars>` form becomes a `@staff.vighnaharta.invalid` email. This gives the login screen a deterministic way to route Staff credentials to a Staff Auth instance before signing in; normal email addresses can continue through Owner Auth. The routing must use the same normalization function for both sign-in and password reset.
- The current default Firebase app is created with `initializeApp(config)` (the `[DEFAULT]` app). To preserve the existing Owner Firestore persistence namespace, the migration should retain this default app for Owner rather than casually renaming/recreating it.
- App Check is initialized only for the current default app. A named Staff app must receive its own App Check initialization before Staff Firestore requests are relied upon; test this against the deployed App Check enforcement configuration.
- Staff provisioning already creates a secondary named app and uses in-memory Auth persistence. That flow is for creating Staff credentials, not for the Staff user's normal app session. Do not reuse its temporary Auth instance as the permanent Staff session.
- The logout button currently signs out only the single global Auth instance. After separation, logout and auth-state observers must cover the active role session without accidentally signing out the other role or allowing two dashboard sessions to overlap.

## Recommended role-session routing contract

1. Keep the existing default app/Auth/Firestore bundle as the Owner bundle, preserving the default app identity and existing Owner cache.
2. Create one stable, separately named Staff app with its own Auth and Firestore instances and a distinct cache namespace. Do not call `clearIndexedDbPersistence` as part of normal role switching.
3. Route the normalized login identifier to the matching Auth instance before calling `signInWithEmailAndPassword`. Route password-reset requests the same way.
4. Observe auth state for both bundles, but permit only one active dashboard session at a time. Deactivate the previous session token and unsubscribe its listeners before activating the new role token.
5. For Staff authorization bootstrap, read `authorizedStaff/{uid}` using Staff Firestore. The rules must allow that Staff user's own authorization record read while continuing to deny Owner-only collections.
6. Initialize App Check on the Staff app and verify App Check tokens are accepted by the deployed project before release.
7. Keep Owner-only provisioning writes on the captured Owner token. The temporary provisioning app must still be deleted after its Auth operation and must not share the normal Staff app's Auth state.
8. Add integrated browser tests for login routing, password reset routing, Staff authorization lookup, logout/account switch, App Check, and preservation/sync of Owner pending writes. Only then wire the dashboard to the new role bundles.

## Browser authentication wiring inventory (2026-12-26)

A fresh source scan of `index.htm` confirms the role-bundle router is not yet wired into the live page. The current authentication surface is compact but global:

- Firebase Auth imports are at the bootstrap import block (including `getAuth`, `onAuthStateChanged`, `sendPasswordResetEmail`, `signInWithEmailAndPassword`, and `signOut`).
- The existing default Firebase app is created with `initializeApp(config)`; its Auth is `getAuth(app)`; its Firestore is initialized with persistent local cache. This default bundle must remain the Owner bundle to preserve the existing Owner cache identity.
- Login button signs in through the single global `auth`; password reset also uses that same `auth`; logout signs out that same `auth`.
- Exactly one live `onAuthStateChanged(auth, ...)` observer currently drives dashboard teardown, role verification, session activation, and initial data loading.
- Staff provisioning creates a temporary named app and in-memory Auth instance, then writes the authorization profile through the captured Owner session DB and deletes the temporary app. This is a separate account-provisioning flow, not the permanent Staff runtime bundle.
- No permanent named Staff app/Auth/Firestore initialization or dual-auth observer is currently present in `index.htm`.

### Integration implications

1. Login and password-reset routing must select the same role bundle before calling Firebase Auth; routing only the sign-in button would leave Staff password reset pointed at Owner Auth.
2. Logout must target the currently active role Auth instance, not a hard-coded global Owner Auth.
3. The auth observer must be redesigned to observe both Auth instances while ensuring only the newly active identity can initialize the dashboard. Generation guards must cover both observers to prevent delayed callbacks from the inactive Auth from taking over.
4. Existing Owner app/Auth/Firestore initialization must remain stable. Staff Firestore must be separately initialized with a distinct cache; App Check must also be initialized for that app before any protected reads.
5. Staff authorization lookup and all Staff data reads/writes must use the Staff bundle. Owner-only provisioning must continue using the captured Owner bundle.
6. Before live wiring, add tests for: Staff and Owner login routing, matching password-reset routing, active-auth logout, dual-observer race ordering, Staff authorization read, App Check initialization, and preserving pending offline writes when switching identities.

This is a source inventory only. No production/live app wiring, auth state, cache, Firestore records, or backup data was changed by this audit.
