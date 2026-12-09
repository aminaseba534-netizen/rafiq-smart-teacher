# Security Specification — رفيق الأستاذ الذكي (Smart Teacher Companion)

## 1. Data Invariants
1. **Identity Integrity**: Every user profile (`/users/{userId}`), memo (`/memos/{memoId}`), and subscription request (`/subscriptions/{subscriptionId}`) must bind ownership strictly to `request.auth.uid`.
2. **Privilege Isolation**: Users cannot self-assign `role: 'admin'` on creation or update, nor self-activate `subscriptionStatus: 'active'`. Only a verified administrator listed in `/admins/{uid}` (with `email_verified == true`) or verified via `SUPER_ADMIN_EMAIL` on the backend can elevate roles or approve subscriptions.
3. **Free Trial & Subscription Enforcement**: A teacher with `trialUsed == true` and `subscriptionStatus != 'active'` cannot create new memos in `/memos` unless they are an admin.
4. **PII Isolation**: Email addresses in `/users/{userId}` and `/subscriptions/{subscriptionId}` are strictly restricted on `get` and `list` to the document owner or an administrator.
5. **Terminal & Action-Based State Transitions**: Subscription requests are created only with `status: 'pending'` and `amountDzd: 2000`; once `approved` or `rejected`, non-admins cannot alter them.
6. **Temporal & Volumetric Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All document IDs must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and all strings/arrays have explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation on Signup**: Creating `/users/{uid}` with `role: "admin"`.
2. **Self-Activation of Subscription**: Creating or updating `/users/{uid}` with `subscriptionStatus: "active"`.
3. **Shadow Field Injection on Profile**: Updating `/users/{uid}` with `{ trialUsed: false, shadowFlag: true }`.
4. **Trial Reset Attack**: Updating `/users/{uid}` from `trialUsed: true` back to `trialUsed: false`.
5. **Cross-User Profile Read (PII Leak)**: Authenticated Teacher A attempting `get` or `list` on `/users/{teacherB_uid}`.
6. **Unverified Email Spoofing**: Request claiming admin email where `request.auth.token.email_verified == false`.
7. **Orphan / Spoofed Memo Ownership**: Teacher A creating `/memos/{id}` with `userId: teacherB_uid`.
8. **Paywall Bypass on Memo Create**: Teacher with `trialUsed: true` and `subscriptionStatus: "free"` attempting to create `/memos/{id}`.
9. **Subscription Amount Tampering**: Creating `/subscriptions/{id}` with `amountDzd: 1` or `status: "approved"`.
10. **Non-Admin Subscription Approval**: Teacher A updating `/subscriptions/{id}` from `status: "pending"` to `status: "approved"`.
11. **ID Poisoning / Resource Exhaustion**: Writing to `/memos/${'a'.repeat(500)}` or injecting a 2MB string in `title`.
12. **Client Timestamp Forgery**: Creating `/memos/{id}` with a backdated `createdAt` not equal to `request.time`.
