import test from 'node:test';
import assert from 'node:assert/strict';
import { CARGO_PARTNERS } from '../data/cargoPartners';
import {
  appendServicesFromInput,
  applySanitizedDialPaste,
  arePartnerListsEquivalent,
  buildPaginationTokens,
  buildPartnerMatchGroupKey,
  CARGO_DIRECTORY_PAGE_SIZE,
  CARGO_SCROLL_BATCH_SIZE,
  DEFAULT_LUUKYONE_LOGO_URL,
  ensureUniquePartnerId,
  filterMatchingCargoPartners,
  findDidYouMeanPartnerSuggestion,
  getCargoPartnerSearchSuggestions,
  getMatchingFreightModesForPartner,
  getNextCargoVisibleCount,
  getRelevantFreightModesForSearch,
  isContinuingSearchQuery,
  KHINT_POWER_LOGO_URL,
  mergeCargoPartnerLists,
  normalizeServiceItemsList,
  paginateCargoItems,
  randomizeCargoPartnersAlternately,
  removeServiceItemAt,
  resolveCargoPartnerFallbackLogoUrl,
  resolveCargoPartnerLogoUrl,
  resolveSafePartnerWebsiteUrl,
  formatPartnerWebsiteDisplay,
  sanitizePhoneDialInput,
  searchCargoPartnersDirectory,
  sliceCargoItemsForScroll,
  sortCargoPartnersAlphabetically,
  isValidCargoEmail,
  isValidCargoUsername,
  LUUKYONE_FACEBOOK_PAGE_URL,
  normalizeCargoLoginIdentifier,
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

test('sortCargoPartnersAlphabetically sorts active partners A-Z by name and excludes deleted/inactive entries', () => {
  const zPartner = { ...CARGO_PARTNERS[0], id: 'z-express', name: 'Zebra Cargo' };
  const aLowerPartner = { ...CARGO_PARTNERS[0], id: 'a-express', name: 'alpha Logistics' };
  const mPartner = { ...CARGO_PARTNERS[0], id: 'm-express', name: 'Myanmar Sky Cargo' };
  const inactivePartner = { ...CARGO_PARTNERS[0], id: 'b-inactive', name: 'Beta Inactive', isActive: false };
  const deletedPartner = { ...CARGO_PARTNERS[0], id: 'c-deleted', name: 'Charlie Deleted', isDeleted: true };

  const input = [zPartner, inactivePartner, mPartner, deletedPartner, aLowerPartner];
  const sorted = sortCargoPartnersAlphabetically(input);

  assert.deepEqual(
    sorted.map((p) => p.name),
    ['alpha Logistics', 'Myanmar Sky Cargo', 'Zebra Cargo']
  );

  // Original input order untouched
  assert.deepEqual(
    input.map((p) => p.id),
    ['z-express', 'b-inactive', 'm-express', 'c-deleted', 'a-express']
  );

  // Optional includeInactive still excludes deleted partners
  const withInactive = sortCargoPartnersAlphabetically(input, { includeInactive: true });
  assert.deepEqual(
    withInactive.map((p) => p.name),
    ['alpha Logistics', 'Beta Inactive', 'Myanmar Sky Cargo', 'Zebra Cargo']
  );
});

test('filterMatchingCargoPartners and getMatchingFreightModesForPartner discover Freight Mode titles, schedules, and fuzzy keywords', () => {
  const mlCargo = {
    ...CARGO_PARTNERS[0],
    id: 'ml-cargo',
    name: 'ML cargo and Freight Company',
    serviceRegions: [{ country: 'Myanmar' }, { country: 'Malaysia' }, { country: 'Japan' }],
    addresses: [],
    freightModes: [
      {
        mode: 'air' as const,
        title: 'Fast Air Cargo ( Malaysia )',
        transitTime: '1 - 2 Days',
        cutOffSchedule: 'Daily intake',
        minWeight: '1 kg',
        rateNote: 'Actual or volumetric weight',
        highlights: ['Door-to-door'],
      },
      {
        mode: 'air' as const,
        title: 'Myanmar - Japan',
        transitTime: '5 - 7 Days',
        cutOffSchedule: 'Weekly Wed & Fri dispatch',
        rateNote: 'Standard rate',
        highlights: [],
      },
    ],
  };
  const helloAir = {
    ...CARGO_PARTNERS[0],
    id: 'hello-air-cargo',
    name: 'Hello Air Cargo',
    serviceRegions: [{ country: 'Myanmar' }, { country: 'South Korea' }, { country: 'Japan' }],
    addresses: [],
    freightModes: [
      {
        mode: 'air' as const,
        title: '🇲🇲 Myanmar To Korea 🇰🇷',
        transitTime: '3 - 4 Days',
        cutOffSchedule: 'Every Tuesday',
        rateNote: 'Express parcel rate',
        highlights: [],
      },
    ],
  };

  const nonFastBase = {
    ...CARGO_PARTNERS[0],
    freightModes: [
      {
        mode: 'express' as const,
        title: 'Standard Parcel Courier',
        transitTime: '7 Days',
        cutOffSchedule: 'Fridays',
        rateNote: 'Standard',
        highlights: ['Parcel tracking'],
      },
    ],
  };

  const partners = [nonFastBase, mlCargo, helloAir];

  // Exact/partial Freight Mode title & parentheses words
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Fast Air Cargo', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['ml-cargo']
  );
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Fast Air Cargo ( Malaysia )', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['ml-cargo']
  );

  // Freight Mode title with hyphen matches partners serving BOTH countries
  const myanmarJapanMatched = filterMatchingCargoPartners(partners, {
    query: 'Myanmar - Japan',
    departureCity: '',
    arrivalCity: '',
  });
  assert.ok(myanmarJapanMatched.some((p) => p.id === 'ml-cargo'));

  // Emoji-wrapped directional freight mode title
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: '🇲🇲 Myanmar To Korea 🇰🇷', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['khint-power', 'hello-air-cargo']
  );

  // Schedule & typo tolerance on freight mode words
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Every Tuesday', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['hello-air-cargo']
  );
  assert.deepEqual(
    filterMatchingCargoPartners(partners, { query: 'Fastt Air', departureCity: '', arrivalCity: '' }).map((p) => p.id),
    ['ml-cargo']
  );

  // getMatchingFreightModesForPartner isolates matching mode(s) cleanly
  const matchedModes = getMatchingFreightModesForPartner(mlCargo, 'Fast Air Cargo');
  assert.equal(matchedModes.length, 1);
  assert.equal(matchedModes[0]?.freightMode.title, 'Fast Air Cargo ( Malaysia )');

  // getRelevantFreightModesForSearch scopes country searches to matching/global modes and rejects non-matching text
  const malaysiaModes = getRelevantFreightModesForSearch(mlCargo, {
    query: 'Malaysia',
    departureCity: '',
    arrivalCity: '',
  });
  assert.deepEqual(
    malaysiaModes.map((m) => m.freightMode.title),
    ['Fast Air Cargo ( Malaysia )']
  );

  const globalModeForMalaysia = getRelevantFreightModesForSearch(nonFastBase, {
    query: 'Malaysia',
    departureCity: '',
    arrivalCity: '',
  });
  assert.deepEqual(
    globalModeForMalaysia.map((m) => m.freightMode.title),
    ['Standard Parcel Courier']
  );

  assert.deepEqual(
    getRelevantFreightModesForSearch(helloAir, {
      query: 'Fast Air Cargo',
      departureCity: '',
      arrivalCity: '',
    }),
    []
  );

  // Compound location + service keyword (e.g., "Myanmar express") works cleanly on unscoped modes
  const unscopedExpress = {
    ...CARGO_PARTNERS[0],
    id: 'ocean-star',
    name: 'Ocean Star Cargo',
    serviceRegions: [{ country: 'Myanmar' }, { country: 'Singapore' }],
    addresses: [],
    freightModes: [
      {
        mode: 'sea' as const,
        title: 'Weekly Sea Container',
        transitTime: '14 Days',
        cutOffSchedule: 'Mondays',
        rateNote: 'Per CBM',
        highlights: [],
      },
      {
        mode: 'air' as const,
        title: 'Global Air Line',
        transitTime: '3 Days',
        cutOffSchedule: 'Daily',
        rateNote: 'Per kg',
        highlights: [],
      },
    ],
  };
  assert.deepEqual(
    getRelevantFreightModesForSearch(unscopedExpress, {
      query: 'Myanmar sea',
      departureCity: '',
      arrivalCity: '',
    }).map((m) => m.freightMode.title),
    ['Weekly Sea Container']
  );

  // Detect changes in freightModes when comparing partner lists
  assert.equal(
    arePartnerListsEquivalent([unscopedExpress], [
      {
        ...unscopedExpress,
        freightModes: [unscopedExpress.freightModes[0]],
      },
    ]),
    false
  );
});

test('searchCargoPartnersDirectory ranks best matches across titles, countries, subjects, aliases, and typos', () => {
  const japanCarrierTitle = {
    ...CARGO_PARTNERS[0],
    id: 'japan-direct',
    name: 'Japan Direct Cargo',
    shortName: 'Japan Direct',
    tagline: 'Priority Japan Air Corridor',
    description: 'Reliable shipping to Tokyo and Osaka.',
    servicesOffered: ['Tokyo Express'],
    acceptedCargo: ['Documents', 'Apparel'],
    serviceRegions: [{ country: 'Japan' }, { country: 'Myanmar' }],
    addresses: [{ id: 'a1', country: 'Japan', city: 'Tokyo', branchName: 'Tokyo Hub', addressLine: 'Shinjuku' }],
    freightModes: [
      {
        mode: 'air' as const,
        title: 'Myanmar - Japan Express',
        transitTime: '3 - 5 Days',
        cutOffSchedule: 'Daily dispatch',
        rateNote: 'Standard',
        highlights: [],
      },
    ],
  };

  const regionOnlyJapan = {
    ...CARGO_PARTNERS[0],
    id: 'global-all',
    name: 'Alpha Multi Freight',
    shortName: 'Alpha',
    tagline: 'General International Shipping',
    description: 'Serving Asia Pacific markets.',
    servicesOffered: ['Cosmetics & Personal Care'],
    acceptedCargo: ['Cosmetics', 'Supplements'],
    serviceRegions: [{ country: 'Thailand' }, { country: 'Japan' }, { country: 'United Kingdom' }],
    addresses: [{ id: 'a2', country: 'Thailand', city: 'Bangkok', branchName: 'BKK Branch', addressLine: 'Sathorn' }],
    freightModes: [
      {
        mode: 'sea' as const,
        title: 'Regional Sea Freight',
        transitTime: '14 Days',
        cutOffSchedule: 'Fridays',
        rateNote: 'Per CBM',
        highlights: [],
      },
    ],
  };

  const descriptionOnlyJapan = {
    ...CARGO_PARTNERS[0],
    id: 'beta-general',
    name: 'Beta Logistics',
    shortName: 'Beta',
    tagline: 'Regional Road & Warehouse Services',
    description: 'Can also assist partners forwarding to Japan upon request.',
    servicesOffered: ['Warehouse Storage'],
    acceptedCargo: ['Dry Goods'],
    serviceRegions: [{ country: 'Thailand' }],
    addresses: [],
    freightModes: [
      {
        mode: 'land' as const,
        title: 'Cross-border Truck',
        transitTime: '4 Days',
        cutOffSchedule: 'Daily',
        rateNote: 'Flat',
        highlights: [],
      },
    ],
  };

  const catalog = [descriptionOnlyJapan, regionOnlyJapan, japanCarrierTitle];

  // 1. Empty query defaults cleanly to alphabetical A–Z
  const defaultList = searchCargoPartnersDirectory(catalog, '');
  assert.deepEqual(
    defaultList.map((r) => r.partner.id),
    ['global-all', 'beta-general', 'japan-direct']
  );

  // 2. "Japan" ranks Title+Country+Branch match (#1) > ServiceRegion match (#2) > Description-only (#3)
  const japanRanked = searchCargoPartnersDirectory(catalog, 'Japan');
  assert.deepEqual(
    japanRanked.map((r) => r.partner.id),
    ['japan-direct', 'global-all', 'beta-general']
  );
  assert.ok(japanRanked[0].score > japanRanked[1].score);
  assert.ok(japanRanked[1].score > japanRanked[2].score);
  assert.ok(japanRanked[0].matchedReasons.length >= 1);

  // 3. Alias & synonym resolution: "UK" matches United Kingdom, "skincare bangkok" matches Cosmetics + Bangkok branch
  assert.deepEqual(
    searchCargoPartnersDirectory(catalog, 'UK').map((r) => r.partner.id),
    ['global-all']
  );
  assert.deepEqual(
    searchCargoPartnersDirectory(catalog, 'skincare bangkok').map((r) => r.partner.id),
    ['global-all']
  );

  // 4. Directional route query ("BKK to TYO") matches partners serving both Thailand & Japan
  assert.deepEqual(
    searchCargoPartnersDirectory(catalog, 'bkk to nrt').map((r) => r.partner.id),
    ['global-all']
  );

  // 5. Fuzzy typo recovery on title/country names ("Jappan" or "Thailnd")
  const typoJapan = searchCargoPartnersDirectory(catalog, 'Jappan');
  assert.ok(typoJapan.some((r) => r.partner.id === 'japan-direct'));
  assert.equal(findDidYouMeanPartnerSuggestion(catalog, 'Beta Logistcs'), 'Beta Logistics');

  // 6. Autocomplete suggestions surface top partners, freight modes, and countries
  const sug = getCargoPartnerSearchSuggestions(catalog, 'Japan', ['Malaysia', 'Japan Express']);
  assert.equal(sug.topPartners[0]?.id, 'japan-direct');
  assert.ok(sug.freightModes.some((m) => m.modeTitle === 'Myanmar - Japan Express'));
  assert.ok(sug.countries.includes('Japan'));
  assert.deepEqual(sug.recentSearches, ['Japan Express']);
});

test('normalizeServiceItemsList, appendServicesFromInput, and removeServiceItemAt manage service chips cleanly', () => {
  const initial = normalizeServiceItemsList([
    ' Air Cargo Express ',
    '',
    'air cargo express',
    'Door-to-Door Delivery Service',
  ]);
  assert.deepEqual(initial, ['Air Cargo Express', 'Door-to-Door Delivery Service']);

  const afterSingle = appendServicesFromInput(initial, '  Customs Clearance  ');
  assert.deepEqual(afterSingle, [
    'Air Cargo Express',
    'Door-to-Door Delivery Service',
    'Customs Clearance',
  ]);

  const afterDup = appendServicesFromInput(afterSingle, 'customs clearance');
  assert.deepEqual(afterDup, afterSingle);

  const afterMultilinePaste = appendServicesFromInput(
    afterDup,
    'Sea Freight (LCL / FCL)\nExpress Courier\nAir Cargo Express'
  );
  assert.deepEqual(afterMultilinePaste, [
    'Air Cargo Express',
    'Door-to-Door Delivery Service',
    'Customs Clearance',
    'Sea Freight (LCL / FCL)',
    'Express Courier',
  ]);

  const afterRemove = removeServiceItemAt(afterMultilinePaste, 1);
  assert.deepEqual(afterRemove, [
    'Air Cargo Express',
    'Customs Clearance',
    'Sea Freight (LCL / FCL)',
    'Express Courier',
  ]);
});

test('sanitizePhoneDialInput strips spaces and non-digit characters while keeping digits and + sign', () => {
  assert.equal(sanitizePhoneDialInput(''), '');
  assert.equal(sanitizePhoneDialInput('   \t\n\u00A0  '), '');
  assert.equal(sanitizePhoneDialInput('+95 9 893 525 826'), '+959893525826');
  assert.equal(sanitizePhoneDialInput('  +66 (0) 81-234-5678  '), '+660812345678');
  assert.equal(sanitizePhoneDialInput('09 123 456 789'), '09123456789');
  assert.equal(sanitizePhoneDialInput('Tel: +49 176 6240 4435 ext.9'), '+49176624044359');
  assert.equal(sanitizePhoneDialInput('+959893525826'), '+959893525826');
  // Normalizes Myanmar, Thai, and fullwidth numerals cleanly
  assert.equal(sanitizePhoneDialInput('+၉၅ ၉ ၈၉၃ ၅၂၅ ၈၂၆'), '+959893525826');
  assert.equal(sanitizePhoneDialInput('＋６６ ８１－２３４－５６７８'), '+66812345678');
});

test('applySanitizedDialPaste inserts sanitized numbers and + at cursor or selection range', () => {
  assert.deepEqual(applySanitizedDialPaste('', '  +95 9 893 525 826  ', 0, 0), {
    nextValue: '+959893525826',
    nextCaretPos: 13,
  });

  // Replace entire selection
  assert.deepEqual(applySanitizedDialPaste('+959893525826', '09 123-456', 0, 13), {
    nextValue: '09123456',
    nextCaretPos: 8,
  });

  // Insert in middle replacing partial selection
  assert.deepEqual(applySanitizedDialPaste('+959123456', ' 888 ', 4, 7), {
    nextValue: '+959888456',
    nextCaretPos: 7,
  });

  // Non-numeric paste does not overwrite existing characters when inserted at caret
  assert.deepEqual(applySanitizedDialPaste('+959', 'abc   ', 4, 4), {
    nextValue: '+959',
    nextCaretPos: 4,
  });
});

test('CARGO_DIRECTORY_PAGE_SIZE is 10 and paginateCargoItems slices, clamps, and builds page tokens accurately', () => {
  assert.equal(CARGO_DIRECTORY_PAGE_SIZE, 10);

  const empty = paginateCargoItems([], 1);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.totalItems, 0);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);

  const twentyFive = Array.from({ length: 25 }, (_, i) => `Cargo-${i + 1}`);
  const page1 = paginateCargoItems(twentyFive, 1);
  assert.equal(page1.items.length, 10);
  assert.equal(page1.items[0], 'Cargo-1');
  assert.equal(page1.items[9], 'Cargo-10');
  assert.equal(page1.currentPage, 1);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.startIndex, 0);
  assert.equal(page1.endIndex, 10);
  assert.deepEqual(page1.pageNumbers, [1, 2, 3]);

  const page2 = paginateCargoItems(twentyFive, 2);
  assert.equal(page2.items.length, 10);
  assert.equal(page2.items[0], 'Cargo-11');
  assert.equal(page2.items[9], 'Cargo-20');
  assert.equal(page2.startIndex, 10);
  assert.equal(page2.endIndex, 20);

  const page3 = paginateCargoItems(twentyFive, 3);
  assert.equal(page3.items.length, 5);
  assert.equal(page3.items[0], 'Cargo-21');
  assert.equal(page3.items[4], 'Cargo-25');
  assert.equal(page3.startIndex, 20);
  assert.equal(page3.endIndex, 25);

  // Out-of-bounds page numbers clamp safely
  assert.equal(paginateCargoItems(twentyFive, 0).currentPage, 1);
  assert.equal(paginateCargoItems(twentyFive, -5).currentPage, 1);
  assert.equal(paginateCargoItems(twentyFive, 99).currentPage, 3);

  // Windowing with ellipsis for large page counts (> 7 pages)
  assert.deepEqual(buildPaginationTokens(1, 10), [1, 2, 'ellipsis', 10]);
  assert.deepEqual(buildPaginationTokens(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  assert.deepEqual(buildPaginationTokens(10, 10), [1, 'ellipsis', 9, 10]);
});

test('mergeCargoPartnerLists retains account-protected server partners across authoritative Firestore snapshots and resolves Firestore Timestamp objects', () => {
  const selfRegisteredServerOnly = {
    ...CARGO_PARTNERS[0],
    id: 'self-registered-cargo',
    name: 'Self Registered Cargo',
    hasAccount: true,
    updatedAt: '2026-12-02T08:00:00.000Z',
  };
  const unprotectedStaleServer = {
    ...CARGO_PARTNERS[0],
    id: 'unprotected-stale-cargo',
    name: 'Unprotected Stale Cargo',
    updatedAt: '2026-12-02T08:00:00.000Z',
  };
  const firestorePartnerWithTimestampObj = {
    ...CARGO_PARTNERS[0],
    id: 'sky-link-cargo',
    name: 'Sky Link Express Cargo',
    tagline: 'Newer Firestore Tagline',
    updatedAt: { seconds: 1796200000, nanoseconds: 0 } as unknown as string,
  };
  const olderServerVersion = {
    ...CARGO_PARTNERS[0],
    id: 'sky-link-cargo',
    name: 'Sky Link Express Cargo',
    tagline: 'Older Server Tagline',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };

  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [],
    serverPartners: [olderServerVersion, selfRegisteredServerOnly, unprotectedStaleServer],
    firestorePartners: [firestorePartnerWithTimestampObj],
    deletedIds: [],
    hasAuthoritativeFirestore: true,
    protectedServerIds: ['self-registered-cargo'],
  });

  const ids = merged.map((p) => p.id);
  assert.ok(ids.includes('khint-power'));
  assert.ok(ids.includes('sky-link-cargo'));
  assert.ok(ids.includes('self-registered-cargo'));
  assert.equal(ids.includes('unprotected-stale-cargo'), false);

  const skyLink = merged.find((p) => p.id === 'sky-link-cargo');
  assert.equal(skyLink?.tagline, 'Newer Firestore Tagline');
});

test('CARGO_SCROLL_BATCH_SIZE and scroll slice helpers load 10 initially and advance by 10 until complete', () => {
  assert.equal(CARGO_SCROLL_BATCH_SIZE, 10);

  const empty = sliceCargoItemsForScroll([], 10);
  assert.deepEqual(empty, {
    items: [],
    visibleCount: 0,
    totalItems: 0,
    hasMore: false,
    remainingCount: 0,
  });

  const twentyThree = Array.from({ length: 23 }, (_, i) => `Cargo-${i + 1}`);
  const firstBatch = sliceCargoItemsForScroll(twentyThree, 10);
  assert.equal(firstBatch.items.length, 10);
  assert.equal(firstBatch.visibleCount, 10);
  assert.equal(firstBatch.totalItems, 23);
  assert.equal(firstBatch.hasMore, true);
  assert.equal(firstBatch.remainingCount, 13);

  const nextCount1 = getNextCargoVisibleCount(firstBatch.visibleCount, twentyThree.length);
  assert.equal(nextCount1, 20);
  const secondBatch = sliceCargoItemsForScroll(twentyThree, nextCount1);
  assert.equal(secondBatch.items.length, 20);
  assert.equal(secondBatch.hasMore, true);
  assert.equal(secondBatch.remainingCount, 3);

  const nextCount2 = getNextCargoVisibleCount(secondBatch.visibleCount, twentyThree.length);
  assert.equal(nextCount2, 23);
  const thirdBatch = sliceCargoItemsForScroll(twentyThree, nextCount2);
  assert.equal(thirdBatch.items.length, 23);
  assert.equal(thirdBatch.hasMore, false);
  assert.equal(thirdBatch.remainingCount, 0);
});

test('isValidCargoEmail, isValidCargoUsername, and normalizeCargoLoginIdentifier validate cargo credentials properly', () => {
  assert.equal(isValidCargoEmail('Vendor@Cargo.MM'), true);
  assert.equal(isValidCargoEmail('not-an-email'), false);
  assert.equal(isValidCargoEmail('user@localhost'), false);

  assert.equal(isValidCargoUsername('khint_power.01'), true);
  assert.equal(isValidCargoUsername('@Delta-Cargo'), true);
  assert.equal(isValidCargoUsername('ab'), false);
  assert.equal(isValidCargoUsername('bad..dots'), false);
  assert.equal(isValidCargoUsername('-leadingdash'), false);

  const emailNorm = normalizeCargoLoginIdentifier('  Ops@Cargo.io ');
  assert.deepEqual(emailNorm, { kind: 'email', value: 'ops@cargo.io' });

  const userNorm = normalizeCargoLoginIdentifier('  @Myanmar_Express.1 ');
  assert.deepEqual(userNorm, { kind: 'username', value: 'myanmar_express.1' });

  assert.equal(normalizeCargoLoginIdentifier('').kind, 'invalid');
  assert.equal(normalizeCargoLoginIdentifier('ab').kind, 'invalid');
  assert.equal(normalizeCargoLoginIdentifier('bad..name').kind, 'invalid');
  assert.equal(normalizeCargoLoginIdentifier('bad@email').kind, 'invalid');
});

test('LUUKYONE_FACEBOOK_PAGE_URL points to the official LuuKyone Facebook Page', () => {
  assert.equal(LUUKYONE_FACEBOOK_PAGE_URL, 'https://www.facebook.com/luukyone.page');
});

test('buildPaginationTokens caps rendered tokens to avoid mobile overflow on large trip counts', () => {
  for (const totalPages of [8, 12, 25, 100]) {
    for (let page = 1; page <= totalPages; page += Math.max(1, Math.floor(totalPages / 5))) {
      const tokens = buildPaginationTokens(page, totalPages);
      assert.ok(tokens.length <= 7, `Expected <= 7 tokens for page ${page}/${totalPages}, got ${tokens.length}`);
      assert.equal(tokens[0], 1);
      assert.equal(tokens[tokens.length - 1], totalPages);
      assert.ok(tokens.includes(page));
    }
  }
});

test('new and un-uploaded Cargo partners default to LuuKyone Logo instead of Khint Power Cargo logo', () => {
  assert.equal(DEFAULT_LUUKYONE_LOGO_URL, '/pwa-192x192.png');

  // Empty or legacy Khint Power default on other cargo IDs falls back to LuuKyone Logo
  assert.equal(resolveCargoPartnerLogoUrl('forward-tes', ''), DEFAULT_LUUKYONE_LOGO_URL);
  assert.equal(resolveCargoPartnerLogoUrl('forward-tes', KHINT_POWER_LOGO_URL), DEFAULT_LUUKYONE_LOGO_URL);
  assert.equal(resolveCargoPartnerFallbackLogoUrl('forward-tes', KHINT_POWER_LOGO_URL, ''), DEFAULT_LUUKYONE_LOGO_URL);

  // Khint Power itself retains its own logo
  assert.equal(resolveCargoPartnerLogoUrl('khint-power', KHINT_POWER_LOGO_URL), KHINT_POWER_LOGO_URL);
  assert.equal(
    resolveCargoPartnerFallbackLogoUrl('khint-power', KHINT_POWER_LOGO_URL, KHINT_POWER_LOGO_URL),
    KHINT_POWER_LOGO_URL
  );

  // Uploaded data URI keeps primary uploaded image and uses LuuKyone Logo as compact fallback
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAY=';
  assert.equal(resolveCargoPartnerLogoUrl('forward-tes', dataUrl), dataUrl);
  assert.equal(resolveCargoPartnerFallbackLogoUrl('forward-tes', KHINT_POWER_LOGO_URL, dataUrl), DEFAULT_LUUKYONE_LOGO_URL);

  // mergeCargoPartnerLists normalizes any legacy Khint Power default logos on other partners
  const merged = mergeCargoPartnerLists({
    defaults: CARGO_PARTNERS,
    localPartners: [],
    serverPartners: [
      {
        ...CARGO_PARTNERS[0],
        id: 'new-cargo-account',
        name: 'New Cargo Account',
        logoUrl: KHINT_POWER_LOGO_URL,
        fallbackLogoUrl: KHINT_POWER_LOGO_URL,
      },
    ],
    firestorePartners: [],
  });
  const khint = merged.find((p) => p.id === 'khint-power');
  const other = merged.find((p) => p.id === 'new-cargo-account');
  assert.equal(khint?.logoUrl, KHINT_POWER_LOGO_URL);
  assert.equal(other?.logoUrl, DEFAULT_LUUKYONE_LOGO_URL);
  assert.equal(other?.fallbackLogoUrl, DEFAULT_LUUKYONE_LOGO_URL);
});

test('resolveSafePartnerWebsiteUrl and formatPartnerWebsiteDisplay normalize safe domains and block unsafe schemes', () => {
  assert.equal(resolveSafePartnerWebsiteUrl(''), '');
  assert.equal(resolveSafePartnerWebsiteUrl('   '), '');
  assert.equal(resolveSafePartnerWebsiteUrl('https://fcstradingcompany.com/'), 'https://fcstradingcompany.com/');
  assert.equal(resolveSafePartnerWebsiteUrl('http://mcargo.us/track'), 'http://mcargo.us/track');
  assert.equal(resolveSafePartnerWebsiteUrl('www.nyseashipping.com'), 'https://www.nyseashipping.com/');
  assert.equal(resolveSafePartnerWebsiteUrl('jjcargoexpress.net'), 'https://jjcargoexpress.net/');

  // Unsafe schemes or non-domain strings are rejected
  assert.equal(resolveSafePartnerWebsiteUrl('javascript:alert(1)'), '');
  assert.equal(resolveSafePartnerWebsiteUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(resolveSafePartnerWebsiteUrl('ftp://files.example.com'), '');
  assert.equal(resolveSafePartnerWebsiteUrl('not a website'), '');
  assert.equal(resolveSafePartnerWebsiteUrl('none'), '');
  assert.equal(resolveSafePartnerWebsiteUrl('/relative/path'), '');

  // Clean display label formatting
  assert.equal(formatPartnerWebsiteDisplay('https://fcstradingcompany.com/'), 'fcstradingcompany.com');
  assert.equal(formatPartnerWebsiteDisplay('www.nyseashipping.com/'), 'nyseashipping.com');
  assert.equal(
    formatPartnerWebsiteDisplay('https://www.instagram.com/mnk_air_cargo'),
    'instagram.com/mnk_air_cargo'
  );
  assert.equal(formatPartnerWebsiteDisplay('javascript:alert(1)'), '');

  // List equivalence detects websiteUrl changes even when other fields match
  const baseA = { ...CARGO_PARTNERS[0], websiteUrl: '' };
  const baseB = { ...CARGO_PARTNERS[0], websiteUrl: 'https://khintpower.example.com/' };
  assert.equal(arePartnerListsEquivalent([baseA], [baseB]), false);
});
