import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTripPostFromDraft,
  containsBurmese,
  filterTripsForAssistant,
  formatDraftConfirmationReply,
  formatSearchConfirmationReply,
  parseLocationPair,
  sanitizeChatHistory,
  sanitizeSearchTripsArgs,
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

test('parseLocationPair resolves explicit City, Country and known Burmese/English hubs', () => {
  assert.deepEqual(parseLocationPair('Bangkok, Thailand'), { city: 'Bangkok', country: 'Thailand' });
  assert.deepEqual(parseLocationPair('ရန်ကုန်'), { city: 'Yangon', country: 'Myanmar' });
  assert.deepEqual(parseLocationPair('Singapore'), { city: 'Singapore', country: 'Singapore' });
  assert.deepEqual(parseLocationPair('UnknownTown'), { city: 'UnknownTown', country: 'International' });
});

test('validateCreateTripArgs accepts complete future trip and normalizes weight', () => {
  const result = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Yangon',
      travelDate: '2099-05-10',
      availableWeight: 12.34,
      notes: 'Documents and clothes only',
    },
    '2026-12-23'
  );

  assert.equal(result.missing.length, 0);
  assert.equal(result.invalid.length, 0);
  assert.ok(result.draft);
  assert.equal(result.draft.departureCity, 'Bangkok');
  assert.equal(result.draft.departureCountry, 'Thailand');
  assert.equal(result.draft.arrivalCity, 'Yangon');
  assert.equal(result.draft.arrivalCountry, 'Myanmar');
  assert.equal(result.draft.availableWeight, 12.3);
  assert.equal(result.draft.notes, 'Documents and clothes only');
});

test('validateCreateTripArgs reports missing required fields', () => {
  const result = validateCreateTripArgs({ origin: 'Bangkok' }, '2026-12-23');
  assert.equal(result.draft, undefined);
  assert.deepEqual(result.missing, ['destination', 'travelDate', 'availableWeight']);
});

test('validateCreateTripArgs rejects past date, out-of-range weight, and same origin/destination', () => {
  const result = validateCreateTripArgs(
    {
      origin: 'Bangkok',
      destination: 'Bangkok, Thailand',
      travelDate: '2020-01-01',
      availableWeight: 0.2,
      notes: 'test',
    },
    '2026-12-23'
  );
  assert.equal(result.draft, undefined);
  assert.equal(result.missing.length, 0);
  assert.equal(result.invalid.length, 3);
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

test('containsBurmese detects Myanmar script and confirmation helper matches language', () => {
  assert.equal(containsBurmese('မင်္ဂလာပါ ခရီးစဉ်တင်ချင်ပါတယ်'), true);
  assert.equal(containsBurmese('I want to post a trip'), false);

  const res = validateCreateTripArgs(
    { origin: 'Bangkok', destination: 'Yangon', travelDate: '2099-06-01', availableWeight: 5, notes: 'Dry snacks' },
    '2026-12-23'
  );
  assert.ok(res.draft);
  assert.ok(containsBurmese(formatDraftConfirmationReply(res.draft, true)));
  assert.equal(containsBurmese(formatDraftConfirmationReply(res.draft, false)), false);
});

test('buildTripPostFromDraft outputs only Firestore-allowed keys tied to UID with isVerified false', () => {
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
    { origin: 'Singapore', destination: 'Yangon', travelDate: '2099-08-15', availableWeight: 8, notes: 'Light parcels' },
    '2026-12-23'
  );
  assert.ok(validated.draft);

  const trip = buildTripPostFromDraft(validated.draft, MOCK_USER, 'firebase-uid-999', new Date('2026-12-23T12:00:00Z'));
  assert.equal(trip.userId, 'firebase-uid-999');
  assert.equal(trip.status, 'active');
  assert.equal(trip.traveler.isVerified, false);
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

  // Alias LA + Burmese Myanmar match active LA -> Yangon trip only (skips expired t3)
  const laToMyanmar = filterTripsForAssistant(
    sampleTrips,
    { origin: 'la', destination: 'မြန်မာ' },
    '2026-12-23'
  );
  assert.deepEqual(
    laToMyanmar.map((t) => t.id),
    ['t1']
  );

  // Exact travelDate filter
  const byDate = filterTripsForAssistant(sampleTrips, { travelDate: '2027-01-10' }, '2026-12-23');
  assert.deepEqual(
    byDate.map((t) => t.id),
    ['t2']
  );

  // No match
  assert.equal(
    filterTripsForAssistant(sampleTrips, { origin: 'Tokyo', destination: 'London' }, '2026-12-23').length,
    0
  );

  // Bilingual reply formatter
  assert.ok(containsBurmese(formatSearchConfirmationReply({ origin: 'LA', destination: 'Yangon' }, true)));
  assert.equal(containsBurmese(formatSearchConfirmationReply({ origin: 'LA', destination: 'Yangon' }, false)), false);
});
