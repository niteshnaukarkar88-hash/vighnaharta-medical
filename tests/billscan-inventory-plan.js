// Pure, side-effect-free BillScan purchase inventory planner.
// This module does not access Firestore or change stock. The caller must use
// its plan inside the same transaction that creates scanBills/{billId}.
const norm = value => String(value ?? '').trim().normalize('NFKC').toLocaleUpperCase('en-IN').replace(/\s+/g, ' ');

function batchKey(item) {
  return [norm(item.name), norm(item.batch), String(item.expiry ?? '').trim()].join('~');
}

function batchDocumentId(key) {
  return 'batch-' + Array.from(new TextEncoder().encode(key))
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function planPurchaseBatchUpdates(items, sourceBillId) {
  if (!Array.isArray(items) || !items.length) throw new Error('Purchase items are required');
  if (!sourceBillId || typeof sourceBillId !== 'string') throw new Error('A stable source bill ID is required');

  const grouped = new Map();
  for (const item of items) {
    const name = String(item.name ?? '').trim();
    const batch = String(item.batch ?? '').trim();
    const expiry = String(item.expiry ?? '').trim();
    if (!name || !batch || !/^\d{4}-(0[1-9]|1[0-2])$/.test(expiry)) {
      throw new Error('Every inventory line needs medicine name, batch and YYYY-MM expiry');
    }

    const quantity = Number(item.quantity);
    const freePacks = Number(item.freePacks ?? 0);
    const packFactor = Number(item.packFactor ?? 1);
    const purchaseRate = item.purchaseRate == null || item.purchaseRate === '' ? null : Number(item.purchaseRate);
    const mrpUnit = item.mrpUnit == null || item.mrpUnit === '' ? null : Number(item.mrpUnit);
    if (!Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(freePacks) || freePacks < 0 ||
        !Number.isFinite(packFactor) || packFactor <= 0 ||
        (purchaseRate !== null && (!Number.isFinite(purchaseRate) || purchaseRate < 0)) ||
        (mrpUnit !== null && (!Number.isFinite(mrpUnit) || mrpUnit < 0))) {
      throw new Error('Invalid quantity, pack factor, purchase rate or MRP');
    }

    const billedUnits = quantity * packFactor;
    const freeUnits = freePacks * packFactor;
    const units = billedUnits + freeUnits;
    const purchaseValue = purchaseRate === null ? null : quantity * purchaseRate;
    const key = batchKey({ name, batch, expiry });
    const previous = grouped.get(key);
    if (previous && previous.mrpUnit !== mrpUnit) {
      throw new Error('Same medicine batch has conflicting MRP values');
    }
    if (previous && ((previous.purchaseRateMissing && purchaseRate !== null) ||
                     (!previous.purchaseRateMissing && purchaseRate === null))) {
      throw new Error('Same medicine batch has incomplete purchase-rate values');
    }
    const row = previous ?? {
      id: batchDocumentId(key), key, medicineName: name, normalizedName: norm(name),
      batch, expiry, billedUnits: 0, freeUnits: 0, units: 0,
      purchaseValue: 0, purchaseRateMissing: purchaseRate === null, mrpUnit,
    };
    row.billedUnits += billedUnits;
    row.freeUnits += freeUnits;
    row.units += units;
    if (purchaseValue !== null) row.purchaseValue += purchaseValue;
    grouped.set(key, row);
  }

  return [...grouped.values()].map(({ purchaseRateMissing, ...row }) => ({
    ...row,
    unitCost: row.purchaseValue > 0 && row.units > 0 ? row.purchaseValue / row.units : null,
    sourceBillId,
  }));
}
