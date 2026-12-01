import test from 'node:test';
import assert from 'node:assert/strict';
import { CARGO_PARTNERS } from '../data/cargoPartners';
import {
  arePartnerListsEquivalent,
  buildPartnerMatchGroupKey,
  ensureUniquePartnerId,
  filterMatchingCargoPartners,
  isContinuingSearchQuery,
  mergeCargoPartnerLists,
  randomizeCargoPartnersAlternately,
} from './partnerUtils';

test('mergeCargoPartnerLists preserves built-in Khint Power with all original data when Firestore only contains a newly created partner', () => {
  const newPartner = {
    ...CARGO_PARTNERS[0],
    id: 'test-cargo',
    name: 'Test cargo',
    shortName: 'Test cargo',
    tagline: 'Express Cargo',
    feedText: 'Express Cargo',
    description: 'New test partner description.',
    createdAt: '2026-11-28T18:47:39.352Z',
    updatedAt: '2026-11-28T18:47:39.352Z',
  };

  // Simulate Firestore returning ONLY the newly created partner
  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [],
    serverPartners: [],
    firestorePartners: [newPartner],
    deletedIds: [],
  });

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'khint-power');
  assert.equal(merged[0].name, 'Khint Power International Trading Co.,Ltd.');
  assert.ok(merged[0].contacts.phones.length >= 2);
  assert.ok(merged[0].addresses.length >= 1);
  assert.ok(merged[0].announcements.length >= 2);
  assert.equal(merged[1].id, 'test-cargo');
  assert.equal(merged[1].name, 'Test cargo');
});

test('mergeCargoPartnerLists applies newer edits and respects explicit deletions', () => {
  const editedKhint = {
    ...CARGO_PARTNERS[0],
    tagline: 'Updated Tagline 2026',
    updatedAt: '2026-11-28T19:00:00.000Z',
  };
  const olderStaleLocal = {
    ...CARGO_PARTNERS[0],
    tagline: 'Stale Local Tagline',
    updatedAt: '2026-11-28T18:00:00.000Z',
  };
  const deletedSecond = {
    ...CARGO_PARTNERS[0],
    id: 'removed-cargo',
    name: 'Removed Cargo',
    isDeleted: true,
    updatedAt: '2026-11-28T19:05:00.000Z',
  };

  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [olderStaleLocal],
    serverPartners: [editedKhint],
    firestorePartners: [deletedSecond],
    deletedIds: [],
  });

  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'khint-power');
  assert.equal(merged[0].tagline, 'Updated Tagline 2026');

  // If built-in khint-power itself is tombstoned in Firestore, it stays deleted
  const withDeletedDefault = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    firestorePartners: [{ ...CARGO_PARTNERS[0], isDeleted: true }],
  });
  assert.equal(withDeletedDefault.length, 0);
});

test('mergeCargoPartnerLists drops stale server/local non-default partners absent from authoritative Firestore snapshot', () => {
  const staleDeletedFromFirestore = {
    ...CARGO_PARTNERS[0],
    id: 'test-cargo',
    name: 'THU THU Flight Cargo',
    updatedAt: '2026-11-29T18:57:03.117Z',
  };
  const livePartner = {
    ...CARGO_PARTNERS[0],
    id: 'hello-air-cargo',
    name: 'Hello Air Cargo',
    updatedAt: '2026-11-30T13:49:45.639Z',
  };

  // Simulate another device with cleared cache where server/cache still has test-cargo,
  // while Firestore has live partners (without test-cargo because it was deleted there).
  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [staleDeletedFromFirestore],
    serverPartners: [CARGO_PARTNERS[0], staleDeletedFromFirestore],
    firestorePartners: [livePartner],
    deletedIds: [],
    hasAuthoritativeFirestore: true,
  });

  assert.deepEqual(
    merged.map((p) => p.id),
    ['khint-power', 'hello-air-cargo']
  );
});

test('ensureUniquePartnerId generates non-colliding slug IDs for duplicate names', () => {
  const existing = [
    CARGO_PARTNERS[0],
    { ...CARGO_PARTNERS[0], id: 'test-cargo', name: 'Test cargo' },
    { ...CARGO_PARTNERS[0], id: 'test-cargo-2', name: 'Test cargo' },
  ];

  assert.equal(ensureUniquePartnerId('Test cargo', existing), 'test-cargo-3');
  assert.equal(ensureUniquePartnerId('Brand New Cargo', existing), 'brand-new-cargo');
  assert.equal(
    arePartnerListsEquivalent([CARGO_PARTNERS[0]], [CARGO_PARTNERS[0]]),
    true
  );
  assert.equal(
    arePartnerListsEquivalent([CARGO_PARTNERS[0]], [{ ...CARGO_PARTNERS[0], name: 'Changed' }]),
    false
  );
  assert.equal(
    arePartnerListsEquivalent(
      [CARGO_PARTNERS[0]],
      [{ ...CARGO_PARTNERS[0], logoUrl: 'https://cdn.example.com/new-logo.png' }]
    ),
    false
  );
  assert.equal(
    arePartnerListsEquivalent(
      [CARGO_PARTNERS[0]],
      [{ ...CARGO_PARTNERS[0], fallbackLogoUrl: 'https://cdn.example.com/fallback-logo.png' }]
    ),
    false
  );
});

test('filterMatchingCargoPartners matches countries, aliases, city routes, and excludes inactive/unrelated entries', () => {
  const thailandMyanmarOnly = {
    ...CARGO_PARTNERS[0],
    id: 'thai-mm-cargo',
    name: 'Thai-MM Express',
    serviceRegions: [{ country: 'Thailand' }, { country: 'Myanmar' }],
    addresses: [{ id: 'b1', country: 'Thailand', city: 'Bangkok', branchName: 'BKK', addressLine: 'Bangkok' }],
  };
  const inactiveJapan = {
    ...CARGO_PARTNERS[0],
    id: 'hidden-japan',
    name: 'Hidden Japan Cargo',
    isActive: false,
    serviceRegions: [{ country: 'Japan' }],
    addresses: [],
  };
  const partners = [CARGO_PARTNERS[0], thailandMyanmarOnly, inactiveJapan];

  // Empty filters return no forced filter matches
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: '', departureCity: '', arrivalCity: '' }),
    []
  );

  // Direct country match (both Thailand partners)
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Thailand', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power', 'thai-mm-cargo']
  );

  // Alias & full-name resolution: "United States" matches { country: 'US' }, "London" -> "United Kingdom" matches { country: 'UK' }
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'United States', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power']
  );
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: '', departureCity: 'London', arrivalCity: '' }).map((p) => p.id),
    ['khint-power']
  );

  // Japan only matches active Khint Power (excludes inactiveJapan)
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Japan', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power']
  );

  // Combined city route filter requires matching both countries when both dep & arr are provided
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: '', departureCity: 'Bangkok', arrivalCity: 'Tokyo' }).map((p) => p.id),
    ['khint-power']
  );

  // Unmatched country or 2-letter prepositions inside phrases must not false-match
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Brazil', departureCity: '', arrivalCity: '' }),
    []
  );
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'ship to mars', departureCity: '', arrivalCity: '' }),
    []
  );

  // Smart NLP route with weight/fee modifiers and city typos matches relevant active partners
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'bkk to ygn 10kg free', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power', 'thai-mm-cargo']
  );
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Thailnd', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power', 'thai-mm-cargo']
  );
});

test('randomizeCargoPartnersAlternately shuffles fairly and alternates first partner across searches', () => {
  const p1 = { ...CARGO_PARTNERS[0], id: 'khint-power', name: 'Khint Power' };
  const p2 = { ...CARGO_PARTNERS[0], id: 'hello-air-cargo', name: 'Hello Air Cargo' };
  const p3 = { ...CARGO_PARTNERS[0], id: 'delta-express', name: 'Delta Express' };

  // Empty and single-item edge cases
  assert.deepEqual(randomizeCargoPartnersAlternately([]), []);
  assert.deepEqual(
    randomizeCargoPartnersAlternately([p1]).map((p) => p.id),
    ['khint-power']
  );

  // Does not mutate input array and preserves all items
  const input = [p1, p2, p3];
  const snapshotIds = input.map((p) => p.id);
  const seqA = [0.1, 0.2, 0.3];
  let idxA = 0;
  const runA = randomizeCargoPartnersAlternately(input, {
    rng: () => seqA[idxA++ % seqA.length],
  });
  assert.deepEqual(
    input.map((p) => p.id),
    snapshotIds
  );
  assert.deepEqual(runA.map((p) => p.id).sort(), ['delta-express', 'hello-air-cargo', 'khint-power']);

  // Different RNG values produce different orders (not stuck on createdAt/input order)
  const runB = randomizeCargoPartnersAlternately(input, { rng: () => 0.99 });
  assert.deepEqual(
    runB.map((p) => p.id),
    ['khint-power', 'hello-air-cargo', 'delta-express']
  );

  // Even if shuffle puts lastFirstPartnerId first, alternation swaps slot 0 to another partner
  const forcedSameLead = randomizeCargoPartnersAlternately(input, {
    rng: () => 0.99,
    lastFirstPartnerId: 'KHINT-POWER',
  });
  assert.notEqual(forcedSameLead[0].id, 'khint-power');
  assert.deepEqual(
    forcedSameLead.map((p) => p.id).sort(),
    ['delta-express', 'hello-air-cargo', 'khint-power']
  );

  // Two-partner alternation across repeated searches guarantees A <-> B flipping
  const twoPartners = [p1, p2];
  const firstSearch = randomizeCargoPartnersAlternately(twoPartners, {
    rng: () => 0.99, // would leave p1 first
    lastFirstPartnerId: null,
  });
  assert.equal(firstSearch[0].id, 'khint-power');

  const secondSearch = randomizeCargoPartnersAlternately(twoPartners, {
    rng: () => 0.99, // would leave p1 first again, but alternates away from khint-power
    lastFirstPartnerId: firstSearch[0].id,
  });
  assert.deepEqual(
    secondSearch.map((p) => p.id),
    ['hello-air-cargo', 'khint-power']
  );

  const thirdSearch = randomizeCargoPartnersAlternately(twoPartners, {
    rng: () => 0.0, // would leave p2 first, but alternates away from hello-air-cargo
    lastFirstPartnerId: secondSearch[0].id,
  });
  assert.deepEqual(
    thirdSearch.map((p) => p.id),
    ['khint-power', 'hello-air-cargo']
  );
});

test('buildPartnerMatchGroupKey and isContinuingSearchQuery handle key normalization cleanly', () => {
  assert.equal(
    buildPartnerMatchGroupKey([{ id: 'Khint-Power' }, { id: 'hello-air-cargo' }]),
    'hello-air-cargo|khint-power'
  );
  assert.equal(isContinuingSearchQuery('', 'Myanmar'), false);
  assert.equal(isContinuingSearchQuery('Myanmar', ''), false);
  assert.equal(isContinuingSearchQuery('Myan', 'Myanmar'), true);
  assert.equal(isContinuingSearchQuery('Myanmar', 'Myan'), true);
  assert.equal(isContinuingSearchQuery('Myanmar', 'Singapore'), false);
});

