import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isVerifiedAdminUser,
  canManageTrip,
  buildResolvedUserProfile,
} from './authUtils';
import type { User } from '../types/user';

const baseUser: User = {
  id: 'u-1',
  name: 'Normal Traveler',
  email: 'traveler@example.com',
  avatarUrl: '',
  bio: '',
  isVerified: false,
  role: 'user',
  authProvider: 'password',
  memberSince: '2026',
  contacts: { whatsapp: '', viber: '', telegram: '', preferred: 'whatsapp' },
  tripsCount: 0,
  languages: ['English'],
};

test('isVerifiedAdminUser strictly grants admin only for verified admin identities and tokens', () => {
  // Never trust demo users or names containing admin
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, name: 'Admin Uncle', role: 'admin', authProvider: 'demo' },
      { uid: 'u-1', email: 'luukyone.app@gmail.com', emailVerified: true },
      'some-token'
    ),
    false
  );

  // Never trust unverified email claiming to be primary admin
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com' },
      { uid: 'u-1', email: 'luukyone.app@gmail.com', emailVerified: false }
    ),
    false
  );

  // Previous owner email no longer receives automatic primary admin status
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'thureinlynn.mm@gmail.com', authProvider: 'google' },
      { uid: 'u-1', email: 'thureinlynn.mm@gmail.com', emailVerified: true }
    ),
    false
  );

  // Accepts verified primary admin email
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com', authProvider: 'google' },
      { uid: 'u-1', email: 'LUUKYONE.APP@gmail.com', emailVerified: true }
    ),
    true
  );

  // Accepts Firestore-backed admin role for matching authenticated UID
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, role: 'admin', authProvider: 'password' },
      { uid: 'u-1', email: 'ops@example.com', emailVerified: false }
    ),
    true
  );

  // Rejects tokenless admin_token user; accepts with token
  assert.equal(
    isVerifiedAdminUser({ ...baseUser, role: 'admin', authProvider: 'admin_token' }, null, ''),
    false
  );
  assert.equal(
    isVerifiedAdminUser({ ...baseUser, role: 'admin', authProvider: 'admin_token' }, null, 'hmac.token'),
    true
  );
});

test('canManageTrip grants access to trip owner or verified admin only', () => {
  const trip = { userId: 'owner-1' };

  assert.equal(canManageTrip({ ...baseUser, id: 'owner-1' }, trip), true);
  assert.equal(canManageTrip({ ...baseUser, id: 'other-2' }, trip), false);
  assert.equal(
    canManageTrip(
      { ...baseUser, id: 'admin-9', role: 'admin', authProvider: 'admin_token' },
      trip,
      { serverAdminToken: 'valid-token' }
    ),
    true
  );
});

test('buildResolvedUserProfile promotes or preserves verified admin role safely', () => {
  const promoted = buildResolvedUserProfile({
    uid: 'uid-admin',
    email: 'luukyone.app@gmail.com',
    displayName: 'LuuKyone',
    avatarUrl: 'https://example.com/a.png',
    createdAt: '2026-01-01T00:00:00.000Z',
    memberSince: '2026',
    authProvider: 'google',
    isGoogleVerified: true,
    isAdminVerified: true,
  });
  assert.equal(promoted.role, 'admin');

  const regular = buildResolvedUserProfile({
    uid: 'uid-user',
    email: 'member@example.com',
    displayName: 'Member',
    avatarUrl: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    memberSince: '2026',
    authProvider: 'password',
    isAdminVerified: false,
  });
  assert.equal(regular.role, 'user');
});
