const { randomBytes } = require("node:crypto");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineString } = require("firebase-functions/params");

initializeApp();
const ownerUid = defineString("STAFF_PROVISIONING_OWNER_UID");

exports.createAttendanceAccount = onCall(async (request) => {
  if (!request.auth || request.auth.uid !== ownerUid.value()) {
    throw new HttpsError("permission-denied", "Owner access is required.");
  }
  const name = typeof request.data?.name === "string" ? request.data.name.trim() : "";
  if (!name || name.length > 80) {
    throw new HttpsError("invalid-argument", "Enter a staff name of 1–80 characters.");
  }
  const username = "staff-" + randomBytes(8).toString("hex");
  const password = randomBytes(24).toString("base64url");
  const auth = getAuth();
  const user = await auth.createUser({
    email: username + "@staff.vighnaharta.invalid",
    displayName: name,
    password,
    disabled: true,
  });
  try {
    await getFirestore().collection("pendingAttendanceAccounts").doc(user.uid).create({
      name,
      username,
      createdBy: request.auth.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch {
    await auth.deleteUser(user.uid);
    throw new HttpsError("internal", "Staff setup could not be saved.");
  }
  return { uid: user.uid, username, temporaryPassword: password };
});
