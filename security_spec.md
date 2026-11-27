# Security Specification & Invariants

## 1. Data Invariants
1. **Private User Isolation**: `/users/{userId}` can only be read, created, or updated by `request.auth.uid == userId`. Collection listing is disabled (`allow list: if false`).
2. **Property Ownership**: Only verified authenticated users can create a property, and `incoming().ownerId` must strictly equal `request.auth.uid`. Only the property owner can list, update, or delete their property. Tenants with an active membership can `get` the property document by ID, never `list` properties they do not own.
3. **Access Code Confidentiality**: `/accessCodes/{code}` allows single-document `get` only (to validate a known code) and forbids `list` (`allow list: if false`). Only the verified owner of the referenced `propertyId` can create, update, or delete an access code.
4. **Verified Tenant Membership**: A tenant cannot create `/memberships/{membershipId}` unless `membershipId == propertyId + "_" + request.auth.uid`, `tenantUid == request.auth.uid`, `status == "active"`, and an active `/accessCodes/{accessCode}` exists pointing to the exact same `propertyId` and `ownerId`.
5. **Unit Integrity**: Units under `/units/{unitId}` can only be created, listed, updated, or deleted by the verified `ownerId` of the referenced `propertyId`.
6. **Payment Request & Monthly Ledger Integrity**:
   - A tenant can only create a `pending` payment request (`reviewedAt == null`, `recordedDate == ""`, `ownerNote == ""`, `totalAmount == rentAmount + gasAmount + wasaAmount > 0`) for a property where they hold an `active` membership, and `ownerId` must match the property's true `ownerId`.
   - An owner can create a direct `accepted` payment record only for their own property (`ownerId == request.auth.uid`) with `recordedDate` matching `YYYY-MM-DD` and `requestedAt == request.time && reviewedAt == request.time`.
   - Once a payment request reaches `'accepted'` or `'rejected'`, it is terminally locked against further updates or deletion by anyone.
   - While `'pending'`, only the property `ownerId` can transition `status` to `'accepted'` or `'rejected'`, modifying only `['status', 'reviewedAt', 'recordedDate', 'ownerNote']`.
   - Zero `get()` or `exists()` calls appear inside any `allow list` rule; all `allow list` rules evaluate `resource.data` directly against `request.auth.uid`.
7. **Delegated Moderator / Admin RBAC Integrity**: Only the property owner (`existing().ownerId == request.auth.uid`) can assign or revoke `'moderator'` or `'admin'` roles on `/memberships/{membershipId}`. Tenants cannot self-promote on `create` or `update`.
8. **Maintenance Cost & Receipt Bounds**: Only active `'moderator'` or `'admin'` members (verified against `/memberships/{propertyId}_{uid}` with matching `role`) or the property owner can create `/maintenanceCosts/{costId}`. Receipt image data URLs are strictly size-capped (`<= 280000` bytes) and regex-validated as base64 image payloads. Once approved or rejected by the owner, maintenance cost entries are terminally locked against mutation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Result in PERMISSION_DENIED)
1. **Unauthenticated Property Read/Write**: Any request with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified == false` attempting to create a property or payment -> `PERMISSION_DENIED`.
3. **Access Code Enumeration (`list`)**: Authenticated tenant attempting `list` on `/accessCodes` -> `PERMISSION_DENIED`.
4. **Property Spoofing**: Owner A attempting to create `/properties/p1` with `ownerId: "ownerB"` -> `PERMISSION_DENIED`.
5. **Membership Bypass (No/Fake Code)**: Tenant attempting to create `/memberships/p1_tenantA` with a non-existent or inactive `accessCode` -> `PERMISSION_DENIED`.
6. **Membership ID Spoofing**: Tenant A attempting to create `/memberships/randomId` instead of `p1_tenantA` -> `PERMISSION_DENIED`.
7. **Self-Accepting Payment (Tenant Privilege Escalation)**: Tenant attempting to create a `/paymentRequests/req1` with `status: "accepted"` -> `PERMISSION_DENIED`.
8. **Cross-Owner Spoofing**: Tenant creating `/paymentRequests/req1` with `ownerId` set to an accomplice instead of the real property owner -> `PERMISSION_DENIED`.
9. **Math Tampering**: Tenant creating `/paymentRequests/req1` where `totalAmount != rentAmount + gasAmount + wasaAmount` or negative values -> `PERMISSION_DENIED`.
10. **Terminal State Mutation**: Owner or Tenant attempting to modify a payment request whose `existing().status == "accepted"` -> `PERMISSION_DENIED`.
11. **Shadow / Ghost Field Injection**: User attempting to add an undeclared field like `isAdmin: true` or `bypass: true` on any create or update -> `PERMISSION_DENIED`.
12. **Resource Poisoning (Oversized Strings / Bad IDs)**: User injecting a 2KB string into `note`, `name`, or document ID -> `PERMISSION_DENIED`.
