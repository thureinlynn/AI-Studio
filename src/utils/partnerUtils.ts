import Fuse from 'fuse.js';
import type { CargoPartner } from '../types/partner';
import type { TripFilters } from '../types/trip';
import { COUNTRIES } from '../data/countries';
import { POPULAR_CITIES } from '../data/cities';
import { parseSmartSearchQuery, resolveLocationEntity } from './searchEngine';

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
      (norm.length >= 3 && Boolean(c.code) && c.code!.toLowerCase() === norm)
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

  if (term.length >= 3) {
    for (const val of [...branchCities, ...corridors]) {
      if (val === term || val.includes(term) || term.includes(val)) {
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
  const lower = token.trim().toLowerCase();
  if (lower.length < 3) return false;

  const textMatch =
    partner.name.toLowerCase().includes(lower) ||
    (partner.shortName || '').toLowerCase().includes(lower) ||
    (partner.tagline || '').toLowerCase().includes(lower) ||
    (partner.feedText || '').toLowerCase().includes(lower);
  if (textMatch) return true;

  if (lower.length >= 4) {
    const fuse = new Fuse(
      [
        {
          name: partner.name,
          shortName: partner.shortName || '',
        },
      ],
      {
        includeScore: true,
        threshold: 0.25,
        minMatchCharLength: 4,
        keys: ['name', 'shortName'],
      }
    );
    const hit = fuse.search(lower)[0];
    if (hit && (hit.score ?? 1) <= 0.25) {
      return true;
    }
  }

  return false;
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

      if (doesPartnerMatchLocationTerm(partner, query)) {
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

function parseUpdatedTime(partner?: CargoPartner | null): number {
  if (!partner) return 0;
  const raw = partner.updatedAt || partner.createdAt || '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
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

      const normalized: CargoPartner = {
        ...raw,
        id: raw.id.trim().toLowerCase(),
        isActive: raw.isActive !== false,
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
      a[i].fallbackLogoUrl !== b[i].fallbackLogoUrl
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

