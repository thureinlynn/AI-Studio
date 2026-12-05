import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isVerifiedAdminUser,
  isVerifiedCargoUser,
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

test('isVerifiedAdminUser grants admin EXCLUSIVELY to verified luukyone.app@gmail.com', () => {
  // Never trust demo users even if email/role matches
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com', name: 'Admin Uncle', role: 'admin', authProvider: 'demo' },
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

  // Other Google login accounts NEVER get admin even if user.role === 'admin'
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'other.google.user@gmail.com', role: 'admin', authProvider: 'google' },
      { uid: 'u-1', email: 'other.google.user@gmail.com', emailVerified: true }
    ),
    false
  );

  // Previous owner email NEVER gets admin even if user.role === 'admin'
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'thureinlynn.mm@gmail.com', role: 'admin', authProvider: 'google' },
      { uid: 'u-1', email: 'thureinlynn.mm@gmail.com', emailVerified: true }
    ),
    false
  );

  // Accepts verified exclusive admin email (luukyone.app@gmail.com)
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com', authProvider: 'google' },
      { uid: 'u-1', email: 'LUUKYONE.APP@gmail.com', emailVerified: true }
    ),
    true
  );

  // Rejects tokenless admin_token or wrong-email admin_token; accepts only luukyone.app@gmail.com with token
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com', role: 'admin', authProvider: 'admin_token' },
      null,
      ''
    ),
    false
  );
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'other@gmail.com', role: 'admin', authProvider: 'admin_token' },
      null,
      'hmac.token'
    ),
    false
  );
  assert.equal(
    isVerifiedAdminUser(
      { ...baseUser, email: 'luukyone.app@gmail.com', role: 'admin', authProvider: 'admin_token' },
      null,
      'hmac.token'
    ),
    true
  );
});

test('canManageTrip grants access to trip owner or verified exclusive admin only', () => {
  const trip = { userId: 'owner-1' };

  assert.equal(canManageTrip({ ...baseUser, id: 'owner-1' }, trip), true);
  assert.equal(
    canManageTrip(
      { ...baseUser, id: 'other-2', email: 'other.google@gmail.com', role: 'admin', authProvider: 'google' },
      trip,
      { firebaseUser: { uid: 'other-2', email: 'other.google@gmail.com', emailVerified: true } }
    ),
    false
  );
  assert.equal(
    canManageTrip(
      { ...baseUser, id: 'admin-9', email: 'luukyone.app@gmail.com', role: 'admin', authProvider: 'admin_token' },
      trip,
      { serverAdminToken: 'valid-token' }
    ),
    true
  );
});

test('buildResolvedUserProfile strictly reserves admin role for luukyone.app@gmail.com', () => {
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

  // Even if existingData has stale role='admin', other emails resolve to 'user'
  const otherGoogleUser = buildResolvedUserProfile({
    uid: 'uid-other',
    email: 'other.user@gmail.com',
    displayName: 'Other User',
    avatarUrl: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    memberSince: '2026',
    existingData: { role: 'admin' },
    authProvider: 'google',
    isGoogleVerified: true,
    isAdminVerified: true,
  });
  assert.equal(otherGoogleUser.role, 'user');
});

test('isVerifiedCargoUser verifies scoped Cargo Service sessions and isVerifiedAdminUser rejects cargo tokens', () => {
  const cargoUser: User = {
    ...baseUser,
    id: 'cargo:khint-power',
    email: 'ops@khintpower.com',
    role: 'cargo',
    authProvider: 'cargo_token',
    cargoPartnerId: 'khint-power',
  };

  assert.equal(isVerifiedCargoUser(cargoUser, 'cargo.hmac.token', 'khint-power'), true);
  assert.equal(isVerifiedCargoUser(cargoUser, 'cargo.hmac.token', 'KHINT-POWER'), true);
  assert.equal(isVerifiedCargoUser(cargoUser, 'cargo.hmac.token', 'other-service'), false);
  assert.equal(isVerifiedCargoUser(cargoUser, '', 'khint-power'), false);
  assert.equal(isVerifiedCargoUser(baseUser, 'cargo.hmac.token', 'khint-power'), false);

  // Even if someone spoofs exclusive admin email on a cargo session, isVerifiedAdminUser returns false
  assert.equal(
    isVerifiedAdminUser(
      { ...cargoUser, email: 'luukyone.app@gmail.com' },
      null,
      'some-token'
    ),
    false
  );
});

