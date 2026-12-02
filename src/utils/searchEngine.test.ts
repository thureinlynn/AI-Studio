import test from 'node:test';
import assert from 'node:assert/strict';
import type { TripPost } from '../types/trip';
import {
  buildActiveRouteSuggestions,
  findDidYouMeanSuggestion,
  getSearchSuggestions,
  getTripMatchSnippet,
  parseSmartSearchQuery,
} from './searchEngine';

const makeSampleTrip = (id: string, overrides: Partial<TripPost> = {}): TripPost => ({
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
  departureDate: '2026-12-20',
  arrivalDate: '2026-12-21',
  lastDropOffDate: '2026-12-19',
  checkOutDate: '2026-12-21',
  dropOffLocationNote: 'Siam BTS exit 2',
  pickUpLocationNote: 'Downtown Yangon',
  weightAvailableKg: 10,
  weightCapacityKg: 20,
  serviceFeeType: 'free',
  announcement: 'Flying direct with space for cosmetics and medicines.',
  acceptedItems: ['Documents', 'Cosmetics'],
  prohibitedItems: [],
  contacts: { whatsapp: '+66812345678', viber: '', telegram: '', preferred: 'whatsapp' },
  createdAt: '2026-11-10T00:00:00.000Z',
  status: 'active',
  ...overrides,
});

test('parseSmartSearchQuery extracts directional routes, IATA codes, weight, fee, and synonyms', () => {
  const parsed = parseSmartSearchQuery('BKK to RGN 10kg free docs');
  assert.equal(parsed.isDirectionalRoute, true);
  assert.equal(parsed.routeFrom, 'Bangkok');
  assert.equal(parsed.routeTo, 'Yangon');
  assert.equal(parsed.minWeightKg, 10);
  assert.equal(parsed.serviceFeeType, 'free');
  assert.deepEqual(parsed.keywords, ['documents']);
  assert.ok(parsed.interpretationBadges.some((b) => b.kind === 'route' && b.label === 'Bangkok → Yangon'));
  assert.ok(parsed.interpretationBadges.some((b) => b.kind === 'weight' && b.label === 'Min 10 kg'));
  assert.ok(parsed.interpretationBadges.some((b) => b.kind === 'fee' && b.label === 'Free carry'));

  const arrowRoute = parseSmartSearchQuery('sin -> lhr 15+ kg voluntary tip');
  assert.equal(arrowRoute.isDirectionalRoute, true);
  assert.equal(arrowRoute.routeFrom, 'Singapore');
  assert.equal(arrowRoute.routeTo, 'London');
  assert.equal(arrowRoute.minWeightKg, 15);
  assert.equal(arrowRoute.serviceFeeType, 'voluntary_tip');
});

test('parseSmartSearchQuery guards non-route phrases like "docs to send" or "free to carry"', () => {
  const docsPhrase = parseSmartSearchQuery('docs to send');
  assert.equal(docsPhrase.isDirectionalRoute, false);
  assert.equal(docsPhrase.routeFrom, undefined);
  assert.equal(docsPhrase.routeTo, undefined);
  assert.deepEqual(docsPhrase.keywords, ['documents']);

  const freePhrase = parseSmartSearchQuery('free to carry snacks');
  assert.equal(freePhrase.isDirectionalRoute, false);
  assert.equal(freePhrase.serviceFeeType, 'free');
  assert.deepEqual(freePhrase.keywords, ['food']);
});

test('buildActiveRouteSuggestions & getSearchSuggestions aggregate active routes and recent searches', () => {
  const trips = [
    makeSampleTrip('t1', { departureCity: 'Bangkok', arrivalCity: 'Yangon', weightAvailableKg: 8 }),
    makeSampleTrip('t2', { departureCity: 'Bangkok', arrivalCity: 'Yangon', weightAvailableKg: 15 }),
    makeSampleTrip('t3', { departureCity: 'Singapore', departureCountry: 'Singapore', arrivalCity: 'Yangon', weightAvailableKg: 12 }),
    makeSampleTrip('t4', { departureCity: 'Tokyo', arrivalCity: 'London', status: 'fully_booked', weightAvailableKg: 25 }),
  ];

  const routes = buildActiveRouteSuggestions(trips);
  assert.equal(routes.length, 2);
  assert.equal(routes[0].departureCity, 'Bangkok');
  assert.equal(routes[0].arrivalCity, 'Yangon');
  assert.equal(routes[0].tripCount, 2);
  assert.equal(routes[0].maxAvailableKg, 15);

  const emptySuggestions = getSearchSuggestions(trips, '', ['Bangkok to Yangon']);
  assert.equal(emptySuggestions.activeRoutes.length, 2);
  assert.deepEqual(emptySuggestions.recentSearches, ['Bangkok to Yangon']);

  const bkkSuggestions = getSearchSuggestions(trips, 'bkk', ['Bangkok to Yangon']);
  assert.equal(bkkSuggestions.cities[0]?.city, 'Bangkok');
  assert.ok(bkkSuggestions.parsedIntent);
});

test('findDidYouMeanSuggestion recovers near-miss city spellings and extreme weights', () => {
  const trips = [makeSampleTrip('t1'), makeSampleTrip('t2', { departureCity: 'Singapore', arrivalCity: 'Tokyo' })];

  const typoSuggestion = findDidYouMeanSuggestion(trips, 'Bangkkok');
  assert.ok(typoSuggestion);
  assert.equal(typoSuggestion?.suggestedQuery, 'Bangkok');
  assert.equal(typoSuggestion?.reason, 'spelling');

  const heavySuggestion = findDidYouMeanSuggestion(trips, 'Bangkok 50kg');
  assert.ok(heavySuggestion);
  assert.equal(heavySuggestion?.suggestedQuery, 'Bangkok');
  assert.equal(heavySuggestion?.reason, 'relax_filters');
});

test('getTripMatchSnippet highlights secondary field hits cleanly and ignores pure headline matches', () => {
  const trip = makeSampleTrip('t1', {
    announcement: 'Direct flight, careful handling for cosmetics and baby clothes.',
    acceptedItems: ['Documents', 'Cosmetics'],
  });

  // Headline city match should not trigger extra snippet badge
  assert.equal(getTripMatchSnippet(trip, 'Bangkok'), null);

  // Secondary synonym ("skincare" -> "cosmetics") or direct note keyword should produce crisp highlight
  const snippet = getTripMatchSnippet(trip, 'skincare');
  assert.ok(snippet);
  assert.equal(snippet?.match.toLowerCase(), 'cosmetics');
  assert.ok(snippet?.sourceLabel === 'Accepts' || snippet?.sourceLabel === 'Note');
});

test('parseSmartSearchQuery and search suggestions discover Freight Mode titles with emojis, hyphens, and parentheses', () => {
  const parenParsed = parseSmartSearchQuery('Fast Air Cargo ( Malaysia )');
  assert.deepEqual(parenParsed.keywords, ['Fast', 'Air', 'Cargo', 'Malaysia']);

  const hyphenParsed = parseSmartSearchQuery('Myanmar - Japan');
  assert.deepEqual(hyphenParsed.keywords, ['Myanmar', 'Japan']);

  const emojiRoute = parseSmartSearchQuery('🇲🇲 Myanmar To Korea 🇰🇷');
  assert.equal(emojiRoute.isDirectionalRoute, true);
  assert.equal(emojiRoute.routeFrom, 'Myanmar');
  assert.equal(emojiRoute.routeTo, 'South Korea');

  const partners = [
    {
      id: 'ml-cargo',
      name: 'ML cargo and Freight Company',
      categoryLabel: 'Cargo Partner',
      tagline: 'Cargo',
      description: 'Cargo',
      logoUrl: '/ads/1.png',
      servicesOffered: [],
      serviceRegions: [{ country: 'Malaysia' }, { country: 'Japan' }],
      freightModes: [
        {
          mode: 'air' as const,
          title: 'Fast Air Cargo ( Malaysia )',
          transitTime: '1 - 2 Days',
          cutOffSchedule: 'Daily intake',
          rateNote: 'Actual or volumetric weight',
          highlights: [],
        },
      ],
      addresses: [],
      businessHours: { timezone: 'MMT', summary: 'Daily', schedule: [] },
      announcements: [],
      contacts: { phones: [], whatsapp: [], viber: [], facebook: [] },
      volumetricRule: '',
      warehouseLabelingSteps: [],
      acceptedCargo: [],
      restrictedCargo: [],
    },
  ];

  const suggestions = getSearchSuggestions([], 'Fast Air', [], partners);
  assert.equal(suggestions.freightServices.length, 1);
  assert.equal(suggestions.freightServices[0]?.modeTitle, 'Fast Air Cargo ( Malaysia )');

  const didYouMean = findDidYouMeanSuggestion([], 'Fast Air Crgo Malaysia', partners);
  assert.ok(didYouMean);
  assert.equal(didYouMean?.suggestedQuery, 'Fast Air Cargo ( Malaysia )');
});
