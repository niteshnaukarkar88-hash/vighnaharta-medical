# Staff attendance requests

Insert this block inside the existing `match /databases/{database}/documents` block. It uses the existing `isOwner()` and `isStaff()` functions. Keep existing rules for the ledger and attendance records. Review overlapping matches, because a broad grant also applies to this collection.

```
match /attendanceRequests/{requestId} {
  allow get: if isOwner() || (isStaff()
    && requestId.matches('^.+_[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    && requestId.split('_[0-9]{4}-[0-9]{2}-[0-9]{2}$')[0] == request.auth.uid);
  allow list: if isOwner();
  allow create: if isStaff()
    && request.resource.data.keys().hasAll(['uid', 'date', 'value', 'photo', 'review', 'submittedAt'])
    && request.resource.data.keys().hasOnly(['uid', 'date', 'value', 'photo', 'review', 'submittedAt'])
    && request.resource.data.uid == request.auth.uid
    && request.resource.data.date is string
    && request.resource.data.date.matches('^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')
    && requestId == request.auth.uid + '_' + request.resource.data.date
    && request.resource.data.value in ['present', 'absent']
    && request.resource.data.photo is string
    && request.resource.data.photo.size() <= 140000
    && request.resource.data.photo.matches('^data:image/jpeg;base64,[A-Za-z0-9+/=]+
    && request.resource.data.submittedAt == request.time;
  allow update: if isOwner()
    && resource.data.review == 'pending'
    && request.resource.data.review == 'approved'
    && request.resource.data.reviewedAt == request.time
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['review', 'reviewedAt']);
}
```

Before publishing the web branch, verify against the configured Firestore rules with test accounts: authorized staff can create one request per UID and date and can read only their own request by ID. Staff cannot list requests, approve, overwrite an existing request, or write owner attendance records. The owner can list pending requests and approve one while writing the existing attendance record in the same transaction. A conflicting saved attendance value must abort approval. Confirm the rest of the active database rules still enforce their existing permissions.

After rules and the web branch are deployed, the employee entry point is `index.htm#self-attendance`. Use an existing authorized staff login. The owner selects the corresponding employee record and approves from the daily attendance tab.
)
    && request.resource.data.review == 'pending'
    && request.resource.data.submittedAt == request.time;
  allow update: if isOwner()
    && resource.data.review == 'pending'
    && request.resource.data.review == 'approved'
    && request.resource.data.reviewedAt == request.time
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['review', 'reviewedAt']);
}
```

Before publishing the web branch, verify against the configured Firestore rules with test accounts: authorized staff can create one request per UID and date and can read only their own request by ID. Staff cannot list requests, approve, overwrite an existing request, or write owner attendance records. The owner can list pending requests and approve one while writing the existing attendance record in the same transaction. A conflicting saved attendance value must abort approval. Confirm the rest of the active database rules still enforce their existing permissions.

After rules and the web branch are deployed, the employee entry point is `index.htm#self-attendance`. Use an existing authorized staff login. The owner selects the corresponding employee record and approves from the daily attendance tab.

Photo rollout check: submit a test photo from a staff account, check that a different staff account cannot read it, and confirm it opens in the owner's approval card. The photo is required for new requests, is resized as JPEG in the browser, and is saved on the request document. The sharing control sends only the entry URL. Confirm the intended photo retention and access policy before collecting real photos.
