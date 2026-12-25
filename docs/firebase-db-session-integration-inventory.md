# Firebase database session integration inventory

Branch: `role-based-staff-access`  
Inspected file: `index.htm`  
Inspected blob: `f374b44a4696df8a460f6de05992dd89084da634`

## Current architecture

The app currently creates one default Firebase app, one global Auth instance (`auth`), and one global Firestore instance (`db`). Firestore is initialized with persistent multi-tab local caching. The main authentication listener changes user/role state, but the application database references still resolve through the same global `db`.

**Conclusion:** switching only the Auth user or clearing UI state is not sufficient to guarantee Owner/Staff cache isolation. A safe refactor must route every Firestore read, write, query, transaction, and listener through the active session's database instance.

## Firestore usage inventory

The following database call sites were found in the inspected `index.htm` (line numbers are approximate anchors for this exact blob):

| Line | Area | Usage / risk |
|---:|---|---|
| 3428 | Bootstrap | Initializes global persistent-cache Firestore instance. |
| 3572 | Stockist ledger | Server read of stockist transactions. |
| 3578–3579 | Stockist ledger | Builds document refs and runs a transaction. |
| 3654–3659 | Stockist ledger | Server and cache reads; cache must be session-scoped. |
| 3785 | Ledger listeners | Generic collection snapshot listener. |
| 3864 | Attendance | Attendance record document reference. |
| 3880 | Attendance | Attendance records snapshot listener. |
| 3932 | Attendance | Attendance transaction. |
| 3964 | Attendance settings | Ledger reset settings document reference. |
| 4006–4008 | Reset/export | Builds transactions, stockistTransactions, and scanBills collection refs. |
| 4051 | Reset/export | Transaction; must use the same active database as its refs. |
| 4376 | Attendance requests | Request document reference. |
| 4492 | Staff administration | Writes authorizedStaff record. Owner-only operation. |
| 4619 | Attendance requests | Pending-request query listener. |
| 4677 | Attendance requests | Review transaction. Owner-only operation. |
| 5625 | Profit stock | Profit-stock collection reference. |
| 5812 | Salary | Deletes salary payment record; Owner-only operation. |
| 5820 | Salary | Salary-payment snapshot listener. |
| 5842 | Salary | Creates/updates salary payment reference. |
| 6200 | BillScan | BillScan collection snapshot listener. |
| 6433 | BillScan | Save handler; inspect full transaction path before changing. |
| 6575–6577 | Auth/session transition | Clears UI/session state and creates ledger refs; must not leave stale DB references. |

Additional Firestore calls may exist where the API call is split across multiple lines or uses a helper-produced reference. This inventory is a first-pass static map, not proof that all indirect uses have been captured.

## Safe integration sequence

1. Keep production untouched; work only on this test branch.
2. Introduce a session-scoped context containing `uid`, `role`, `app`, `auth`, `db`, and a generation token.
3. Route all collection/document reference factories through that context. Do not simply reassign a global `db` while old async callbacks may still be running.
4. Bind every snapshot listener and asynchronous callback to the generation token; reject stale callbacks after account switches.
5. Keep transactions and every reference passed into them on the same session database.
6. Test Owner → Staff, Staff → Owner, same-user relogin, logout, offline pending writes, and app restart with isolated test identities.
7. Only after browser tests and a manual Android device test pass should a production release be considered. No production data migration or live rules deployment is part of this work.

## Explicitly out of scope

- No production deployment.
- No live Firestore rules change.
- No clearing IndexedDB or deleting pending writes.
- No deleting, resetting, or migrating real records.
- No BillScan removal. BillScan remains in scope for a later session-safe integration and inventory transaction review.
- No claim that the current WebView APK is fully offline-capable.
