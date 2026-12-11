import Fuse from 'fuse.js';
import type { CargoPartner, PartnerFreightMode } from '../types/partner';
import type { TripFilters } from '../types/trip';
import { COUNTRIES } from '../data/countries';
import { POPULAR_CITIES } from '../data/cities';
import { parseSmartSearchQuery, resolveLocationEntity, stripSearchEdgeSymbols } from './searchEngine';

export const DEFAULT_LUUKYONE_LOGO_URL = '/pwa-192x192.png';
export const KHINT_POWER_PARTNER_ID = 'khint-power';
export const KHINT_POWER_LOGO_URL = '/ads/khint-power-logo.jpg';

export function isLegacyKhintPowerDefaultLogo(partnerId?: string, url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const cleanId = (partnerId || '').trim().toLowerCase();
  return cleanId !== KHINT_POWER_PARTNER_ID && url.trim() === KHINT_POWER_LOGO_URL;
}

export function resolveCargoPartnerLogoUrl(partnerId?: string, rawLogoUrl?: string): string {
  const trimmed = typeof rawLogoUrl === 'string' ? rawLogoUrl.trim() : '';
  if (!trimmed || isLegacyKhintPowerDefaultLogo(partnerId, trimmed)) {
    return DEFAULT_LUUKYONE_LOGO_URL;
  }
  return trimmed;
}

export function resolveCargoPartnerFallbackLogoUrl(
  partnerId?: string,
  rawFallbackUrl?: string,
  resolvedLogoUrl?: string
): string {
  const trimmedFallback = typeof rawFallbackUrl === 'string' ? rawFallbackUrl.trim() : '';
  if (
    trimmedFallback &&
    !trimmedFallback.startsWith('data:') &&
    !isLegacyKhintPowerDefaultLogo(partnerId, trimmedFallback)
  ) {
    return trimmedFallback;
  }
  const primary = resolveCargoPartnerLogoUrl(partnerId, resolvedLogoUrl);
  return primary.startsWith('data:') ? DEFAULT_LUUKYONE_LOGO_URL : primary;
}

/**
 * Normalizes and validates an optional external Cargo Service website URL.
 * Automatically promotes scheme-less hostnames (e.g. "www.example.com") to HTTPS
 * while blocking unsafe URI schemes (javascript:, data:, vbscript:, etc.) and non-domain text.
 */
export function resolveSafePartnerWebsiteUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('.')) {
    return '';
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return '';
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    const host = parsed.hostname.trim().toLowerCase();
    if (!host || !host.includes('.') || host.startsWith('.') || host.endsWith('.') || host.includes('..')) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Formats a safe Cargo Service website URL into a compact display label (e.g. "example.com/path").
 */
export function formatPartnerWebsiteDisplay(rawUrl?: string): string {
  const safeUrl = resolveSafePartnerWebsiteUrl(rawUrl);
  if (!safeUrl) return '';
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return '';
  }
}

const FREIGHT_MODE_SEARCH_LABELS: Record<PartnerFreightMode['mode'], string> = {
  air: 'Air Freight',
  sea: 'Sea Freight',
  land: 'Land Freight',
  express: 'Express Parcel',
  ecommerce: 'E-Commerce Ecommerce',
};

export function getPartnerFreightModeSearchText(mode: PartnerFreightMode): string {
  if (!mode) return '';
  return [
    mode.title,
    mode.mode,
    FREIGHT_MODE_SEARCH_LABELS[mode.mode] || '',
    mode.transitTime,
    mode.cutOffSchedule,
    mode.minWeight,
    mode.rateNote,
    ...(Array.isArray(mode.highlights) ? mode.highlights : []),
  ]
    .filter(Boolean)
    .join(' ');
}

const LOCATION_COUNTRY_ALIASES: Record<string, string> = {
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  britain: 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  'united states': 'United States',
  'united states of america': 'United States',
  uae: 'United Arab Emirates',
  'united arab emirates': 'United Arab Emirates',
  dubai: 'United Arab Emirates',
  'abu dhabi': 'United Arab Emirates',
  korea: 'South Korea',
  'south korea': 'South Korea',
  burma: 'Myanmar',
};

export function canonicalizeCountryToken(raw: string): string {
  const norm = raw.trim().toLowerCase();
  if (!norm) return '';

  const alias = LOCATION_COUNTRY_ALIASES[norm];
  if (alias) return alias.toLowerCase();

  const exactCountry = COUNTRIES.find(
    (c) =>
      c.name.toLowerCase() === norm ||
      (norm.length === 2 && c.code.toLowerCase() === norm)
  );
  if (exactCountry) {
    return exactCountry.name.toLowerCase();
  }

  const cityMatch = POPULAR_CITIES.find(
    (c) =>
      c.city.toLowerCase() === norm ||
      (norm !== 'sea' && norm.length >= 3 && Boolean(c.code) && c.code!.toLowerCase() === norm)
  );
  if (cityMatch) {
    return canonicalizeCountryToken(cityMatch.country);
  }

  return norm;
}

function matchesLocationDirect(partner: CargoPartner, term: string): boolean {
  const canonicalQuery = canonicalizeCountryToken(term);
  const subTokens = term
    .split(/[\s,/()-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  const canonicalSubTokens = subTokens.map((t) => canonicalizeCountryToken(t));

  const partnerCountries = [
    ...(partner.serviceRegions || []).map((r) => r.country),
    ...(partner.addresses || []).map((a) => a.country),
  ].filter(Boolean);

  for (const country of partnerCountries) {
    const cLower = country.trim().toLowerCase();
    const cCanonical = canonicalizeCountryToken(country);

    if (
      cLower === term ||
      cCanonical === canonicalQuery ||
      canonicalSubTokens.includes(cCanonical)
    ) {
      return true;
    }

    if (
      term.length >= 3 &&
      (cLower.includes(term) ||
        cCanonical.includes(term) ||
        (cLower.length >= 3 && term.includes(cLower)) ||
        (cCanonical.length >= 3 && term.includes(cCanonical)))
    ) {
      return true;
    }
  }

  const branchCities = (partner.addresses || [])
    .map((a) => a.city?.trim().toLowerCase())
    .filter(Boolean) as string[];
  const corridors = (partner.serviceRegions || [])
    .map((r) => r.corridorLabel?.trim().toLowerCase())
    .filter(Boolean) as string[];
  const freightModeTitles = (partner.freightModes || [])
    .map((m) => m.title?.trim().toLowerCase())
    .filter(Boolean) as string[];

  if (term.length >= 3) {
    for (const val of [...branchCities, ...corridors]) {
      if (val === term || val.includes(term) || term.includes(val)) {
        return true;
      }
    }

    for (const title of freightModeTitles) {
      if (
        title.includes(term) ||
        (canonicalQuery.length >= 4 && canonicalQuery !== 'all' && title.includes(canonicalQuery))
      ) {
        return true;
      }
    }
  }

  return false;
}

export function doesPartnerMatchLocationTerm(
  partner: CargoPartner,
  rawTerm: string
): boolean {
  const term = rawTerm.trim().toLowerCase();
  if (!term || term === 'all') return true;

  if (matchesLocationDirect(partner, term)) {
    return true;
  }

  // Resolve airport/city/country shorthand or minor spelling typos (e.g. "bkk" -> "Bangkok", "Bangok" -> "Bangkok")
  const resolved = resolveLocationEntity(term);
  if (resolved && resolved.toLowerCase() !== term && matchesLocationDirect(partner, resolved.toLowerCase())) {
    return true;
  }

  // Strict fuzzy fallback for misspelled countries/cities like "Thailnd" or "Myanmr"
  if (term.length >= 5) {
    const searchableLocations = [
      ...(partner.serviceRegions || []).map((r) => ({ label: canonicalizeCountryToken(r.country) })),
      ...(partner.serviceRegions || []).map((r) => ({ label: r.country })),
      ...(partner.addresses || []).map((a) => ({ label: a.country })),
      ...(partner.addresses || []).map((a) => ({ label: a.city })),
    ].filter((entry) => entry.label && entry.label.length >= 4);

    if (searchableLocations.length > 0) {
      const fuse = new Fuse(searchableLocations, {
        includeScore: true,
        threshold: 0.25,
        minMatchCharLength: 4,
        keys: ['label'],
      });
      const hit = fuse.search(term)[0];
      if (hit && (hit.score ?? 1) <= 0.25) {
        return true;
      }
    }
  }

  return false;
}

function doesPartnerMatchTextToken(partner: CargoPartner, token: string): boolean {
  const lower = stripSearchEdgeSymbols(token).toLowerCase();
  if (lower.length < 2) return false;

  const freightTitles = (partner.freightModes || [])
    .map((m) => m.title)
    .filter(Boolean)
    .join(' ');
  const freightDetails = (partner.freightModes || [])
    .map((m) => getPartnerFreightModeSearchText(m))
    .filter(Boolean)
    .join(' ');
  const servicesText = (partner.servicesOffered || []).join(' ');
  const acceptedText = (partner.acceptedCargo || []).join(' ');

  const textMatch =
    partner.name.toLowerCase().includes(lower) ||
    (partner.shortName || '').toLowerCase().includes(lower) ||
    (partner.tagline || '').toLowerCase().includes(lower) ||
    (partner.feedText || '').toLowerCase().includes(lower) ||
    (partner.categoryLabel || '').toLowerCase().includes(lower) ||
    (partner.description || '').toLowerCase().includes(lower) ||
    servicesText.toLowerCase().includes(lower) ||
    acceptedText.toLowerCase().includes(lower) ||
    freightDetails.toLowerCase().includes(lower);
  if (textMatch) return true;

  if (lower.length >= 5) {
    const rawValues = [
      partner.name,
      partner.shortName || '',
      partner.tagline || '',
      partner.feedText || '',
      ...(partner.servicesOffered || []),
      ...(partner.freightModes || []).flatMap((m) => [
        m?.title || '',
        m?.transitTime || '',
        m?.cutOffSchedule || '',
        FREIGHT_MODE_SEARCH_LABELS[m?.mode] || '',
      ]),
    ];

    const entrySet = new Set<string>();
    for (const raw of rawValues) {
      const trimmed = raw.trim();
      if (trimmed.length >= 4) entrySet.add(trimmed);
      for (const word of trimmed.split(/[\s,/|()[\]{}–—→=>↔•:&+-]+/)) {
        const cleanWord = stripSearchEdgeSymbols(word);
        if (cleanWord.length >= 4) entrySet.add(cleanWord);
      }
    }

    const fuzzyEntries = Array.from(entrySet).map((value) => ({ value }));

    if (fuzzyEntries.length > 0) {
      const fuse = new Fuse(fuzzyEntries, {
        includeScore: true,
        threshold: 0.28,
        ignoreLocation: true,
        minMatchCharLength: 4,
        keys: ['value'],
      });
      const hit = fuse.search(lower)[0];
      if (hit && (hit.score ?? 1) <= 0.28) {
        return true;
      }
    }
  }

  return false;
}

const SAFE_MODE_TITLE_CORRIDOR_CODES: Record<string, string> = {
  mm: 'Myanmar',
  th: 'Thailand',
  sg: 'Singapore',
  jp: 'Japan',
  kr: 'South Korea',
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  uae: 'United Arab Emirates',
  ae: 'United Arab Emirates',
  cn: 'China',
  vn: 'Vietnam',
  tw: 'Taiwan',
  hk: 'Hong Kong',
  au: 'Australia',
  ca: 'Canada',
  de: 'Germany',
  fr: 'France',
  nz: 'New Zealand',
  bkk: 'Thailand',
  dmk: 'Thailand',
  ygn: 'Myanmar',
  rgn: 'Myanmar',
  mdy: 'Myanmar',
  sin: 'Singapore',
  kul: 'Malaysia',
  nrt: 'Japan',
  hnd: 'Japan',
  tyo: 'Japan',
  kix: 'Japan',
  icn: 'South Korea',
  sel: 'South Korea',
  dxb: 'United Arab Emirates',
  auh: 'United Arab Emirates',
  doh: 'Qatar',
  lhr: 'United Kingdom',
  jfk: 'United States',
  lax: 'United States',
  syd: 'Australia',
  mel: 'Australia',
};

const MODE_WORD_SPLIT_REGEX = /[\s,/|()[\]{}–—→=>↔•:&+-]+/;

function extractMentionedCountriesFromModeTitle(title: string): string[] {
  const words = (title || '')
    .split(MODE_WORD_SPLIT_REGEX)
    .map((w) => stripSearchEdgeSymbols(w).toLowerCase())
    .filter(Boolean);

  if (words.length === 0) return [];

  const found = new Set<string>();
  const tryPhrase = (phrase: string) => {
    if (!phrase || phrase.length < 2) return;
    if (SAFE_MODE_TITLE_CORRIDOR_CODES[phrase]) {
      found.add(SAFE_MODE_TITLE_CORRIDOR_CODES[phrase].toLowerCase());
      return;
    }
    if (phrase.length >= 3 && LOCATION_COUNTRY_ALIASES[phrase]) {
      found.add(LOCATION_COUNTRY_ALIASES[phrase].toLowerCase());
      return;
    }
    const exactCountry = COUNTRIES.find((c) => c.name.toLowerCase() === phrase);
    if (exactCountry) {
      found.add(exactCountry.name.toLowerCase());
      return;
    }
    const exactCity = POPULAR_CITIES.find((c) => c.city.toLowerCase() === phrase);
    if (exactCity) {
      found.add(canonicalizeCountryToken(exactCity.country));
    }
  };

  for (let i = 0; i < words.length; i++) {
    tryPhrase(words[i]);
    if (i + 1 < words.length) tryPhrase(`${words[i]} ${words[i + 1]}`);
    if (i + 2 < words.length) tryPhrase(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }

  return Array.from(found);
}

export function getMatchingFreightModesForPartner(
  partner: CargoPartner,
  rawQuery?: string
): Array<{ freightMode: PartnerFreightMode; index: number }> {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed || !Array.isArray(partner.freightModes) || partner.freightModes.length === 0) {
    return [];
  }

  const parsed = parseSmartSearchQuery(trimmed);
  const cleanPhrase = stripSearchEdgeSymbols(trimmed).toLowerCase();
  const routeTokens = [parsed.routeFrom, parsed.routeTo].filter((v): v is string => Boolean(v));
  const searchTokens = Array.from(
    new Set(
      [...routeTokens, ...parsed.keywords]
        .map((t) => stripSearchEdgeSymbols(t).toLowerCase())
        .filter((t) => t.length >= 2)
    )
  );

  const matches: Array<{ freightMode: PartnerFreightMode; index: number }> = [];

  partner.freightModes.forEach((mode, index) => {
    if (!mode) return;
    const text = getPartnerFreightModeSearchText(mode);
    const textLower = text.toLowerCase();
    if (!textLower) return;

    if (cleanPhrase.length >= 3 && textLower.includes(cleanPhrase)) {
      matches.push({ freightMode: mode, index });
      return;
    }

    if (searchTokens.length === 0) return;

    const titleMentionedCountries = extractMentionedCountriesFromModeTitle(mode.title || '');
    const modeWords = text
      .split(MODE_WORD_SPLIT_REGEX)
      .map((w) => stripSearchEdgeSymbols(w))
      .filter((w) => w.length >= 4)
      .map((w) => ({ word: w }));

    const allTokensMatch = searchTokens.every((token) => {
      if (textLower.includes(token)) return true;
      const canonical = canonicalizeCountryToken(token);
      if (
        canonical &&
        canonical.length >= 3 &&
        (textLower.includes(canonical) || titleMentionedCountries.includes(canonical))
      ) {
        return true;
      }
      const isLocationTok =
        Boolean(resolveLocationEntity(token)) ||
        COUNTRIES.some((c) => c.name.toLowerCase() === token) ||
        Boolean(LOCATION_COUNTRY_ALIASES[token]);
      if (
        isLocationTok &&
        titleMentionedCountries.length === 0 &&
        doesPartnerMatchLocationTerm(partner, token)
      ) {
        return true;
      }
      if (token.length >= 5 && modeWords.length > 0) {
        const fuse = new Fuse(modeWords, {
          includeScore: true,
          threshold: 0.28,
          ignoreLocation: true,
          minMatchCharLength: 4,
          keys: ['word'],
        });
        const hit = fuse.search(token)[0];
        if (hit && (hit.score ?? 1) <= 0.28) {
          return true;
        }
      }
      return false;
    });

    if (allTokensMatch) {
      matches.push({ freightMode: mode, index });
    }
  });

  return matches;
}

export function getRelevantFreightModesForSearch(
  partner: CargoPartner,
  filters: Pick<TripFilters, 'query' | 'departureCity' | 'arrivalCity'>
): Array<{ freightMode: PartnerFreightMode; index: number }> {
  if (!partner || partner.isDeleted || partner.isActive === false) return [];
  if (!Array.isArray(partner.freightModes) || partner.freightModes.length === 0) return [];

  const rawQuery = (filters.query || '').trim();
  const depRaw = (filters.departureCity || '').trim();
  const arrRaw = (filters.arrivalCity || '').trim();
  const dep = depRaw.toLowerCase() === 'all' ? '' : depRaw;
  const arr = arrRaw.toLowerCase() === 'all' ? '' : arrRaw;

  if (!rawQuery && !dep && !arr) return [];
  if (dep && !doesPartnerMatchLocationTerm(partner, dep)) return [];
  if (arr && !doesPartnerMatchLocationTerm(partner, arr)) return [];

  const parsed = rawQuery ? parseSmartSearchQuery(rawQuery) : null;
  const targetCountries = new Set<string>();
  const addTargetCountry = (val?: string) => {
    const clean = stripSearchEdgeSymbols(val || '').toLowerCase();
    if (!clean) return;
    const resolved = resolveLocationEntity(clean);
    if (resolved) {
      targetCountries.add(canonicalizeCountryToken(resolved));
    } else if (
      COUNTRIES.some((c) => c.name.toLowerCase() === clean) ||
      LOCATION_COUNTRY_ALIASES[clean]
    ) {
      targetCountries.add(canonicalizeCountryToken(clean));
    }
  };

  if (dep) addTargetCountry(dep);
  if (arr) addTargetCountry(arr);
  if (parsed) {
    if (parsed.routeFrom) addTargetCountry(parsed.routeFrom);
    if (parsed.routeTo) addTargetCountry(parsed.routeTo);
    for (const kw of parsed.keywords) {
      addTargetCountry(kw);
    }
  }

  const modeMatchesLocationScope = (mode: PartnerFreightMode): boolean => {
    const mentioned = extractMentionedCountriesFromModeTitle(mode.title || '');
    if (mentioned.length === 0) return true;
    if (targetCountries.size === 0) return true;
    return Array.from(targetCountries).some((tc) => mentioned.includes(tc));
  };

  const allValidModes = partner.freightModes
    .map((freightMode, index) => ({ freightMode, index }))
    .filter(({ freightMode }) =>
      Boolean(
        freightMode &&
          (freightMode.title?.trim() ||
            freightMode.transitTime?.trim() ||
            freightMode.cutOffSchedule?.trim())
      )
    );

  if (allValidModes.length === 0) return [];

  if (rawQuery && parsed) {
    const matchedByQuery = getMatchingFreightModesForPartner(partner, rawQuery).filter(
      ({ freightMode }) => modeMatchesLocationScope(freightMode)
    );
    if (matchedByQuery.length > 0) {
      return matchedByQuery;
    }

    const cleanWhole = stripSearchEdgeSymbols(rawQuery).toLowerCase();
    const isPartnerNameQuery =
      cleanWhole.length >= 3 &&
      (partner.name.toLowerCase().includes(cleanWhole) ||
        Boolean(partner.shortName && partner.shortName.toLowerCase().includes(cleanWhole)));

    if (isPartnerNameQuery) {
      return allValidModes.filter(({ freightMode }) => modeMatchesLocationScope(freightMode));
    }

    const everyKeywordIsLocation =
      parsed.keywords.length > 0 &&
      parsed.keywords.every((kw) => Boolean(resolveLocationEntity(kw)));
    const isPureLocationQuery =
      Boolean(parsed.isDirectionalRoute && parsed.keywords.length === 0) ||
      Boolean(resolveLocationEntity(cleanWhole)) ||
      everyKeywordIsLocation;

    if (!isPureLocationQuery) {
      return [];
    }

    return allValidModes.filter(({ freightMode }) => modeMatchesLocationScope(freightMode));
  }

  return allValidModes.filter(({ freightMode }) => modeMatchesLocationScope(freightMode));
}

export function filterMatchingCargoPartners(
  partners: readonly CargoPartner[],
  filters: Pick<TripFilters, 'query' | 'departureCity' | 'arrivalCity'>
): CargoPartner[] {
  const rawQuery = (filters.query || '').trim();
  const query = rawQuery.toLowerCase();
  const depRaw = (filters.departureCity || '').trim();
  const arrRaw = (filters.arrivalCity || '').trim();
  const dep = depRaw.toLowerCase() === 'all' ? '' : depRaw;
  const arr = arrRaw.toLowerCase() === 'all' ? '' : arrRaw;

  if (!query && !dep && !arr) {
    return [];
  }

  const parsedQuery = rawQuery ? parseSmartSearchQuery(rawQuery) : null;

  return (partners || []).filter((partner) => {
    if (!partner || partner.isDeleted || partner.isActive === false) {
      return false;
    }

    if (dep && !doesPartnerMatchLocationTerm(partner, dep)) {
      return false;
    }

    if (arr && !doesPartnerMatchLocationTerm(partner, arr)) {
      return false;
    }

    if (rawQuery && parsedQuery) {
      // If query specified an explicit directional route ("BKK to RGN 10kg free"), partner must serve both ends
      if (parsedQuery.isDirectionalRoute && parsedQuery.routeFrom && parsedQuery.routeTo) {
        return (
          doesPartnerMatchLocationTerm(partner, parsedQuery.routeFrom) &&
          doesPartnerMatchLocationTerm(partner, parsedQuery.routeTo)
        );
      }

      const cleanWholeQuery = stripSearchEdgeSymbols(query).toLowerCase();
      const isSingleLocationOrWholePhrase =
        parsedQuery.keywords.length <= 1 || Boolean(resolveLocationEntity(cleanWholeQuery));

      if (isSingleLocationOrWholePhrase && doesPartnerMatchLocationTerm(partner, query)) {
        return true;
      }

      if (doesPartnerMatchTextToken(partner, query)) {
        return true;
      }

      // Evaluate parsed normalized keywords (ignoring stripped modifiers like "10kg", "free", "to")
      if (parsedQuery.keywords.length > 0) {
        return parsedQuery.keywords.every(
          (kw) => doesPartnerMatchLocationTerm(partner, kw) || doesPartnerMatchTextToken(partner, kw)
        );
      }

      return false;
    }

    return true;
  });
}

function parseTimestampValue(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string') {
    const ts = new Date(raw).getTime();
    return Number.isFinite(ts) ? ts : 0;
  }
  if (raw instanceof Date) {
    const ts = raw.getTime();
    return Number.isFinite(ts) ? ts : 0;
  }
  if (typeof raw === 'object') {
    const obj = raw as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const ts = obj.toDate().getTime();
        return Number.isFinite(ts) ? ts : 0;
      } catch {
        return 0;
      }
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      return secs * 1000;
    }
  }
  return 0;
}

function parseUpdatedTime(partner?: CargoPartner | null): number {
  if (!partner) return 0;
  return parseTimestampValue(partner.updatedAt) || parseTimestampValue(partner.createdAt);
}

/**
 * Resolves a unique lowercase partner slug ID that does not collide with
 * any existing non-deleted Cargo Partner.
 */
export function ensureUniquePartnerId(
  preferredIdOrName: string,
  existingPartners: readonly CargoPartner[]
): string {
  const existingIds = new Set(
    (existingPartners || [])
      .filter((p) => p && !p.isDeleted)
      .map((p) => p.id.trim().toLowerCase())
  );

  const cleanBase = preferredIdOrName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  const base = cleanBase.length >= 3 ? cleanBase : `partner-${Date.now().toString(36)}`;
  if (!existingIds.has(base)) {
    return base;
  }

  let suffix = 2;
  while (existingIds.has(`${base.slice(0, 54)}-${suffix}`)) {
    suffix += 1;
  }
  return `${base.slice(0, 54)}-${suffix}`;
}

export interface MergeCargoPartnersOptions {
  defaults?: readonly CargoPartner[];
  localPartners?: readonly CargoPartner[];
  serverPartners?: readonly CargoPartner[];
  firestorePartners?: readonly CargoPartner[];
  deletedIds?: readonly string[];
  hasAuthoritativeFirestore?: boolean;
  protectedServerIds?: readonly string[];
}

/**
 * Safely merges Cargo Partners from static defaults (e.g. Khint Power),
 * browser cache, server API, and Firestore without ever letting a partial
 * collection (such as Firestore containing only newly added partners) wipe
 * out default Cargo Partners, while preventing stale server/local caches from
 * resurrecting non-default partners that were deleted from Firestore.
 */
export function mergeCargoPartnerLists({
  defaults = [],
  localPartners = [],
  serverPartners = [],
  firestorePartners = [],
  deletedIds = [],
  hasAuthoritativeFirestore = false,
  protectedServerIds = [],
}: MergeCargoPartnersOptions): CargoPartner[] {
  const tombstones = new Set<string>(
    (deletedIds || []).map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const byId = new Map<string, CargoPartner>();
  const defaultOrder = new Map<string, number>();
  const authoritativeIds = new Set<string>(
    (protectedServerIds || []).map((id) => id.trim().toLowerCase()).filter(Boolean)
  );

  defaults.forEach((partner, idx) => {
    if (!partner?.id) return;
    const key = partner.id.trim().toLowerCase();
    defaultOrder.set(key, idx);
    authoritativeIds.add(key);
    byId.set(key, { ...partner, isActive: partner.isActive !== false });
  });

  if (hasAuthoritativeFirestore) {
    for (const raw of firestorePartners || []) {
      if (!raw?.id) continue;
      authoritativeIds.add(raw.id.trim().toLowerCase());
    }
  }

  const applyLayer = (
    list: readonly CargoPartner[],
    preferLayerOnTie: boolean,
    enforceAuthoritativeFilter: boolean
  ) => {
    for (const raw of list || []) {
      if (!raw || !raw.id) continue;
      const key = raw.id.trim().toLowerCase();
      if (raw.isDeleted) {
        tombstones.add(key);
        byId.delete(key);
        continue;
      }
      if (tombstones.has(key)) {
        continue;
      }
      if (enforceAuthoritativeFilter && !authoritativeIds.has(key)) {
        continue;
      }

      const normalizedId = raw.id.trim().toLowerCase();
      const normalizedLogo = resolveCargoPartnerLogoUrl(normalizedId, raw.logoUrl);
      const normalizedFallback = resolveCargoPartnerFallbackLogoUrl(
        normalizedId,
        raw.fallbackLogoUrl,
        normalizedLogo
      );
      const normalized: CargoPartner = {
        ...raw,
        id: normalizedId,
        isActive: raw.isActive !== false,
        logoUrl: normalizedLogo,
        fallbackLogoUrl: normalizedFallback,
      };

      const existing = byId.get(key);
      if (!existing) {
        byId.set(key, normalized);
        continue;
      }

      const existingTime = parseUpdatedTime(existing);
      const incomingTime = parseUpdatedTime(normalized);

      if (incomingTime > existingTime || (incomingTime === existingTime && preferLayerOnTie)) {
        byId.set(key, normalized);
      }
    }
  };

  const enforceNonFirestoreFilter =
    Boolean(hasAuthoritativeFirestore) && (firestorePartners || []).length > 0;

  applyLayer(localPartners, false, enforceNonFirestoreFilter);
  applyLayer(serverPartners, true, enforceNonFirestoreFilter);
  applyLayer(firestorePartners, true, false);

  for (const deadId of tombstones) {
    byId.delete(deadId);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const keyA = a.id.toLowerCase();
    const keyB = b.id.toLowerCase();
    const defA = defaultOrder.has(keyA) ? defaultOrder.get(keyA)! : Number.MAX_SAFE_INTEGER;
    const defB = defaultOrder.has(keyB) ? defaultOrder.get(keyB)! : Number.MAX_SAFE_INTEGER;
    if (defA !== defB) return defA - defB;

    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB;
    }
    return a.name.localeCompare(b.name);
  });
}

export function arePartnerListsEquivalent(
  a: readonly CargoPartner[],
  b: readonly CargoPartner[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].updatedAt !== b[i].updatedAt ||
      a[i].name !== b[i].name ||
      a[i].isActive !== b[i].isActive ||
      a[i].logoUrl !== b[i].logoUrl ||
      a[i].fallbackLogoUrl !== b[i].fallbackLogoUrl ||
      (a[i].websiteUrl || '') !== (b[i].websiteUrl || '') ||
      (a[i].freightModes?.length || 0) !== (b[i].freightModes?.length || 0) ||
      (a[i].serviceRegions?.length || 0) !== (b[i].serviceRegions?.length || 0) ||
      JSON.stringify(a[i].freightModes || []) !== JSON.stringify(b[i].freightModes || [])
    ) {
      return false;
    }
  }
  return true;
}

const SEARCH_LEAD_PARTNER_STORAGE_KEY = 'luukyone_search_lead_partners_v1';
const GLOBAL_SEARCH_LEAD_KEY = '__global__';

export function buildPartnerMatchGroupKey(partners: readonly Pick<CargoPartner, 'id'>[]): string {
  return (partners || [])
    .map((p) => (p?.id || '').trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join('|');
}

function readSearchLeadPartnerMap(): Record<string, string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {};
    }
    const raw = window.localStorage.getItem(SEARCH_LEAD_PARTNER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export function getLastSearchLeadPartnerId(groupKey?: string): string | null {
  const map = readSearchLeadPartnerMap();
  if (groupKey && typeof map[groupKey] === 'string' && map[groupKey].trim()) {
    return map[groupKey].trim().toLowerCase();
  }
  if (typeof map[GLOBAL_SEARCH_LEAD_KEY] === 'string' && map[GLOBAL_SEARCH_LEAD_KEY].trim()) {
    return map[GLOBAL_SEARCH_LEAD_KEY].trim().toLowerCase();
  }
  return null;
}

export function setLastSearchLeadPartnerId(
  partnerId: string | null | undefined,
  groupKey?: string
): void {
  const cleanId = (partnerId || '').trim().toLowerCase();
  if (!cleanId) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    const nextMap = { ...readSearchLeadPartnerMap() };
    nextMap[GLOBAL_SEARCH_LEAD_KEY] = cleanId;
    if (groupKey) {
      nextMap[groupKey] = cleanId;
    }
    // Keep storage compact by retaining only recent match groups
    const keys = Object.keys(nextMap);
    if (keys.length > 25) {
      for (const k of keys) {
        if (k !== GLOBAL_SEARCH_LEAD_KEY && k !== groupKey) {
          delete nextMap[k];
          if (Object.keys(nextMap).length <= 20) break;
        }
      }
    }
    window.localStorage.setItem(SEARCH_LEAD_PARTNER_STORAGE_KEY, JSON.stringify(nextMap));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function isContinuingSearchQuery(prevQuery: string, nextQuery: string): boolean {
  const prev = (prevQuery || '').trim().toLowerCase();
  const next = (nextQuery || '').trim().toLowerCase();
  if (!prev || !next) return false;
  return next === prev || next.startsWith(prev) || prev.startsWith(next);
}

export interface RandomizePartnersOptions {
  rng?: () => number;
  lastFirstPartnerId?: string | null;
}

/**
 * Randomly shuffles matched Cargo Partners using Fisher-Yates and ensures
 * the #1 partner alternates away from `lastFirstPartnerId` whenever 2 or more
 * partners match, preventing earliest-created partners from always appearing first.
 */
export function randomizeCargoPartnersAlternately<T extends Pick<CargoPartner, 'id'>>(
  partners: readonly T[],
  options: RandomizePartnersOptions = {}
): T[] {
  if (!Array.isArray(partners) || partners.length === 0) {
    return [];
  }
  if (partners.length === 1) {
    return [partners[0]];
  }

  const rng = options.rng ?? Math.random;
  const safeRandom = (): number => {
    const raw = rng();
    return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
  };

  const shuffled = [...partners];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(safeRandom() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const lastFirst = (options.lastFirstPartnerId || '').trim().toLowerCase();
  if (lastFirst && shuffled[0].id.trim().toLowerCase() === lastFirst) {
    const swapIdx = 1 + Math.floor(safeRandom() * (shuffled.length - 1));
    [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
  }

  return shuffled;
}

/**
 * Returns active, non-deleted Cargo Partners sorted alphabetically (A-Z) by business name.
 */
export function sortCargoPartnersAlphabetically(
  partners: readonly CargoPartner[],
  options: { includeInactive?: boolean } = {}
): CargoPartner[] {
  const includeInactive = Boolean(options.includeInactive);
  return (partners || [])
    .filter((partner) => {
      if (!partner || partner.isDeleted) return false;
      if (!includeInactive && partner.isActive === false) return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const nameA = (a.name || '').trim();
      const nameB = (b.name || '').trim();
      const cmp = nameA.localeCompare(nameB, undefined, { sensitivity: 'base', numeric: true });
      if (cmp !== 0) return cmp;
      return (a.id || '').localeCompare(b.id || '');
    });
}

export interface PartnerSearchMatchReason {
  kind: 'title' | 'country' | 'subject' | 'schedule' | 'branch';
  label: string;
}

export interface PartnerDirectorySearchResult {
  partner: CargoPartner;
  score: number;
  matchedReasons: PartnerSearchMatchReason[];
  matchedModeTitles: string[];
}

export interface PartnerDirectorySearchSuggestions {
  parsedIntent: ReturnType<typeof parseSmartSearchQuery> | null;
  topPartners: Array<{ id: string; name: string; tagline: string }>;
  freightModes: Array<{ partnerId: string; partnerName: string; modeTitle: string; transitTime: string }>;
  countries: string[];
  recentSearches: string[];
}

const PARTNER_RECENT_SEARCHES_KEY = 'luukyone_partner_recent_searches_v1';
const MAX_PARTNER_RECENT_SEARCHES = 5;

export function loadRecentPartnerSearches(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PARTNER_RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, MAX_PARTNER_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentPartnerSearch(query: string): string[] {
  const clean = (query || '').trim();
  if (!clean || clean.length < 2) return loadRecentPartnerSearches();
  const current = loadRecentPartnerSearches().filter(
    (item) => item.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...current].slice(0, MAX_PARTNER_RECENT_SEARCHES);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PARTNER_RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function removeRecentPartnerSearch(query: string): string[] {
  const target = (query || '').trim().toLowerCase();
  const next = loadRecentPartnerSearches().filter((item) => item.toLowerCase() !== target);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PARTNER_RECENT_SEARCHES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

function addPartnerReason(
  reasons: PartnerSearchMatchReason[],
  kind: PartnerSearchMatchReason['kind'],
  label: string
) {
  const trimmed = (label || '').trim();
  if (!trimmed) return;
  if (!reasons.some((r) => r.kind === kind && r.label.toLowerCase() === trimmed.toLowerCase())) {
    reasons.push({ kind, label: trimmed });
  }
}

function evaluateTokenAgainstPartner(
  partner: CargoPartner,
  rawToken: string,
  reasons: PartnerSearchMatchReason[],
  matchedModeTitleSet: Set<string>
): number {
  const clean = stripSearchEdgeSymbols(rawToken).toLowerCase();
  if (clean.length < 2) return 0;

  let tokenScore = 0;
  const canonicalCountry = canonicalizeCountryToken(clean);
  const resolvedLocation = resolveLocationEntity(clean);
  const resolvedCanonical = resolvedLocation ? canonicalizeCountryToken(resolvedLocation) : canonicalCountry;
  const isLocationIntent =
    Boolean(resolvedLocation) ||
    COUNTRIES.some((c) => c.name.toLowerCase() === clean) ||
    Boolean(LOCATION_COUNTRY_ALIASES[clean]);

  // Tier 1: Important Titles (Business name, Short name, Freight Mode titles)
  const nameLower = (partner.name || '').toLowerCase();
  const shortLower = (partner.shortName || '').toLowerCase();
  if (nameLower === clean || shortLower === clean) {
    tokenScore += 130;
    addPartnerReason(reasons, 'title', partner.name);
  } else if (nameLower.startsWith(clean) || shortLower.startsWith(clean)) {
    tokenScore += 95;
    addPartnerReason(reasons, 'title', partner.name);
  } else if (nameLower.includes(clean) || shortLower.includes(clean)) {
    tokenScore += 76;
    addPartnerReason(reasons, 'title', partner.name);
  }

  for (const mode of partner.freightModes || []) {
    if (!mode) continue;
    const modeTitle = (mode.title || '').trim();
    const modeTitleLower = modeTitle.toLowerCase();
    const titleCountries = extractMentionedCountriesFromModeTitle(modeTitle);
    const matchesModeTitle =
      modeTitleLower.includes(clean) ||
      (canonicalCountry.length >= 3 && modeTitleLower.includes(canonicalCountry)) ||
      (resolvedCanonical.length >= 3 && titleCountries.includes(resolvedCanonical));

    if (matchesModeTitle) {
      tokenScore += modeTitleLower === clean ? 110 : 68;
      if (modeTitle) {
        matchedModeTitleSet.add(modeTitle);
        addPartnerReason(reasons, 'title', modeTitle);
      }
    }
  }

  // Tier 2: Countries, Corridors & Branch Cities
  for (const region of partner.serviceRegions || []) {
    if (!region?.country) continue;
    const cLower = region.country.trim().toLowerCase();
    const cCanonical = canonicalizeCountryToken(region.country);
    const corridorLower = (region.corridorLabel || '').toLowerCase();

    if (
      cLower === clean ||
      cCanonical === canonicalCountry ||
      (isLocationIntent && cCanonical === resolvedCanonical)
    ) {
      tokenScore += 70;
      addPartnerReason(reasons, 'country', region.country);
    } else if (
      clean.length >= 3 &&
      (cLower.includes(clean) || cCanonical.includes(clean) || corridorLower.includes(clean))
    ) {
      tokenScore += 52;
      addPartnerReason(reasons, 'country', region.country);
    }
  }

  for (const addr of partner.addresses || []) {
    if (!addr) continue;
    const cityLower = (addr.city || '').toLowerCase();
    const countryLower = (addr.country || '').toLowerCase();
    const countryCanonical = canonicalizeCountryToken(addr.country || '');
    const branchLower = (addr.branchName || '').toLowerCase();
    const resolvedCityLower = resolvedLocation ? resolvedLocation.toLowerCase() : '';

    if (
      cityLower === clean ||
      (resolvedCityLower && cityLower === resolvedCityLower) ||
      (clean.length >= 3 && cityLower.includes(clean))
    ) {
      tokenScore += 66;
      addPartnerReason(reasons, 'branch', `${addr.city}${addr.country ? ` (${addr.country})` : ''}`);
    } else if (
      countryLower === clean ||
      countryCanonical === canonicalCountry ||
      (isLocationIntent && countryCanonical === resolvedCanonical)
    ) {
      tokenScore += 62;
      addPartnerReason(reasons, 'country', addr.country);
    } else if (clean.length >= 3 && branchLower.includes(clean)) {
      tokenScore += 50;
      addPartnerReason(reasons, 'branch', addr.branchName);
    } else if (clean.length >= 3 && (addr.addressLine || '').toLowerCase().includes(clean)) {
      tokenScore += 28;
      addPartnerReason(reasons, 'branch', addr.city || addr.branchName);
    }
  }

  // Tier 3: Subjects, Services, Cargo Types, Tagline & Freight Schedules
  const taglineLower = (partner.tagline || '').toLowerCase();
  const categoryLower = (partner.categoryLabel || '').toLowerCase();
  const feedLower = (partner.feedText || '').toLowerCase();
  if (taglineLower.includes(clean)) {
    tokenScore += 52;
    addPartnerReason(reasons, 'subject', partner.tagline);
  }
  if (categoryLower.includes(clean) || feedLower.includes(clean)) {
    tokenScore += 42;
    addPartnerReason(reasons, 'subject', partner.feedText || partner.categoryLabel);
  }

  for (const service of partner.servicesOffered || []) {
    if (service && service.toLowerCase().includes(clean)) {
      tokenScore += 50;
      addPartnerReason(reasons, 'subject', service);
    }
  }

  for (const cargo of partner.acceptedCargo || []) {
    if (cargo && cargo.toLowerCase().includes(clean)) {
      tokenScore += 48;
      addPartnerReason(reasons, 'subject', cargo);
    }
  }

  for (const mode of partner.freightModes || []) {
    if (!mode) continue;
    const modeTypeLabel = FREIGHT_MODE_SEARCH_LABELS[mode.mode] || mode.mode;
    const scheduleMatch = (mode.cutOffSchedule || '').toLowerCase().includes(clean);
    const transitMatch = (mode.transitTime || '').toLowerCase().includes(clean);
    const modeLabelMatch =
      mode.mode.toLowerCase() === clean || modeTypeLabel.toLowerCase().includes(clean);
    const highlightHit = (mode.highlights || []).find((h) => h.toLowerCase().includes(clean));
    const rateOrWeightHit =
      (mode.rateNote || '').toLowerCase().includes(clean) ||
      (mode.minWeight || '').toLowerCase().includes(clean);

    if (modeLabelMatch || scheduleMatch || transitMatch) {
      tokenScore += 46;
      if (mode.title) matchedModeTitleSet.add(mode.title);
      addPartnerReason(
        reasons,
        'schedule',
        mode.title ? `${mode.title} · ${mode.cutOffSchedule || mode.transitTime}` : modeTypeLabel
      );
    } else if (highlightHit) {
      tokenScore += 36;
      if (mode.title) matchedModeTitleSet.add(mode.title);
      addPartnerReason(reasons, 'subject', highlightHit);
    } else if (rateOrWeightHit) {
      tokenScore += 22;
      if (mode.title) matchedModeTitleSet.add(mode.title);
    }
  }

  // Tier 4: Supporting Announcements & Description
  for (const ann of partner.announcements || []) {
    if (!ann) continue;
    if ((ann.title || '').toLowerCase().includes(clean)) {
      tokenScore += 34;
      addPartnerReason(reasons, 'subject', ann.title);
    } else if ((ann.content || '').toLowerCase().includes(clean)) {
      tokenScore += 20;
      addPartnerReason(reasons, 'subject', ann.title || 'Announcement');
    }
  }

  if ((partner.description || '').toLowerCase().includes(clean)) {
    tokenScore += 24;
  }

  // Fuzzy Typo Fallback for tokens >= 4 characters if direct/alias scoring is 0
  if (tokenScore === 0 && clean.length >= 4) {
    const fuzzyPool: Array<{
      value: string;
      kind: PartnerSearchMatchReason['kind'];
      weight: number;
      display: string;
      modeTitle?: string;
    }> = [];

    const pushWords = (
      raw: string | undefined,
      kind: PartnerSearchMatchReason['kind'],
      weight: number,
      display: string,
      modeTitle?: string
    ) => {
      if (!raw) return;
      const trimmed = raw.trim();
      if (trimmed.length >= 4) {
        fuzzyPool.push({ value: trimmed, kind, weight, display, modeTitle });
      }
      for (const word of trimmed.split(MODE_WORD_SPLIT_REGEX)) {
        const cleanWord = stripSearchEdgeSymbols(word);
        if (cleanWord.length >= 4) {
          fuzzyPool.push({ value: cleanWord, kind, weight, display, modeTitle });
        }
      }
    };

    pushWords(partner.name, 'title', 42, partner.name);
    pushWords(partner.shortName, 'title', 38, partner.shortName || partner.name);
    for (const mode of partner.freightModes || []) {
      pushWords(mode?.title, 'title', 38, mode?.title || partner.name, mode?.title);
      pushWords(mode?.cutOffSchedule, 'schedule', 28, mode?.cutOffSchedule || '', mode?.title);
      pushWords(mode?.transitTime, 'schedule', 26, mode?.transitTime || '', mode?.title);
    }
    for (const r of partner.serviceRegions || []) {
      pushWords(r?.country, 'country', 36, r?.country || '');
      const can = r?.country ? canonicalizeCountryToken(r.country) : '';
      if (can && can !== (r?.country || '').toLowerCase()) {
        pushWords(can, 'country', 36, r?.country || can);
      }
    }
    for (const a of partner.addresses || []) {
      pushWords(a?.city, 'branch', 34, `${a.city} (${a.country})`);
      pushWords(a?.country, 'country', 34, a.country);
      pushWords(a?.branchName, 'branch', 28, a.branchName);
    }
    for (const s of partner.servicesOffered || []) {
      pushWords(s, 'subject', 28, s);
    }
    for (const c of partner.acceptedCargo || []) {
      pushWords(c, 'subject', 26, c);
    }
    pushWords(partner.tagline, 'subject', 26, partner.tagline);

    if (fuzzyPool.length > 0) {
      const fuse = new Fuse(fuzzyPool, {
        includeScore: true,
        threshold: 0.28,
        ignoreLocation: true,
        minMatchCharLength: 4,
        keys: ['value'],
      });
      const hit = fuse.search(clean)[0];
      if (hit && (hit.score ?? 1) <= 0.28) {
        const qualityFactor = 1 - (hit.score ?? 0);
        tokenScore = Math.max(12, Math.round(hit.item.weight * qualityFactor));
        addPartnerReason(reasons, hit.item.kind, hit.item.display);
        if (hit.item.modeTitle) {
          matchedModeTitleSet.add(hit.item.modeTitle);
        }
      }
    }
  }

  return tokenScore;
}

/**
 * Sophisticated multi-field search and relevance-ranking engine for the Cargo Partners directory.
 * Scores matches across Important Titles > Countries/Corridors/Branches > Subjects/Schedules > Descriptions,
 * with NLP intent parsing, country/city/cargo synonym expansion, and fuzzy typo tolerance.
 */
export function searchCargoPartnersDirectory(
  partners: readonly CargoPartner[],
  rawQuery?: string
): PartnerDirectorySearchResult[] {
  const activeSorted = sortCargoPartnersAlphabetically(partners);
  const trimmed = (rawQuery || '').trim();
  if (!trimmed) {
    return activeSorted.map((partner) => ({
      partner,
      score: 0,
      matchedReasons: [],
      matchedModeTitles: [],
    }));
  }

  const parsed = parseSmartSearchQuery(trimmed);
  const cleanPhrase = stripSearchEdgeSymbols(trimmed).toLowerCase();
  const routeTokens = [parsed.routeFrom, parsed.routeTo].filter((v): v is string => Boolean(v));
  const intentTokens = Array.from(
    new Set(
      [...routeTokens, ...parsed.keywords]
        .map((t) => stripSearchEdgeSymbols(t).toLowerCase())
        .filter((t) => t.length >= 2)
    )
  );

  // If stop-word stripping removed everything, fall back to raw cleaned words >= 2 chars
  const fallbackWords = cleanPhrase
    .split(MODE_WORD_SPLIT_REGEX)
    .map((w) => stripSearchEdgeSymbols(w).toLowerCase())
    .filter((w) => w.length >= 2);

  const effectiveTokens = intentTokens.length > 0 ? intentTokens : fallbackWords;
  if (effectiveTokens.length === 0) {
    return activeSorted.map((partner) => ({
      partner,
      score: 0,
      matchedReasons: [],
      matchedModeTitles: [],
    }));
  }

  const results: PartnerDirectorySearchResult[] = [];

  for (const partner of activeSorted) {
    const reasons: PartnerSearchMatchReason[] = [];
    const matchedModeTitleSet = new Set<string>();
    let totalScore = 0;

    // 1. Directional route intent check ("BKK to Tokyo", "Myanmar -> Japan")
    if (parsed.isDirectionalRoute && parsed.routeFrom && parsed.routeTo) {
      const servesBothEnds =
        doesPartnerMatchLocationTerm(partner, parsed.routeFrom) &&
        doesPartnerMatchLocationTerm(partner, parsed.routeTo);
      if (!servesBothEnds) {
        continue;
      }
      totalScore += 120;
      addPartnerReason(reasons, 'country', `${parsed.routeFrom} → ${parsed.routeTo}`);
    }

    // 2. Full-phrase bonus on important titles & subjects
    if (cleanPhrase.length >= 3) {
      const nameL = (partner.name || '').toLowerCase();
      const shortL = (partner.shortName || '').toLowerCase();
      if (nameL === cleanPhrase || shortL === cleanPhrase) {
        totalScore += 180;
        addPartnerReason(reasons, 'title', partner.name);
      } else if (nameL.startsWith(cleanPhrase) || shortL.startsWith(cleanPhrase)) {
        totalScore += 130;
        addPartnerReason(reasons, 'title', partner.name);
      } else if (nameL.includes(cleanPhrase) || shortL.includes(cleanPhrase)) {
        totalScore += 95;
        addPartnerReason(reasons, 'title', partner.name);
      }

      for (const mode of partner.freightModes || []) {
        const mTitle = (mode?.title || '').trim();
        const mTitleL = mTitle.toLowerCase();
        if (mTitleL === cleanPhrase) {
          totalScore += 160;
          matchedModeTitleSet.add(mTitle);
          addPartnerReason(reasons, 'title', mTitle);
        } else if (mTitleL.includes(cleanPhrase)) {
          totalScore += 105;
          matchedModeTitleSet.add(mTitle);
          addPartnerReason(reasons, 'title', mTitle);
        }
      }

      if ((partner.tagline || '').toLowerCase().includes(cleanPhrase)) {
        totalScore += 55;
        addPartnerReason(reasons, 'subject', partner.tagline);
      }
    }

    // 3. Per-token evaluation across weighted fields (strict ALL-token conjunction for clean precision)
    let matchedCount = 0;
    for (const token of effectiveTokens) {
      const tokenScore = evaluateTokenAgainstPartner(
        partner,
        token,
        reasons,
        matchedModeTitleSet
      );
      if (tokenScore > 0) {
        matchedCount += 1;
        totalScore += tokenScore;
      }
    }

    if (matchedCount < effectiveTokens.length) {
      continue;
    }

    // Bonus for high field importance / multi-signal confirmation
    if (reasons.some((r) => r.kind === 'title') && reasons.some((r) => r.kind === 'country')) {
      totalScore += 25;
    }

    results.push({
      partner,
      score: totalScore,
      matchedReasons: reasons.slice(0, 3),
      matchedModeTitles: Array.from(matchedModeTitleSet),
    });
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.partner.name.localeCompare(b.partner.name, undefined, {
      sensitivity: 'base',
      numeric: true,
    });
  });
}

export function getCargoPartnerSearchSuggestions(
  partners: readonly CargoPartner[],
  rawQuery: string,
  recentSearches: readonly string[] = []
): PartnerDirectorySearchSuggestions {
  const activePartners = sortCargoPartnersAlphabetically(partners);
  const trimmed = (rawQuery || '').trim();
  const parsedIntent = trimmed ? parseSmartSearchQuery(trimmed) : null;

  if (!trimmed) {
    const popularCountries = Array.from(
      new Set(
        activePartners.flatMap((p) => (p.serviceRegions || []).map((r) => r.country).filter(Boolean))
      )
    ).slice(0, 4);
    const popularModes = activePartners
      .flatMap((p) =>
        (p.freightModes || [])
          .filter((m) => m?.title?.trim())
          .map((m) => ({
            partnerId: p.id,
            partnerName: p.shortName || p.name,
            modeTitle: m.title.trim(),
            transitTime: m.transitTime || m.cutOffSchedule || '',
          }))
      )
      .slice(0, 3);

    return {
      parsedIntent: null,
      topPartners: [],
      freightModes: popularModes,
      countries: popularCountries,
      recentSearches: recentSearches.slice(0, 4),
    };
  }

  const ranked = searchCargoPartnersDirectory(activePartners, trimmed);
  const topPartners = ranked.slice(0, 3).map((r) => ({
    id: r.partner.id,
    name: r.partner.name,
    tagline: r.partner.tagline || r.partner.feedText || 'Cargo Service',
  }));

  const modeCandidates: Array<{
    partnerId: string;
    partnerName: string;
    modeTitle: string;
    transitTime: string;
  }> = [];
  for (const partner of activePartners) {
    const matches = getRelevantFreightModesForSearch(partner, {
      query: trimmed,
      departureCity: '',
      arrivalCity: '',
    });
    for (const m of matches) {
      if (!m.freightMode.title?.trim()) continue;
      modeCandidates.push({
        partnerId: partner.id,
        partnerName: partner.shortName || partner.name,
        modeTitle: m.freightMode.title.trim(),
        transitTime: m.freightMode.transitTime || m.freightMode.cutOffSchedule || '',
      });
    }
  }

  const qLower = trimmed.toLowerCase();
  const allCountries = Array.from(
    new Set(
      activePartners.flatMap((p) => (p.serviceRegions || []).map((r) => r.country).filter(Boolean))
    )
  );
  const canonicalQ = canonicalizeCountryToken(trimmed);
  const matchingCountries = allCountries
    .filter(
      (c) =>
        c.toLowerCase().includes(qLower) ||
        canonicalizeCountryToken(c) === canonicalQ ||
        (canonicalQ.length >= 3 && canonicalizeCountryToken(c).includes(canonicalQ))
    )
    .slice(0, 3);

  const filteredRecent = recentSearches
    .filter((item) => item.toLowerCase().includes(qLower))
    .slice(0, 3);

  return {
    parsedIntent:
      parsedIntent && parsedIntent.interpretationBadges.length > 0 ? parsedIntent : null,
    topPartners,
    freightModes: modeCandidates.slice(0, 3),
    countries: matchingCountries,
    recentSearches: filteredRecent,
  };
}

export function findDidYouMeanPartnerSuggestion(
  partners: readonly CargoPartner[],
  rawQuery: string
): string | null {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed || trimmed.length < 3) return null;

  const active = sortCargoPartnersAlphabetically(partners);
  const terms = new Set<string>();
  for (const p of active) {
    if (p.name) terms.add(p.name);
    if (p.shortName) terms.add(p.shortName);
    for (const r of p.serviceRegions || []) {
      if (r?.country) terms.add(r.country);
    }
    for (const a of p.addresses || []) {
      if (a?.city) terms.add(a.city);
    }
    for (const m of p.freightModes || []) {
      const cleanTitle = (m?.title || '').replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim();
      if (cleanTitle) terms.add(cleanTitle);
    }
    for (const s of p.servicesOffered || []) {
      if (s) terms.add(s);
    }
    for (const c of p.acceptedCargo || []) {
      if (c) terms.add(c);
    }
  }

  const dict = Array.from(terms).map((term) => ({ term }));
  if (dict.length === 0) return null;

  const fuse = new Fuse(dict, {
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
    minMatchCharLength: 2,
    keys: ['term'],
  });
  const best = fuse.search(trimmed)[0];
  if (best && best.item.term.toLowerCase() !== trimmed.toLowerCase()) {
    return best.item.term;
  }
  return null;
}

export function normalizeServiceItemsList(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items || []) {
    const clean = typeof item === 'string' ? item.trim() : '';
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function appendServicesFromInput(
  existing: readonly string[],
  rawInput: string
): string[] {
  const base = normalizeServiceItemsList(existing);
  const trimmedRaw = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!trimmedRaw) return base;

  const candidates = trimmedRaw
    .split(/\r?\n+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const seen = new Set(base.map((item) => item.toLowerCase()));
  const next = [...base];
  for (const candidate of candidates) {
    const key = candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(candidate);
    }
  }
  return next;
}

export function removeServiceItemAt(existing: readonly string[], index: number): string[] {
  if (!Array.isArray(existing)) return [];
  return existing.filter((_, idx) => idx !== index);
}

/**
 * Sanitizes dial number input fields (Phone, WhatsApp, Viber) so only digits (0-9, including normalized Myanmar/Thai/fullwidth digits) and '+' are accepted,
 * stripping all whitespace and non-numeric symbols when typing or pasting.
 */
export function sanitizePhoneDialInput(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const normalized = raw
    .replace(/\uFF0B/g, '+')
    .replace(/[\u1040-\u1049]/g, (ch) => String(ch.charCodeAt(0) - 0x1040))
    .replace(/[\u1090-\u1099]/g, (ch) => String(ch.charCodeAt(0) - 0x1090))
    .replace(/[\u0E50-\u0E59]/g, (ch) => String(ch.charCodeAt(0) - 0x0e50))
    .replace(/[\uFF10-\uFF19]/g, (ch) => String(ch.charCodeAt(0) - 0xff10))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
  return normalized.replace(/[^0-9+]/g, '');
}

/**
 * Merges pasted clipboard text into the current dial number value at the active selection range,
 * preserving numeric characters and '+' while stripping spaces and non-numeric characters.
 */
export function applySanitizedDialPaste(
  currentValue: string,
  pastedText: string,
  selectionStart?: number | null,
  selectionEnd?: number | null
): { nextValue: string; nextCaretPos: number } {
  const base = sanitizePhoneDialInput(currentValue || '');
  const cleanPaste = sanitizePhoneDialInput(pastedText || '');
  const len = base.length;
  const start =
    typeof selectionStart === 'number' ? Math.max(0, Math.min(len, selectionStart)) : len;
  const end =
    typeof selectionEnd === 'number' ? Math.max(start, Math.min(len, selectionEnd)) : start;

  const prefix = base.slice(0, start);
  const suffix = base.slice(end);
  return {
    nextValue: `${prefix}${cleanPaste}${suffix}`,
    nextCaretPos: prefix.length + cleanPaste.length,
  };
}

const DEFAULT_LUUKYONE_FACEBOOK_URL = 'https://www.facebook.com/luukyone.page';

export function getLuuKyoneFacebookPageUrl(): string {
  try {
    const envUrl =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_LUUKYONE_FACEBOOK_URL
        ? String((import.meta as any).env.VITE_LUUKYONE_FACEBOOK_URL).trim()
        : '';
    if (envUrl && /^https?:\/\/(www\.|web\.|m\.)?(facebook\.com|fb\.com)\//i.test(envUrl)) {
      return envUrl;
    }
  } catch {}
  return DEFAULT_LUUKYONE_FACEBOOK_URL;
}

export const LUUKYONE_FACEBOOK_PAGE_URL = getLuuKyoneFacebookPageUrl();

/**
 * Returns true only when a Cargo Service holds an active Cargo Partner subscription.
 */
export function hasCargoPartnerSubscription(
  partner?: Pick<CargoPartner, 'subscriptionTier'> | null
): boolean {
  return partner?.subscriptionTier === 'cargo_partner';
}

export const CARGO_DIRECTORY_PAGE_SIZE = 10;
export const CARGO_SCROLL_BATCH_SIZE = 10;

export interface CargoScrollSliceResult<T> {
  items: T[];
  visibleCount: number;
  totalItems: number;
  hasMore: boolean;
  remainingCount: number;
}

export function sliceCargoItemsForScroll<T>(
  items: readonly T[],
  requestedVisibleCount: number = CARGO_SCROLL_BATCH_SIZE
): CargoScrollSliceResult<T> {
  const safeList = Array.isArray(items) ? items : [];
  const totalItems = safeList.length;
  const clampedCount =
    totalItems === 0
      ? 0
      : Math.min(
          totalItems,
          Math.max(
            CARGO_SCROLL_BATCH_SIZE,
            Number.isFinite(requestedVisibleCount) ? Math.floor(requestedVisibleCount) : CARGO_SCROLL_BATCH_SIZE
          )
        );
  const sliced = safeList.slice(0, clampedCount);
  const remainingCount = Math.max(0, totalItems - sliced.length);

  return {
    items: sliced,
    visibleCount: sliced.length,
    totalItems,
    hasMore: remainingCount > 0,
    remainingCount,
  };
}

export function getNextCargoVisibleCount(
  currentVisibleCount: number,
  totalItems: number,
  batchSize: number = CARGO_SCROLL_BATCH_SIZE
): number {
  if (!Number.isFinite(totalItems) || totalItems <= 0) return 0;
  const safeBatch = Number.isFinite(batchSize) && batchSize >= 1 ? Math.floor(batchSize) : CARGO_SCROLL_BATCH_SIZE;
  const safeCurrent = Number.isFinite(currentVisibleCount) && currentVisibleCount >= 0 ? Math.floor(currentVisibleCount) : 0;
  return Math.min(Math.floor(totalItems), safeCurrent + safeBatch);
}

export interface CargoPaginationResult<T> {
  items: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  startIndex: number;
  endIndex: number;
  pageNumbers: (number | 'ellipsis')[];
}

export function buildPaginationTokens(
  currentPage: number,
  totalPages: number
): (number | 'ellipsis')[] {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: (number | 'ellipsis')[] = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    tokens.push('ellipsis');
  }
  for (let p = windowStart; p <= windowEnd; p++) {
    tokens.push(p);
  }
  if (windowEnd < totalPages - 1) {
    tokens.push('ellipsis');
  }
  tokens.push(totalPages);

  return tokens;
}

export function paginateCargoItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize = CARGO_DIRECTORY_PAGE_SIZE
): CargoPaginationResult<T> {
  const safeList = Array.isArray(items) ? items : [];
  const safePageSize = Number.isFinite(pageSize) && pageSize >= 1 ? Math.floor(pageSize) : CARGO_DIRECTORY_PAGE_SIZE;
  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const rawPage = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const currentPage = Math.max(1, Math.min(totalPages, rawPage));
  const startIndex = (currentPage - 1) * safePageSize;
  const paged = safeList.slice(startIndex, startIndex + safePageSize);
  const endIndex = startIndex + paged.length;

  return {
    items: paged,
    currentPage,
    totalPages,
    totalItems,
    pageSize: safePageSize,
    startIndex,
    endIndex,
    pageNumbers: buildPaginationTokens(currentPage, totalPages),
  };
}

const CARGO_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CARGO_USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{1,58}[a-z0-9]$/;

export interface NormalizedCargoLoginIdentifier {
  kind: 'email' | 'username' | 'invalid';
  value: string;
  error?: string;
}

export function isValidCargoEmail(raw: string): boolean {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return Boolean(clean && CARGO_EMAIL_REGEX.test(clean) && clean.length <= 160);
}

export function isValidCargoUsername(raw: string): boolean {
  const clean = typeof raw === 'string' ? raw.trim().replace(/^@+/, '').toLowerCase() : '';
  if (!clean || clean.includes('..')) return false;
  return CARGO_USERNAME_REGEX.test(clean);
}

export function normalizeCargoLoginIdentifier(raw: string): NormalizedCargoLoginIdentifier {
  const trimmed = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!trimmed) {
    return { kind: 'invalid', value: '', error: 'Please enter a valid email address or username.' };
  }
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    if (CARGO_EMAIL_REGEX.test(trimmed) && trimmed.length <= 160) {
      return { kind: 'email', value: trimmed };
    }
    return { kind: 'invalid', value: '', error: 'Please enter a valid login email address.' };
  }
  const normalizedUsername = trimmed.replace(/^@+/, '');
  if (!isValidCargoUsername(normalizedUsername)) {
    return {
      kind: 'invalid',
      value: '',
      error:
        'Username must be 3–60 characters using lowercase letters, numbers, dots, underscores, or hyphens.',
    };
  }
  return { kind: 'username', value: normalizedUsername };
}

