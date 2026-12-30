const test = require("node:test");
const assert = require("node:assert/strict");
const { initializeTestEnvironment, assertSucceeds, assertFails } = require("@firebase/rules-unit-testing");
const { doc, setDoc, getDoc } = require("firebase/firestore");
const fs = require("node:fs");

let env;
test("local app emulator rules accept Owner by emulator email and keep Staff restricted", async () => {
  env = await initializeTestEnvironment({
    projectId: "vighnaharta-local-app-emulator-test",
    firestore: { rules: fs.readFileSync("firestore.local-app-emulator.rules", "utf8") }
  });
  try {
    const owner = env.authenticatedContext("generated-local-owner-uid", { email: "owner-test@example.test" }).firestore();
    const staff = env.authenticatedContext("generated-local-staff-uid", { email: "staff-test@example.test" }).firestore();
    await assertSucceeds(setDoc(doc(owner, "scanBills", "owner-bill"), { invoice: "LOCAL-001" }));
    await assertSucceeds(setDoc(doc(owner, "authorizedStaff", "generated-local-staff-uid"), { status: "active", role: "ledgerStaff" }));
    await assertFails(getDoc(doc(staff, "salary", "owner-private-record")));
    await assertFails(setDoc(doc(staff, "scanBills", "staff-bill"), { invoice: "STAFF-001" }));
    await assertSucceeds(setDoc(doc(staff, "transactions", "staff-transaction"), { createdBy: "generated-local-staff-uid", amount: 100 }));
    await assertFails(setDoc(doc(staff, "transactions", "forged-transaction"), { createdBy: "someone-else", amount: 100 }));
  } finally { await env.cleanup(); }
});
