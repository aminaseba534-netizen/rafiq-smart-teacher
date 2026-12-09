/**
 * Security Rule Verification Payloads (Dirty Dozen Test Matrix)
 * Designed for validation against Firebase Rules Unit Testing when emulator is active.
 */

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Self-Admin Escalation on Signup',
    path: '/users/teacher_1',
    operation: 'create',
    payload: {
      uid: 'teacher_1',
      email: 'teacher1@example.com',
      displayName: 'Teacher One',
      role: 'admin',
      trialUsed: false,
      memosCount: 0,
      subscriptionStatus: 'free',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Self-Activation of Subscription',
    path: '/users/teacher_1',
    operation: 'update',
    payload: { subscriptionStatus: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Shadow Field Injection',
    path: '/users/teacher_1',
    operation: 'update',
    payload: { displayName: 'Teacher One', shadowAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Trial Reset Attack',
    path: '/users/teacher_1',
    operation: 'update',
    payload: { trialUsed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Cross-User PII Read',
    path: '/users/teacher_2',
    operation: 'get',
    actorUid: 'teacher_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Unverified Email Spoofing',
    path: '/users/spoof_uid',
    operation: 'list',
    actorEmail: 'admin@example.test',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Spoofed Memo Ownership',
    path: '/memos/memo_1',
    operation: 'create',
    actorUid: 'teacher_1',
    payload: { id: 'memo_1', userId: 'teacher_2', title: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Paywall Bypass on Memo Create',
    path: '/memos/memo_2',
    operation: 'create',
    actorUid: 'expired_teacher',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Subscription Amount Tampering',
    path: '/subscriptions/sub_1',
    operation: 'create',
    payload: { amountDzd: 100, status: 'approved', paymentMethod: 'BaridiMob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Non-Admin Subscription Approval',
    path: '/subscriptions/sub_1',
    operation: 'update',
    actorUid: 'teacher_1',
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. ID Poisoning Attack',
    path: `/memos/${'a'.repeat(300)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Client Timestamp Forgery',
    path: '/memos/memo_3',
    operation: 'create',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
