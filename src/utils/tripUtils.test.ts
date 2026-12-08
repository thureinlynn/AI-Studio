import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDropOffStatus,
  formatDateDisplay,
  filterAndSortTrips,
  fuzzyMatchAndRankTrips,
  formatFacebookUrl,
  formatTelegramUrl,
  formatTelUrl,
  sanitizePhoneNumber,
  sanitizeExternalHttpUrl,
  buildCompletedTripsCountMap,
  getCompletedTripsCount,
  countCompletedTripsForTraveler,
  areTripListsEquivalent,
  buildTripDuplicateSignature,
  findDuplicateActiveTrip,
  deduplicateActiveTrips,
  matchesExactTripDate,
  mergeTripLists,
} from './tripUtils';
import { safeJsonLdStringify, escapeXml } from './seoUtils';
import type { TripPost } from '../types/trip';

test('getDropOffStatus handles missing or invalid dates safely', () => {
  const missing = getDropOffStatus(undefined, '2026-11-13');
  assert.equal(missing.label, 'Drop-off date TBD');
  assert.equal(missing.isExpired, false);

  const invalid = getDropOffStatus('not-a-date', '2026-11-13');
  assert.equal(invalid.label, 'Drop-off date TBD');
  assert.equal(invalid.isExpired, false);
});

test('getDropOffStatus computes upcoming, today, and expired statuses accurately', () => {
  const today = getDropOffStatus('2026-11-13', '2026-11-13');
  assert.equal(today.label, 'Drop-off today!');
  assert.equal(today.isUrgent, true);
  assert.equal(today.isExpired, false);

  const oneDay = getDropOffStatus('2026-11-14', '2026-11-13');
  assert.equal(oneDay.label, '1 day left to drop off');
  assert.equal(oneDay.isUrgent, true);
  assert.equal(oneDay.isExpired, false);

  const expired = getDropOffStatus('2026-11-12', '2026-11-13');
  assert.equal(expired.label, 'Drop-off closed');
  assert.equal(expired.isExpired, true);
});

test('formatDateDisplay formats YYYY-MM-DD cleanly', () => {
  assert.equal(formatDateDisplay('2026-11-15'), 'Nov 15, 2026');
  assert.equal(formatDateDisplay(''), '');
});

test('filterAndSortTrips excludes expired and booked trips by default', () => {
  const refDate = new Date(2026, 10, 13);
  const trips: TripPost[] = [
    {
      id: 't1',
      userId: 'u1',
      traveler: { name: 'Alice', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      departureDate: '2026-11-20',
      arrivalDate: '2026-11-20',
      lastDropOffDate: '2026-11-19',
      checkOutDate: '2026-11-21',
      dropOffLocationNote: 'Siam',
      pickUpLocationNote: 'Downtown',
      weightAvailableKg: 10,
      weightCapacityKg: 20,
      serviceFeeType: 'free',
      announcement: 'Happy to help',
      acceptedItems: ['Documents'],
      prohibitedItems: ['Liquids'],
      contacts: { whatsapp: '+66123456', viber: '', telegram: '', preferred: 'whatsapp' },
      createdAt: '2026-11-10T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 't2',
      userId: 'u2',
      traveler: { name: 'Bob', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
      departureCity: 'Singapore',
      departureCountry: 'Singapore',
      arrivalCity: 'Tokyo',
      arrivalCountry: 'Japan',
      departureDate: '2026-11-05',
      arrivalDate: '2026-11-05',
      lastDropOffDate: '2026-11-04',
      checkOutDate: '2026-11-06',
      dropOffLocationNote: 'Orchard',
      pickUpLocationNote: 'Shinjuku',
      weightAvailableKg: 5,
      weightCapacityKg: 10,
      serviceFeeType: 'free',
      announcement: 'Expired trip',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: 'bob', preferred: 'telegram' },
      createdAt: '2026-11-01T00:00:00.000Z',
      status: 'active',
    },
  ];

  const activeOnly = filterAndSortTrips(
    trips,
    { query: '', departureCity: '', arrivalCity: '', sortBy: 'date_asc' },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].id, 't1');
});

test('contact and external URL sanitizers block phishing domains and unsafe URI schemes', () => {
  assert.equal(sanitizeExternalHttpUrl('https://airasia.com/deals'), 'https://airasia.com/deals');
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>alert(1)</script>'), '');

  assert.equal(formatFacebookUrl('https://www.facebook.com/traveler.alex'), 'https://www.facebook.com/traveler.alex');
  assert.equal(formatFacebookUrl('alex_thant'), 'https://facebook.com/alex_thant');
  assert.equal(formatFacebookUrl('https://evil-phishing.example.com/login'), '');
  assert.equal(formatFacebookUrl('javascript:alert(1)'), 'https://facebook.com/javascriptalert1');

  assert.equal(formatTelegramUrl('@alex_travel?start=evil/../foo'), 'https://t.me/alex_travelstartevilfoo');

  assert.equal(sanitizePhoneNumber('+66 81-234-5678'), '66812345678');
  assert.equal(sanitizePhoneNumber('123'), '');
  assert.equal(formatTelUrl('+66 81 234 5678'), 'tel:+66812345678');
  assert.equal(formatTelUrl('javascript:alert(1)'), '');
});

test('SEO JSON-LD and XML helpers escape script breakout and XML metacharacters', () => {
  const payload = { description: '</script><script>alert(1)</script>&test' };
  const serialized = safeJsonLdStringify(payload);
  assert.equal(serialized.includes('</script>'), false);
  assert.equal(serialized.includes('\\u003c/script\\u003e'), true);

  const xml = escapeXml('https://example.com/?a=1&b="<evil>"');
  assert.equal(xml, 'https://example.com/?a=1&amp;b=&quot;&lt;evil&gt;&quot;');
});

test('buildCompletedTripsCountMap matches countCompletedTripsForTraveler without double-counting', () => {
  const refDate = new Date(2026, 10, 13);
  const baseTrip = {
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Yangon',
    arrivalCountry: 'Myanmar',
    departureDate: '2026-11-01',
    arrivalDate: '2026-11-01',
    checkOutDate: '2026-11-02',
    dropOffLocationNote: '',
    pickUpLocationNote: '',
    weightAvailableKg: 5,
    weightCapacityKg: 10,
    serviceFeeType: 'free' as const,
    announcement: '',
    acceptedItems: [],
    prohibitedItems: [],
    contacts: { whatsapp: '', viber: '', telegram: '', preferred: 'whatsapp' as const },
    createdAt: '2026-10-20T00:00:00.000Z',
  };

  const trips: TripPost[] = [
    {
      ...baseTrip,
      id: 'done-1',
      userId: 'u1',
      traveler: { name: 'Alice', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: [] },
      lastDropOffDate: '2026-11-01',
      status: 'active',
    },
    {
      ...baseTrip,
      id: 'done-2',
      userId: 'u1',
      traveler: { name: 'Alice', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: [] },
      lastDropOffDate: '2026-11-25',
      status: 'completed',
    },
    {
      ...baseTrip,
      id: 'active-3',
      userId: 'u1',
      traveler: { name: 'Alice', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: [] },
      lastDropOffDate: '2099-11-25',
      status: 'active',
    },
  ];

  const index = buildCompletedTripsCountMap(trips, refDate);
  assert.equal(getCompletedTripsCount(index, { userId: 'u1', name: 'Alice' }), 2);
  assert.equal(getCompletedTripsCount(index, { name: 'alice' }), 2);
  assert.equal(getCompletedTripsCount(index, { userId: 'unknown', name: 'Nobody' }), 0);

  // Verify parity with direct counter when using past date
  assert.equal(
    getCompletedTripsCount(buildCompletedTripsCountMap([trips[0]]), { userId: 'u1', name: 'Alice' }),
    countCompletedTripsForTraveler([trips[0]], { userId: 'u1', name: 'Alice' })
  );
});

test('areTripListsEquivalent detects matching and modified trip arrays accurately', () => {
  const tripA = { id: 'a', status: 'active', createdAt: '2026-11-10', weightAvailableKg: 10, lastDropOffDate: '2026-11-20' } as TripPost;
  const tripB = { id: 'a', status: 'active', createdAt: '2026-11-10', weightAvailableKg: 10, lastDropOffDate: '2026-11-20' } as TripPost;
  const tripC = { id: 'a', status: 'fully_booked', createdAt: '2026-11-10', weightAvailableKg: 10, lastDropOffDate: '2026-11-20' } as TripPost;

  assert.equal(areTripListsEquivalent([tripA], [tripB]), true);
  assert.equal(areTripListsEquivalent([tripA], [tripC]), false);
  assert.equal(areTripListsEquivalent([tripA], []), false);
});

test('findDuplicateActiveTrip and deduplicateActiveTrips block same-user matching-announcement duplicates while preserving distinct trips on same route/date', () => {
  const refDate = new Date(2026, 10, 13);
  const baseTrip: TripPost = {
    id: 'trip-1',
    userId: 'user-a',
    traveler: {
      name: 'Traveler A',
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
    departureDate: '2026-12-10',
    arrivalDate: '2026-12-12',
    lastDropOffDate: '2026-12-10',
    checkOutDate: '2026-12-12',
    dropOffLocationNote: '',
    pickUpLocationNote: '',
    weightAvailableKg: 10,
    weightCapacityKg: 10,
    serviceFeeType: 'free',
    announcement: 'Morning flight TG403, clothes & documents only',
    acceptedItems: [],
    prohibitedItems: [],
    contacts: { whatsapp: '+66123456', viber: '', telegram: '', preferred: 'whatsapp' },
    createdAt: '2026-11-20T10:00:00.000Z',
    status: 'active',
  };

  const duplicateLater: TripPost = {
    ...baseTrip,
    id: 'trip-2',
    departureCity: '  bangkok  ',
    arrivalCity: 'YANGON',
    announcement: '  MORNING  flight\nTG403, clothes & documents only  ',
    createdAt: '2026-11-20T10:01:00.000Z',
    updatedAt: '2026-11-20T10:05:00.000Z',
  };

  const sameRouteDateDifferentTrip: TripPost = {
    ...baseTrip,
    id: 'trip-second-flight',
    announcement: 'Evening flight 8M336, sealed snacks & electronics',
    createdAt: '2026-11-20T10:02:00.000Z',
  };

  const bookedSameRoute: TripPost = {
    ...baseTrip,
    id: 'trip-booked',
    status: 'fully_booked',
  };

  const otherUserSameRoute: TripPost = {
    ...baseTrip,
    id: 'trip-other-user',
    userId: 'user-b',
  };

  const sameUserDifferentDates: TripPost = {
    ...baseTrip,
    id: 'trip-diff-date',
    lastDropOffDate: '2026-12-20',
    checkOutDate: '2026-12-22',
  };

  assert.equal(
    buildTripDuplicateSignature(baseTrip),
    buildTripDuplicateSignature(duplicateLater)
  );
  assert.notEqual(
    buildTripDuplicateSignature(baseTrip),
    buildTripDuplicateSignature(sameRouteDateDifferentTrip)
  );

  // Detects same-user active trip when city & announcement match regardless of casing/spacing
  const found = findDuplicateActiveTrip(
    [baseTrip, sameRouteDateDifferentTrip, otherUserSameRoute, sameUserDifferentDates],
    {
      userId: 'user-a',
      departureCity: '  bangkok ',
      arrivalCity: 'YANGON',
      lastDropOffDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      announcement: 'morning flight tg403, clothes & documents only',
    },
    { referenceDate: refDate }
  );
  assert.equal(found?.id, 'trip-1');

  // Allows posting another distinct trip on the same route and dates when announcement differs
  assert.equal(
    findDuplicateActiveTrip(
      [baseTrip],
      {
        userId: 'user-a',
        departureCity: 'Bangkok',
        arrivalCity: 'Yangon',
        lastDropOffDate: '2026-12-10',
        checkOutDate: '2026-12-12',
        announcement: 'Evening flight 8M336, sealed snacks & electronics',
      },
      { referenceDate: refDate }
    ),
    null
  );

  // Excludes own ID when editing
  assert.equal(
    findDuplicateActiveTrip([baseTrip], baseTrip, { excludeTripId: 'trip-1', referenceDate: refDate }),
    null
  );

  // Ignores fully_booked / expired listings and different users/dates
  assert.equal(
    findDuplicateActiveTrip([bookedSameRoute, otherUserSameRoute, sameUserDifferentDates], baseTrip, { referenceDate: refDate }),
    null
  );

  // Deduplication collapses user-a matching-announcement duplicate (keeping newest updatedAt: trip-2)
  // while keeping distinct trip on the same route & dates (trip-second-flight)
  const deduped = deduplicateActiveTrips(
    [baseTrip, duplicateLater, sameRouteDateDifferentTrip, bookedSameRoute, otherUserSameRoute, sameUserDifferentDates],
    refDate
  );
  assert.deepEqual(
    deduped.map((t) => t.id),
    ['trip-2', 'trip-second-flight', 'trip-booked', 'trip-other-user', 'trip-diff-date']
  );
});

test('fuzzyMatchAndRankTrips and filterAndSortTrips handle typos, multi-word queries, and relevance ranking', () => {
  const refDate = new Date(2026, 10, 13);
  const makeTrip = (id: string, overrides: Partial<TripPost>): TripPost => ({
    id,
    userId: `u-${id}`,
    traveler: {
      name: 'Traveler',
      avatarUrl: '',
      bio: '',
      isVerified: false,
      rating: 5,
      reviewCount: 0,
      memberSince: '2026',
      tripsCompleted: 0,
      languages: ['English'],
      ...(overrides.traveler || {}),
    },
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Yangon',
    arrivalCountry: 'Myanmar',
    departureDate: '2026-12-10',
    arrivalDate: '2026-12-12',
    lastDropOffDate: '2026-12-10',
    checkOutDate: '2026-12-12',
    dropOffLocationNote: '',
    pickUpLocationNote: '',
    weightAvailableKg: 10,
    weightCapacityKg: 10,
    serviceFeeType: 'free',
    announcement: '',
    acceptedItems: ['Documents'],
    prohibitedItems: [],
    contacts: { whatsapp: '+66123456', viber: '', telegram: '', preferred: 'whatsapp' },
    createdAt: '2026-11-10T00:00:00.000Z',
    status: 'active',
    ...overrides,
  });

  const directCityMatch = makeTrip('direct-city', {
    departureCity: 'Bangkok',
    arrivalCity: 'Yangon',
    departureDate: '2026-12-20',
    lastDropOffDate: '2026-12-19',
    checkOutDate: '2026-12-21',
    traveler: { name: 'Su Myat', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
    announcement: 'Flying direct with space for cosmetics and medicines.',
  });

  const noteOnlyMatch = makeTrip('note-only', {
    departureCity: 'Singapore',
    departureCountry: 'Singapore',
    arrivalCity: 'Tokyo',
    arrivalCountry: 'Japan',
    departureDate: '2026-12-01',
    lastDropOffDate: '2026-11-30',
    checkOutDate: '2026-12-02',
    traveler: { name: 'Kenji Sato', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
    announcement: 'Layover stop near Bangkok airport before flying to Tokyo.',
    acceptedItems: ['Electronics'],
  });

  const bangkokToTokyo = makeTrip('bkk-tokyo', {
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Tokyo',
    arrivalCountry: 'Japan',
    traveler: { name: 'Aung Kyaw', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
    announcement: 'Carrying gifts and documents cleanly.',
  });

  const allTrips = [noteOnlyMatch, bangkokToTokyo, directCityMatch];

  // 1. Typo matching: "Bangok" should match Bangkok trips (both departureCity and note) and rank city matches ahead of note-only matches
  const bangokResults = filterAndSortTrips(
    allTrips,
    { query: 'Bangok', departureCity: '', arrivalCity: '', sortBy: 'relevance' },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.ok(bangokResults.length >= 2);
  assert.notEqual(bangokResults[0].id, 'note-only');
  assert.ok(bangokResults.some((t) => t.id === 'direct-city'));

  // 2. Typo matching in traveler name ("Knj Sato" or "Kenj") & notes ("cosmtics")
  const nameMatches = fuzzyMatchAndRankTrips(allTrips, 'Kenj');
  assert.equal(nameMatches[0]?.trip.id, 'note-only');

  const noteMatches = fuzzyMatchAndRankTrips(allTrips, 'cosmtics');
  assert.equal(noteMatches[0]?.trip.id, 'direct-city');

  // 3. Multi-word fuzzy query ("Bangok Yagon") matches only Bangkok -> Yangon
  const multiWordResults = filterAndSortTrips(
    allTrips,
    { query: 'Bangok Yagon', departureCity: '', arrivalCity: '', sortBy: 'relevance' },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(
    multiWordResults.map((t) => t.id),
    ['direct-city']
  );

  // 4. Smart natural-language query ("bkk to rgn 10kg free docs") filters route + weight + fee + synonym
  const smartHeavyBangkokYangon = makeTrip('smart-heavy', {
    departureCity: 'Bangkok',
    arrivalCity: 'Yangon',
    weightAvailableKg: 15,
    serviceFeeType: 'free',
    acceptedItems: ['Documents'],
    departureDate: '2026-12-08',
    lastDropOffDate: '2026-12-07',
    checkOutDate: '2026-12-09',
  });
  const smartPaidBangkokYangon = makeTrip('smart-paid', {
    departureCity: 'Bangkok',
    arrivalCity: 'Yangon',
    weightAvailableKg: 20,
    serviceFeeType: 'shared_cost',
    acceptedItems: ['Documents'],
    departureDate: '2026-12-06',
    lastDropOffDate: '2026-12-05',
    checkOutDate: '2026-12-07',
  });
  const smartLightBangkokYangon = makeTrip('smart-light', {
    departureCity: 'Bangkok',
    arrivalCity: 'Yangon',
    weightAvailableKg: 5,
    serviceFeeType: 'free',
    acceptedItems: ['Documents'],
    departureDate: '2026-12-15',
    lastDropOffDate: '2026-12-14',
    checkOutDate: '2026-12-16',
  });

  const smartPool = [smartPaidBangkokYangon, smartLightBangkokYangon, smartHeavyBangkokYangon];
  const smartResults = filterAndSortTrips(
    smartPool,
    { query: 'bkk to rgn 10kg free docs', departureCity: '', arrivalCity: '', sortBy: 'relevance' },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(
    smartResults.map((t) => t.id),
    ['smart-heavy']
  );

  const filteredStructured = filterAndSortTrips(
    smartPool,
    {
      query: '',
      departureCity: '',
      arrivalCity: '',
      dateTo: '2026-12-10',
      serviceFeeType: 'all',
      sortBy: 'date_asc',
    },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(
    filteredStructured.map((t) => t.id),
    ['smart-paid', 'smart-heavy']
  );
});

test('matchesExactTripDate and filterAndSortTrips match exact trip dates accurately', () => {
  const refDate = new Date(2026, 11, 1); // Dec 1, 2026
  const baseTrip = (id: string, overrides: Partial<TripPost>): TripPost => ({
    id,
    userId: 'u1',
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Yangon',
    arrivalCountry: 'Myanmar',
    lastDropOffDate: '2026-12-09',
    checkOutDate: '2026-12-11',
    weightCapacityKg: 10,
    weightAvailableKg: 10,
    serviceFeeType: 'free',
    announcement: 'Trip announcement',
    dropOffLocationNote: 'Siam',
    pickUpLocationNote: 'Downtown',
    acceptedItems: ['Documents'],
    prohibitedItems: [],
    contacts: { whatsapp: '+66812345678', viber: '', telegram: '' },
    traveler: {
      name: 'Traveler',
      avatarUrl: '',
      rating: 5,
      reviewCount: 1,
      tripsCompleted: 1,
      isVerified: true,
      memberSince: '2026',
      bio: '',
      languages: ['English'],
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    status: 'active',
    ...overrides,
  });

  const tripA = baseTrip('a', {
    lastDropOffDate: '2026-12-05',
    departureDate: '2026-12-06',
    checkOutDate: '2026-12-07',
  });
  const tripB = baseTrip('b', {
    lastDropOffDate: '2026-12-10T10:00:00.000Z',
    checkOutDate: '2026-12-12',
    arrivalDate: '2026-12-12',
  });

  assert.equal(matchesExactTripDate(tripA, '2026-12-05'), true);
  assert.equal(matchesExactTripDate(tripA, '2026-12-06'), true);
  assert.equal(matchesExactTripDate(tripA, '2026-12-07'), true);
  assert.equal(matchesExactTripDate(tripA, '2026-12-08'), false);
  assert.equal(matchesExactTripDate(tripB, '2026-12-10'), true);
  assert.equal(matchesExactTripDate(tripB, '2026-12-11'), false);

  const exactDropOffResults = filterAndSortTrips(
    [tripA, tripB],
    {
      query: '',
      departureCity: '',
      arrivalCity: '',
      exactDate: '2026-12-05',
      sortBy: 'date_asc',
    },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(exactDropOffResults.map((t) => t.id), ['a']);

  const exactDeliveryResults = filterAndSortTrips(
    [tripA, tripB],
    {
      query: '',
      departureCity: '',
      arrivalCity: '',
      exactDate: '2026-12-12',
      sortBy: 'date_asc',
    },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(exactDeliveryResults.map((t) => t.id), ['b']);

  const noMatchResults = filterAndSortTrips(
    [tripA, tripB],
    {
      query: '',
      departureCity: '',
      arrivalCity: '',
      exactDate: '2026-12-11',
      sortBy: 'date_asc',
    },
    { hideExpired: true, hideFullyBooked: true, referenceDate: refDate }
  );
  assert.deepEqual(noMatchResults, []);
});

test('mergeTripLists combines Firestore and server trips without dropping server-only or owner-scoped trips', () => {
  const makeTrip = (id: string, userId: string, createdAt: string, updatedAt?: string): TripPost => ({
    id,
    userId,
    traveler: { name: 'Traveler', avatarUrl: '', bio: '', isVerified: false, rating: 5, reviewCount: 0, memberSince: '2026', tripsCompleted: 0, languages: ['English'] },
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Yangon',
    arrivalCountry: 'Myanmar',
    departureDate: '2026-12-20',
    arrivalDate: '2026-12-20',
    lastDropOffDate: '2026-12-19',
    checkOutDate: '2026-12-21',
    dropOffLocationNote: 'Siam',
    pickUpLocationNote: 'Downtown',
    weightAvailableKg: 10,
    weightCapacityKg: 20,
    serviceFeeType: 'free',
    announcement: 'Details',
    acceptedItems: [],
    prohibitedItems: [],
    contacts: { whatsapp: '', viber: '', telegram: '', preferred: 'whatsapp' },
    createdAt,
    ...(updatedAt ? { updatedAt } : {}),
    status: 'active',
  });

  const srvOnly = makeTrip('srv-1', 'u1', '2026-12-01T00:00:00.000Z');
  const sharedSrv = makeTrip('shared-1', 'u2', '2026-12-02T00:00:00.000Z', '2026-12-02T01:00:00.000Z');
  const sharedFsNewer = makeTrip('shared-1', 'u2', '2026-12-02T00:00:00.000Z', '2026-12-02T05:00:00.000Z');
  const fsOnly = makeTrip('fs-1', 'u3', '2026-12-03T00:00:00.000Z');

  const mergedFull = mergeTripLists({
    serverTrips: [srvOnly, sharedSrv],
    firestoreTrips: [sharedFsNewer, fsOnly],
    ownerOnlyFirestore: false,
  });
  assert.deepEqual(mergedFull.map((t) => t.id), ['fs-1', 'shared-1', 'srv-1']);
  assert.equal(mergedFull.find((t) => t.id === 'shared-1')?.updatedAt, '2026-12-02T05:00:00.000Z');

  const mergedOwner = mergeTripLists({
    existingTrips: [srvOnly],
    serverTrips: [sharedSrv],
    firestoreTrips: [fsOnly],
    ownerOnlyFirestore: true,
  });
  assert.deepEqual(mergedOwner.map((t) => t.id), ['fs-1', 'shared-1', 'srv-1']);
});



