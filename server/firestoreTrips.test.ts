import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearTripsServerCacheForTests,
  fetchTripsForAssistantServer,
  parseFirestoreTripDocument,
} from './firestoreTrips.ts';

test('parseFirestoreTripDocument parses a Firestore REST trip document accurately', () => {
  const doc = {
    name: 'projects/luukyone-b17b7/databases/(default)/documents/trips/trip-xyz-999',
    fields: {
      id: { stringValue: 'trip-xyz-999' },
      userId: { stringValue: 'user-owner-1' },
      departureCity: { stringValue: 'Bangkok' },
      departureCountry: { stringValue: 'Thailand' },
      arrivalCity: { stringValue: 'Yangon' },
      arrivalCountry: { stringValue: 'Myanmar' },
      departureDate: { stringValue: '2099-07-10' },
      lastDropOffDate: { stringValue: '2099-07-09' },
      arrivalDate: { stringValue: '2099-07-12' },
      checkOutDate: { stringValue: '2099-07-12' },
      weightCapacityKg: { doubleValue: 15 },
      weightAvailableKg: { doubleValue: 12.5 },
      serviceFeeType: { stringValue: 'shared_cost' },
      announcement: { stringValue: 'Taking dry snacks and documents.' },
      acceptedItems: {
        arrayValue: {
          values: [{ stringValue: 'Documents' }, { stringValue: 'Snacks' }],
        },
      },
      contacts: {
        mapValue: {
          fields: {
            whatsapp: { stringValue: '+66812345678' },
            viber: { stringValue: '+959791234567' },
            preferred: { stringValue: 'whatsapp' },
          },
        },
      },
      traveler: {
        mapValue: {
          fields: {
            name: { stringValue: 'Aung Aung' },
            isGoogleVerified: { booleanValue: true },
          },
        },
      },
      status: { stringValue: 'active' },
    },
  };

  const parsed = parseFirestoreTripDocument(doc);
  assert.ok(parsed);
  assert.equal(parsed.id, 'trip-xyz-999');
  assert.equal(parsed.userId, 'user-owner-1');
  assert.equal(parsed.departureCity, 'Bangkok');
  assert.equal(parsed.arrivalCity, 'Yangon');
  assert.equal(parsed.weightAvailableKg, 12.5);
  assert.equal(parsed.serviceFeeType, 'shared_cost');
  assert.deepEqual(parsed.acceptedItems, ['Documents', 'Snacks']);
  assert.equal(parsed.contacts.whatsapp, '+66812345678');
  assert.equal(parsed.contacts.viber, '+959791234567');
  assert.equal(parsed.traveler.name, 'Aung Aung');
  assert.equal(parsed.traveler.isGoogleVerified, true);
  assert.equal(parsed.status, 'active');
});

test('parseFirestoreTripDocument ignores deleted or incomplete trip docs', () => {
  assert.equal(
    parseFirestoreTripDocument({
      fields: {
        id: { stringValue: 't-del' },
        isDeleted: { booleanValue: true },
        departureCity: { stringValue: 'Bangkok' },
        arrivalCity: { stringValue: 'Yangon' },
      },
    }),
    null
  );
  assert.equal(parseFirestoreTripDocument({ fields: { id: { stringValue: 'missing-route' } } }), null);
});

test('fetchTripsForAssistantServer works offline when DISABLE_FIRESTORE_REST_SYNC=1', async () => {
  const prev = process.env.DISABLE_FIRESTORE_REST_SYNC;
  process.env.DISABLE_FIRESTORE_REST_SYNC = '1';
  clearTripsServerCacheForTests();
  try {
    const trips = await fetchTripsForAssistantServer({ forceRefresh: true });
    assert.ok(Array.isArray(trips));
  } finally {
    if (prev === undefined) {
      delete process.env.DISABLE_FIRESTORE_REST_SYNC;
    } else {
      process.env.DISABLE_FIRESTORE_REST_SYNC = prev;
    }
  }
});
