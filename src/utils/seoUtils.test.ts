import test from 'node:test';
import assert from 'node:assert/strict';
import { CARGO_PARTNERS } from '../data/cargoPartners';
import type { TripPost } from '../types/trip';
import {
  buildAppUrlPath,
  buildPartnerPublicUrl,
  buildTripPublicUrl,
  formatCanonicalUrl,
  generatePartnerJsonLd,
  generateSitemapXml,
  generateTripJsonLd,
  parseAppLocation,
  SITE_URL,
} from './seoUtils';

test('clean public URL helpers produce luukyone.astronerd.me/{Cargo Service} and /trip/{id}', () => {
  assert.equal(
    buildPartnerPublicUrl('khint-power'),
    `${SITE_URL}/khint-power`
  );
  assert.equal(
    formatCanonicalUrl(null, null, 'khint-power'),
    'https://luukyone.astronerd.me/khint-power'
  );
  assert.equal(
    buildTripPublicUrl('trip-123'),
    'https://luukyone.astronerd.me/trip/trip-123'
  );
  assert.equal(
    formatCanonicalUrl('trip-123'),
    'https://luukyone.astronerd.me/trip/trip-123'
  );
  assert.equal(formatCanonicalUrl(null, 'cargo'), 'https://luukyone.astronerd.me/?tab=cargo');
  assert.equal(formatCanonicalUrl(), 'https://luukyone.astronerd.me/');

  assert.equal(buildAppUrlPath({ partnerId: 'hello-air-cargo' }), '/hello-air-cargo');
  assert.equal(buildAppUrlPath({ tripId: 'trip-abc' }), '/trip/trip-abc');
  assert.equal(buildAppUrlPath({ tab: 'cargo' }), '/?tab=cargo');
  assert.equal(buildAppUrlPath({ tab: 'browse' }), '/');
});

test('parseAppLocation parses /{partnerId}, /trip/{tripId}, legacy queries, tabs, and ignores reserved paths', () => {
  assert.deepEqual(parseAppLocation('/khint-power', ''), {
    partnerId: 'khint-power',
    tripId: null,
    tab: null,
  });

  assert.deepEqual(parseAppLocation('/Hello%20Air%20Cargo/', ''), {
    partnerId: 'Hello Air Cargo',
    tripId: null,
    tab: null,
  });

  assert.deepEqual(parseAppLocation('/trip/trip-1731571200000-1', ''), {
    partnerId: null,
    tripId: 'trip-1731571200000-1',
    tab: null,
  });

  // Legacy query parameters still resolve seamlessly
  assert.deepEqual(parseAppLocation('/', '?partner=khint-power'), {
    partnerId: 'khint-power',
    tripId: null,
    tab: null,
  });
  assert.deepEqual(parseAppLocation('/', '?trip=trip-999'), {
    partnerId: null,
    tripId: 'trip-999',
    tab: null,
  });

  // Tab paths and tab queries
  assert.deepEqual(parseAppLocation('/', '?tab=cargo'), {
    partnerId: null,
    tripId: null,
    tab: 'cargo',
  });
  assert.deepEqual(parseAppLocation('/cargo', ''), {
    partnerId: null,
    tripId: null,
    tab: 'cargo',
  });

  // Reserved endpoints & static files must NOT be mistaken for cargo partner slugs
  for (const reserved of [
    '/',
    '/api',
    '/api/partners',
    '/robots.txt',
    '/sitemap.xml',
    '/favicon.ico',
    '/assets/logo.png',
    '/googlec247b0f225e80c29.html',
    '/trip',
  ]) {
    assert.deepEqual(parseAppLocation(reserved, ''), {
      partnerId: null,
      tripId: null,
      tab: null,
    });
  }
});

test('JSON-LD and sitemap output clean /{partnerId} and /trip/{tripId} public links', () => {
  const partnerLd = generatePartnerJsonLd(CARGO_PARTNERS[0]);
  assert.equal(partnerLd.url, 'https://luukyone.astronerd.me/khint-power');

  const sampleTrip: TripPost = {
    id: 'trip-sample-101',
    userId: 'user-1',
    departureCity: 'Bangkok',
    departureCountry: 'Thailand',
    arrivalCity: 'Yangon',
    arrivalCountry: 'Myanmar',
    lastDropOffDate: '2026-12-20',
    checkOutDate: '2026-12-22',
    weightCapacityKg: 10,
    weightAvailableKg: 10,
    serviceFeeType: 'free',
    feeDescription: 'Free help',
    announcement: 'Extra luggage space from Bangkok to Yangon',
    dropOffLocationNote: 'Siam BTS',
    pickUpLocationNote: 'Junction City',
    acceptedItems: ['Documents'],
    prohibitedItems: ['Liquids'],
    traveler: {
      name: 'Min Thu',
      avatarUrl: '',
      rating: 5,
      reviewCount: 0,
      tripsCompleted: 0,
      isVerified: true,
      memberSince: 'Dec 2026',
      bio: 'Frequent traveler',
      languages: ['English', 'Myanmar'],
    },
    contacts: {
      preferred: 'whatsapp',
      whatsapp: '+66812345678',
      viber: '',
      telegram: '',
    },
    createdAt: '2026-12-06T08:00:00.000Z',
    status: 'active',
  };
  const tripLd = generateTripJsonLd(sampleTrip);
  assert.equal(
    tripLd['@graph'][1]?.offers?.url,
    'https://luukyone.astronerd.me/trip/trip-sample-101'
  );

  const xml = generateSitemapXml([sampleTrip], SITE_URL, [CARGO_PARTNERS[0]]);
  assert.ok(xml.includes('<loc>https://luukyone.astronerd.me/khint-power</loc>'));
  assert.ok(xml.includes('<loc>https://luukyone.astronerd.me/trip/trip-sample-101</loc>'));
});
