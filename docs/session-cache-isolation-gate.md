# Owner/Staff Firestore cache isolation — implementation gate

## Verified current behavior
- `index.htm` initializes one default Firebase App, one Auth instance, and one Firestore instance with persistent local cache before login.
- Login uses `signInWithEmailAndPassword(auth, ...)` on that default Auth instance.
- The auth-state callback then checks `authorizedStaff/{uid}` and starts Owner/Staff listeners using the same `db`.
- Logout only signs out the default Auth instance; it does not erase Firestore's persistent cache or pending writes.

## Why simply creating a second Firebase App is not enough
Firestore authentication is bound to the Auth instance associated with its Firebase App. A second named App cannot automatically reuse the already signed-in user's credentials from the default App. Initializing a second Firestore instance and assuming it will inherit the first App's authenticated session would be unsafe and incorrect.

## Safe integration options to validate
1. **One named Firebase App per account session, with a matching Auth instance.** The login flow would need to authenticate both instances using the credentials supplied at login, and logout/error handling must sign out and dispose both. Do not retain passwords after login or write them to storage.
2. **Account-scoped in-memory Firestore for staff plus persistent Owner Firestore.** This still requires a correctly authenticated Firestore instance for each scope; it is not achieved by changing a global `db` variable alone.

## Mandatory gates before touching the live app code
- Trace every account-creation/provisioning and password-reset path, not just the main login button.
- Prove Owner → Staff → Owner switching with two distinct Firestore app names and distinct cache stores in emulator/browser tests.
- Prove offline pending writes remain associated with the originating account and are never replayed under another account.
- Prove failed secondary sign-in, disabled staff, network loss, tab reload, and logout cleanup.
- Keep the existing database references bound to the active session; no broad text replacement of `db` or `app`.
- Do not clear IndexedDB or call `clearIndexedDbPersistence` as a shortcut; it can discard pending writes.
- Do not deploy Firestore rules or alter production records during this work.

## Current decision
No production application code changed in this step. The existing shared persistent cache is a confirmed account-switch isolation risk; implementation is blocked until the full credential and account-provisioning paths are traced and the dual-session approach is covered by tests.
