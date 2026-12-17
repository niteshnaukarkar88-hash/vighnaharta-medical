# Vighnaharta Medical — Safety Review (2026-12-17)

## Scope
Read-only review of the existing `index.htm` on the isolated branch `safe-work/vighnaharta-updates-2026-12-17`. No production file, Firebase data, Firebase Console setting, or billing setting was changed.

## Confirmed from the client source
- The app initializes Firebase Authentication and Firestore (Firebase JS SDK 11.10.0).
- Firestore persistent local cache is configured with a multi-tab manager. This supports offline caching; it does not by itself prove every write has reached the server.
- Live listeners are used for ledger collections, attendance, salary payments, profit-stock records, attendance requests, and scan bills.
- Main ledger and stockist entry writes use `setDoc`; ledger edits are blocked in the UI for non-owners.
- Several destructive actions use `deleteDoc` and are guarded by owner checks and/or confirmation dialogs in the browser.
- Staff authorization is represented by documents in `authorizedStaff`; the UI provisions an `attendanceOnly` role.
- Attendance is stored under per-user `attendanceAccounts/{uid}` subcollections, including records, salaryPayments, settings, and profitStocks.
- Attendance requests are stored in `attendanceRequests`; the UI lets staff submit requests and the owner review pending requests.
- Bill scan records are stored in `scanBills`; saving can transactionally create a linked purchase/sales ledger record.
- App Check is initialized in the browser with a reCAPTCHA Enterprise provider. Source code alone cannot establish whether App Check enforcement is enabled in Firebase Console.
- The source loads Firebase SDK modules, Tesseract OCR libraries from jsDelivr, and a Google font.

## Additional source-level permission observations
- The authentication callback treats a non-owner as an authorized staff account when a document exists at `authorizedStaff/{uid}`; the client check does not validate the document's `role` field. Firestore Rules must prevent unauthorized creation or alteration of these documents and must enforce any role-specific scope.
- The browser UI is not a trusted enforcement layer. Hidden buttons, route restrictions, and JavaScript `owner` checks can be bypassed by a modified client.
- Owner-only UI paths include ledger editing/deletion, staff provisioning, attendance management, salary payment records, and the ledger reset workflow. Rules must independently protect every corresponding write/delete path.
- The reset workflow reads ledger and attendance data from the server and creates a downloadable backup before proceeding, but this client-side backup/confirmation flow is not a substitute for Rules restrictions or an independently verified backup.
- Staff self-attendance requests use predictable document IDs derived from UID/date/shift. Rules should bind the authenticated user to the UID encoded in the document ID and restrict which fields/statuses the staff member can create or change.
- The staff attendance link is a UI route, not an access credential. Authentication and Rules must still authorize every request.

## High-priority security items to verify before any production edit
1. **Firestore Rules are the real security boundary.** Owner/staff checks in JavaScript can be bypassed by a modified browser or direct API request. Rules must independently enforce owner-only edits/deletes, staff scope, and per-user attendance isolation.
2. **Owner identity is embedded in the client source.** This is not a secret and must never be treated as authorization by itself. Rules should validate the authenticated UID and role documents securely.
3. **Collection access scope needs rules validation.** In particular, verify `transactions`, `stockistTransactions`, `scanBills`, `authorizedStaff`, `attendanceRequests`, and all `attendanceAccounts/{uid}` subcollections, including `records`, `salaryPayments`, `settings`, and `profitStocks`.
4. **Destructive reset path exists.** It has a review/backup/confirmation flow in the UI, but Rules must still restrict the operation. Do not activate it during testing.
5. **App Check enforcement is unverified.** Client initialization is not proof of enforcement.
6. **No ChatGPT/OpenAI API integration was found in the reviewed source.** A secure server-side intermediary would be required; no API key should be placed in browser code.

## Repository/configuration limitation
At the checked repository root, no `firestore.rules`, `firebase.json`, or `firestore.indexes.json` was found. This does not mean deployed Firebase Rules do not exist; they may be configured only in Firebase Console or elsewhere.

## Not tested / not claimed
- No live Firebase login, Firestore read/write, offline-to-online sync, App Check enforcement, staff-role bypass, or production browser test was run.
- The deployed Firestore Rules and Authentication settings were not accessible through this repository review.
- No live data was read, changed, or deleted.
- This is a source-level preliminary review, not a security certification.

## Safe next steps
1. Obtain the complete deployed Firestore Rules text (or an exported rules file) and review it before changing app permissions.
2. Add automated checks for owner/staff access and destructive operations.
3. Test all code changes on this isolated branch with test-only data.
4. Only after verification, propose a production release; keep production data and billing settings untouched.
