# Stage 95 — Safe Owner / Staff Cache Isolation Integration Plan

Status: DESIGN ONLY. No production app code, Firebase production rules, or real records changed.

Branch: `role-based-staff-access`

## Evidence from Stage 94

The isolated GitHub Actions run `51598781469` completed successfully:
- Firestore Rules tests: 37/37 pass.
- Existing single-Firestore-instance Owner-to-Staff probes show Owner cached documents can remain visible after an account switch.
- Switching that same instance to `memoryLocalCache()` did not isolate the cache.
- Role-aware same-instance probe: Staff server read of an Owner-only salary record was denied, but the cached record remained visible to Staff.
- Role-aware separate Firebase App/Auth/Firestore probe passed: Owner private record was not visible in the Staff app cache; Staff server read was denied; Owner cache remained available.
- Pending offline write probe queued a write but ended with `pending-write-timeout`; it does NOT prove that the write was safely flushed or retained through an account switch.

These are emulator/browser experiments, not proof that the production app is ready.

## Current production-app facts observed in `index.htm`

- One Firebase App, one Auth instance, and one Firestore instance are used for both Owner and Staff.
- Firestore currently uses `persistentLocalCache({tabManager:persistentMultipleTabManager()})`.
- Logout calls `signOut(auth)`; it does not partition or clear Firestore's persistent cache.
- The same `db` variable is used throughout ledger, stockist, attendance, staff management, and BillScan.
- BillScan uses a Firestore transaction to create a `scanBills` record and may also create a linked ledger record.
- Existing production Firestore Rules are Owner-only for ledger and stockist collections; `firestore.rules.draft` is not deployed.

## Proposed architecture (not yet implemented)

1. Keep the existing Owner Firebase app/session and its existing persistent cache as a distinct named app instance.
2. Create a distinct Staff Firebase app/session and distinct Firestore instance. Do not reuse the Owner Firestore instance or its cache for Staff.
3. Use a role-aware data-access boundary so the UI's database operations resolve to the correct Firestore instance only after the signed-in identity and authorizedStaff role are verified.
4. Do not use `memoryLocalCache()` as the final Staff design without an explicit product decision: it avoids durable Staff cache but does not meet the desired offline/reload behavior.
5. Before choosing persistent Staff cache, test two named Firebase apps using persistent caches on the same origin, verify the caches remain isolated across reloads and sign-in changes, and verify no cross-account documents are visible.
6. Never clear IndexedDB or call `clearIndexedDbPersistence()` as an account-switch shortcut. Never discard pending writes to achieve isolation.
7. Preserve the existing attendance-only role as the default for legacy staff records with no role. Ledger Staff remains read/create only; Owner retains full permissions.
8. Keep production rules unchanged until schema and all actual read/write paths have been verified against a read-only production data inventory and emulator tests.

## Mandatory test gates before touching production `index.htm`

### Gate A — Separate persistent caches
- Owner named app uses persistent cache.
- Staff named app uses a separate persistent cache.
- Owner-only salary/attendance record is never visible in Staff cache, including after browser reload and app restart.
- Staff cannot read the same Owner-only record from the server.
- Owner cache remains intact after Staff sign-in and logout.
- Verify cache persistence keys / IndexedDB behavior for Firebase JS SDK 11.10.0.

### Gate B — Offline writes and account transitions
- Queue Owner writes offline; confirm they remain attributable to Owner and are not exposed to Staff.
- Queue Staff writes offline; confirm they remain attributable to Staff and cannot modify existing documents.
- Test network restoration and sync completion before and after logout/relogin.
- A timeout or inconclusive result is a failed gate, not a pass.
- Do not permit account switching while the active account has unresolved pending writes unless a safe, user-visible wait/hold/recovery path is proven.

### Gate C — Actual app path coverage
- Main ledger create/read/edit/delete.
- Stockist ledger create/read/edit/delete.
- BillScan register-only save.
- BillScan linked purchase transaction (scanBills + stockistTransactions).
- BillScan linked sale/collection transaction (scanBills + transactions).
- Attendance-only staff attendance submission and Owner review.
- Ledger Staff cannot access attendance/salary or staff administration.
- Owner can still access all existing records and reports.

### Gate D — Data preservation and release
- Capture and verify a fresh read-only backup before any production change.
- Test restore using a separate test project/database, never by overwriting production.
- Run mobile and desktop smoke tests.
- Deploy only after explicit Owner approval; do not deploy draft Rules or change production rules silently.

## Current decision

Stage 95 is not complete until Gates A and B are proven. The successful separate-app experiment used persistent Owner cache and memory-only Staff cache; it did not establish persistent offline Staff storage. Therefore no production integration is authorized yet.

Next work: build emulator-only tests for separate persistent caches and offline pending-write behavior. Keep `index.htm`, production Firebase Rules, and real data unchanged until those tests pass.

## Latest verified CI evidence — 2026-12-27

Runs #275 and #276 both completed with overall **success** on branch `role-based-staff-access`:
- Run #275: `d0653e60f3b388849fc6c9958fa9468daff5b6cd`
- Run #276: `c0e7f15c8f699a5f5100c03dbaf81bab31469496`

Both runs passed the browser probes for role-aware Owner-only account switching, separate Firebase app cache isolation, and separate persistent Owner/Staff caches with two-way offline pending-write isolation. The persistent-cache probe explicitly reported:
- Owner persistent cache enabled and Owner offline write queued.
- Staff cache independent; Staff could not see Owner's pending write or read Owner-only server data.
- Owner could not see or flush Staff's pending write.
- Each role's pending write synced after that same role re-authenticated and network returned.

This updates the emulator/browser evidence for Gates A and B. It does **not** prove that the live `index.htm` has been migrated or that a real-device Firebase App Check configuration has been verified.

## Remaining integration blockers

1. The live `index.htm` still uses one default Firebase App/Auth/Firestore bundle for both roles; the dual-auth modules are not yet wired into the page.
2. The Staff bundle factory requires a real App Check provider supplied by the caller and intentionally fails closed if it is missing.
3. The repository currently shows the existing default app's App Check initialization, but no separately documented/verified Staff App Check registration/provider configuration. Do not invent a key, silently bypass App Check, or assume a second named app automatically has a separately registered App Check provider.
4. Before editing the page bootstrap, verify the intended Firebase Web App registration/App ID and App Check provider configuration in Firebase Console. Then prepare a coordinated integration behind a test-only feature flag, with actual-page browser tests for Owner → Staff → Owner, reload restoration, BillScan, ledger, stockist, attendance and pending writes.

**Current decision:** isolated cache/security gates A and B are now CI-passed; actual-page integration and Firebase Console App Check verification remain open. No production rollout or `main` change is authorized by this evidence.

## Firebase Console cross-check — 2026-12-27

Owner-provided Firebase Console screenshots were reviewed during this stage:
- Project settings identify the project as `vighnaharta-medical`.
- The first `Vighnaharta-Medical-Web` app has App Check registered with **Fraud Defense (formerly reCAPTCHA Enterprise)**.
- The second Web App has a different App ID and was shown as **Register** / not registered in App Check.
- The live `index.htm` on this branch initializes the first app's App ID and uses `ReCaptchaEnterpriseProvider`; the second app ID was not found in that file.
- Therefore, the screenshots do not establish that the second app is the intended Staff app. Do not register it or change enforcement based only on its existence.
- Before Staff bundle creation is wired into the live page, confirm whether the second Firebase Web App is intended for Staff, and obtain/verify the corresponding App Check provider setup. No secrets or API keys should be shared in screenshots.

This is a documentation-only verification. It does not change app code, Firebase Console settings, deployed rules, production data, or backups.

## Follow-up decision — reuse the registered Web App configuration for a named Staff runtime

A read-only inspection of the current test-branch `index.htm` confirms that the Owner bootstrap uses the first registered Web App's Firebase config and initializes App Check with `ReCaptchaEnterpriseProvider`. The Staff bundle factory accepts a Firebase config and a distinct Firebase app name; it does not require a second Firebase Console Web App registration by itself.

**Safe implementation direction:** create the separately named Staff Firebase app using the *same existing Firebase config / appId and the same verified App Check provider construction* as the current Owner app. This keeps both runtime instances associated with the already registered Web App identity while separating their named Firebase app, Auth instance, Firestore instance and persistence namespace. Do not substitute the second Console Web App's different appId unless a deliberate separate registration is chosen and configured.

This resolves the earlier ambiguity: the second Web App shown in Console is not required for the planned named Staff runtime based on the current factory design. Keep it unregistered and unused for now. Before live-page wiring, test the exact Firebase JS SDK 11.10.0 behavior with two named app instances sharing the same Firebase options and App Check provider construction, including Owner/Staff Auth restoration, cache isolation, and token acquisition in the browser. Never copy or expose the provider key in documentation or chat.

No code, Firebase Console settings, deployed rules, production data, or backups were changed by this decision.

## Browser harness audit — 2026-12-27

Reviewed `tests/persistent-cache-isolation-harness.html` and its Playwright test:
- It creates two separately named Firebase apps with the same Firebase options and separate Auth / Firestore instances.
- Both Owner and Staff Firestore instances use `persistentLocalCache({tabManager:persistentMultipleTabManager()})`.
- It exercises two-way offline pending writes, cache visibility, role re-authentication and sync after network restoration against local Auth/Firestore emulators.
- This is valid evidence for named-app persistent-cache isolation under the emulator harness, and is stronger than the older `role-separated-app-cache-harness.html`, which uses memory-only Staff cache.
- **It does not initialize App Check**: the harness connects to local emulators and uses a fake API key/app ID. It therefore cannot establish real Firebase App Check token acquisition or Console registration behavior.
- The current factory unit tests mock `createAppCheckProvider` and `initializeAppCheck`; they verify fail-closed ordering and separate handles, not a live Enterprise attestation.

**Next technical gate:** create a dedicated browser smoke test using the actual existing Web App configuration and the same Enterprise provider construction for a second named app, but do not run it against production or alter enforcement. Prefer a Firebase staging/test project with App Check registered; otherwise require a controlled, owner-approved smoke test and do not call it CI/emulator proof. Keep the current app bootstrap unchanged until that evidence and a coordinated page migration are ready.
