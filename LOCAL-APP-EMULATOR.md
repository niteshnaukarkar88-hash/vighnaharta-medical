# Local Owner / Staff app emulator setup

This is an isolated local-only test configuration. It never deploys rules or writes to the production Firebase project.

## 1. Start local emulators

```sh
npm install
npx firebase emulators:start --config firebase.local-app-emulator.json --project vighnaharta-local-app-emulator-test --only auth,firestore
```

In a second terminal, serve the repository root over localhost (for example, `npx http-server . -p 4173`).

## 2. Create a synthetic Owner account

The app intentionally has no public sign-up screen. Create a test-only user directly in the local Auth Emulator (replace the password with a temporary test password; do not reuse any real account password):

```sh
curl -s -X POST 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key' \
  -H 'Content-Type: application/json' \
  -d '{"email":"owner-test@example.test","password":"LocalOnly-ChangeMe-123!","returnSecureToken":true}'
```

Copy the `localId` value from the JSON response. It is the emulator-generated Owner UID.

## 3. Open the app in emulator mode

```
http://localhost:4173/index.htm?firebaseEmulator=1&emulatorOwnerUid=<LOCAL_ID>
```

Log in with `owner-test@example.test` and the temporary password used above. The app will route Auth and Firestore to localhost only. Local Firestore rules recognize Owner by the emulator-only email claim.

## 4. Staff test

Create Staff accounts only through the local Owner session so the app writes their `authorizedStaff/{uid}` records into the emulator. Use synthetic test data only. Verify each Staff role's allowed and denied pages/actions.

## Safety

- `firestore.local-app-emulator.rules` is for local tests only. Never deploy it.
- The production Owner UID rule in `firestore.rules.draft` is unchanged.
- Never enter a production account password in this local test setup.
- Do not use real customer, employee, ledger, or backup data.
