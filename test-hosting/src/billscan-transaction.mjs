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
  stockMovements = [],
}) {
  const assertCurrent = () => {
    if (!token || !sessionManager?.isCurrent(token) || token.uid !== getCurrentUserUid()) {
      throw new Error('लॉगिन सत्र बदलले. बिल सेव्ह थांबवले.');
    }
  };

  assertCurrent();
  if (!Array.isArray(stockMovements)) throw new Error('Stock movement डेटा चुकीचा आहे');
  if (stockMovements.length) {
    const kind = billData?.kind;
    if (kind !== 'purchase' && kind !== 'sale') throw new Error('या बिल प्रकारासाठी Stock बदल अनुमत नाही');
    const seenMedicineKeys = new Set();
    const seenMovementIds = new Set();
    for (const movement of stockMovements) {
      const expectedDelta = kind === 'purchase' ? 1 : -1;
      if (!movement || typeof movement.medicineKey !== 'string' || !movement.medicineKey ||
          typeof movement.movementId !== 'string' || !movement.movementId ||
          !Number.isSafeInteger(movement.units) || movement.units <= 0 ||
          !Number.isSafeInteger(movement.delta) || movement.delta !== expectedDelta * movement.units ||
          movement.sourceBillId !== billId ||
          movement.sourceType !== (kind === 'purchase' ? 'billscan-purchase' : 'billscan-sale')) {
        throw new Error('Stock movement तपशील बिलाशी जुळत नाहीत');
      }
      if (seenMedicineKeys.has(movement.medicineKey) || seenMovementIds.has(movement.movementId)) {
        throw new Error('एकाच बिलात Medicine Stock नोंद पुन्हा आली आहे');
      }
      seenMedicineKeys.add(movement.medicineKey);
      seenMovementIds.add(movement.movementId);
    }
  }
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

    const stockWrites = [];
    for (const movement of stockMovements) {
      const stockRef = doc(db, 'medicineStock', movement.medicineKey);
      const movementRef = doc(db, 'stockMovements', movement.movementId);
      const [existingMovement, existingStock] = await Promise.all([tx.get(movementRef), tx.get(stockRef)]);
      if (existingMovement.exists()) throw new Error('या बिलाची Stock नोंद आधीच तयार आहे');
      const currentUnits = existingStock.exists() ? Number(existingStock.data().units ?? 0) : 0;
      if (!Number.isSafeInteger(currentUnits) || currentUnits < 0) throw new Error('सध्याचा Stock डेटा तपासणे आवश्यक आहे');
      const nextUnits = currentUnits + Number(movement.delta);
      if (!Number.isSafeInteger(nextUnits) || nextUnits < 0) throw new Error('पुरेसा Stock उपलब्ध नाही. विक्री सेव्ह करता येणार नाही.');
      stockWrites.push({stockRef,movementRef,movement,nextUnits});
    }
    assertCurrent();

    tx.set(billRef, {
      ...billData,
      createdBy: token.uid,
      updatedAt: serverTimestamp(),
    });
    if (ledgerRef && ledgerData) tx.set(ledgerRef, ledgerData);
    for (const {stockRef,movementRef,movement,nextUnits} of stockWrites) {
      tx.set(stockRef, {
        medicineName: movement.medicineName,
        normalizedName: movement.normalizedName,
        units: nextUnits,
        updatedAt: serverTimestamp(),
      }, {merge:true});
      tx.set(movementRef, {
        ...movement,
        resultingUnits: nextUnits,
        createdBy: token.uid,
        createdAt: serverTimestamp(),
      });
    }
  });

  assertCurrent();
}
