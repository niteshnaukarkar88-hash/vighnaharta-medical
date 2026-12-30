# Simple quantity-based medicine stock — design proposal

Status: design only. Not implemented. No Firestore writes, migrations, rule changes, or production changes.

## Confirmed current data model

- `stockistTransactions` is the supplier financial ledger (purchase amount, payment, opening balance). It is not medicine inventory.
- `scanBills` stores BillScan documents and their parsed `items`.
- A BillScan purchase can atomically create `scanBills/{billId}` and an optional linked `stockistTransactions/{billId}` record.
- The current BillScan Save transaction does not update a medicine stock collection.
- The existing `billscan-inventory-plan` test scaffold models batch and expiry; this does not match the requested simple quantity-only inventory scope and must not be wired into Save.

## User-approved scope

Track medicine quantities only. Do not require or automate batch number, expiry date, batch valuation, expiry alerts, or batch-level stock.

Example:
`opening 100 + purchase 50 - sale 30 = current stock 120`.

## Proposed minimal data model (subject to review)

### `medicineStock/{medicineKey}`
- `medicineKey`: deterministic normalized medicine-name key
- `medicineName`: display name
- `availableUnits`: current quantity in individual units
- `updatedAt`, `updatedBy`

### `stockMovements/{movementId}`
One immutable movement per source bill, with:
- `sourceType`: `billscan-purchase` or `billscan-sale`
- `sourceBillId`: BillScan ID
- `createdBy`, `createdAt`
- `items`: normalized medicine key/name, signed unit delta, and source line index

Use a deterministic movement ID derived from source type and bill ID so retries cannot apply the same bill twice. Keep the movement as an audit record; do not overwrite or delete it during ordinary edits.

## Quantity conversion

For a BillScan line, the existing parser computes:
`units = (quantity + freePacks) * packFactor`.

- Purchase: add positive `units` to `availableUnits`.
- Sale: subtract `units` from `availableUnits`.
- Collection: no stock movement.
- Do not infer missing pack factors or quantities. Reject a stock update when line quantity cannot be confidently converted to units.
- Do not deduct stock below zero unless a separate, explicit business rule is approved.

## Transaction and security requirements

1. Validate the current Owner/Staff session and role before starting.
2. Build and validate all medicine deltas before the Firestore transaction.
3. In one Firestore transaction, read the BillScan document, deterministic movement marker, and all affected medicine stock documents before writing anything.
4. Reject duplicate bill or movement marker; do not apply stock a second time.
5. Atomically write the BillScan document, optional supplier/customer ledger entry, medicine stock increments/decrements, and immutable movement marker.
6. If any item fails validation or any write is denied, the whole transaction must roll back.
7. Draft Firestore rules must restrict inventory writes to the intended authorized roles and preserve Owner/Staff data isolation.
8. Concurrent purchase/sale attempts must use transaction reads to avoid lost updates.

## Required tests before integration

- Purchase increases quantity, including free units.
- Sale decreases quantity.
- Collection leaves quantity unchanged.
- Same medicine name with spacing/case differences maps to one key.
- Multiple lines for the same medicine combine safely.
- Duplicate Save does not apply stock twice.
- Concurrent saves do not lose increments.
- Insufficient stock is rejected if negative inventory remains disallowed.
- Invalid/missing quantity or pack factor is rejected without partial writes.
- Unauthorized role is denied atomically.
- Owner/Staff cache and offline pending writes remain isolated.
- Existing supplier ledger totals and BillScan register remain unchanged in meaning.

## Not included

- Batch/expiry tracking or automation.
- Automatic inventory migration from old supplier financial transactions.
- Production rules deployment or production data updates.
- Sales deductions from generic amount-only ledger entries: an itemized sale source is required to know which medicine quantities to decrement.

## Current blocker before implementation

The app does not currently expose a clearly established medicine master/current-stock collection in the inspected main entry point. Confirm the preferred medicine naming/duplicate policy and whether a medicine master should be created as part of this feature before adding a new Firestore collection. Until then, keep this as a design proposal only.
