import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAvatarUrl,
  isAuthenticPhotoUrl,
  isGoogleVerifiedUser,
  getDicebearAvatar,
  UNCLE_AVATAR_URL,
} from './userUtils';

test('isAuthenticPhotoUrl detects Google and data URLs', () => {
  assert.equal(isAuthenticPhotoUrl('https://lh3.googleusercontent.com/a/abc=s96-c'), true);
  assert.equal(isAuthenticPhotoUrl('data:image/png;base64,AAA'), true);
  assert.equal(isAuthenticPhotoUrl('https://api.dicebear.com/7.x/avataaars/svg?seed=u1'), false);
  assert.equal(isAuthenticPhotoUrl(''), false);
});

test('isGoogleVerifiedUser detects Google login accounts and excludes plain email accounts', () => {
  assert.equal(isGoogleVerifiedUser({ authProvider: 'google', isGoogleVerified: true }), true);
  assert.equal(isGoogleVerifiedUser({ authProvider: 'google' }), true);
  assert.equal(
    isGoogleVerifiedUser({ avatarUrl: 'https://lh3.googleusercontent.com/a/abc=s96-c' }),
    true
  );
  assert.equal(isGoogleVerifiedUser({ email: 'alice@gmail.com', authProvider: 'password' }), false);
  assert.equal(isGoogleVerifiedUser({ email: 'alice@gmail.com' }), false);
  assert.equal(isGoogleVerifiedUser(null), false);
});

test('normalizeAvatarUrl preserves authentic Google photo even for admin users', () => {
  const googlePhoto = 'https://lh3.googleusercontent.com/a/ACg8ocK123=s96-c';
  const adminUser = { id: 'uid-1', email: 'luukyone.app@gmail.com', name: 'LuuKyone Admin', avatarUrl: googlePhoto };

  assert.equal(normalizeAvatarUrl(googlePhoto, 'uid-1', adminUser), googlePhoto);
  assert.equal(normalizeAvatarUrl(googlePhoto, 'uid-1'), googlePhoto);
});

test('normalizeAvatarUrl resolves consistent uncle avatar for admin without Google photo', () => {
  const adminUser = { id: 'uid-1', email: 'luukyone.app@gmail.com', name: 'Admin' };
  const dicebear = getDicebearAvatar('uid-1');

  assert.equal(normalizeAvatarUrl(dicebear, 'uid-1', adminUser), UNCLE_AVATAR_URL);
  assert.equal(normalizeAvatarUrl('/uncle_avatar.svg', 'uid-1', adminUser), UNCLE_AVATAR_URL);
  assert.equal(normalizeAvatarUrl(undefined, 'uid-1', { name: 'Admin' }), UNCLE_AVATAR_URL);
});

test('normalizeAvatarUrl produces identical avatar across card, detail, and profile for regular users', () => {
  const uid = 'firebase-uid-123';
  const userObj = { id: uid, email: 'alice@gmail.com', name: 'Alice' };
  const expected = getDicebearAvatar(uid);

  const onHeader = normalizeAvatarUrl(expected, uid, userObj);
  const onProfile = normalizeAvatarUrl(expected, uid, userObj);
  const onCard = normalizeAvatarUrl(expected, uid, { name: 'Alice', avatarUrl: expected });
  const onPublicProfile = normalizeAvatarUrl(undefined, uid, { name: 'Alice' });

  assert.equal(onHeader, expected);
  assert.equal(onProfile, expected);
  assert.equal(onCard, expected);
  assert.equal(onPublicProfile, expected);
});

test('avatar helpers reject SVG data URIs and javascript: schemes', () => {
  assert.equal(isAuthenticPhotoUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
  assert.equal(isAuthenticPhotoUrl('javascript:alert(1)'), false);

  const normalizedJs = normalizeAvatarUrl('javascript:alert(1)', 'uid-safe-1', { id: 'uid-safe-1', name: 'Safe User' });
  assert.equal(normalizedJs, getDicebearAvatar('uid-safe-1'));

  const normalizedProtoRel = normalizeAvatarUrl('//evil.example.com/x.png', 'uid-safe-1', { id: 'uid-safe-1', name: 'Safe User' });
  assert.equal(normalizedProtoRel, getDicebearAvatar('uid-safe-1'));
});
