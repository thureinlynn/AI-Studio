import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  verifyFirebaseIdToken,
  sanitizeTripInput,
  sanitizeTripUpdate,
  sanitizeUserInput,
  sanitizeAdminUserUpdate,
  sanitizeUserForClient,
  isServerAdmin,
  isTripOwner,
  isValidTripStatus,
  isValidTripId,
  isValidPartnerId,
  slugifyPartnerId,
  sanitizeHttpUrl,
  sanitizeAssetOrHttpUrl,
  sanitizeCargoPartnerInput,
  sanitizeCargoPartnerOwnerUpdate,
  sanitizeCargoRegistrationInput,
  sanitizeCargoPartnerForPublic,
  resolveAllowedCorsOrigin,
  checkRateLimit,
  findServerDuplicateActiveTrip,
  DEFAULT_FIREBASE_PROJECT_ID,
} from './security.ts';
import {
  hashAdminPassword,
  verifyAdminPassword,
  issueAdminSessionToken,
  verifyAdminSessionToken,
  issueCargoSessionToken,
  verifyCargoSessionToken,
} from './adminAuth.ts';
import {
  saveUser,
  findUserById,
  deleteUserById,
  saveTrip,
  getTripById,
  deleteTripsByUserId,
} from './storage.ts';

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function signTestJwt(
  payload: Record<string, any>,
  privateKey: crypto.KeyObject,
  kid: string = 'test-key-1',
  alg: string = 'RS256'
): string {
  const header = { alg, typ: 'JWT', kid };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${encodedHeader}.${encodedPayload}`);
  signer.end();
  const signature = signer.sign(privateKey);
  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(signature)}`;
}

test('verifyFirebaseIdToken accepts a valid signed Firebase ID token and rejects tampered/expired/wrong-audience tokens', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const certs = { 'test-key-1': publicPem };
  const now = 1_800_000_000;

  const basePayload = {
    iss: `https://securetoken.google.com/${DEFAULT_FIREBASE_PROJECT_ID}`,
    aud: DEFAULT_FIREBASE_PROJECT_ID,
    auth_time: now - 60,
    user_id: 'uid-real-123',
    sub: 'uid-real-123',
    iat: now - 30,
    exp: now + 3600,
    email: 'Traveler@Example.com ',
    email_verified: true,
    name: 'Alice Traveler',
    firebase: { sign_in_provider: 'google.com' },
  };

  const validToken = signTestJwt(basePayload, privateKey);
  const verified = await verifyFirebaseIdToken(`Bearer ${validToken}`, {
    getCerts: async () => certs,
    nowSeconds: now,
  });
  assert.ok(verified);
  assert.equal(verified.uid, 'uid-real-123');
  assert.equal(verified.email, 'traveler@example.com');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.signInProvider, 'google.com');

  // Tampered payload
  const parts = validToken.split('.');
  const spoofedPayload = base64UrlEncode(JSON.stringify({ ...basePayload, sub: 'uid-admin-999' }));
  const tamperedToken = `${parts[0]}.${spoofedPayload}.${parts[2]}`;
  assert.equal(
    await verifyFirebaseIdToken(`Bearer ${tamperedToken}`, { getCerts: async () => certs, nowSeconds: now }),
    null
  );

  // Expired token
  const expiredToken = signTestJwt({ ...basePayload, exp: now - 600 }, privateKey);
  assert.equal(
    await verifyFirebaseIdToken(`Bearer ${expiredToken}`, { getCerts: async () => certs, nowSeconds: now }),
    null
  );

  // Wrong audience
  const wrongAudToken = signTestJwt({ ...basePayload, aud: 'other-project' }, privateKey);
  assert.equal(
    await verifyFirebaseIdToken(`Bearer ${wrongAudToken}`, { getCerts: async () => certs, nowSeconds: now }),
    null
  );

  // Wrong issuer
  const wrongIssToken = signTestJwt({ ...basePayload, iss: 'https://evil.example.com' }, privateKey);
  assert.equal(
    await verifyFirebaseIdToken(`Bearer ${wrongIssToken}`, { getCerts: async () => certs, nowSeconds: now }),
    null
  );

  // Missing token
  assert.equal(await verifyFirebaseIdToken('', { getCerts: async () => certs, nowSeconds: now }), null);
  assert.equal(await verifyFirebaseIdToken(null, { getCerts: async () => certs, nowSeconds: now }), null);
});

test('sanitizeTripInput enforces authenticated uid, strips spoofing flags, and validates bounds', () => {
  const authUser = {
    uid: 'real-user-1',
    email: 'real@example.com',
    name: 'Real User',
    signInProvider: 'password',
  };

  const result = sanitizeTripInput(
    {
      id: 'trip-valid-001',
      userId: 'spoofed-victim-uid',
      departureCity: 'Bangkok\x00',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      lastDropOffDate: '2026-12-01',
      checkOutDate: '2026-12-02',
      weightCapacityKg: 10,
      weightAvailableKg: 8,
      serviceFeeType: 'free',
      announcement: 'Safe\x07 trip note',
      traveler: {
        name: 'Spoofer',
        isVerified: true,
        avatarUrl: 'javascript:alert(1)',
      },
      contacts: {
        whatsapp: '+66812345678',
        facebook: 'https://facebook.com/real',
        phone: '+66 81 234 5678\x00',
        preferred: 'phone',
      },
    },
    authUser
  );

  assert.ok(result.trip);
  assert.equal(result.trip.userId, 'real-user-1');
  assert.equal(result.trip.traveler.isVerified, false);
  assert.equal(result.trip.traveler.avatarUrl, '');
  assert.equal(result.trip.departureCity, 'Bangkok');
  assert.equal(result.trip.announcement, 'Safe trip note');
  assert.equal(result.trip.contacts.phone, '+66 81 234 5678');
  assert.equal(result.trip.contacts.preferred, 'phone');

  // Reject out-of-range weight
  const invalidWeight = sanitizeTripInput(
    {
      departureCity: 'Bangkok',
      arrivalCity: 'Yangon',
      lastDropOffDate: '2026-12-01',
      checkOutDate: '2026-12-02',
      weightAvailableKg: 500,
    },
    authUser
  );
  assert.ok(invalidWeight.error);
  assert.equal(invalidWeight.trip, undefined);

  // Reject invalid payload shape
  assert.ok(sanitizeTripInput(null, authUser).error);
  assert.ok(sanitizeTripInput([], authUser).error);
});

test('sanitizeUserInput enforces authenticated uid and email and blocks malicious avatar URLs', () => {
  const authUser = {
    uid: 'uid-abc',
    email: 'owner@example.com',
    emailVerified: false,
    name: 'Owner Name',
  };

  const { user, error } = sanitizeUserInput(
    {
      id: 'victim-uid',
      email: 'attacker@evil.com',
      isVerified: true,
      avatarUrl: 'data:text/html,<script>alert(1)</script>',
      name: 'Clean Name',
      contacts: { phone: '+95 9 111 2222', preferred: 'phone' },
    },
    authUser
  );

  assert.equal(error, undefined);
  assert.ok(user);
  assert.equal(user.id, 'uid-abc');
  assert.equal(user.email, 'owner@example.com');
  assert.equal(user.isVerified, false);
  assert.equal(user.avatarUrl, '');
  assert.equal(user.contacts?.phone, '+95 9 111 2222');
  assert.equal(user.contacts?.preferred, 'phone');
});

test('ownership, status, ID, URL, CORS, and rate limit guards behave safely', () => {
  assert.equal(isTripOwner({ userId: 'u1' }, 'u1'), true);
  assert.equal(isTripOwner({ userId: 'u1' }, 'u2'), false);
  assert.equal(isTripOwner({ userId: '' }, ''), false);

  assert.equal(isValidTripStatus('active'), true);
  assert.equal(isValidTripStatus('fully_booked'), true);
  assert.equal(isValidTripStatus('hacked'), false);

  assert.equal(isValidTripId('trip-1234_abc'), true);
  assert.equal(isValidTripId('../etc/passwd'), false);

  assert.equal(sanitizeHttpUrl('https://example.com/ok'), 'https://example.com/ok');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('data:image/svg+xml,<svg/>'), '');

  assert.equal(
    resolveAllowedCorsOrigin({ headers: { origin: 'https://luukyone.astronerd.me', host: 'luukyone.astronerd.me' } }),
    'https://luukyone.astronerd.me'
  );
  assert.equal(
    resolveAllowedCorsOrigin({ headers: { origin: 'https://evil-attacker.com', host: 'luukyone.astronerd.me' } }),
    null
  );

  const req = { ip: '203.0.113.5', headers: {} };
  assert.equal(checkRateLimit(req, 'test-bucket', 2, 60_000), true);
  assert.equal(checkRateLimit(req, 'test-bucket', 2, 60_000), true);
  assert.equal(checkRateLimit(req, 'test-bucket', 2, 60_000), false);
});

test('adminAuth hashes passwords with salt+scrypt and signs/verifies HMAC session tokens safely', () => {
  const hash1 = hashAdminPassword('Str0ngAdminPass!');
  const hash2 = hashAdminPassword('Str0ngAdminPass!');
  assert.notEqual(hash1, hash2);
  assert.equal(verifyAdminPassword('Str0ngAdminPass!', hash1), true);
  assert.equal(verifyAdminPassword('WrongPassword', hash1), false);
  assert.equal(verifyAdminPassword('Str0ngAdminPass!', 'invalid-hash-format'), false);

  const token = issueAdminSessionToken(
    {
      uid: 'admin-1',
      email: 'luukyone.app@gmail.com',
      name: 'Primary Admin',
    },
    { ttlSeconds: 60 }
  );
  const verified = verifyAdminSessionToken(`Bearer ${token}`);
  assert.ok(verified);
  assert.equal(verified.uid, 'admin-1');
  assert.equal(verified.role, 'admin');

  const [headerB64, _payloadB64, sigB64] = token.split('.');
  const forgedPayload = base64UrlEncode(
    JSON.stringify({ uid: 'hacker', email: 'h@x.com', name: 'Hacker', role: 'admin', exp: Date.now() + 60_000 })
  );
  assert.equal(verifyAdminSessionToken(`${headerB64}.${forgedPayload}.${sigB64}`), null);

  const expiredToken = issueAdminSessionToken(
    {
      uid: 'admin-1',
      email: 'luukyone.app@gmail.com',
      name: 'Primary Admin',
    },
    { ttlSeconds: -10 }
  );
  assert.equal(verifyAdminSessionToken(expiredToken), null);
});

test('RBAC prevents role escalation, protects passwordHash, and enables admin trip & user edits preserving ownership', () => {
  const regularAuth = {
    uid: 'user-101',
    email: 'luukyone.app@gmail.com',
    emailVerified: false,
    name: 'Unverified Spoofer',
  };
  assert.equal(isServerAdmin(regularAuth), false);
  assert.equal(
    isServerAdmin({
      uid: 'old-owner',
      email: 'thureinlynn.mm@gmail.com',
      emailVerified: true,
      name: 'Former Admin',
    }),
    false
  );

  const sanitizedSelfSignup = sanitizeUserInput(
    { name: 'Regular', role: 'admin', isVerified: true },
    regularAuth
  );
  assert.ok(sanitizedSelfSignup.user);
  assert.equal(sanitizedSelfSignup.user.role, 'user');
  assert.equal(sanitizedSelfSignup.user.isVerified, false);

  const verifiedPrimaryAdmin = {
    uid: 'admin-real',
    email: 'LUUKYONE.APP@gmail.com',
    emailVerified: true,
    name: 'LuuKyone Admin',
  };
  assert.equal(isServerAdmin(verifiedPrimaryAdmin), true);
  assert.equal(
    isServerAdmin({ uid: 'user-2', email: 'luukyone.app@gmail.com', isAdminSession: true }),
    true
  );
  // No other email is accepted as server admin even with isAdminSession or storedUser role='admin'
  assert.equal(
    isServerAdmin(
      { uid: 'user-3', email: 'other.google@gmail.com', emailVerified: true },
      { id: 'user-3', role: 'admin' }
    ),
    false
  );
  assert.equal(
    isServerAdmin({ uid: 'user-2', email: 'op@luukyone.com', isAdminSession: true }),
    false
  );

  const existingTrip = sanitizeTripInput(
    {
      id: 'trip-abc',
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      lastDropOffDate: '2026-12-05',
      checkOutDate: '2026-12-06',
      weightCapacityKg: 20,
      weightAvailableKg: 10,
      serviceFeeType: 'free',
      announcement: 'Original post',
      traveler: { name: 'Traveler One' },
    },
    { uid: 'owner-uid', email: 'owner@example.com', name: 'Traveler One' }
  ).trip!;

  // Non-owner blocked from editing
  const intruderUpdate = sanitizeTripUpdate(
    existingTrip,
    { departureCity: 'Tokyo' },
    { uid: 'other-user', email: 'other@example.com' },
    false
  );
  assert.ok(intruderUpdate.error);

  // Invalid date ordering rejected
  const badDateUpdate = sanitizeTripUpdate(
    existingTrip,
    { lastDropOffDate: '2026-12-10', checkOutDate: '2026-12-06' },
    verifiedPrimaryAdmin,
    true
  );
  assert.ok(badDateUpdate.error);

  // Admin can edit another user's trip and preserve original userId & createdAt
  const adminUpdate = sanitizeTripUpdate(
    existingTrip,
    {
      userId: 'attempt-overwrite-uid',
      departureCity: 'Seoul',
      departureCountry: 'South Korea',
      weightAvailableKg: 15,
      status: 'fully_booked',
      traveler: { name: 'Corrected Name', bio: 'Updated bio' },
    },
    verifiedPrimaryAdmin,
    true
  );
  assert.equal(adminUpdate.error, undefined);
  assert.ok(adminUpdate.trip);
  assert.equal(adminUpdate.trip.userId, 'owner-uid');
  assert.equal(adminUpdate.trip.createdAt, existingTrip.createdAt);
  assert.equal(adminUpdate.trip.departureCity, 'Seoul');
  assert.equal(adminUpdate.trip.weightAvailableKg, 15);
  assert.equal(adminUpdate.trip.status, 'fully_booked');
  assert.equal(adminUpdate.trip.traveler.name, 'Corrected Name');

  // Admin user update sanitizes role & strips passwordHash for client responses
  const userUpdate = sanitizeAdminUserUpdate(
    {
      id: 'owner-uid',
      name: 'Traveler One',
      email: 'owner@example.com',
      avatarUrl: '',
      bio: 'Old',
      isVerified: false,
      role: 'user',
      passwordHash: 'secret-scrypt-hash',
      memberSince: '2026',
      createdAt: '2026-01-01T00:00:00.000Z',
      contacts: { whatsapp: '+66111', viber: '', telegram: '', preferred: 'whatsapp' },
      languages: ['English'],
    },
    { name: 'Updated Traveler', role: 'admin', isVerified: true, contacts: { telegram: '@new_tg', phone: '+66 89 999 0000', preferred: 'phone' } }
  );
  assert.ok(userUpdate.user);
  assert.equal(userUpdate.user.role, 'user');
  assert.equal(userUpdate.user.isVerified, true);
  assert.equal(userUpdate.user.contacts?.telegram, '@new_tg');
  assert.equal(userUpdate.user.contacts?.phone, '+66 89 999 0000');
  assert.equal(userUpdate.user.contacts?.preferred, 'phone');

  const stripped = sanitizeUserForClient(userUpdate.user) as Record<string, any>;
  assert.equal('passwordHash' in stripped, false);
});

test('sanitizeCargoPartnerInput validates required fields, sanitizes URLs/IDs, and preserves immutable partner ID on updates', () => {
  assert.equal(isValidPartnerId('khint-power'), true);
  assert.equal(isValidPartnerId('../evil'), false);
  assert.equal(slugifyPartnerId('Yangon Express Cargo & Trading!'), 'yangon-express-cargo-trading');

  assert.equal(sanitizeAssetOrHttpUrl('/ads/khint-power-logo.jpg'), '/ads/khint-power-logo.jpg');
  assert.equal(sanitizeAssetOrHttpUrl('//evil.example.com/x.png'), '');
  assert.equal(sanitizeAssetOrHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAssetOrHttpUrl('https://cdn.example.com/logo.png'), 'https://cdn.example.com/logo.png');

  // Supports raster data URLs up to 450KB and long HTTPS CDN URLs up to 2048 chars
  const validPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal(sanitizeAssetOrHttpUrl(validPngDataUrl), validPngDataUrl);
  assert.equal(sanitizeAssetOrHttpUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), '');
  assert.equal(sanitizeAssetOrHttpUrl(`data:image/png;base64,${'A'.repeat(460_000)}`), '');

  const longHttpsUrl = `https://cdn.example.com/path/${'a'.repeat(650)}/logo.webp`;
  assert.equal(sanitizeAssetOrHttpUrl(longHttpsUrl), longHttpsUrl);

  assert.ok(sanitizeCargoPartnerInput(null).error);
  assert.ok(sanitizeCargoPartnerInput({ description: 'Missing name' }).error);
  assert.ok(sanitizeCargoPartnerInput({ name: 'No Desc' }).error);

  const created = sanitizeCargoPartnerInput({
    name: 'Mandalay Rapid Cargo\x00',
    description: 'Fast Thailand-Myanmar air & land cargo forwarding.',
    feedText: 'Air & Land Cargo',
    logoUrl: 'javascript:alert(1)',
    websiteUrl: 'https://mandalaycargo.example.com',
    serviceRegions: [
      { country: 'Myanmar', transitEstimate: '2-3 days' },
      { country: 'Thailand', transitEstimate: 'Daily' },
    ],
    freightModes: [
      {
        mode: 'air',
        title: 'Air Cargo',
        transitTime: '2-3 days',
        cutOffSchedule: 'Daily 4 PM',
        rateNote: 'Contact for rate',
        highlights: ['Express customs'],
      },
    ],
    addresses: [
      {
        country: 'Thailand',
        city: 'Bangkok',
        branchName: 'Pratunam Hub',
        addressLine: '123 Phetchaburi Rd',
      },
    ],
    contacts: {
      phones: [{ label: 'TH Desk', country: 'Thailand', number: '+66 81 234 5678' }],
      whatsapp: [{ label: 'WhatsApp', value: '+66812345678' }],
      facebook: [{ label: 'FB Page', url: 'https://facebook.com/mandalaycargo' }],
      email: 'OPS@MandalayCargo.com ',
    },
  });

  assert.equal(created.error, undefined);
  assert.ok(created.partner);
  assert.equal(created.partner.id, 'mandalay-rapid-cargo');
  assert.equal(created.partner.name, 'Mandalay Rapid Cargo');
  assert.equal(created.partner.logoUrl, '/ads/khint-power-logo.jpg');
  assert.equal(created.partner.isActive, true);
  assert.equal(created.partner.contacts.email, 'ops@mandalaycargo.com');
  assert.equal(created.partner.serviceRegions.length, 2);

  // Updating preserves existing ID and createdAt even if body tries to rename ID
  const updated = sanitizeCargoPartnerInput(
    {
      id: 'hijacked-id',
      name: 'Mandalay Rapid Cargo Updated',
      description: 'Updated network coverage.',
      isActive: false,
      logoUrl: validPngDataUrl,
      fallbackLogoUrl: validPngDataUrl,
    },
    created.partner
  );
  assert.equal(updated.error, undefined);
  assert.ok(updated.partner);
  assert.equal(updated.partner.id, 'mandalay-rapid-cargo');
  assert.equal(updated.partner.createdAt, created.partner.createdAt);
  assert.equal(updated.partner.isActive, false);
  assert.equal(updated.partner.logoUrl, validPngDataUrl);
  assert.equal(updated.partner.fallbackLogoUrl, validPngDataUrl);

  // Updating with a >512 char HTTPS URL persists cleanly without falling back to the old logo
  const updatedWithLongUrl = sanitizeCargoPartnerInput(
    {
      name: 'Mandalay Rapid Cargo Updated',
      description: 'Updated network coverage.',
      logoUrl: longHttpsUrl,
      fallbackLogoUrl: longHttpsUrl,
    },
    updated.partner
  );
  assert.equal(updatedWithLongUrl.partner?.logoUrl, longHttpsUrl);
});

test('findServerDuplicateActiveTrip prevents matching-announcement duplicates while allowing distinct trips on same route/date', () => {
  const refDate = new Date(2026, 10, 13);
  const existing = sanitizeTripInput(
    {
      id: 'trip-server-1',
      departureCity: 'Bangkok',
      arrivalCity: 'Yangon',
      lastDropOffDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      weightAvailableKg: 10,
      announcement: 'Morning flight TG403, 10 kg space',
    },
    { uid: 'user-1', email: 'u1@example.com', emailVerified: true }
  ).trip!;

  const duplicateAttempt = sanitizeTripInput(
    {
      id: 'trip-server-2',
      departureCity: '  bangkok ',
      arrivalCity: 'YANGON',
      lastDropOffDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      weightAvailableKg: 12,
      announcement: '  morning  flight\nTG403, 10 kg space ',
    },
    { uid: 'user-1', email: 'u1@example.com', emailVerified: true }
  ).trip!;

  const distinctSameRouteDateAttempt = sanitizeTripInput(
    {
      id: 'trip-server-2b',
      departureCity: 'Bangkok',
      arrivalCity: 'Yangon',
      lastDropOffDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      weightAvailableKg: 15,
      announcement: 'Evening flight 8M336, 15 kg space for parcels',
    },
    { uid: 'user-1', email: 'u1@example.com', emailVerified: true }
  ).trip!;

  const differentUserAttempt = sanitizeTripInput(
    {
      id: 'trip-server-3',
      departureCity: 'Bangkok',
      arrivalCity: 'Yangon',
      lastDropOffDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      weightAvailableKg: 10,
      announcement: 'Morning flight TG403, 10 kg space',
    },
    { uid: 'user-2', email: 'u2@example.com', emailVerified: true }
  ).trip!;

  assert.equal(
    findServerDuplicateActiveTrip([existing], duplicateAttempt, refDate)?.id,
    'trip-server-1'
  );
  assert.equal(
    findServerDuplicateActiveTrip([existing], distinctSameRouteDateAttempt, refDate),
    null
  );
  assert.equal(
    findServerDuplicateActiveTrip([existing], differentUserAttempt, refDate),
    null
  );
  assert.equal(
    findServerDuplicateActiveTrip([{ ...existing, status: 'fully_booked' }], duplicateAttempt, refDate),
    null
  );
});

test('deleteTripsByUserId and deleteUserById remove targeted account and trips without affecting others', async () => {
  const testUid = `test-del-user-${Date.now()}`;
  const otherUid = `test-keep-user-${Date.now()}`;
  const testTripId = `trip-del-${Date.now()}`;
  const keepTripId = `trip-keep-${Date.now()}`;

  try {
    await saveUser({
      id: testUid,
      name: 'Disposable User',
      email: `${testUid}@example.com`,
      role: 'user',
    });
    await saveUser({
      id: otherUid,
      name: 'Keep User',
      email: `${otherUid}@example.com`,
      role: 'user',
    });

    await saveTrip({
      id: testTripId,
      userId: testUid,
      traveler: {
        name: 'Disposable User',
        avatarUrl: '',
        bio: '',
        isVerified: false,
        rating: 5,
        reviewCount: 0,
        memberSince: '2026',
        tripsCompleted: 0,
        languages: ['English'],
      },
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      departureDate: '2026-12-20',
      arrivalDate: '2026-12-21',
      lastDropOffDate: '2026-12-19',
      checkOutDate: '2026-12-21',
      dropOffLocationNote: '',
      pickUpLocationNote: '',
      weightAvailableKg: 5,
      weightCapacityKg: 10,
      serviceFeeType: 'free',
      announcement: 'Disposable trip',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: '', preferred: 'whatsapp' },
      createdAt: new Date().toISOString(),
      status: 'active',
    });

    await saveTrip({
      id: keepTripId,
      userId: otherUid,
      traveler: {
        name: 'Keep User',
        avatarUrl: '',
        bio: '',
        isVerified: false,
        rating: 5,
        reviewCount: 0,
        memberSince: '2026',
        tripsCompleted: 0,
        languages: ['English'],
      },
      departureCity: 'Singapore',
      departureCountry: 'Singapore',
      arrivalCity: 'Tokyo',
      arrivalCountry: 'Japan',
      departureDate: '2026-12-20',
      arrivalDate: '2026-12-21',
      lastDropOffDate: '2026-12-19',
      checkOutDate: '2026-12-21',
      dropOffLocationNote: '',
      pickUpLocationNote: '',
      weightAvailableKg: 5,
      weightCapacityKg: 10,
      serviceFeeType: 'free',
      announcement: 'Other user trip',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: '', preferred: 'whatsapp' },
      createdAt: new Date().toISOString(),
      status: 'active',
    });

    const removedTrips = await deleteTripsByUserId(testUid);
    assert.equal(removedTrips, 1);
    assert.equal(await getTripById(testTripId), null);
    assert.ok(await getTripById(keepTripId));

    const deletedProfile = await deleteUserById(testUid);
    assert.equal(deletedProfile, true);
    assert.equal(await findUserById(testUid), null);
    assert.ok(await findUserById(otherUid));
  } finally {
    await deleteTripsByUserId(otherUid);
    await deleteUserById(otherUid);
  }
});

test('cargo session tokens verify HMAC scope, reject tampering/expiry, and cannot escalate to admin', () => {
  const token = issueCargoSessionToken(
    {
      uid: 'cargo:khint-power',
      email: 'OPS@KhintPower.com ',
      name: 'Khint Power Cargo',
      cargoPartnerId: 'KHINT-POWER',
    },
    { ttlSeconds: 120 }
  );

  const verified = verifyCargoSessionToken(`Bearer ${token}`);
  assert.ok(verified);
  assert.equal(verified.role, 'cargo');
  assert.equal(verified.email, 'ops@khintpower.com');
  assert.equal(verified.cargoPartnerId, 'khint-power');

  // Cannot be verified as an admin token and isServerAdmin always blocks isCargoSession
  assert.equal(verifyAdminSessionToken(token), null);
  assert.equal(
    isServerAdmin({
      uid: 'cargo:luukyone',
      email: 'luukyone.app@gmail.com',
      isAdminSession: true,
      isCargoSession: true,
      cargoPartnerId: 'khint-power',
    }),
    false
  );

  // Tampered payload rejected
  const [headerB64, _payloadB64, sigB64] = token.split('.');
  const forged = base64UrlEncode(
    JSON.stringify({
      uid: 'cargo:other',
      email: 'ops@other.com',
      name: 'Hijack',
      role: 'cargo',
      cargoPartnerId: 'other-partner',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 600,
    })
  );
  assert.equal(verifyCargoSessionToken(`${headerB64}.${forged}.${sigB64}`), null);

  // Expired token rejected
  const expired = issueCargoSessionToken(
    {
      uid: 'cargo:khint-power',
      email: 'ops@khintpower.com',
      name: 'Khint Power Cargo',
      cargoPartnerId: 'khint-power',
    },
    { ttlSeconds: -5 }
  );
  assert.equal(verifyCargoSessionToken(expired), null);
});

test('sanitizeCargoPartnerOwnerUpdate locks Freight Modes on free tier and allows full updates for Cargo Partner tier', () => {
  const freePartner = sanitizeCargoPartnerInput({
    id: 'golden-star-cargo',
    name: 'Golden Star Cargo',
    description: 'Initial cargo service description.',
    subscriptionTier: 'free',
    isActive: true,
    freightModes: [],
  }).partner!;

  // Free tier owner CANNOT add or edit freightModes
  const blockedFreightUpdate = sanitizeCargoPartnerOwnerUpdate(freePartner, {
    name: 'Golden Star Cargo',
    description: 'Updated description',
    freightModes: [
      {
        mode: 'air',
        title: 'Air Express',
        transitTime: '2 Days',
        cutOffSchedule: 'Daily',
        rateNote: '$5/kg',
        highlights: [],
      },
    ],
  });
  assert.equal(blockedFreightUpdate.statusCode, 403);
  assert.ok(blockedFreightUpdate.error);

  // Free tier owner CAN update business info, contacts, regions, announcements while escalation fields stay locked
  const allowedFreeInfoUpdate = sanitizeCargoPartnerOwnerUpdate(freePartner, {
    id: 'hijacked-id',
    name: 'Golden Star Express Cargo',
    description: 'Updated Myanmar - Singapore forwarding service.',
    subscriptionTier: 'cargo_partner',
    isActive: false,
    freightModes: [],
    serviceRegions: [{ country: 'Myanmar' }, { country: 'Singapore' }],
    contacts: {
      phones: [{ id: 'p1', label: 'Main Desk', number: '+959111222333' }],
    },
  });
  assert.equal(allowedFreeInfoUpdate.error, undefined);
  assert.ok(allowedFreeInfoUpdate.partner);
  assert.equal(allowedFreeInfoUpdate.partner.id, 'golden-star-cargo');
  assert.equal(allowedFreeInfoUpdate.partner.subscriptionTier, 'free');
  assert.equal(allowedFreeInfoUpdate.partner.isActive, true);
  assert.equal(allowedFreeInfoUpdate.partner.name, 'Golden Star Express Cargo');
  assert.equal(allowedFreeInfoUpdate.partner.freightModes.length, 0);

  // Subscribed Cargo Partner CAN update Freight Modes & Schedules
  const subscribedPartner = {
    ...freePartner,
    subscriptionTier: 'cargo_partner' as const,
  };
  const subscribedUpdate = sanitizeCargoPartnerOwnerUpdate(subscribedPartner, {
    name: 'Golden Star Express Cargo',
    description: 'Full Cargo Partner service.',
    freightModes: [
      {
        mode: 'air',
        title: 'Air Freight Daily',
        transitTime: '2 – 3 Days',
        cutOffSchedule: 'Mon–Sat 4:00 PM',
        rateNote: '$6/kg',
        highlights: ['Express customs clearance'],
      },
    ],
  });
  assert.equal(subscribedUpdate.error, undefined);
  assert.ok(subscribedUpdate.partner);
  assert.equal(subscribedUpdate.partner.subscriptionTier, 'cargo_partner');
  assert.equal(subscribedUpdate.partner.freightModes.length, 1);
  assert.equal(subscribedUpdate.partner.freightModes[0].title, 'Air Freight Daily');
});

test('sanitizeCargoRegistrationInput validates email-only Cargo signup and sanitizeCargoPartnerForPublic strips accountEmail', () => {
  assert.ok(
    sanitizeCargoRegistrationInput({
      name: 'No Email',
      email: 'invalid-email',
      password: 'password123',
    }).error
  );
  assert.ok(
    sanitizeCargoRegistrationInput({
      name: 'Admin Impersonator',
      email: 'luukyone.app@gmail.com',
      password: 'password123',
    }).error
  );
  assert.ok(
    sanitizeCargoRegistrationInput({
      name: 'Short Pass',
      email: 'cargo@example.com',
      password: 'short',
    }).error
  );

  const registered = sanitizeCargoRegistrationInput({
    name: 'Delta Star Cargo',
    email: 'CargoOps@DeltaStar.com ',
    password: 'StrongCargoPass99',
    country: 'Thailand',
    city: 'Bangkok',
    subscriptionTier: 'cargo_partner',
    freightModes: [{ mode: 'air', title: 'Should Be Stripped' }],
  });
  assert.equal(registered.error, undefined);
  assert.equal(registered.email, 'cargoops@deltastar.com');
  assert.ok(registered.partner);
  assert.equal(registered.partner.subscriptionTier, 'free');
  assert.equal(registered.partner.freightModes.length, 0);

  const publicView = sanitizeCargoPartnerForPublic({
    ...registered.partner,
    accountEmail: 'private-login@deltastar.com',
  }) as Record<string, any>;
  assert.equal('accountEmail' in publicView, false);
  assert.equal(publicView.subscriptionTier, 'free');
});




