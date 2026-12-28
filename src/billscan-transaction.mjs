export async function saveBillScanTransaction({
  db,
  runTransaction,
  doc,
  serverTimestamp,
  sessionManager,
  token,
  getCurrentUserUid,
  billId,
  billData,
  ledgerCollection = null,
  ledgerData = null,
}) {
  const assertCurrent = () => {
    if (!token || !sessionManager?.isCurrent(token) || token.uid !== getCurrentUserUid()) {
      throw new Error('लॉगिन सत्र बदलले. बिल सेव्ह थांबवले.');
    }
  };

  assertCurrent();
  const billRef = doc(db, 'scanBills', billId);

  await runTransaction(db, async (tx) => {
    const existing = await tx.get(billRef);
    if (existing.exists()) throw new Error('हे बिल आधीच सेव्ह आहे');
    assertCurrent();

    let ledgerRef = null;
    if (ledgerCollection) {
      ledgerRef = doc(db, ledgerCollection, billId);
      if ((await tx.get(ledgerRef)).exists()) {
        throw new Error('लिंक हिशोब नोंद आधीच आहे');
      }
      assertCurrent();
    }

    tx.set(billRef, {
      ...billData,
      createdBy: token.uid,
      updatedAt: serverTimestamp(),
    });
    if (ledgerRef && ledgerData) tx.set(ledgerRef, ledgerData);
  });

  assertCurrent();
}
