# Staff onboarding without billing changes

New accounts created by this branch have an owner-written `authorizedStaff/{uid}` document with `role: "attendanceOnly"`. Add the following helper inside the existing Firestore database match block. It uses the existing `isStaff()` helper.

```firestore
function isLedgerStaff() {
  return isStaff()
    && get(/databases/$(database)/documents/authorizedStaff/$(request.auth.uid))
      .data.get('role', '') != 'attendanceOnly';
}
```

In the active rules for `transactions` and `stockistTransactions`, use `isLedgerStaff()` in place of the staff clause in read/create grants. Preserve existing owner clauses and owner-only update/delete rules. Check every overlapping match for a broader grant. Only the owner may write authorization documents. Keep the attendance rules that allow an authorized employee to submit and read only their own requests.

Before merging: verify the actual deployed rules, then test that a newly provisioned attendance-only account can sign in, submit its own attendance and see its status, but cannot read or create ledger entries or read another employee's request. Verify owner access and any existing staff accounts. Review browser and network errors with a test account. The initial password is displayed to the owner once and is deliberately excluded from the share message. This draft does not implement first-login password rotation or recovery for generated IDs.
