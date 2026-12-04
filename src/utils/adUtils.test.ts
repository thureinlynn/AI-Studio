import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADSTERRA_BANNER_HEIGHT,
  ADSTERRA_BANNER_KEY,
  ADSTERRA_BANNER_SCRIPT_SRC,
  ADSTERRA_BANNER_WIDTH,
  ADSTERRA_NATIVE_CONTAINER_ID,
  ADSTERRA_NATIVE_SCRIPT_SRC,
  CUSTOM_FEED_ADS,
  CustomFeedAd,
  buildAdsterraBannerSrcDoc,
  buildCustomFeedAdsWithPartners,
  buildFeedWithAds,
  buildFilteredFeedWithPartners,
  buildMatchedPartnerFeedAds,
  buildShuffledFreightModeFeedAds,
  cargoPartnerFreightModeToFeedAd,
  cargoPartnerToCustomFeedAd,
  getLogoCandidateUrls,
  getRotatedCustomFeedAds,
  normalizeImageInputUrl,
} from './adUtils';
import { CARGO_PARTNERS, getCargoPartnerById } from '../data/cargoPartners';
import { formatGoogleMapsSearchUrl, formatTelUrl } from './tripUtils';

test('buildFeedWithAds returns remaining cargo partner ads when trips list is empty', () => {
  const sampleAds: CustomFeedAd[] = [
    {
      id: 'ad-1',
      category: 'cargo_freight_mode',
      logoUrl: '/ads/1.png',
      title: 'Mode 1',
      text: 'Text 1',
      href: 'https://example.com/1',
    },
  ];
  const result = buildFeedWithAds([], 5, 0, sampleAds);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.type, 'ad');
  assert.equal(result[0]?.customAd?.title, 'Mode 1');
});

test('buildFeedWithAds appends remaining cargo partner ads when fewer than 5 trips exist and scrolling ended', () => {
  const trips = [{ id: '1' }, { id: '2' }];
  const sampleAds: CustomFeedAd[] = [
    {
      id: 'ad-1',
      category: 'cargo_freight_mode',
      logoUrl: '/ads/1.png',
      title: 'Mode 1',
      text: 'Text 1',
      href: 'https://example.com/1',
    },
  ];
  const result = buildFeedWithAds(trips, 5, 0, sampleAds);
  assert.equal(result.length, 3); // 2 trips + 1 appended ad
  assert.equal(result[0]?.type, 'trip');
  assert.equal(result[1]?.type, 'trip');
  assert.equal(result[2]?.type, 'ad');
  assert.equal(result[2]?.customAd?.title, 'Mode 1');
});

test('buildFeedWithAds withholds remaining ads while more trips remain to scroll, then appends them after scrolling ends', () => {
  const allTrips = Array.from({ length: 13 }, (_, idx) => ({ id: `trip-${idx}` }));
  const sampleAds: CustomFeedAd[] = Array.from({ length: 5 }, (_, idx) => ({
    id: `mode-${idx + 1}`,
    category: 'cargo_freight_mode' as const,
    logoUrl: `/ads/${idx + 1}.png`,
    title: `Mode ${idx + 1}`,
    text: `Schedule ${idx + 1}`,
    href: `https://example.com/${idx + 1}`,
  }));

  // Mid-scroll (first 10 of 13 trips visible -> hasMoreTripsToLoad = true -> appendRemainingAds = false)
  const midScrollFeed = buildFeedWithAds(allTrips.slice(0, 10), 5, 0, sampleAds, {
    appendRemainingAds: false,
  });
  const midScrollAds = midScrollFeed.filter((item) => item.type === 'ad');
  assert.equal(midScrollFeed.length, 12); // 10 trips + 2 interleaved ads (after index 4 and 9)
  assert.deepEqual(
    midScrollAds.map((a) => a.customAd?.id),
    ['mode-1', 'mode-2']
  );
  // Last item is the interleaved slot after index 9, NOT modes 3, 4, 5 stacked prior
  const midLast = midScrollFeed[midScrollFeed.length - 1];
  assert.equal(midLast?.type, 'ad');
  if (midLast?.type === 'ad') {
    assert.equal(midLast.customAd?.id, 'mode-2');
  }

  // Scroll ended (all 13 trips visible -> hasMoreTripsToLoad = false -> appendRemainingAds = true)
  const endScrollFeed = buildFeedWithAds(allTrips, 5, 0, sampleAds, {
    appendRemainingAds: true,
  });
  const endScrollAds = endScrollFeed.filter((item) => item.type === 'ad');
  assert.equal(endScrollFeed.length, 18); // 13 trips + all 5 ads
  assert.deepEqual(
    endScrollAds.map((a) => a.customAd?.id),
    ['mode-1', 'mode-2', 'mode-3', 'mode-4', 'mode-5']
  );
  // Remaining modes 3, 4, 5 appear after trip 13 (the last regular trip)
  assert.equal(endScrollFeed[14]?.type, 'trip');
  const trailing = endScrollFeed.slice(15);
  assert.deepEqual(
    trailing.map((item) => (item.type === 'ad' ? item.customAd?.id : null)),
    ['mode-3', 'mode-4', 'mode-5']
  );
});

test('buildFeedWithAds inserts an ad card after indices 4, 9, 14, and 19', () => {
  const trips = Array.from({ length: 21 }, (_, idx) => ({ id: `trip-${idx}` }));
  const sampleAds: CustomFeedAd[] = [
    {
      id: 'slot-ad-1',
      category: 'partner',
      logoUrl: '/ads/1.png',
      title: 'Partner One',
      text: 'Express Freight',
      href: 'https://example.com/1',
    },
    {
      id: 'slot-ad-2',
      category: 'partner',
      logoUrl: '/ads/2.png',
      title: 'Partner Two',
      text: 'Sea Freight',
      href: 'https://example.com/2',
    },
    cargoPartnerToCustomFeedAd(CARGO_PARTNERS[0]),
  ];
  const result = buildFeedWithAds(trips, 5, 0, sampleAds);

  assert.equal(result.length, 25);

  const adIndices = result
    .map((item, pos) => (item.type === 'ad' ? { pos, afterIndex: item.afterIndex } : null))
    .filter((entry): entry is { pos: number; afterIndex: number } => entry !== null);

  assert.deepEqual(adIndices, [
    { pos: 5, afterIndex: 4 },
    { pos: 11, afterIndex: 9 },
    { pos: 17, afterIndex: 14 },
    { pos: 23, afterIndex: 19 },
  ]);

  const adItems = result.filter((item) => item.type === 'ad');
  assert.equal(adItems[0]?.customAd?.title, 'Partner One');
  assert.equal(adItems[1]?.customAd?.title, 'Partner Two');
  assert.equal(
    adItems[2]?.customAd?.title,
    'Khint Power International Trading Co.,Ltd.'
  );
  assert.equal(adItems[2]?.customAd?.category, 'cargo_partner');
  assert.equal(adItems[2]?.customAd?.partnerId, 'khint-power');
  assert.equal(adItems[2]?.customAd?.text, 'Cargo & E-Commerce');
  assert.equal(
    adItems[2]?.customAd?.href,
    'https://web.facebook.com/Khintpowercargo'
  );
  assert.equal(adItems[3]?.customAd, null);
  assert.equal(CUSTOM_FEED_ADS.length, 0);
});

test('buildFeedWithAds omits fallback ad-space slots when includeFallbackAds is false and keeps only Freight Mode & Schedule cards', () => {
  const trips = Array.from({ length: 26 }, (_, idx) => ({ id: `trip-${idx}` }));
  const freightModeAds: CustomFeedAd[] = [
    {
      id: 'freight-mode-1',
      category: 'cargo_freight_mode',
      partnerId: 'khint-power',
      partnerName: 'Khint Power',
      logoUrl: '/ads/khint-power-logo.jpg',
      title: 'Air Cargo Express',
      text: 'Daily intake',
      href: 'https://example.com/1',
    },
    {
      id: 'freight-mode-2',
      category: 'cargo_freight_mode',
      partnerId: 'alpha-cargo',
      partnerName: 'Alpha Cargo',
      logoUrl: '/ads/alpha.jpg',
      title: 'Sea Freight LCL',
      text: 'Weekly Friday',
      href: 'https://example.com/2',
    },
  ];

  const feed = buildFeedWithAds(trips, 5, 0, freightModeAds, {
    appendRemainingAds: true,
    includeFallbackAds: false,
  });

  assert.equal(feed.length, 28); // 26 trips + only 2 freight mode cards, zero null fallback cards
  const adItems = feed.filter((item) => item.type === 'ad');
  assert.equal(adItems.length, 2);
  assert.equal(adItems.every((item) => item.customAd?.category === 'cargo_freight_mode'), true);
  assert.equal(adItems.some((item) => item.customAd === null), false);

  const emptyModesFeed = buildFeedWithAds(trips, 5, 0, [], {
    appendRemainingAds: true,
    includeFallbackAds: false,
  });
  assert.equal(emptyModesFeed.length, 26);
  assert.equal(emptyModesFeed.some((item) => item.type === 'ad'), false);
});

test('getRotatedCustomFeedAds and buildFeedWithAds alternate partner ad card positions across rotations', () => {
  const trips = Array.from({ length: 16 }, (_, idx) => ({ id: `trip-${idx}` }));
  const sampleAds: CustomFeedAd[] = [
    {
      id: 'custom-ad-one',
      category: 'partner',
      logoUrl: '/ads/1.png',
      title: 'Partner One',
      text: 'Air Cargo',
      href: 'https://example.com/1',
    },
    {
      id: 'custom-ad-two',
      category: 'partner',
      logoUrl: '/ads/2.png',
      title: 'Partner Two',
      text: 'Land Cargo',
      href: 'https://example.com/2',
    },
    cargoPartnerToCustomFeedAd(CARGO_PARTNERS[0]),
  ];

  // Offset 1 places Khint Power in the 2nd ad slot
  const feedOffset1 = buildFeedWithAds(trips, 5, 1, sampleAds).filter((item) => item.type === 'ad');
  assert.equal(feedOffset1[0]?.customAd?.id, 'custom-ad-two');
  assert.equal(feedOffset1[1]?.customAd?.id, 'custom-ad-khint-power');
  assert.equal(feedOffset1[2]?.customAd?.id, 'custom-ad-one');

  // Offset 2 places Khint Power in the 1st ad slot
  const feedOffset2 = buildFeedWithAds(trips, 5, 2, sampleAds).filter((item) => item.type === 'ad');
  assert.equal(feedOffset2[0]?.customAd?.id, 'custom-ad-khint-power');
  assert.equal(feedOffset2[1]?.customAd?.id, 'custom-ad-one');
  assert.equal(feedOffset2[2]?.customAd?.id, 'custom-ad-two');

  // Negative or wrapping offset resolves cleanly
  const wrapped = getRotatedCustomFeedAds(sampleAds, -1);
  assert.equal(wrapped[0]?.id, 'custom-ad-khint-power');
});

test('getCargoPartnerById returns structured freight forwarder data and safe contact/map links', () => {
  const partner = getCargoPartnerById('khint-power');
  assert.ok(partner);
  assert.equal(partner.name, 'Khint Power International Trading Co.,Ltd.');
  assert.ok(partner.addresses.length >= 1);
  assert.ok(partner.contacts.phones.length >= 2);
  assert.ok(partner.contacts.whatsapp.length >= 1);
  assert.ok(partner.contacts.viber.length >= 1);
  assert.ok(partner.contacts.facebook.length >= 1);
  assert.ok(partner.serviceRegions.some((r) => r.country === 'Thailand'));
  assert.ok(partner.serviceRegions.some((r) => r.country === 'Myanmar'));
  assert.equal(getCargoPartnerById('non-existent'), null);

  assert.equal(formatTelUrl('+66 2 000 8421'), 'tel:+6620008421');
  assert.equal(formatTelUrl('invalid'), '');
  assert.equal(
    formatGoogleMapsSearchUrl('Bangkok, Thailand'),
    'https://www.google.com/maps/search/?api=1&query=Bangkok%2C%20Thailand'
  );
});

test('buildAdsterraBannerSrcDoc includes the exact 320x50 atOptions key and script URL for Feed', () => {
  const html = buildAdsterraBannerSrcDoc();
  assert.equal(ADSTERRA_BANNER_WIDTH, 320);
  assert.equal(ADSTERRA_BANNER_HEIGHT, 50);
  assert.match(html, new RegExp(ADSTERRA_BANNER_KEY));
  assert.match(html, new RegExp(ADSTERRA_BANNER_SCRIPT_SRC));
  assert.match(html, /'width'\s*:\s*320/);
  assert.match(html, /'height'\s*:\s*50/);
});

test('Native Banner constants match the Trip Detail Adsterra snippet', () => {
  assert.equal(
    ADSTERRA_NATIVE_CONTAINER_ID,
    'container-a0dcee3020828a955c6cd6883aaf9256'
  );
  assert.equal(
    ADSTERRA_NATIVE_SCRIPT_SRC,
    'https://bicea.org/21/a0dcee3020828a955c6cd6883aaf9256'
  );
});

test('cargoPartnerToCustomFeedAd and buildCustomFeedAdsWithPartners reflect admin edits and visibility', () => {
  const basePartner = CARGO_PARTNERS[0];
  const editedPartner = {
    ...basePartner,
    name: 'Khint Power Updated',
    feedText: 'Same-Day Express Air Cargo',
    serviceRegions: [{ country: 'Thailand' }, { country: 'Japan' }],
  };
  const hiddenPartner = {
    ...basePartner,
    id: 'hidden-cargo',
    name: 'Hidden Cargo Ltd.',
    isActive: false,
  };
  const secondActivePartner = {
    ...basePartner,
    id: 'shwe-cargo',
    name: 'Shwe Cargo Logistics',
    feedText: 'Sea & Land Freight',
    isActive: true,
    freightModes: [
      {
        mode: 'sea' as const,
        title: 'Sea Freight',
        transitTime: '14 days',
        cutOffSchedule: 'Fridays',
        rateNote: 'Ask desk',
        highlights: [],
      },
    ],
  };

  const singleAd = cargoPartnerToCustomFeedAd(editedPartner);
  assert.equal(singleAd.title, 'Khint Power Updated');
  assert.equal(singleAd.text, 'Same-Day Express Air Cargo');
  assert.deepEqual(singleAd.serviceCountries, ['Thailand', 'Japan']);

  const combined = buildCustomFeedAdsWithPartners([editedPartner, hiddenPartner, secondActivePartner]);
  // 2 active cargo partners = 2
  assert.equal(combined.length, 2);
  assert.equal(combined.some((a) => a.partnerId === 'hidden-cargo'), false);
  assert.equal(combined[0]?.title, 'Khint Power Updated');
  assert.equal(combined[1]?.title, 'Shwe Cargo Logistics');
  assert.deepEqual(combined[1]?.freightBadges, ['Sea Freight']);

  const trips = Array.from({ length: 12 }, (_, idx) => ({ id: `t-${idx}` }));
  const feed = buildFeedWithAds(trips, 5, 0, combined).filter((item) => item.type === 'ad');
  assert.equal(feed.length, 2);
  assert.equal(feed[0]?.customAd?.title, 'Khint Power Updated');
  assert.equal(feed[1]?.customAd?.title, 'Shwe Cargo Logistics');
});

test('cargoPartnerFreightModeToFeedAd and buildShuffledFreightModeFeedAds extract and randomly shuffle freight mode cards across active partners', () => {
  const basePartner = CARGO_PARTNERS[0];
  const partnerA = {
    ...basePartner,
    id: 'partner-a',
    name: 'Alpha Cargo',
    isActive: true,
    freightModes: [
      {
        mode: 'air' as const,
        title: 'Alpha Air Express',
        transitTime: '3-5 Days',
        cutOffSchedule: 'Daily 4 PM Cut-Off',
        minWeight: '1 kg',
        rateNote: 'Per kg air rate',
        highlights: ['Door-to-door'],
      },
      {
        mode: 'sea' as const,
        title: 'Alpha Sea LCL',
        transitTime: '14 Days',
        cutOffSchedule: 'Every Friday 5 PM',
        rateNote: 'Volume CBM pricing',
        highlights: [],
      },
    ],
  };
  const partnerB = {
    ...basePartner,
    id: 'partner-b',
    name: 'Bravo Logistics',
    isActive: true,
    freightModes: [
      {
        mode: 'land' as const,
        title: 'Bangkok - Yangon Truck',
        transitTime: '4-6 Days',
        cutOffSchedule: 'Mon / Wed / Sat Departure',
        minWeight: '5 kg',
        rateNote: 'Flat border clearance included',
        highlights: ['Border truck fleet'],
      },
    ],
  };
  const inactivePartner = {
    ...basePartner,
    id: 'inactive-partner',
    name: 'Hidden Cargo',
    isActive: false,
  };
  const deletedPartner = {
    ...basePartner,
    id: 'deleted-partner',
    name: 'Deleted Cargo',
    isActive: true,
    isDeleted: true,
  };

  const singleModeAd = cargoPartnerFreightModeToFeedAd(partnerA, partnerA.freightModes[0], 0);
  assert.equal(singleModeAd.category, 'cargo_freight_mode');
  assert.equal(singleModeAd.partnerId, 'partner-a');
  assert.equal(singleModeAd.partnerName, 'Alpha Cargo');
  assert.equal(singleModeAd.title, 'Alpha Air Express');
  assert.equal(singleModeAd.freightMode?.cutOffSchedule, 'Daily 4 PM Cut-Off');

  // Deterministic sequence of rng values exercises Fisher-Yates shuffling across partners
  const rngSteps = [0.1, 0.85];
  let stepIdx = 0;
  const shuffled = buildShuffledFreightModeFeedAds(
    [partnerA, inactivePartner, deletedPartner, partnerB],
    {
      rng: () => rngSteps[stepIdx++ % rngSteps.length],
    }
  );

  assert.equal(shuffled.length, 3);
  assert.equal(shuffled.every((ad) => ad.category === 'cargo_freight_mode'), true);
  assert.equal(shuffled.some((ad) => ad.partnerId === 'inactive-partner'), false);
  assert.equal(shuffled.some((ad) => ad.partnerId === 'deleted-partner'), false);
  assert.deepEqual(
    shuffled.map((ad) => ad.id).sort(),
    ['freight-mode-partner-a-0', 'freight-mode-partner-a-1', 'freight-mode-partner-b-0']
  );

  // Verify shuffled freight mode cards are placed after every 5 trip cards in buildFeedWithAds
  const trips = Array.from({ length: 16 }, (_, idx) => ({ id: `trip-${idx}` }));
  const feed = buildFeedWithAds(trips, 5, 0, shuffled);
  const adSlots = feed.filter((item) => item.type === 'ad');
  assert.equal(adSlots.length, 3);
  assert.equal(adSlots[0]?.afterIndex, 4);
  assert.equal(adSlots[1]?.afterIndex, 9);
  assert.equal(adSlots[2]?.afterIndex, 14);
  assert.equal(adSlots[0]?.customAd?.category, 'cargo_freight_mode');
  assert.equal(adSlots[1]?.customAd?.category, 'cargo_freight_mode');
  assert.equal(adSlots[2]?.customAd?.category, 'cargo_freight_mode');
});

test('normalizeImageInputUrl and getLogoCandidateUrls handle direct URLs, Google imgres links, data URIs, and proxy fallbacks', () => {
  assert.equal(
    normalizeImageInputUrl('  //cdn.example.com/logo.png  '),
    'https://cdn.example.com/logo.png'
  );
  assert.equal(
    normalizeImageInputUrl(
      'https://www.google.com/imgres?imgurl=https%3A%2F%2Fexample.com%2Fcargo-logo.png&imgrefurl=https%3A%2F%2Fexample.com'
    ),
    'https://example.com/cargo-logo.png'
  );

  assert.deepEqual(
    getLogoCandidateUrls('https://cdn.example.com/logo.png', '/ads/khint-power-logo.jpg'),
    [
      'https://cdn.example.com/logo.png',
      '/api/proxy-image?url=https%3A%2F%2Fcdn.example.com%2Flogo.png',
      '/ads/khint-power-logo.jpg',
    ]
  );

  const dataUri = 'data:image/png;base64,iVBORw0KGgo=';
  assert.deepEqual(getLogoCandidateUrls(dataUri, dataUri), [dataUri]);
});

test('buildFilteredFeedWithPartners displays matched Cargo Partner cards for 0, <5, and >=5 filtered trips', () => {
  const p1 = cargoPartnerToCustomFeedAd(CARGO_PARTNERS[0]);
  const p2 = cargoPartnerToCustomFeedAd({
    ...CARGO_PARTNERS[0],
    id: 'second-cargo',
    name: 'Second Cargo Co.',
  });

  // 0 matching trips -> shows matched partners immediately
  const zeroTrips = buildFilteredFeedWithPartners([], [p1, p2]);
  assert.equal(zeroTrips.length, 2);
  assert.equal(zeroTrips[0]?.type, 'ad');
  assert.equal(zeroTrips[1]?.type, 'ad');

  // 2 matching trips -> appends partners right after trips
  const twoTrips = buildFilteredFeedWithPartners([{ id: 't1' }, { id: 't2' }], [p1, p2]);
  assert.deepEqual(
    twoTrips.map((item) => item.type),
    ['trip', 'trip', 'ad', 'ad']
  );

  // 7 matching trips -> puts 1st partner after index 1 (row 1) and 2nd after index 6
  const sevenTrips = buildFilteredFeedWithPartners(
    Array.from({ length: 7 }, (_, i) => ({ id: `t-${i}` })),
    [p1, p2]
  );
  assert.equal(sevenTrips[2]?.type, 'ad');
  assert.equal(sevenTrips[2]?.customAd?.partnerId, 'khint-power');
  assert.equal(sevenTrips[8]?.type, 'ad');
  assert.equal(sevenTrips[8]?.customAd?.partnerId, 'second-cargo');
});

test('buildMatchedPartnerFeedAds strictly returns matching Freight Mode & Schedule cards and never direct Cargo Partner overview cards', () => {
  const mlCargo = {
    ...CARGO_PARTNERS[0],
    id: 'ml-cargo',
    name: 'ML cargo and Freight Company',
    serviceRegions: [{ country: 'Malaysia' }, { country: 'Japan' }],
    freightModes: [
      {
        mode: 'air' as const,
        title: 'Fast Air Cargo ( Malaysia )',
        transitTime: '1 - 2 Days',
        cutOffSchedule: 'Daily intake',
        rateNote: 'Per kg',
        highlights: [],
      },
      {
        mode: 'air' as const,
        title: 'Myanmar - Japan',
        transitTime: '5 - 7 Days',
        cutOffSchedule: 'Wed & Fri',
        rateNote: 'Per kg',
        highlights: [],
      },
    ],
  };

  const helloAir = {
    ...CARGO_PARTNERS[0],
    id: 'hello-air-cargo',
    name: 'Hello Air Cargo',
    serviceRegions: [{ country: 'Japan' }, { country: 'South Korea' }],
    freightModes: [
      {
        mode: 'air' as const,
        title: '🇲🇲 Myanmar To Japan 🇯🇵',
        transitTime: '5 Days',
        cutOffSchedule: 'Mon & Thu',
        rateNote: 'Per kg',
        highlights: [],
      },
      {
        mode: 'air' as const,
        title: '🇲🇲 Myanmar To Korea 🇰🇷',
        transitTime: '4 Days',
        cutOffSchedule: 'Tue & Fri',
        rateNote: 'Per kg',
        highlights: [],
      },
    ],
  };

  // Country search -> ONLY relevant Freight Mode cards for that country (interleaved across partners)
  const japanCards = buildMatchedPartnerFeedAds([mlCargo, helloAir], 'Japan');
  assert.equal(japanCards.length, 2);
  assert.equal(japanCards.every((c) => c.category === 'cargo_freight_mode'), true);
  assert.deepEqual(
    japanCards.map((c) => c.title),
    ['Myanmar - Japan', '🇲🇲 Myanmar To Japan 🇯🇵']
  );

  // Partner name search -> returns that partner's Freight Mode cards (not a partner overview card)
  const partnerNameCards = buildMatchedPartnerFeedAds([mlCargo], 'ML cargo');
  assert.equal(partnerNameCards.length, 2);
  assert.equal(partnerNameCards.every((c) => c.category === 'cargo_freight_mode'), true);
  assert.deepEqual(
    partnerNameCards.map((c) => c.title),
    ['Fast Air Cargo ( Malaysia )', 'Myanmar - Japan']
  );

  // Freight mode keyword search -> returns ONLY the matching Freight Mode & Schedule card (excludes unrelated partners)
  const modeCards = buildMatchedPartnerFeedAds([mlCargo, helloAir], 'Fast Air Cargo');
  assert.equal(modeCards.length, 1);
  assert.equal(modeCards[0]?.category, 'cargo_freight_mode');
  assert.equal(modeCards[0]?.title, 'Fast Air Cargo ( Malaysia )');
  assert.equal(modeCards[0]?.partnerName, 'ML cargo and Freight Company');

  // Departure/Arrival city filter -> filters to matching corridor/global Freight Mode cards
  const routeCards = buildMatchedPartnerFeedAds([mlCargo, helloAir], {
    query: '',
    departureCity: '',
    arrivalCity: 'Tokyo',
  });
  assert.deepEqual(
    routeCards.map((c) => c.title),
    ['Myanmar - Japan', '🇲🇲 Myanmar To Japan 🇯🇵']
  );
});

test('newly added Cargo Partners and newly created Freight Modes & Schedules dynamically enter browse and search algorithms', () => {
  const brandNewPartner = {
    ...CARGO_PARTNERS[0],
    id: 'apex-marine-express',
    name: 'Apex Marine & Air Express',
    shortName: 'Apex Express',
    tagline: 'Direct Sea Container & Land Express Freight',
    serviceRegions: [{ country: 'Myanmar' }, { country: 'Thailand' }, { country: 'Malaysia' }],
    addresses: [
      { id: 'b1', country: 'Myanmar', city: 'Yangon', branchName: 'Yangon Port Hub', addressLine: 'Strand Rd' },
      { id: 'b2', country: 'Thailand', city: 'Bangkok', branchName: 'BKK Hub', addressLine: 'Bang Na' },
    ],
    freightModes: [
      {
        mode: 'sea' as const,
        title: 'Bangkok→Yangon Sea Container',
        transitTime: '10 - 14 Days',
        cutOffSchedule: 'Every Wednesday Port Cut-off',
        minWeight: '15 kg',
        rateNote: 'Per CBM or kg',
        highlights: ['Heavy cargo consolidated weekly'],
      },
      {
        mode: 'land' as const,
        title: 'TH - MM Daily Border Truck',
        transitTime: '2 - 4 Days',
        cutOffSchedule: 'Daily morning dispatch',
        minWeight: '5 kg',
        rateNote: 'Flat border rate',
        highlights: [],
      },
    ],
  };

  // Browse feed includes every new Freight Mode & Schedule of the brand-new partner
  const browseCards = buildShuffledFreightModeFeedAds([...CARGO_PARTNERS, brandNewPartner], {
    rng: () => 0.5,
  });
  assert.ok(
    browseCards.some(
      (c) =>
        c.category === 'cargo_freight_mode' &&
        c.partnerId === 'apex-marine-express' &&
        c.title === 'Bangkok→Yangon Sea Container'
    )
  );
  assert.ok(
    browseCards.some(
      (c) =>
        c.category === 'cargo_freight_mode' &&
        c.partnerId === 'apex-marine-express' &&
        c.title === 'TH - MM Daily Border Truck'
    )
  );

  // Arrow/country-code queries and new schedule words dynamically match the brand-new partner's specific modes
  const wednesdaySearch = buildMatchedPartnerFeedAds([brandNewPartner], 'Wednesday');
  assert.deepEqual(
    wednesdaySearch.map((c) => c.title),
    ['Bangkok→Yangon Sea Container']
  );

  const malaysiaSearch = buildMatchedPartnerFeedAds([brandNewPartner], 'Malaysia');
  // Thailand/Myanmar-scoped modes don't falsely claim Malaysia when titled explicitly for Thailand-Myanmar
  assert.equal(malaysiaSearch.length, 0);

  const thailandSearch = buildMatchedPartnerFeedAds([brandNewPartner], 'Thailand');
  assert.deepEqual(
    thailandSearch.map((c) => c.title),
    ['Bangkok→Yangon Sea Container', 'TH - MM Daily Border Truck']
  );
});
