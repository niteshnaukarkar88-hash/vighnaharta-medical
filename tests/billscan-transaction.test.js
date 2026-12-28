const test = require("node:test");
const assert = require("node:assert/strict");
const { before, after, beforeEach } = require("node:test");
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require("@firebase/rules-unit-testing");
const {
  doc, getDoc, setDoc, runTransaction, serverTimestamp,
} = require("firebase/firestore");
const fs = require("node:fs");
const path = require("node:path");

const PROJECT_ID = "vighnaharta-medical-rules-test";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules.draft"), "utf8"),
    },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "authorizedStaff/ledger-1"), { role: "ledgerStaff", status: "active" });
    await setDoc(doc(db, "authorizedStaff/attendance-1"), { role: "attendanceOnly", status: "active" });
  });
});

const ledgerDb = () => env.authenticatedContext("ledger-1").firestore();
const attendanceDb = () => env.authenticatedContext("attendance-1").firestore();

async function saveBillWithOptionalLedger(db, { id, kind, linked = true, createdBy = "ledger-1" }) {
  const billRef = doc(db, "scanBills", id);
  return runTransaction(db, async (tx) => {
    if ((await tx.get(billRef)).exists()) throw new Error("duplicate bill");
    let ledgerRef = null;
    let ledgerData = null;
    if (linked) {
      const collectionName = kind === "purchase" ? "stockistTransactions" : "transactions";
      ledgerRef = doc(db, collectionName, id);
      if ((await tx.get(ledgerRef)).exists()) throw new Error("duplicate linked ledger record");
      ledgerData = kind === "purchase"
        ? { date: "2026-12-25", name: "ABC Pharma", type: "purchase", note: "Scanned purchase", amount: 1250, createdBy, updatedBy: createdBy, updatedAt: serverTimestamp() }
        : { date: "2026-12-25", type: kind === "sale" ? "income" : "income", note: kind === "sale" ? "Scanned sale" : "Scanned collection", mode: "Cash", amount: 1250, createdBy, updatedBy: createdBy, updatedAt: serverTimestamp() };
    }
    tx.set(billRef, { kind, date: "2026-12-25", invoice: id, party: "ABC Pharma", total: 1250, payment: "Cash", items: [], rawText: "", linkedLedger: linked, createdBy, updatedAt: serverTimestamp() });
    if (ledgerRef) tx.set(ledgerRef, ledgerData);
  });
}

test("BillScan purchase transaction atomically creates scan bill and stockist ledger entry", async () => {
  const db = ledgerDb();
  await assertSucceeds(saveBillWithOptionalLedger(db, { id: "purchase-1", kind: "purchase" }));
  assert.equal((await getDoc(doc(db, "scanBills/purchase-1"))).exists(), true);
  assert.equal((await getDoc(doc(db, "stockistTransactions/purchase-1"))).exists(), true);
});

test("BillScan sale and collection transactions create their linked ledger entries", async () => {
  const db = ledgerDb();
  for (const kind of ["sale", "collection"]) {
    const id = kind + "-1";
    await assertSucceeds(saveBillWithOptionalLedger(db, { id, kind }));
    assert.equal((await getDoc(doc(db, "scanBills/" + id))).exists(), true);
    assert.equal((await getDoc(doc(db, "transactions/" + id))).exists(), true);
  }
});

test("BillScan transaction is denied atomically when staff role cannot create ledger entry", async () => {
  const db = attendanceDb();
  await assertFails(saveBillWithOptionalLedger(db, { id: "denied-sale-1", kind: "sale", createdBy: "attendance-1" }));
  // Attendance-only staff cannot read ledger collections. Verify atomic rollback
  // with the emulator's rules-disabled inspection context, not the denied client.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const admin = ctx.firestore();
    assert.equal((await getDoc(doc(admin, "scanBills/denied-sale-1"))).exists(), false);
    assert.equal((await getDoc(doc(admin, "transactions/denied-sale-1"))).exists(), false);
  });
});

test("BillScan transaction rejects duplicate bill and does not create a second ledger entry", async () => {
  const db = ledgerDb();
  await assertSucceeds(saveBillWithOptionalLedger(db, { id: "duplicate-1", kind: "purchase" }));
  await assert.rejects(
    saveBillWithOptionalLedger(db, { id: "duplicate-1", kind: "purchase" }),
    /duplicate bill/
  );
  assert.equal((await getDoc(doc(db, "scanBills/duplicate-1"))).exists(), true);
  assert.equal((await getDoc(doc(db, "stockistTransactions/duplicate-1"))).exists(), true);
});
