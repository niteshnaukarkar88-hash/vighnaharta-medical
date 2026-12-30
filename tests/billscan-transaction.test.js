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
let saveBillScanTransaction;

before(async () => {
  ({ saveBillScanTransaction } = await import("../src/billscan-transaction.mjs"));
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
  const ledgerCollection = linked
    ? (kind === "purchase" ? "stockistTransactions" : "transactions")
    : null;
  const ledgerData = linked
    ? (kind === "purchase"
      ? { date: "2026-12-25", name: "ABC Pharma", type: "purchase", note: "Scanned purchase", amount: 1250, createdBy, updatedBy: createdBy, updatedAt: serverTimestamp() }
      : { date: "2026-12-25", type: "income", note: kind === "sale" ? "Scanned sale" : "Scanned collection", mode: "Cash", amount: 1250, createdBy, updatedBy: createdBy, updatedAt: serverTimestamp() })
    : null;

  return saveBillScanTransaction({
    db,
    runTransaction,
    doc,
    serverTimestamp,
    sessionManager: { isCurrent: () => true },
    token: { uid: createdBy },
    getCurrentUserUid: () => createdBy,
    billId: id,
    billData: { kind, date: "2026-12-25", invoice: id, party: "ABC Pharma", total: 1250, payment: "Cash", items: [], rawText: "", linkedLedger: linked },
    ledgerCollection,
    ledgerData,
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
    /आधीच सेव्ह/
  );
  assert.equal((await getDoc(doc(db, "scanBills/duplicate-1"))).exists(), true);
  assert.equal((await getDoc(doc(db, "stockistTransactions/duplicate-1"))).exists(), true);
});


test("Owner BillScan purchase atomically adds quantity-only stock and a movement record", async () => {
  const db = env.authenticatedContext("daFV9pOYYqMs3C9APuPtGiOZvhD2").firestore();
  const stockMovements = [{
    medicineKey: "med-4f5253",
    medicineName: "ORS",
    normalizedName: "ORS",
    units: 10,
    delta: 10,
    sourceType: "billscan-purchase",
    sourceBillId: "owner-stock-purchase",
    movementId: "purchase-owner-stock-purchase-med-4f5253",
  }];
  await assertSucceeds(saveBillScanTransaction({
    db, runTransaction, doc, serverTimestamp,
    sessionManager: { isCurrent: () => true },
    token: { uid: "daFV9pOYYqMs3C9APuPtGiOZvhD2" },
    getCurrentUserUid: () => "daFV9pOYYqMs3C9APuPtGiOZvhD2",
    billId: "owner-stock-purchase",
    billData: { kind: "purchase", invoice: "P-1", items: [{name:"ORS",units:10}] },
    stockMovements,
  }));
  assert.equal((await getDoc(doc(db, "scanBills/owner-stock-purchase"))).exists(), true);
  assert.equal((await getDoc(doc(db, "medicineStock/med-4f5253"))).data().units, 10);
  assert.equal((await getDoc(doc(db, "stockMovements/purchase-owner-stock-purchase-med-4f5253"))).data().resultingUnits, 10);
});

test("Owner BillScan sale blocks insufficient stock and leaves no bill or movement", async () => {
  const db = env.authenticatedContext("daFV9pOYYqMs3C9APuPtGiOZvhD2").firestore();
  await assertSucceeds(setDoc(doc(db, "medicineStock/med-4f5253"), {medicineName:"ORS",normalizedName:"ORS",units:3}));
  const movement = {
    medicineKey:"med-4f5253", medicineName:"ORS", normalizedName:"ORS",
    units:5, delta:-5, sourceType:"billscan-sale", sourceBillId:"owner-stock-sale",
    movementId:"sale-owner-stock-sale-med-4f5253",
  };
  await assert.rejects(saveBillScanTransaction({
    db, runTransaction, doc, serverTimestamp,
    sessionManager:{isCurrent:()=>true},
    token:{uid:"daFV9pOYYqMs3C9APuPtGiOZvhD2"},
    getCurrentUserUid:()=>"daFV9pOYYqMs3C9APuPtGiOZvhD2",
    billId:"owner-stock-sale",
    billData:{kind:"sale",invoice:"S-1",items:[{name:"ORS",units:5}]},
    stockMovements:[movement],
  }), /पुरेसा Stock उपलब्ध नाही/);
  assert.equal((await getDoc(doc(db,"scanBills/owner-stock-sale"))).exists(),false);
  assert.equal((await getDoc(doc(db,"medicineStock/med-4f5253"))).data().units,3);
  assert.equal((await getDoc(doc(db,"stockMovements/sale-owner-stock-sale-med-4f5253"))).exists(),false);
});

test("Owner BillScan rejects duplicate stock movement IDs without double-counting", async () => {
  const db = env.authenticatedContext("daFV9pOYYqMs3C9APuPtGiOZvhD2").firestore();
  const movement = {
    medicineKey:"med-4f5253", medicineName:"ORS", normalizedName:"ORS",
    units:2, delta:2, sourceType:"billscan-purchase", sourceBillId:"owner-stock-duplicate",
    movementId:"purchase-owner-stock-duplicate-med-4f5253",
  };
  const save = () => saveBillScanTransaction({
    db, runTransaction, doc, serverTimestamp,
    sessionManager:{isCurrent:()=>true},
    token:{uid:"daFV9pOYYqMs3C9APuPtGiOZvhD2"},
    getCurrentUserUid:()=>"daFV9pOYYqMs3C9APuPtGiOZvhD2",
    billId:"owner-stock-duplicate",
    billData:{kind:"purchase",invoice:"P-2",items:[{name:"ORS",units:2}]},
    stockMovements:[movement],
  });
  await assertSucceeds(save());
  assert.equal((await getDoc(doc(db,"medicineStock/med-4f5253"))).data().units,2);
  await assert.rejects(save(), /आधीच सेव्ह/);
  assert.equal((await getDoc(doc(db,"medicineStock/med-4f5253"))).data().units,2);
});


test("Owner BillScan rejects duplicate medicine keys in one movement batch before writing", async () => {
  const db = env.authenticatedContext("daFV9pOYYqMs3C9APuPtGiOZvhD2").firestore();
  const base = {
    medicineKey:"med-4f5253", medicineName:"ORS", normalizedName:"ORS",
    units:2, delta:2, sourceType:"billscan-purchase", sourceBillId:"owner-stock-duplicate-key",
  };
  await assert.rejects(saveBillScanTransaction({
    db, runTransaction, doc, serverTimestamp,
    sessionManager:{isCurrent:()=>true},
    token:{uid:"daFV9pOYYqMs3C9APuPtGiOZvhD2"},
    getCurrentUserUid:()=>"daFV9pOYYqMs3C9APuPtGiOZvhD2",
    billId:"owner-stock-duplicate-key",
    billData:{kind:"purchase",invoice:"P-3",items:[{name:"ORS",units:4}]},
    stockMovements:[
      {...base,movementId:"purchase-a"},
      {...base,movementId:"purchase-b"},
    ],
  }), /एकाच बिलात Medicine Stock नोंद पुन्हा आली आहे/);
  assert.equal((await getDoc(doc(db,"scanBills/owner-stock-duplicate-key"))).exists(),false);
  assert.equal((await getDoc(doc(db,"medicineStock/med-4f5253"))).exists(),false);
});

test("Owner BillScan rejects a stock delta that does not match the bill kind and units", async () => {
  const db = env.authenticatedContext("daFV9pOYYqMs3C9APuPtGiOZvhD2").firestore();
  await assert.rejects(saveBillScanTransaction({
    db, runTransaction, doc, serverTimestamp,
    sessionManager:{isCurrent:()=>true},
    token:{uid:"daFV9pOYYqMs3C9APuPtGiOZvhD2"},
    getCurrentUserUid:()=>"daFV9pOYYqMs3C9APuPtGiOZvhD2",
    billId:"owner-stock-invalid-delta",
    billData:{kind:"purchase",invoice:"P-4",items:[{name:"ORS",units:4}]},
    stockMovements:[{
      medicineKey:"med-4f5253",medicineName:"ORS",normalizedName:"ORS",
      units:4,delta:-4,sourceType:"billscan-purchase",
      sourceBillId:"owner-stock-invalid-delta",movementId:"purchase-invalid-delta",
    }],
  }), /Stock movement तपशील बिलाशी जुळत नाहीत/);
  assert.equal((await getDoc(doc(db,"scanBills/owner-stock-invalid-delta"))).exists(),false);
});
