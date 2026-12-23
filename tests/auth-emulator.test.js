const test = require("node:test");
const assert = require("node:assert/strict");
const { initializeApp, deleteApp } = require("firebase/app");
const {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} = require("firebase/auth");

test("Auth Emulator isolates two accounts and clears the active identity on sign-out", async () => {
  const app = initializeApp({
    apiKey: "fake-api-key-for-emulator",
    authDomain: "vighnaharta-medical-rules-test.firebaseapp.com",
    projectId: "vighnaharta-medical-rules-test",
    appId: "1:1234567890:web:emulator-only"
  }, "auth-switch-test");
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

  const ownerEmail = "owner-test@example.test";
  const staffEmail = "staff-test@example.test";
  const password = "EmulatorOnly-Password-123!";

  try {
    const ownerCredential = await createUserWithEmailAndPassword(auth, ownerEmail, password);
    const ownerUid = ownerCredential.user.uid;
    assert.ok(ownerUid);

    await signOut(auth);
    assert.equal(auth.currentUser, null, "sign-out must clear the active identity");

    const staffCredential = await createUserWithEmailAndPassword(auth, staffEmail, password);
    const staffUid = staffCredential.user.uid;
    assert.ok(staffUid);
    assert.notEqual(staffUid, ownerUid, "different emulator accounts must have different UIDs");

    await signOut(auth);
    assert.equal(auth.currentUser, null);

    const ownerAgain = await signInWithEmailAndPassword(auth, ownerEmail, password);
    assert.equal(ownerAgain.user.uid, ownerUid, "returning to Owner must restore only the Owner identity");
    assert.notEqual(auth.currentUser.uid, staffUid, "Staff identity must not remain active");
  } finally {
    await signOut(auth).catch(() => {});
    await deleteApp(app);
  }
});
