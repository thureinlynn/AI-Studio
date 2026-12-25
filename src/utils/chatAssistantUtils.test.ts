import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addIsoDays,
  buildTripPostFromDraft,
  containsBurmese,
  extractContactsFromText,
  filterTripsForAssistant,
  findSimilarAndIdenticalTrips,
  formatDraftConfirmationReply,
  formatSearchConfirmationReply,
  inspectFacebookContact,
  inspectPhoneWithCountryCode,
  normalizeContactBundle,
  normalizeFacebookContact,
  normalizePhoneWithCountryCode,
  normalizeTelegramContact,
  normalizeUnicodeDigits,
  parseLocationPair,
  sanitizeChatHistory,
  sanitizeSearchTripsArgs,
  summarizeTripForAssistant,
  validateCreateTripArgs,
} from './chatAssistantUtils.ts';
import type { TripPost } from '../types/trip.ts';
import type { User } from '../types/user.ts';

const MOCK_USER: User = {
  id: 'uid-abc-123',
  name: 'Kyaw Zin',
  email: 'kyaw@example.com',
  avatarUrl: 'https://example.com/avatar.png',
  bio: 'Frequent BKK-RGN traveler',
  isVerified: true,
  contacts: {
    whatsapp: '+66812345678',
    viber: '+66812345678',
    telegram: '@kyawzin',
    facebook: '',
    phone: '+66812345678',
    preferred: 'whatsapp',
  },
  tripsCount: 2,
  languages: ['Burmese', 'English'],
  memberSince: '2025',
};

test('addIsoDays handles month, year, and leap-year rollovers cleanly', () => {
  assert.equal(addIsoDays('2026-05-10', -1), '2026-05-09');
  assert.equal(addIsoDays('2026-05-10', 2), '2026-05-12');
  assert.equal(addIsoDays('2026-05-01', -1), '2026-04-30');
  assert.equal(addIsoDays('2026-12-31', 2), '2027-01-02');
  assert.equal(addIsoDays('2028-02-28', 2), '2028-03-01');
});

test('parseLocationPair normalizes airport codes, script/arrondissement variants, and flags ambiguous cities', () => {
  assert.deepEqual(parseLocationPair('Bangkok, Thailand'), {
    city: 'Bangkok',
    country: 'Thailand',
    ambiguous: false,
  });
  assert.deepEqual(parseLocationPair('BKK'), {
    city: 'Bangkok',
    country: 'Thailand',
    ambiguous: false,
  });
  assert.deepEqual(parseLocationPair('Yangon / RGN'), {
    city: 'Yangon',
    country: 'Myanmar',
    ambiguous: false,
  });
  assert.deepEqual(parseLocationPair('CDG / Paris 18e'), {
    city: 'Paris',
    country: 'France',
    ambiguous: false,
  });
  assert.deepEqual(parseLocationPair('ရန်ကုန်'), {
    city: 'Yangon',
    country: 'Myanmar',
    ambiguous: false,
  });

  const ambiguous = parseLocationPair('Springfield');
  assert.equal(ambiguous.ambiguous, true);
  assert.equal(ambiguous.country, 'International');
  assert.ok(ambiguous.possibleCountries?.includes('United States'));

  const unknown = parseLocationPair('UnknownTown');
  assert.equal(unknown.ambiguous, true);
  assert.equal(unknown.country, 'International');
});

test('validateCreateTripArgs blocks zero-contact submissions', () => {
  const result = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Yangon',
      travelDate: '2099-05-10',
      dropOffLastDay: '2099-05-09',
      arrivalDate: '2099-05-12',
      availableWeight: 10,
      notes: 'Documents only',
      userConfirmed: true,
    },
    '2026-12-23'
  );
  assert.equal(result.draft, undefined);
  assert.ok(result.missing.some((m) => /contact/i.test(m)));
});

test('validateCreateTripArgs enforces Ambiguity Gate for derived dates and inferred country codes until userConfirmed=true', () => {
  // First pass without userConfirmed: dates are derived and phone lacks + code -> gate pauses!
  const unconfirmed = validateCreateTripArgs(
    {
      origin: 'BKK',
      destination: 'Yangon / RGN',
      travelDate: '2099-05-10',
      availableWeight: 12.34,
      notes: 'Documents and clothes only',
      viber: '09791234567',
    },
    '2026-12-23'
  );

  assert.equal(unconfirmed.draft, undefined);
  assert.equal(unconfirmed.missing.length, 0);
  assert.equal(unconfirmed.invalid.length, 0);
  assert.ok(unconfirmed.needsConfirmation.some((n) => n.includes('2099-05-09') && n.includes('2099-05-12')));
  assert.ok(unconfirmed.needsConfirmation.some((n) => n.includes('+959791234567')));
  assert.equal(unconfirmed.preview?.dropOffLastDay, '2099-05-09');
  assert.equal(unconfirmed.preview?.arrivalDate, '2099-05-12');

  // After explicit user confirmation -> finalized draft emitted with derived dates and normalized fields!
  const confirmed = validateCreateTripArgs(
    {
      origin: 'BKK',
      destination: 'Yangon / RGN',
      travelDate: '2099-05-10',
      availableWeight: 12.34,
      notes: 'Documents and clothes only',
      viber: '09791234567',
      userConfirmed: true,
    },
    '2026-12-23'
  );

  assert.equal(confirmed.missing.length, 0);
  assert.equal(confirmed.invalid.length, 0);
  assert.equal(confirmed.needsConfirmation.length, 0);
  assert.ok(confirmed.draft);
  assert.equal(confirmed.draft.departureCity, 'Bangkok');
  assert.equal(confirmed.draft.departureCountry, 'Thailand');
  assert.equal(confirmed.draft.arrivalCity, 'Yangon');
  assert.equal(confirmed.draft.arrivalCountry, 'Myanmar');
  assert.equal(confirmed.draft.travelDate, '2099-05-10');
  assert.equal(confirmed.draft.dropOffLastDay, '2099-05-09');
  assert.equal(confirmed.draft.arrivalDate, '2099-05-12');
  assert.equal(confirmed.draft.availableWeight, 12.3);
  assert.equal(confirmed.draft.viber, '+959791234567');
});

test('validateCreateTripArgs finalizes immediately when all dates, cities, and E.164 contacts are explicit', () => {
  const result = validateCreateTripArgs(
    {
      origin: 'CDG / Paris 18e',
      destination: 'Yangon, Myanmar',
      travelDate: '2099-05-10',
      dropOffLastDay: '2099-05-09',
      arrivalDate: '2099-05-12',
      availableWeight: 8,
      notes: 'Personal gifts',
      whatsapp: '+33612345678',
    },
    '2026-12-23'
  );
  assert.ok(result.draft);
  assert.equal(result.draft.departureCity, 'Paris');
  assert.equal(result.draft.departureCountry, 'France');
  assert.equal(result.draft.whatsapp, '+33612345678');
});

test('validateCreateTripArgs reports missing required fields and rejects past/invalid values', () => {
  const missingRes = validateCreateTripArgs({ origin: 'Bangkok' }, '2026-12-23');
  assert.equal(missingRes.draft, undefined);
  assert.ok(missingRes.missing.includes('destination'));
  assert.ok(missingRes.missing.includes('travelDate'));
  assert.ok(missingRes.missing.includes('availableWeight'));

  const invalidRes = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Bangkok, Thailand',
      travelDate: '2020-01-01',
      availableWeight: 0.2,
      notes: 'test',
      phone: '+66812345678',
    },
    '2026-12-23'
  );
  assert.equal(invalidRes.draft, undefined);
  assert.equal(invalidRes.invalid.length, 3);
});

test('sanitizeChatHistory drops invalid roles/empty entries and caps count and length', () => {
  const raw = [
    { role: 'system', content: 'hack' },
    { role: 'user', content: '   ' },
    { role: 'user', content: 'Hello LuuKyone' },
    { role: 'assistant', content: 'x'.repeat(2500) },
  ];
  const cleaned = sanitizeChatHistory(raw);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].role, 'user');
  assert.equal(cleaned[0].content, 'Hello LuuKyone');
  assert.equal(cleaned[1].role, 'assistant');
  assert.equal(cleaned[1].content.length, 2000);
});

test('containsBurmese detects Myanmar script and confirmation helper matches language and derived dates', () => {
  assert.equal(containsBurmese('မင်္ဂလာပါ ခရီးစဉ်တင်ချင်ပါတယ်'), true);
  assert.equal(containsBurmese('I want to post a trip'), false);

  const res = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Yangon',
      travelDate: '2099-06-01',
      dropOffLastDay: '2099-05-31',
      arrivalDate: '2099-06-03',
      availableWeight: 5,
      notes: 'Dry snacks',
      whatsapp: '+66812345678',
    },
    '2026-12-23'
  );
  assert.ok(res.draft);
  const mmReply = formatDraftConfirmationReply(res.draft, true);
  const enReply = formatDraftConfirmationReply(res.draft, false);
  assert.ok(containsBurmese(mmReply));
  assert.ok(mmReply.includes('2099-05-31') && mmReply.includes('2099-06-03'));
  assert.equal(containsBurmese(enReply), false);
  assert.ok(enReply.includes('2099-05-31') && enReply.includes('2099-06-03'));
});

test('buildTripPostFromDraft outputs Firestore-allowed keys with travel_date - 1 drop-off and travel_date + 2 arrival', () => {
  const ALLOWED_KEYS = new Set([
    'id',
    'userId',
    'departureCity',
    'departureCountry',
    'departureAirportCode',
    'arrivalCity',
    'arrivalCountry',
    'arrivalAirportCode',
    'departureDate',
    'arrivalDate',
    'lastDropOffDate',
    'checkOutDate',
    'weightCapacityKg',
    'weightAvailableKg',
    'serviceFeeType',
    'feeDescription',
    'announcement',
    'flightNumber',
    'dropOffLocationNote',
    'pickUpLocationNote',
    'acceptedItems',
    'prohibitedItems',
    'contacts',
    'traveler',
    'createdAt',
    'updatedAt',
    'status',
  ]);

  const validated = validateCreateTripArgs(
    {
      origin: 'Singapore',
      destination: 'Yangon',
      travelDate: '2099-08-15',
      availableWeight: 8,
      notes: 'Light parcels',
      whatsapp: '+6591234567',
      userConfirmed: true,
    },
    '2026-12-23'
  );
  assert.ok(validated.draft);

  const trip = buildTripPostFromDraft(validated.draft, MOCK_USER, 'firebase-uid-999', new Date('2026-12-23T12:00:00Z'));
  assert.equal(trip.userId, 'firebase-uid-999');
  assert.equal(trip.status, 'active');
  assert.equal(trip.traveler.isVerified, false);
  assert.equal(trip.departureDate, '2099-08-15');
  assert.equal(trip.lastDropOffDate, '2099-08-14');
  assert.equal(trip.arrivalDate, '2099-08-17');
  assert.equal(trip.checkOutDate, '2099-08-17');
  assert.equal(trip.weightAvailableKg, 8);
  assert.equal(trip.weightCapacityKg, 8);
  assert.equal(trip.announcement, 'Light parcels');

  for (const key of Object.keys(trip)) {
    assert.ok(ALLOWED_KEYS.has(key), `Unexpected Firestore key: ${key}`);
    assert.notEqual((trip as unknown as Record<string, unknown>)[key], undefined, `Key ${key} must not be undefined`);
  }
});

test('sanitizeSearchTripsArgs trims optional params and drops invalid dates', () => {
  assert.deepEqual(
    sanitizeSearchTripsArgs({ origin: '  Bangkok ', destination: 'Yangon', travelDate: '2027-01-15' }),
    { origin: 'Bangkok', destination: 'Yangon', travelDate: '2027-01-15' }
  );
  assert.deepEqual(
    sanitizeSearchTripsArgs({ origin: 'LA', travelDate: 'next-week' }),
    { origin: 'LA' }
  );
  assert.deepEqual(sanitizeSearchTripsArgs(null), {});
});

test('filterTripsForAssistant filters case-insensitively with aliases, dates, and active-only status', () => {
  const sampleTrips: TripPost[] = [
    {
      id: 't1',
      userId: 'u1',
      departureCity: 'Los Angeles',
      departureCountry: 'United States',
      departureAirportCode: 'LAX',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      lastDropOffDate: '2027-01-20',
      checkOutDate: '2027-01-25',
      weightCapacityKg: 20,
      weightAvailableKg: 12,
      serviceFeeType: 'shared_cost',
      announcement: 'LA to RGN',
      dropOffLocationNote: 'Downtown',
      pickUpLocationNote: 'Sule',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: '' },
      traveler: {
        name: 'Aung',
        avatarUrl: '',
        rating: 5,
        reviewCount: 0,
        tripsCompleted: 4,
        isVerified: true,
        memberSince: '2024',
        bio: '',
        languages: ['Burmese'],
      },
      createdAt: '2026-12-01T00:00:00Z',
      status: 'active',
    },
    {
      id: 't2',
      userId: 'u2',
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Singapore',
      arrivalCountry: 'Singapore',
      lastDropOffDate: '2027-01-10',
      checkOutDate: '2027-01-12',
      weightCapacityKg: 10,
      weightAvailableKg: 5,
      serviceFeeType: 'free',
      announcement: 'BKK to SIN',
      dropOffLocationNote: '',
      pickUpLocationNote: '',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: '' },
      traveler: {
        name: 'Mina',
        avatarUrl: '',
        rating: 5,
        reviewCount: 0,
        tripsCompleted: 1,
        isVerified: false,
        memberSince: '2025',
        bio: '',
        languages: ['English'],
      },
      createdAt: '2026-12-02T00:00:00Z',
      status: 'active',
    },
    {
      id: 't3',
      userId: 'u3',
      departureCity: 'Los Angeles',
      departureCountry: 'United States',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      lastDropOffDate: '2020-01-01',
      checkOutDate: '2020-01-05',
      weightCapacityKg: 15,
      weightAvailableKg: 15,
      serviceFeeType: 'shared_cost',
      announcement: 'Expired trip',
      dropOffLocationNote: '',
      pickUpLocationNote: '',
      acceptedItems: [],
      prohibitedItems: [],
      contacts: { whatsapp: '', viber: '', telegram: '' },
      traveler: {
        name: 'Old',
        avatarUrl: '',
        rating: 5,
        reviewCount: 0,
        tripsCompleted: 0,
        isVerified: false,
        memberSince: '2019',
        bio: '',
        languages: ['English'],
      },
      createdAt: '2019-12-01T00:00:00Z',
      status: 'active',
    },
  ];

  const laToMyanmar = filterTripsForAssistant(
    sampleTrips,
    { origin: 'la', destination: 'မြန်မာ' },
    '2026-12-23'
  );
  assert.deepEqual(laToMyanmar.map((t) => t.id), ['t1']);

  const byDate = filterTripsForAssistant(sampleTrips, { travelDate: '2027-01-10' }, '2026-12-23');
  assert.deepEqual(byDate.map((t) => t.id), ['t2']);

  assert.equal(
    filterTripsForAssistant(sampleTrips, { origin: 'Tokyo', destination: 'London' }, '2026-12-23').length,
    0
  );

  assert.ok(containsBurmese(formatSearchConfirmationReply({ origin: 'LA', destination: 'Yangon' }, true)));
  assert.equal(containsBurmese(formatSearchConfirmationReply({ origin: 'LA', destination: 'Yangon' }, false)), false);
});

test('normalizeUnicodeDigits converts Burmese numerals to ASCII', () => {
  assert.equal(normalizeUnicodeDigits('၀၉-၇၉၁၂၃၄၅၆၇'), '09-791234567');
});

test('normalizePhoneWithCountryCode detects country codes unambiguously and flags ambiguous local numbers without guessing', () => {
  // Myanmar local & Burmese digits -> +95
  assert.equal(normalizePhoneWithCountryCode('09-79123-4567'), '+959791234567');
  assert.equal(normalizePhoneWithCountryCode('၀၉၇၉၁၂၃၄၅၆၇'), '+959791234567');
  // Redundant trunk 0 after dial code -> +959..., +668...
  assert.equal(normalizePhoneWithCountryCode('+95 09 791234567'), '+959791234567');
  assert.equal(normalizePhoneWithCountryCode('+66 081-234-5678'), '+66812345678');
  assert.equal(normalizePhoneWithCountryCode('0066812345678'), '+66812345678');
  // Thailand local 08 & Thai 09 with Thailand hint
  assert.equal(normalizePhoneWithCountryCode('081-234-5678'), '+66812345678');
  assert.equal(normalizePhoneWithCountryCode('(Thai) 091-234-5678'), '+66912345678');
  // France 06/07 with Paris context -> +33
  assert.equal(
    normalizePhoneWithCountryCode('06 12 34 56 78', { origin: 'Paris, France' }),
    '+33612345678'
  );
  // Ambiguity check: 0612345678 when BOTH France and Thailand are in route without inline hint must NOT guess!
  const ambFrTh = inspectPhoneWithCountryCode('0612345678', {
    origin: 'Bangkok, Thailand',
    destination: 'Paris, France',
  });
  assert.equal(ambFrTh.ambiguous, true);
  assert.equal(ambFrTh.normalized, '');
  // Generic unknown 10 digits with no context -> ambiguous (must ask user!)
  const ambGeneric = inspectPhoneWithCountryCode('5551234567', {});
  assert.equal(ambGeneric.ambiguous, true);

  // Singapore 8-digit, Malaysia 01x, Japan 080, South Korea 010, US 10-digit, UK, AU, UAE
  assert.equal(normalizePhoneWithCountryCode('9123 4567'), '+6591234567');
  assert.equal(normalizePhoneWithCountryCode('012-3456789'), '+60123456789');
  assert.equal(normalizePhoneWithCountryCode('080-1234-5678'), '+818012345678');
  assert.equal(normalizePhoneWithCountryCode('010-1234-5678', { origin: 'Seoul' }), '+821012345678');
  assert.equal(
    normalizePhoneWithCountryCode('(213) 555-0199', { origin: 'Los Angeles, United States' }),
    '+12135550199'
  );
  assert.equal(normalizePhoneWithCountryCode('07700 900123'), '+447700900123');
  assert.equal(normalizePhoneWithCountryCode('0412 345 678'), '+61412345678');
  assert.equal(normalizePhoneWithCountryCode('050 123 4567'), '+971501234567');
});

test('inspectFacebookContact & normalizeFacebookContact validate URLs strictly and flag malformed links', () => {
  assert.equal(
    normalizeFacebookContact('https://web.facebook.com/kyaw.zin.99/?mibextid=ZbWKwL&fbclid=abc'),
    'https://web.facebook.com/kyaw.zin.99'
  );
  assert.equal(
    normalizeFacebookContact('https://www.facebook.com/profile.php?id=1000123456789&fbclid=xyz'),
    'https://www.facebook.com/profile.php?id=1000123456789'
  );
  assert.equal(normalizeFacebookContact('fb.com/su.hlaing'), 'https://fb.com/su.hlaing');
  assert.equal(normalizeFacebookContact('@mgmg_bkk'), 'https://www.facebook.com/mgmg_bkk');
  assert.equal(inspectFacebookContact('https://facebook.com/').status, 'malformed');
  assert.equal(inspectFacebookContact('https://instagram.com/user').status, 'malformed');
  assert.equal(inspectFacebookContact('javascript:alert(1)').status, 'malformed');
  assert.equal(normalizeFacebookContact('javascript:alert(1)'), '');
  assert.equal(normalizeFacebookContact('https://evil.example.com/phish'), '');
  assert.equal(normalizeTelegramContact('https://t.me/luukyone_dev'), '@luukyone_dev');

  // validateCreateTripArgs rejects malformed Facebook link and asks user to re-enter
  const badFbResult = validateCreateTripArgs(
    {
      origin: 'Bangkok, Thailand',
      destination: 'Yangon, Myanmar',
      travelDate: '2099-05-10',
      dropOffLastDay: '2099-05-09',
      arrivalDate: '2099-05-12',
      availableWeight: 5,
      notes: 'Documents',
      facebook: 'https://facebook.com/',
      userConfirmed: true,
    },
    '2026-12-23'
  );
  assert.equal(badFbResult.draft, undefined);
  assert.ok(badFbResult.invalid.some((msg) => /facebook/i.test(msg)));
});

test('extractContactsFromText & validateCreateTripArgs distinguish Phone, WhatsApp, Viber, Facebook and preserve Burmese paragraphs', () => {
  const messyPost = [
    'ဘန်ကောက်ကနေ ရန်ကုန် ပြန်ပါမယ်။',
    '',
    'စာရွက်စာတမ်းနဲ့ အဝတ်အစားများ သယ်ပေးပါမယ်။',
    'Phone: 09791234567',
    'WA / Viber: 081-234-5678',
    'Telegram: @kyaw_bkk',
    'FB: https://www.facebook.com/kyaw.bkk.travel?fbclid=123',
  ].join('\n');

  const extracted = extractContactsFromText(messyPost, {
    origin: 'Bangkok, Thailand',
    destination: 'Yangon, Myanmar',
  });
  assert.equal(extracted.phone, '+959791234567');
  assert.equal(extracted.whatsapp, '+66812345678');
  assert.equal(extracted.viber, '+66812345678');
  assert.equal(extracted.telegram, '@kyaw_bkk');
  assert.equal(extracted.facebook, 'https://www.facebook.com/kyaw.bkk.travel');

  const validated = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Yangon',
      travelDate: '2099-09-20',
      availableWeight: 10,
      notes: 'ဘန်ကောက်ကနေ ရန်ကုန် ပြန်ပါမယ်။\n\nစာရွက်စာတမ်းနဲ့ အဝတ်အစားများ သယ်ပေးပါမယ်။',
      whatsapp: '0812345678',
      userConfirmed: true,
    },
    '2026-12-23',
    messyPost
  );
  assert.ok(validated.draft);
  assert.ok(validated.draft.notes.includes('\n\n'));
  assert.equal(validated.draft.phone, '+959791234567');
  assert.equal(validated.draft.whatsapp, '+66812345678');
  assert.equal(validated.draft.viber, '+66812345678');
  assert.equal(validated.draft.telegram, '@kyaw_bkk');
  assert.equal(validated.draft.facebook, 'https://www.facebook.com/kyaw.bkk.travel');

  const tripDoc = buildTripPostFromDraft(validated.draft, MOCK_USER, 'uid-abc-123');
  assert.equal(tripDoc.contacts.whatsapp, '+66812345678');
  assert.equal(tripDoc.contacts.viber, '+66812345678');
  assert.equal(tripDoc.contacts.phone, '+959791234567');
  assert.equal(tripDoc.contacts.facebook, 'https://www.facebook.com/kyaw.bkk.travel');
  assert.equal(tripDoc.contacts.telegram, '@kyaw_bkk');

  const bundle = normalizeContactBundle(
    {
      phone: '91234567',
      whatsapp: '09791112222',
      viber: '0891112222',
      facebook: 'javascript:alert(1)',
    },
    '',
    { origin: 'Bangkok' }
  );
  assert.equal(bundle.phone, '+6591234567');
  assert.equal(bundle.whatsapp, '+959791112222');
  assert.equal(bundle.viber, '+66891112222');
  assert.equal(bundle.facebook, '');
  assert.equal(bundle.malformedFacebook, 'javascript:alert(1)');
});

test('sanitizeSearchTripsArgs, filterTripsForAssistant, and findSimilarAndIdenticalTrips compare same-route trips with other info', () => {
  const query = sanitizeSearchTripsArgs({
    origin: 'Bangkok',
    destination: 'Yangon',
    travelDate: '2099-06-15',
    minWeightKg: '၁၀',
    serviceFeeType: 'free',
    keyword: 'medicines',
    findIdenticalOrSimilar: true,
  });

  assert.equal(query.minWeightKg, 10);
  assert.equal(query.serviceFeeType, 'free');
  assert.equal(query.keyword, 'medicines');
  assert.equal(query.findIdenticalOrSimilar, true);

  const sampleTrips: TripPost[] = [
    {
      id: 'trip-exact',
      userId: 'u1',
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      departureDate: '2099-06-15',
      arrivalDate: '2099-06-17',
      lastDropOffDate: '2099-06-14',
      checkOutDate: '2099-06-17',
      weightCapacityKg: 15,
      weightAvailableKg: 12,
      serviceFeeType: 'free',
      announcement: 'Carrying dry snacks and medicines free of charge.',
      dropOffLocationNote: 'Siam BTS',
      pickUpLocationNote: 'Sanchaung',
      acceptedItems: ['Medicines', 'Documents'],
      prohibitedItems: ['Batteries'],
      contacts: { whatsapp: '+66811112222', viber: '', telegram: '', facebook: '', phone: '', preferred: 'whatsapp' },
      traveler: { name: 'Su Su', avatarUrl: '', rating: 5, reviewCount: 1, tripsCompleted: 2, isVerified: true, memberSince: '2025', bio: '', languages: ['Burmese'] },
      createdAt: '2026-12-20T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 'trip-other-info',
      userId: 'u2',
      departureCity: 'Bangkok',
      departureCountry: 'Thailand',
      arrivalCity: 'Yangon',
      arrivalCountry: 'Myanmar',
      departureDate: '2099-06-22',
      arrivalDate: '2099-06-24',
      lastDropOffDate: '2099-06-21',
      checkOutDate: '2099-06-24',
      weightCapacityKg: 8,
      weightAvailableKg: 6,
      serviceFeeType: 'shared_cost',
      announcement: 'Clothes and paperwork only.',
      dropOffLocationNote: 'Phra Ram 9',
      pickUpLocationNote: 'Hledan',
      acceptedItems: ['Documents', 'Clothes'],
      prohibitedItems: ['Liquids'],
      contacts: { whatsapp: '', viber: '+959791112233', telegram: '', facebook: '', phone: '', preferred: 'viber' },
      traveler: { name: 'Ko Min', avatarUrl: '', rating: 5, reviewCount: 0, tripsCompleted: 0, isVerified: false, memberSince: '2026', bio: '', languages: ['English'] },
      createdAt: '2026-12-21T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 'trip-other-route',
      userId: 'u3',
      departureCity: 'Singapore',
      departureCountry: 'Singapore',
      arrivalCity: 'Mandalay',
      arrivalCountry: 'Myanmar',
      lastDropOffDate: '2099-06-15',
      checkOutDate: '2099-06-17',
      weightCapacityKg: 20,
      weightAvailableKg: 20,
      serviceFeeType: 'free',
      announcement: 'Medicines welcome.',
      dropOffLocationNote: '',
      pickUpLocationNote: '',
      acceptedItems: ['Medicines'],
      prohibitedItems: [],
      contacts: { whatsapp: '+6591234567', viber: '', telegram: '', facebook: '', phone: '', preferred: 'whatsapp' },
      traveler: { name: 'Nilar', avatarUrl: '', rating: 5, reviewCount: 0, tripsCompleted: 1, isVerified: false, memberSince: '2026', bio: '', languages: ['English'] },
      createdAt: '2026-12-22T00:00:00.000Z',
      status: 'active',
    },
  ];

  const filtered = filterTripsForAssistant(sampleTrips, query, '2026-12-23');
  assert.deepEqual(filtered.map((t) => t.id), ['trip-exact']);

  const comparison = findSimilarAndIdenticalTrips(sampleTrips, query, '2026-12-23');
  assert.deepEqual(comparison.exactMatches.map((t) => t.id), ['trip-exact']);
  assert.deepEqual(comparison.sameRouteOtherInfo.map((t) => t.id), ['trip-other-info']);
  assert.equal(comparison.totalActiveCount, 3);

  const summary = summarizeTripForAssistant(comparison.sameRouteOtherInfo[0]);
  assert.deepEqual(summary.contactChannels, ['Viber']);
  assert.equal(summary.weightAvailableKg, 6);
  assert.equal(summary.serviceFeeType, 'shared_cost');

  // Honest zero-match fallback message
  const emptyReply = formatSearchConfirmationReply({ origin: 'Paris', destination: 'Yangon' }, false, 0);
  assert.ok(/No active trips currently match/i.test(emptyReply));
  assert.equal(/Here is what I found/i.test(emptyReply), false);
});

