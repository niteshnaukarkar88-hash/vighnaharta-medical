# BillScan purchase inventory update — test-branch design

Status: planning/test scaffold only. No Firestore writes and no production data changes.

## Existing facts
- BillScan parses each line into `name`, `batch`, `expiry`, `quantity`, `packFactor`, `freePacks`, `purchaseRate`, `mrpUnit`, `saleRate`, `units`, `costTotal`, and `unitCost`.
- `units = (quantity + freePacks) * packFactor`.
- Purchase rate is per billed pack; free packs add stock but do not add purchase cost.
- Current Save writes `scanBills/{billId}` and optionally `stockistTransactions/{billId}`. It does not update medicine inventory.
- Existing `stockistTransactions` is a supplier financial ledger, not a medicine batch collection.

## Proposed batch document
Collection: `medicineBatches` (new; not yet created).

Document ID: deterministic UTF-8 hex encoding of normalized medicine name + batch + expiry. This makes repeated lines for the same batch converge to one document.

Fields:
- `medicineName`, `normalizedName`, `batch`, `expiry`
- `availableUnits` (initially received units; future sale flow must decrement)
- `billedUnits`, `freeUnits`
- `purchaseValue`, `unitCost`, `mrpUnit`
- `sourceBillIds` or an immutable stock-movement subcollection for auditability
- `createdAt`, `updatedAt`, `createdBy`

## Safe purchase-save transaction (not implemented yet)
1. Validate the bill and require every stock-affecting line to have medicine, batch, valid YYYY-MM expiry, positive quantity and pack factor.
2. Build and validate the pure batch plan before starting the transaction.
3. In one Firestore transaction, read `scanBills/{billId}`, all affected batch documents, and an idempotency/movement marker for this source bill.
4. Abort if the bill or movement marker already exists.
5. Create the scan register row, optional supplier ledger row, batch increments, and movement marker atomically.
6. Do not update stock for sale, return, or collection until their own rules and tests exist.

## Required follow-up before integration
- Add emulator tests for atomicity, duplicate invoice, duplicate movement, concurrent saves, batch merge, and Owner/Staff authorization.
- Extend the draft Firestore rules for `medicineBatches` and movement records; keep rules draft-only.
- Decide whether stock movements should be immutable documents rather than arrays on batch documents (recommended for audit trail).
- Confirm existing staff roles and expected inventory visibility before allowing any staff reads/writes.

## Explicit non-goals
- No production branch deployment.
- No live Firestore rules deployment.
- No migration or modification of existing real records.
- No sales stock deduction in this change.
