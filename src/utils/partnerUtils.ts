import type { CargoPartner } from '../types/partner';
import type { TripFilters } from '../types/trip';
import { COUNTRIES } from '../data/countries';
import { POPULAR_CITIES } from '../data/cities';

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

export function doesPartnerMatchLocationTerm(
  partner: CargoPartner,
  rawTerm: string
): boolean {
  const term = rawTerm.trim().toLowerCase();
  if (!term || term === 'all') return true;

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

  if (term.length >= 3) {
    const branchCities = (partner.addresses || [])
      .map((a) => a.city?.trim().toLowerCase())
      .filter(Boolean) as string[];
    const corridors = (partner.serviceRegions || [])
      .map((r) => r.corridorLabel?.trim().toLowerCase())
      .filter(Boolean) as string[];

    for (const val of [...branchCities, ...corridors]) {
      if (val === term || val.includes(term) || term.includes(val)) {
        return true;
      }
    }
  }

  return false;
}

export function filterMatchingCargoPartners(
  partners: readonly CargoPartner[],
  filters: Pick<TripFilters, 'query' | 'departureCity' | 'arrivalCity'>
): CargoPartner[] {
  const query = (filters.query || '').trim().toLowerCase();
  const depRaw = (filters.departureCity || '').trim();
  const arrRaw = (filters.arrivalCity || '').trim();
  const dep = depRaw.toLowerCase() === 'all' ? '' : depRaw;
  const arr = arrRaw.toLowerCase() === 'all' ? '' : arrRaw;

  if (!query && !dep && !arr) {
    return [];
  }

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

    if (query) {
      const locationMatch = doesPartnerMatchLocationTerm(partner, query);
      if (locationMatch) return true;

      if (query.length >= 3) {
        const textMatch =
          partner.name.toLowerCase().includes(query) ||
          (partner.shortName || '').toLowerCase().includes(query) ||
          (partner.tagline || '').toLowerCase().includes(query) ||
          (partner.feedText || '').toLowerCase().includes(query);
        if (textMatch) return true;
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
}

/**
 * Safely merges Cargo Partners from static defaults (e.g. Khint Power),
 * browser cache, server API, and Firestore without ever letting a partial
 * collection (such as Firestore containing only newly added partners) wipe
 * out previous or default Cargo Partners.
 */
export function mergeCargoPartnerLists({
  defaults = [],
  localPartners = [],
  serverPartners = [],
  firestorePartners = [],
  deletedIds = [],
}: MergeCargoPartnersOptions): CargoPartner[] {
  const tombstones = new Set<string>(
    (deletedIds || []).map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const byId = new Map<string, CargoPartner>();
  const defaultOrder = new Map<string, number>();

  defaults.forEach((partner, idx) => {
    if (!partner?.id) return;
    const key = partner.id.trim().toLowerCase();
    defaultOrder.set(key, idx);
    byId.set(key, { ...partner, isActive: partner.isActive !== false });
  });

  const applyLayer = (list: readonly CargoPartner[], preferLayerOnTie: boolean) => {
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

  applyLayer(localPartners, false);
  applyLayer(serverPartners, true);
  applyLayer(firestorePartners, true);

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
