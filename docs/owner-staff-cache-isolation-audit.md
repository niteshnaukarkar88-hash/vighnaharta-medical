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
