# Local Owner / Staff app emulator setup

This is an isolated local-only test configuration. It never deploys rules or writes to the production Firebase project.

1. Install dependencies with `npm install`.
2. Start local Firebase emulators: `npx firebase emulators:start --config firebase.local-app-emulator.json --project vighnaharta-local-app-emulator-test --only auth,firestore`.
3. Serve the repository root over localhost (for example, `npx http-server . -p 4173`).
4. Open `http://localhost:4173/index.htm?firebaseEmulator=1&emulatorOwnerUid=<UID>`.

Create an Auth Emulator Owner account using email `owner-test@example.test`; copy its generated UID into `emulatorOwnerUid`. Create Staff accounts only from the local Owner session so their `authorizedStaff/{uid}` records are written to the emulator. Use synthetic test data only.

The local rules identify Owner by the emulator-only email claim. The production UID rule in `firestore.rules.draft` is unchanged. Never deploy `firestore.local-app-emulator.rules`.
