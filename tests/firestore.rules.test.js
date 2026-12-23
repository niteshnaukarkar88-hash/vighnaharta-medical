const fs = require("node:fs");
const path = require("node:path");
const { before, after, beforeEach, test } = require("node:test");
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require("@firebase/rules-unit-testing");
const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } = require("firebase/firestore");

const PROJECT_ID = "vighnaharta-medical-rules-test";
const OWNER_UID = "daFV9pOYYqMs3C9APuPtGiOZvhD2";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules.draft"), "utf8"),
    },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "authorizedStaff/ledger-1"), { role: "ledgerStaff" });
    await setDoc(doc(db, "authorizedStaff/attendance-1"), { role: "attendanceOnly" });
    await setDoc(doc(db, "authorizedStaff/legacy-1"), { name: "Legacy staff" });
    await setDoc(doc(db, "transactions/old-record"), { amount: 100, date: "2026-12-01" });
  });
});

const ownerDb = () => env.authenticatedContext(OWNER_UID).firestore();
const ledgerDb = () => env.authenticatedContext("ledger-1").firestore();
const attendanceDb = () => env.authenticatedContext("attendance-1").firestore();
const legacyDb = () => env.authenticatedContext("legacy-1").firestore();
const strangerDb = () => env.unauthenticatedContext().firestore();

test("Owner has full ledger access", async () => {
  const db = ownerDb();
  await assertSucceeds(getDoc(doc(db, "transactions/old-record")));
  await assertSucceeds(setDoc(doc(db, "transactions/owner-new"), { amount: 10 }));
  await assertSucceeds(setDoc(doc(db, "transactions/owner-new"), { amount: 20 }));
  await assertSucceeds(deleteDoc(doc(db, "transactions/owner-new")));
});

test("Ledger Staff can read historical records without createdBy", async () => {
  await assertSucceeds(getDoc(doc(ledgerDb(), "transactions/old-record")));
});

test("Ledger Staff can create only with their own createdBy", async () => {
  const db = ledgerDb();
  await assertSucceeds(setDoc(doc(db, "transactions/staff-new"), { amount: 25, createdBy: "ledger-1" }));
  await assertFails(setDoc(doc(db, "transactions/wrong-owner"), { amount: 25, createdBy: "someone-else" }));
});

test("Ledger Staff cannot edit or delete existing records", async () => {
  const db = ledgerDb();
  await assertFails(setDoc(doc(db, "transactions/old-record"), { amount: 999, createdBy: "ledger-1" }));
  await assertFails(deleteDoc(doc(db, "transactions/old-record")));
});

test("Ledger Staff can read and create stockist and scan records", async () => {
  const db = ledgerDb();
  await assertSucceeds(getDoc(doc(db, "stockistTransactions/missing")));
  await assertSucceeds(setDoc(doc(db, "stockistTransactions/new"), { amount: 30, createdBy: "ledger-1" }));
  await assertSucceeds(getDoc(doc(db, "scanBills/missing")));
  await assertSucceeds(setDoc(doc(db, "scanBills/new"), { total: 30, createdBy: "ledger-1" }));
});

test("Attendance-only and legacy staff cannot access ledger collections", async () => {
  for (const db of [attendanceDb(), legacyDb()]) {
    await assertFails(getDoc(doc(db, "transactions/old-record")));
    await assertFails(setDoc(doc(db, "transactions/no-access"), { createdBy: "attendance-1" }));
    await assertFails(getDoc(doc(db, "stockistTransactions/x")));
    await assertFails(getDoc(doc(db, "scanBills/x")));
  }
});

test("Staff cannot access salary and attendance account records", async () => {
  const db = ledgerDb();
  await assertFails(getDoc(doc(db, "attendanceAccounts/ledger-1/salaryPayments/x")));
  await assertFails(getDoc(doc(db, "attendanceAccounts/ledger-1/records/x")));
});

test("Unauthorized user cannot access ledger data", async () => {
  await assertFails(getDoc(doc(strangerDb(), "transactions/old-record")));
});

test("BillScan batch is atomic when a linked ledger write is denied", async () => {
  const db = attendanceDb();
  const batch = writeBatch(db);
  batch.set(doc(db, "scanBills/atomic-test"), { total: 50, createdBy: "attendance-1" });
  batch.set(doc(db, "transactions/atomic-test"), { amount: 50, createdBy: "attendance-1" });
  await assertFails(batch.commit());
  await env.withSecurityRulesDisabled(async (context) => {
    const snap = await getDoc(doc(context.firestore(), "scanBills/atomic-test"));
    if (snap.exists()) throw new Error("Atomicity failure: scan bill unexpectedly persisted");
  });
});


function attendanceRequest(uid, date = "2026-12-23", shift = "morning", extra = {}) {
  return {
    uid, date, shift, value: "absent", photo: "",
    review: "pending", submittedAt: serverTimestamp(), ...extra,
  };
}

test("Attendance-only staff can create and read only their own valid attendance request", async () => {
  const db = attendanceDb();
  const id = "attendance-1_2026-12-23_morning";
  await assertSucceeds(setDoc(doc(db, `attendanceRequests/${id}`), attendanceRequest("attendance-1")));
  await assertSucceeds(getDoc(doc(db, `attendanceRequests/${id}`)));
  await assertFails(getDoc(doc(db, "attendanceRequests/another-user_2026-12-23_morning")));
});

test("Attendance staff cannot create requests for another UID or add unexpected fields", async () => {
  const db = attendanceDb();
  await assertFails(setDoc(
    doc(db, "attendanceRequests/another-user_2026-12-23_morning"),
    attendanceRequest("another-user")
  ));
  await assertFails(setDoc(
    doc(db, "attendanceRequests/attendance-1_2026-12-23_evening"),
    attendanceRequest("attendance-1", "2026-12-23", "evening", { admin: true })
  ));
});

test("Ledger Staff cannot access attendance requests; legacy staff retain attendance-only access", async () => {
  const ledger = ledgerDb();
  await assertFails(getDoc(doc(ledger, "attendanceRequests/attendance-1_2026-12-23_morning")));
  await assertFails(setDoc(
    doc(ledger, "attendanceRequests/ledger-1_2026-12-23_morning"),
    attendanceRequest("ledger-1")
  ));

  const legacy = legacyDb();
  const legacyRequestId = "legacy-1_2026-12-23_morning";
  await assertSucceeds(setDoc(
    doc(legacy, `attendanceRequests/${legacyRequestId}`),
    attendanceRequest("legacy-1")
  ));
  await assertSucceeds(getDoc(doc(legacy, `attendanceRequests/${legacyRequestId}`)));
});

test("Only Owner can approve a pending attendance request with the restricted fields", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "attendanceRequests/attendance-1_2026-12-23_morning"),
      {
        uid: "attendance-1", date: "2026-12-23", shift: "morning",
        value: "absent", photo: "", review: "pending",
        submittedAt: new Date(),
      }
    );
  });
  const path = "attendanceRequests/attendance-1_2026-12-23_morning";
  await assertFails(updateDoc(doc(attendanceDb(), path), {
    review: "approved", reviewedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(ledgerDb(), path), {
    review: "approved", reviewedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(ownerDb(), path), {
    review: "approved", reviewedAt: serverTimestamp(),
  }));
});

test("Only Owner can write attendance account records", async () => {
  await assertFails(setDoc(doc(attendanceDb(), "attendanceAccounts/attendance-1/records/shift"), {
    key: "shift", value: "present",
  }));
  await assertSucceeds(setDoc(doc(ownerDb(), "attendanceAccounts/attendance-1/records/shift"), {
    key: "shift", value: "present",
  }));
});


test("Staff can read only their own staff authorization record", async () => {
  await assertSucceeds(getDoc(doc(ledgerDb(), "authorizedStaff/ledger-1")));
  await assertFails(getDoc(doc(ledgerDb(), "authorizedStaff/attendance-1")));
  await assertFails(getDoc(doc(ledgerDb(), "authorizedStaff/legacy-1")));
  await assertFails(getDocs(collection(ledgerDb(), "authorizedStaff")));
  await assertFails(getDoc(doc(attendanceDb(), "authorizedStaff/ledger-1")));
});

test("Staff cannot grant themselves roles or manage staff accounts", async () => {
  const db = ledgerDb();
  await assertFails(setDoc(doc(db, "authorizedStaff/new-staff"), { role: "ledgerStaff" }));
  await assertFails(updateDoc(doc(db, "authorizedStaff/ledger-1"), { role: "owner" }));
  await assertFails(deleteDoc(doc(db, "authorizedStaff/attendance-1")));
  await assertSucceeds(getDoc(doc(ownerDb(), "authorizedStaff/ledger-1")));
  await assertSucceeds(setDoc(doc(ownerDb(), "authorizedStaff/new-staff"), { role: "attendanceOnly" }));
});

test("Ledger Staff must set their own createdBy in every writable collection", async () => {
  const db = ledgerDb();
  for (const collectionName of ["transactions", "stockistTransactions", "scanBills"]) {
    await assertFails(setDoc(doc(db, collectionName + "/missing-created-by"), { amount: 10 }));
    await assertFails(setDoc(doc(db, collectionName + "/spoofed-created-by"), {
      amount: 10, createdBy: "another-user",
    }));
    await assertSucceeds(setDoc(doc(db, collectionName + "/valid-created-by"), {
      amount: 10, createdBy: "ledger-1",
    }));
  }
});

test("Owner can update and delete staff authorization records", async () => {
  const db = ownerDb();
  await assertSucceeds(updateDoc(doc(db, "authorizedStaff/ledger-1"), {
    role: "attendanceOnly",
  }));
  await assertSucceeds(deleteDoc(doc(db, "authorizedStaff/attendance-1")));
});


test("Explicitly active Ledger Staff retain ledger, stockist, and BillScan access", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "authorizedStaff/ledger-1"), { status: "active" });
  });
  const db = ledgerDb();
  await assertSucceeds(getDoc(doc(db, "transactions/old-record")));
  await assertSucceeds(setDoc(doc(db, "transactions/active-new"), { amount: 11, createdBy: "ledger-1" }));
  await assertSucceeds(setDoc(doc(db, "stockistTransactions/active-new"), { amount: 12, createdBy: "ledger-1" }));
  await assertSucceeds(setDoc(doc(db, "scanBills/active-new"), { total: 13, createdBy: "ledger-1" }));
});

test("Suspended Ledger Staff are denied reads and creates in all ledger collections", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "authorizedStaff/ledger-1"), { status: "suspended" });
  });
  const db = ledgerDb();
  await assertFails(getDoc(doc(db, "transactions/old-record")));
  await assertFails(setDoc(doc(db, "transactions/suspended-new"), { amount: 20, createdBy: "ledger-1" }));
  await assertFails(getDoc(doc(db, "stockistTransactions/any")));
  await assertFails(setDoc(doc(db, "stockistTransactions/suspended-new"), { amount: 20, createdBy: "ledger-1" }));
  await assertFails(getDoc(doc(db, "scanBills/any")));
  await assertFails(setDoc(doc(db, "scanBills/suspended-new"), { total: 20, createdBy: "ledger-1" }));
});

test("Suspended Attendance-only Staff cannot create or read attendance requests", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "authorizedStaff/attendance-1"), { status: "suspended" });
    await setDoc(doc(context.firestore(), "attendanceRequests/attendance-1_2026-12-23_morning"), {
      uid: "attendance-1", date: "2026-12-23", shift: "morning",
      value: "absent", photo: "", review: "pending", submittedAt: new Date(),
    });
  });
  const db = attendanceDb();
  await assertFails(getDoc(doc(db, "attendanceRequests/attendance-1_2026-12-23_morning")));
  await assertFails(setDoc(
    doc(db, "attendanceRequests/attendance-1_2026-12-23_evening"),
    attendanceRequest("attendance-1", "2026-12-23", "evening")
  ));
});

test("Owner retains full access even when a staff account is suspended", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "authorizedStaff/ledger-1"), { status: "suspended" });
  });
  const db = ownerDb();
  await assertSucceeds(getDoc(doc(db, "transactions/old-record")));
  await assertSucceeds(setDoc(doc(db, "transactions/owner-after-suspension"), { amount: 30 }));
  await assertSucceeds(updateDoc(doc(db, "authorizedStaff/ledger-1"), { status: "active" }));
});

test("Staff cannot change their own suspension status", async () => {
  await assertFails(updateDoc(doc(ledgerDb(), "authorizedStaff/ledger-1"), { status: "suspended" }));
  await assertFails(updateDoc(doc(attendanceDb(), "authorizedStaff/attendance-1"), { status: "active" }));
});

test("Legacy staff without status remain active, but unknown explicit status is denied", async () => {
  const legacy = legacyDb();
  await assertSucceeds(setDoc(doc(legacy, "attendanceRequests/legacy-1_2026-12-23_morning"), attendanceRequest("legacy-1")));
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "authorizedStaff/legacy-1"), { status: "paused" });
  });
  await assertFails(setDoc(
    doc(legacy, "attendanceRequests/legacy-1_2026-12-23_evening"),
    attendanceRequest("legacy-1", "2026-12-23", "evening")
  ));
});
