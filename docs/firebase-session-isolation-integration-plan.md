# Firebase Session Isolation — Integration Plan (Test Branch Only)

Status: design review; no production code switched to multi-app sessions.
Branch: role-based-staff-access

## Verified current app structure

- `index.htm` initializes one default Firebase App, one Auth instance, and one Firestore instance with persistent local cache.
- The login button signs in through that single Auth instance.
- The main `onAuthStateChanged` handler uses the same global `db` for Owner and Staff.
- Logout currently calls `signOut(auth)`; it does not select or terminate a user-specific Firestore instance.
- The app has 27 Firestore `db` references in the main module, including ledger, attendance, salary, BillScan, staff provisioning, and transactions. The local-only Advanced Test iframe has its own unrelated variable also named `db`.
- Staff account provisioning already creates a temporary named Firebase App and in-memory Auth, then deletes that temporary app.
- Password reset currently uses the primary Auth instance.
- No production Firebase rules are deployed by this work. `firestore.rules.draft` remains a draft.

## What the passing cache tests prove — and what they do not

The successful Actions run `51747228435` completed all 20 steps in its single `firestore-rules` job. The browser probes use isolated Firebase Emulator harness pages and distinct named Firebase Apps. They demonstrate that distinct Firestore app instances have independent caches and pending-write queues in the tested setup.

They do **not** prove that the production `index.htm` has already been converted to those separate instances. That integration is still outstanding.

## Proposed session lifecycle

1. Keep a short-lived bootstrap Auth path solely to validate the supplied credentials and obtain the UID.
2. After UID is known, create or reuse a named session Firebase App keyed by UID; initialize its Auth and Firestore with the intended per-user cache policy.
3. Authenticate the named session Auth with the same supplied credentials, then immediately discard the password from application memory and clear the password input. Do not persist passwords or tokens in localStorage/sessionStorage.
4. Make the active application session object explicit: `{uid, role, app, auth, db, generation}`. All Firestore operations and listeners must use the active session's `db`, never a stale global instance.
5. Bind the auth-state listener to the active session Auth. Ignore callbacks whose generation or UID no longer matches the active session.
6. On logout/account switch, stop listeners and UI work for the old session first. Do not clear IndexedDB persistence and do not delete a Firestore app while it may own pending offline writes. Keep that UID's app/cache isolated so that only the same UID can later resume and sync its pending writes.
7. Keep staff account provisioning on its existing temporary Auth flow, but ensure it never changes the active session's Auth or Firestore references.
8. Keep password reset on a dedicated bootstrap Auth path; test Staff ID-to-email normalization in both sign-in and reset paths.

## Mandatory safeguards before integration

- Add a small session adapter and unit tests for UID matching, stale callback rejection, listener cleanup, and account-switch ordering.
- Add a browser harness that imports the actual session adapter used by `index.htm`, not a hand-written parallel implementation.
- Test Owner → Staff → Owner, Staff → Owner, same-UID reload, two tabs, offline queued writes for both accounts, and browser restart.
- Test every Firestore feature path: attendance, payroll, ledger, BillScan, staff provisioning, reports, and restore/backup.
- Confirm all active listeners are unsubscribed before switching references.
- Confirm that pending writes remain attached to their original UID and cannot be flushed under another UID.
- Run the full CI suite after each change.

## Rollback

The production/default branch and live Firebase configuration remain untouched. If a test-branch integration fails, revert only the session-integration commit(s) on this branch. Never clear production IndexedDB, migrate production records, deploy `firestore.rules.draft`, or alter live Firebase Rules as part of this test.

## Current next implementation unit

Create and test the pure session adapter first. Do not rewrite the 27 Firestore references or replace the active Auth instance until the adapter tests and an actual-app integration harness are ready.
