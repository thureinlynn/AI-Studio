import Fuse from 'fuse.js';
import type { TripPost } from '../types/trip';
import type { CargoPartner } from '../types/partner';
import { POPULAR_CITIES, type CityOption } from '../data/cities';
import { COUNTRIES } from '../data/countries';

export interface ParsedSearchQuery {
  rawQuery: string;
  routeFrom?: string;
  routeTo?: string;
  minWeightKg?: number;
  serviceFeeType?: 'free' | 'voluntary_tip' | 'shared_cost';
  keywords: string[];
  isDirectionalRoute: boolean;
  interpretationBadges: Array<{
    kind: 'route' | 'weight' | 'fee' | 'alias';
    label: string;
  }>;
}

export interface ActiveRouteSuggestion {
  departureCity: string;
  arrivalCity: string;
  departureCountry: string;
  arrivalCountry: string;
  tripCount: number;
  maxAvailableKg: number;
}

export interface FreightServiceSuggestion {
  partnerId: string;
  partnerName: string;
  modeTitle: string;
  transitTime: string;
}

export interface SearchSuggestionsResult {
  parsedIntent: ParsedSearchQuery | null;
  activeRoutes: ActiveRouteSuggestion[];
  cities: CityOption[];
  freightServices: FreightServiceSuggestion[];
  recentSearches: string[];
}

export interface DidYouMeanSuggestion {
  suggestedQuery: string;
  label: string;
  reason: 'spelling' | 'relax_filters';
}

export interface TripMatchSnippet {
  sourceLabel: string;
  before: string;
  match: string;
  after: string;
}

const CITY_SHORTHAND_ALIASES: Record<string, string> = {
  bkk: 'Bangkok',
  dmk: 'Bangkok',
  ygn: 'Yangon',
  rgn: 'Yangon',
  mdy: 'Mandalay',
  nyt: 'Naypyidaw',
  sg: 'Singapore',
  sin: 'Singapore',
  kl: 'Kuala Lumpur',
  kul: 'Kuala Lumpur',
  hcmc: 'Ho Chi Minh City',
  saigon: 'Ho Chi Minh City',
  sgn: 'Ho Chi Minh City',
  nrt: 'Tokyo',
  hnd: 'Tokyo',
  tyo: 'Tokyo',
  kix: 'Osaka',
  icn: 'Seoul',
  sel: 'Seoul',
  tpe: 'Taipei',
  hkg: 'Hong Kong',
  hk: 'Hong Kong',
  nyc: 'New York',
  jfk: 'New York',
  ewr: 'Newark',
  la: 'Los Angeles',
  lax: 'Los Angeles',
  sf: 'San Francisco',
  sfo: 'San Francisco',
  dc: 'Washington, D.C.',
  iad: 'Washington, D.C.',
  lhr: 'London',
  lgw: 'London',
  cdg: 'Paris',
  fra: 'Frankfurt',
  dxb: 'Dubai',
  auh: 'Abu Dhabi',
  doh: 'Doha',
  syd: 'Sydney',
  mel: 'Melbourne',
  akl: 'Auckland',
  cnx: 'Chiang Mai',
  hkt: 'Phuket',
  yyz: 'Toronto',
  yvr: 'Vancouver',
  yul: 'Montreal',
  ord: 'Chicago',
  dfw: 'Dallas',
  bos: 'Boston',
  mia: 'Miami',
  atl: 'Atlanta',
  iah: 'Houston',
  ber: 'Berlin',
  muc: 'Munich',
  ams: 'Amsterdam',
  zrh: 'Zurich',
  vie: 'Vienna',
  mad: 'Madrid',
  bcn: 'Barcelona',
  rom: 'Rome',
  fco: 'Rome',
  mxp: 'Milan',
  ist: 'Istanbul',
  del: 'New Delhi',
  bom: 'Mumbai',
  blr: 'Bengaluru',
  mnl: 'Manila',
  cgk: 'Jakarta',
  dps: 'Denpasar (Bali)',
  han: 'Hanoi',
  pnh: 'Phnom Penh',
  vte: 'Vientiane',
};

const COUNTRY_SHORTHAND_ALIASES: Record<string, string> = {
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  britain: 'United Kingdom',
  england: 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  america: 'United States',
  uae: 'United Arab Emirates',
  burma: 'Myanmar',
  mm: 'Myanmar',
  th: 'Thailand',
  jp: 'Japan',
  kr: 'South Korea',
  korea: 'South Korea',
  de: 'Germany',
  fr: 'France',
  au: 'Australia',
  ca: 'Canada',
};

const KEYWORD_SYNONYMS: Record<string, string> = {
  doc: 'documents',
  docs: 'documents',
  document: 'documents',
  paperwork: 'documents',
  passport: 'documents',
  med: 'medicines',
  meds: 'medicines',
  medicine: 'medicines',
  pharmacy: 'medicines',
  snack: 'food',
  snacks: 'food',
  grocery: 'food',
  groceries: 'food',
  skincare: 'cosmetics',
  makeup: 'cosmetics',
  beauty: 'cosmetics',
  tech: 'electronics',
  gadget: 'electronics',
  gadgets: 'electronics',
  laptop: 'electronics',
  phone: 'electronics',
  clothes: 'clothing',
  apparel: 'clothing',
  gift: 'gifts',
};

const STOP_WORDS = new Set([
  'to',
  'from',
  'in',
  'on',
  'at',
  'by',
  'with',
  'for',
  'of',
  'and',
  'or',
  'the',
  'a',
  'an',
  'trip',
  'trips',
  'flight',
  'flights',
  'luggage',
  'baggage',
  'space',
  'carry',
  'carrying',
  'send',
  'sending',
  'parcel',
  'parcels',
  'package',
  'packages',
  'need',
  'looking',
  'any',
  'available',
  'least',
  'min',
  'over',
  'above',
]);

// Build lookup map from POPULAR_CITIES
const CITY_BY_LOWER = new Map<string, CityOption>();
const CODE_BY_LOWER = new Map<string, CityOption>();
for (const c of POPULAR_CITIES) {
  CITY_BY_LOWER.set(c.city.toLowerCase(), c);
  if (c.code) {
    CODE_BY_LOWER.set(c.code.toLowerCase(), c);
  }
}

const CITY_RESOLVE_FUSE = new Fuse(POPULAR_CITIES, {
  includeScore: true,
  threshold: 0.28,
  minMatchCharLength: 3,
  keys: [{ name: 'city', weight: 2 }, { name: 'code', weight: 1.5 }],
});

export function stripSearchEdgeSymbols(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
}

export function resolveLocationEntity(rawToken: string): string | null {
  const clean = stripSearchEdgeSymbols(rawToken).toLowerCase();
  if (!clean || clean.length < 2 || clean === 'sea') return null;

  if (CITY_SHORTHAND_ALIASES[clean]) {
    return CITY_SHORTHAND_ALIASES[clean];
  }
  const codeHit = CODE_BY_LOWER.get(clean);
  if (codeHit) {
    return codeHit.city;
  }
  const exactCity = CITY_BY_LOWER.get(clean);
  if (exactCity) {
    return exactCity.city;
  }
  if (COUNTRY_SHORTHAND_ALIASES[clean]) {
    return COUNTRY_SHORTHAND_ALIASES[clean];
  }
  const exactCountry = COUNTRIES.find((c) => c.name.toLowerCase() === clean);
  if (exactCountry) {
    return exactCountry.name;
  }

  if (clean.length >= 5) {
    const fuzzyHit = CITY_RESOLVE_FUSE.search(clean)[0];
    if (
      fuzzyHit &&
      (fuzzyHit.score ?? 1) <= 0.28 &&
      Math.abs(fuzzyHit.item.city.length - clean.length) <= 3
    ) {
      return fuzzyHit.item.city;
    }
  }

  return null;
}

export function expandSearchToken(rawToken: string): string {
  const lower = rawToken.trim().toLowerCase();
  if (!lower) return '';
  if (lower === 'sea') return rawToken.trim();
  if (CITY_SHORTHAND_ALIASES[lower]) return CITY_SHORTHAND_ALIASES[lower];
  const codeHit = CODE_BY_LOWER.get(lower);
  if (codeHit) return codeHit.city;
  if (COUNTRY_SHORTHAND_ALIASES[lower]) return COUNTRY_SHORTHAND_ALIASES[lower];
  if (KEYWORD_SYNONYMS[lower]) return KEYWORD_SYNONYMS[lower];
  return rawToken.trim();
}

/**
 * Parses natural-language search queries (e.g., "BKK to RGN 10kg free docs",
 * "from bangkok to yangon", "london nyc 5+ kg") into structured route/weight/fee intents
 * plus remaining normalized fuzzy keywords.
 */
export function parseSmartSearchQuery(rawQuery: string): ParsedSearchQuery {
  const raw = (rawQuery || '').trim();
  const result: ParsedSearchQuery = {
    rawQuery: raw,
    keywords: [],
    isDirectionalRoute: false,
    interpretationBadges: [],
  };

  if (!raw) return result;

  let working = raw;

  // 1. Extract weight filter intent (e.g. "10kg", "10 kg", ">=15kg", "at least 5 kg", "20+ kg")
  const weightRegex = /(?:>=|at\s+least|min(?:imum)?|over|above)?\s*(\d+(?:\.\d+)?)\s*\+?\s*kgs?\b/gi;
  const weightMatches = Array.from(working.matchAll(weightRegex));
  if (weightMatches.length > 0) {
    const parsedNum = Number(weightMatches[0][1]);
    if (Number.isFinite(parsedNum) && parsedNum > 0 && parsedNum <= 200) {
      result.minWeightKg = parsedNum;
      result.interpretationBadges.push({
        kind: 'weight',
        label: `Min ${parsedNum} kg`,
      });
    }
    working = working.replace(weightRegex, ' ');
  }

  // 2. Extract service fee intent ("free", "no fee", "voluntary tip", "shared cost")
  if (/\b(no\s+fee|free(\s+carry)?)\b/i.test(working)) {
    result.serviceFeeType = 'free';
    result.interpretationBadges.push({ kind: 'fee', label: 'Free carry' });
    working = working.replace(/\b(no\s+fee|free(\s+carry)?)\b/gi, ' ');
  } else if (/\bvoluntary(\s+tip)?\b/i.test(working)) {
    result.serviceFeeType = 'voluntary_tip';
    result.interpretationBadges.push({ kind: 'fee', label: 'Voluntary tip' });
    working = working.replace(/\bvoluntary(\s+tip)?\b/gi, ' ');
  } else if (/\bshared(\s+cost)?\b/i.test(working)) {
    result.serviceFeeType = 'shared_cost';
    result.interpretationBadges.push({ kind: 'fee', label: 'Shared cost' });
    working = working.replace(/\bshared(\s+cost)?\b/gi, ' ');
  }

  // 3. Extract explicit directional route pattern:
  //    "from Bangkok to Yangon", "Bangkok to Yangon", "BKK -> RGN", "BKK => RGN"
  const routeMatch = working.match(
    /(?:^|\bfrom\s+)([^\s][^->→=>]{1,36}?)\s*(?:->|→|=>|\bto\b)\s*([^\s][^->→=>]{1,36}?)(?=\s*$|\s+\b(?:with|for|on|in|docs?|documents?|meds?|medicines?|food|snacks?|cosmetics?|electronics?)\b)/i
  );

  if (routeMatch) {
    const leftRaw = stripSearchEdgeSymbols(routeMatch[1]);
    const rightRaw = stripSearchEdgeSymbols(routeMatch[2]);
    const resolvedFrom = resolveLocationEntity(leftRaw);
    const resolvedTo = resolveLocationEntity(rightRaw);

    if (resolvedFrom && resolvedTo && resolvedFrom.toLowerCase() !== resolvedTo.toLowerCase()) {
      result.routeFrom = resolvedFrom;
      result.routeTo = resolvedTo;
      result.isDirectionalRoute = true;
      result.interpretationBadges.unshift({
        kind: 'route',
        label: `${resolvedFrom} → ${resolvedTo}`,
      });
      working = working.replace(routeMatch[0], ' ');
    }
  }

  // 4. Tokenize remaining keywords, strip wrapping punctuation/emojis, filter stop-words, and expand aliases/synonyms
  const rawTokens = working
    .replace(/[→=>]/g, ' ')
    .split(/[\s,/|()[\]{}–—-]+/)
    .map((t) => stripSearchEdgeSymbols(t))
    .filter((t) => Boolean(t) && /[\p{L}\p{N}]/u.test(t));

  const expandedList: string[] = [];
  for (const token of rawTokens) {
    const lower = token.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    const expanded = expandSearchToken(token);
    if (expanded) {
      if (expanded.toLowerCase() !== lower && (CITY_SHORTHAND_ALIASES[lower] || CODE_BY_LOWER.has(lower))) {
        const badgeLabel = `${token.toUpperCase()} = ${expanded}`;
        if (!result.interpretationBadges.some((b) => b.label === badgeLabel)) {
          result.interpretationBadges.push({ kind: 'alias', label: badgeLabel });
        }
      }
      expandedList.push(expanded);
    }
  }

  result.keywords = expandedList;
  return result;
}

const RECENT_SEARCHES_KEY = 'luukyone_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

export function loadRecentSearches(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const clean = (query || '').trim();
  if (!clean || clean.length < 2) return loadRecentSearches();
  const current = loadRecentSearches().filter(
    (item) => item.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...current].slice(0, MAX_RECENT_SEARCHES);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function removeRecentSearch(query: string): string[] {
  const target = (query || '').trim().toLowerCase();
  const next = loadRecentSearches().filter((item) => item.toLowerCase() !== target);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function clearRecentSearches(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    }
  } catch {}
}

/**
 * Aggregates active trips into unique corridors sorted by frequency so SearchBar
 * can present live routes ("Bangkok → Yangon · 4 trips").
 */
export function buildActiveRouteSuggestions(trips: readonly TripPost[]): ActiveRouteSuggestion[] {
  const map = new Map<string, ActiveRouteSuggestion>();

  for (const trip of trips || []) {
    if (!trip || trip.status !== 'active') continue;
    const dep = (trip.departureCity || '').trim();
    const arr = (trip.arrivalCity || '').trim();
    if (!dep || !arr) continue;

    const key = `${dep.toLowerCase()}|${arr.toLowerCase()}`;
    const existing = map.get(key);
    const kg = Number(trip.weightAvailableKg) || 0;
    if (existing) {
      existing.tripCount += 1;
      if (kg > existing.maxAvailableKg) existing.maxAvailableKg = kg;
    } else {
      map.set(key, {
        departureCity: dep,
        arrivalCity: arr,
        departureCountry: trip.departureCountry || '',
        arrivalCountry: trip.arrivalCountry || '',
        tripCount: 1,
        maxAvailableKg: kg,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.tripCount !== a.tripCount) return b.tripCount - a.tripCount;
    return b.maxAvailableKg - a.maxAvailableKg;
  });
}

const routeSuggestionFuse = (routes: ActiveRouteSuggestion[]) =>
  new Fuse(routes, {
    includeScore: true,
    threshold: 0.35,
    minMatchCharLength: 2,
    keys: [
      { name: 'departureCity', weight: 2 },
      { name: 'arrivalCity', weight: 2 },
      { name: 'departureCountry', weight: 1 },
      { name: 'arrivalCountry', weight: 1 },
    ],
  });

export function getSearchSuggestions(
  activeTrips: readonly TripPost[],
  rawQuery: string,
  recentSearches: readonly string[] = [],
  cargoPartners: readonly CargoPartner[] = []
): SearchSuggestionsResult {
  const trimmed = (rawQuery || '').trim();
  const parsedIntent = trimmed ? parseSmartSearchQuery(trimmed) : null;
  const allRoutes = buildActiveRouteSuggestions(activeTrips);

  let activeRoutes: ActiveRouteSuggestion[] = [];
  if (!trimmed) {
    activeRoutes = allRoutes.slice(0, 4);
  } else if (parsedIntent?.routeFrom || parsedIntent?.routeTo) {
    const fromL = (parsedIntent.routeFrom || '').toLowerCase();
    const toL = (parsedIntent.routeTo || '').toLowerCase();
    activeRoutes = allRoutes
      .filter((r) => {
        const matchF = !fromL || r.departureCity.toLowerCase().includes(fromL) || r.departureCountry.toLowerCase().includes(fromL);
        const matchT = !toL || r.arrivalCity.toLowerCase().includes(toL) || r.arrivalCountry.toLowerCase().includes(toL);
        return matchF && matchT;
      })
      .slice(0, 4);
  } else {
    const searchTerm = parsedIntent?.keywords.join(' ') || trimmed;
    activeRoutes = routeSuggestionFuse(allRoutes)
      .search(searchTerm)
      .slice(0, 4)
      .map((r) => r.item);
  }

  // City / IATA code quick picks
  const cityFuseLocal = new Fuse(POPULAR_CITIES, {
    includeScore: true,
    threshold: 0.32,
    minMatchCharLength: 2,
    keys: [
      { name: 'city', weight: 2.5 },
      { name: 'code', weight: 2.2 },
      { name: 'country', weight: 1 },
    ],
  });

  let cities: CityOption[] = [];
  if (trimmed) {
    const qLower = trimmed.toLowerCase();
    const exactCode = CODE_BY_LOWER.get(qLower) || (CITY_SHORTHAND_ALIASES[qLower] ? CITY_BY_LOWER.get(CITY_SHORTHAND_ALIASES[qLower].toLowerCase()) : undefined);
    const fuzzyCities = cityFuseLocal.search(trimmed).slice(0, 5).map((r) => r.item);
    const combined = exactCode ? [exactCode, ...fuzzyCities.filter((c) => c.city !== exactCode.city)] : fuzzyCities;
    cities = combined.slice(0, 4);
  }

  // Matching Cargo Partner Freight Modes & Services
  let freightServices: FreightServiceSuggestion[] = [];
  if (trimmed.length >= 2 && Array.isArray(cargoPartners) && cargoPartners.length > 0) {
    const entries: FreightServiceSuggestion[] = [];
    for (const partner of cargoPartners) {
      if (!partner || partner.isDeleted || partner.isActive === false) continue;
      for (const mode of partner.freightModes || []) {
        if (!mode?.title?.trim()) continue;
        entries.push({
          partnerId: partner.id,
          partnerName: partner.name,
          modeTitle: mode.title.trim(),
          transitTime: mode.transitTime || mode.cutOffSchedule || '',
        });
      }
    }
    if (entries.length > 0) {
      const qLower = trimmed.toLowerCase();
      const directMatches = entries.filter(
        (e) =>
          e.modeTitle.toLowerCase().includes(qLower) ||
          e.partnerName.toLowerCase().includes(qLower) ||
          e.transitTime.toLowerCase().includes(qLower)
      );
      if (directMatches.length > 0) {
        freightServices = directMatches.slice(0, 3);
      } else {
        const freightFuse = new Fuse(entries, {
          includeScore: true,
          threshold: 0.32,
          ignoreLocation: true,
          minMatchCharLength: 3,
          keys: [
            { name: 'modeTitle', weight: 2.5 },
            { name: 'partnerName', weight: 1.5 },
            { name: 'transitTime', weight: 1 },
          ],
        });
        freightServices = freightFuse
          .search(trimmed)
          .slice(0, 3)
          .map((r) => r.item);
      }
    }
  }

  const filteredRecent = !trimmed
    ? recentSearches.slice(0, MAX_RECENT_SEARCHES)
    : recentSearches
        .filter((item) => item.toLowerCase().includes(trimmed.toLowerCase()))
        .slice(0, 3);

  return {
    parsedIntent:
      parsedIntent && parsedIntent.interpretationBadges.length > 0 ? parsedIntent : null,
    activeRoutes,
    cities,
    freightServices,
    recentSearches: filteredRecent,
  };
}

/**
 * Generates a "Did you mean ...?" suggestion when a query yields zero trip results.
 */
export function findDidYouMeanSuggestion(
  activeTrips: readonly TripPost[],
  rawQuery: string,
  cargoPartners: readonly CargoPartner[] = []
): DidYouMeanSuggestion | null {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed || trimmed.length < 3) return null;

  const parsed = parseSmartSearchQuery(trimmed);
  if (parsed.minWeightKg && parsed.minWeightKg > 20) {
    const withoutWeight = trimmed
      .replace(/(?:>=|at\s+least|min(?:imum)?|over|above)?\s*\d+(?:\.\d+)?\s*\+?\s*kgs?\b/gi, '')
      .trim();
    if (withoutWeight) {
      return {
        suggestedQuery: withoutWeight,
        label: withoutWeight,
        reason: 'relax_filters',
      };
    }
  }

  const terms = new Set<string>();
  for (const c of POPULAR_CITIES) {
    terms.add(c.city);
    terms.add(c.country);
  }
  for (const trip of activeTrips || []) {
    if (trip.departureCity) terms.add(trip.departureCity);
    if (trip.arrivalCity) terms.add(trip.arrivalCity);
    if (trip.traveler?.name) terms.add(trip.traveler.name);
    for (const item of trip.acceptedItems || []) {
      if (item) terms.add(item);
    }
  }
  for (const partner of cargoPartners || []) {
    if (!partner || partner.isDeleted || partner.isActive === false) continue;
    if (partner.name) terms.add(partner.name);
    if (partner.shortName) terms.add(partner.shortName);
    for (const mode of partner.freightModes || []) {
      const cleanTitle = (mode?.title || '').replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim();
      if (cleanTitle) terms.add(cleanTitle);
    }
  }

  const dictionary = Array.from(terms).map((term) => ({ term }));
  const dictFuse = new Fuse(dictionary, {
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
    minMatchCharLength: 2,
    keys: ['term'],
  });

  const best = dictFuse.search(trimmed)[0];
  if (best && best.item.term.toLowerCase() !== trimmed.toLowerCase()) {
    return {
      suggestedQuery: best.item.term,
      label: best.item.term,
      reason: 'spelling',
    };
  }

  return null;
}

/**
 * Finds the best secondary-field snippet (accepted items, announcement, location notes, or flight number)
 * explaining why a trip matched a search query, so TripCard can show crisp match context.
 */
export function getTripMatchSnippet(trip: TripPost, rawQuery?: string): TripMatchSnippet | null {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed || trimmed.length < 2) return null;

  const parsed = parseSmartSearchQuery(trimmed);
  const tokens = (parsed.keywords.length > 0 ? parsed.keywords : [trimmed])
    .map((t) => t.toLowerCase())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return null;

  // If primary card-face fields (departureCity, arrivalCity, traveler name) already clearly explain all tokens, skip extra badge noise
  const primaryFaceText = `${trip.departureCity} ${trip.arrivalCity} ${trip.traveler?.name || ''}`.toLowerCase();
  const secondaryTokens = tokens.filter((t) => !primaryFaceText.includes(t));
  if (secondaryTokens.length === 0) return null;

  const secondarySources: Array<{ label: string; text: string }> = [
    { label: 'Accepts', text: (trip.acceptedItems || []).join(', ') },
    { label: 'Note', text: trip.announcement || '' },
    { label: 'Drop-off', text: trip.dropOffLocationNote || '' },
    { label: 'Pickup', text: trip.pickUpLocationNote || '' },
    { label: 'Flight', text: trip.flightNumber || '' },
    {
      label: 'Country',
      text: [trip.departureCountry, trip.arrivalCountry].filter(Boolean).join(' → '),
    },
  ];

  for (const src of secondarySources) {
    if (!src.text) continue;
    const lowerText = src.text.toLowerCase();
    for (const token of secondaryTokens) {
      const idx = lowerText.indexOf(token);
      if (idx !== -1) {
        const windowStart = Math.max(0, idx - 22);
        const windowEnd = Math.min(src.text.length, idx + token.length + 34);
        const prefix = windowStart > 0 ? '…' : '';
        const suffix = windowEnd < src.text.length ? '…' : '';
        return {
          sourceLabel: src.label,
          before: prefix + src.text.slice(windowStart, idx),
          match: src.text.slice(idx, idx + token.length),
          after: src.text.slice(idx + token.length, windowEnd) + suffix,
        };
      }
    }
  }

  return null;
}
