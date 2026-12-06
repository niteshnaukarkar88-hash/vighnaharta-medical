# Staff attendance requests

In Firebase Console → Firestore Database → Rules, insert this block inside the existing `match /databases/{database}/documents` block. Keep the existing rules and the `isOwner()` and `isStaff()` helpers. Check for overlapping grants before publishing.

```
match /attendanceRequests/{requestId} {
  allow get: if isOwner() || (isStaff()
    && requestId.matches('^.+_[0-9]{4}-[0-9]{2}-[0-9]{2}_(morning|evening)$')
    && requestId.split('_[0-9]{4}-[0-9]{2}-[0-9]{2}_(morning|evening)$')[0] == request.auth.uid);
  allow list: if isOwner();
  allow create: if isStaff()
    && request.resource.data.keys().hasAll(['uid', 'date', 'shift', 'value', 'photo', 'review', 'submittedAt'])
    && request.resource.data.keys().hasOnly(['uid', 'date', 'shift', 'value', 'photo', 'review', 'submittedAt'])
    && request.resource.data.uid == request.auth.uid
    && request.resource.data.date is string
    && request.resource.data.date.matches('^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$')
    && request.resource.data.shift in ['morning', 'evening']
    && requestId == request.auth.uid + '_' + request.resource.data.date + '_' + request.resource.data.shift
    && request.resource.data.value in ['present', 'absent']
    && request.resource.data.photo is string
    && request.resource.data.photo.size() <= 140000
    && ((request.resource.data.value == 'present'
        && request.resource.data.photo.matches('^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'))
      || (request.resource.data.value == 'absent' && request.resource.data.photo == ''))
    && request.resource.data.review == 'pending'
    && request.resource.data.submittedAt == request.time;
  allow update: if isOwner()
    && resource.data.review == 'pending'
    && request.resource.data.review == 'approved'
    && request.resource.data.reviewedAt == request.time
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['review', 'reviewedAt']);
}
```

The rule block passed 14 permission assertions in the local emulator with synthetic accounts. Review the full production rules before publishing. After applying the rules and deploying the web changes, verify both shifts, the camera photo, cross-staff access, and owner approval with test accounts. Then the staff entry point is `index.htm#self-attendance`.
