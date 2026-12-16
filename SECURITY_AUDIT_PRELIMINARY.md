# Vighnaharta Medical — Safety Review (2026-12-17)

## Scope
Read-only review of the existing `index.htm` on the isolated branch `safe-work/vighnaharta-updates-2026-12-17`. No production file, Firebase data, Firebase Console setting, or billing setting was changed.

## Confirmed from the client source
- The app initializes Firebase Authentication and Firestore (Firebase JS SDK 11.10.0).
- Firestore persistent local cache is configured with a multi-tab manager. This supports offline caching; it does not by itself prove every write has reached the server.
- Live listeners are used for ledger collections, attendance, salary payments, profit-stock records, attendance requests, and scan bills.
- Main ledger and stockist entry writes use `setDoc`; ledger edits are blocked in the UI for non-owners.
- Several destructive actions use `deleteDoc` and are guarded by owner checks and/or confirmation dialogs in the browser.
- Staff authorization is represented by documents in `authorizedStaff`; the UI labels staff as add/view and provisions an `attendanceOnly` role.
- Attendance is stored under per-user `attendanceAccounts/{uid}` subcollections. Attendance requests are stored in `attendanceRequests`.
- Bill scan records are stored in `scanBills`; saving can transactionally create a linked purchase/sales ledger record.
- App Check is initialized in the browser with a reCAPTCHA Enterprise provider. Source code alone cannot establish whether App Check enforcement is enabled in Firebase Console.
- The source loads Firebase SDK modules, Tesseract OCR libraries from jsDelivr, and a Google font.

## High-priority security items to verify before any production edit
1. **Firestore Rules are the real security boundary.** Owner/staff checks in JavaScript can be bypassed by a modified browser or direct API request. Rules must independently enforce owner-only edits/deletes, staff scope, and per-user attendance isolation.
2. **Owner identity is embedded in the client source.** This is not a secret and must never be treated as authorization by itself. Rules should validate the authenticated UID and role documents securely.
3. **Collection access scope needs rules validation.** In particular, verify `transactions`, `stockistTransactions`, `scanBills`, `authorizedStaff`, `attendanceRequests`, and all `attendanceAccounts/{uid}` subcollections.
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
