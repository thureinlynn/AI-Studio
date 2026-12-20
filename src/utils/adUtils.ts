import type { CargoPartner, PartnerFreightMode } from '../types/partner';
import type { TripFilters } from '../types/trip';
import {
  getRelevantFreightModesForSearch,
  resolveCargoPartnerFallbackLogoUrl,
  resolveCargoPartnerLogoUrl,
} from './partnerUtils';

// Feed placement: 320x50 iframe banner
export const ADSTERRA_BANNER_KEY = 'd13f09e326ea9306377915a20333ddd5';
export const ADSTERRA_BANNER_SCRIPT_SRC =
  'https://bicea.org/22/d13f09e326ea9306377915a20333ddd5';
export const ADSTERRA_BANNER_WIDTH = 320;
export const ADSTERRA_BANNER_HEIGHT = 50;

// Trip Detail placement: Native Banner
export const ADSTERRA_NATIVE_CONTAINER_ID =
  'container-a0dcee3020828a955c6cd6883aaf9256';
export const ADSTERRA_NATIVE_SCRIPT_SRC =
  'https://bicea.org/21/a0dcee3020828a955c6cd6883aaf9256';

export type FeedAdCategory = 'partner' | 'cargo_partner' | 'cargo_freight_mode';

export interface CustomFeedAd {
  id: string;
  category: FeedAdCategory;
  partnerId?: string;
  partnerName?: string;
  logoUrl: string;
  fallbackLogoUrl?: string;
  title: string;
  text: string;
  href: string;
  serviceCountries?: string[];
  freightBadges?: string[];
  freightMode?: PartnerFreightMode;
}

export const CUSTOM_FEED_ADS: readonly CustomFeedAd[] = [];

const AD_ROTATION_STORAGE_KEY = 'luukyone_partner_ad_rotation_offset';

/**
 * Returns the partner ads rotated cyclically by `rotationOffset`
 * so each partner card alternates between 1st, 2nd, 3rd ad slot positions.
 */
export function getRotatedCustomFeedAds(
  ads: readonly CustomFeedAd[] = CUSTOM_FEED_ADS,
  rotationOffset: number = 0
): CustomFeedAd[] {
  if (!Array.isArray(ads) || ads.length === 0) {
    return [];
  }
  const len = ads.length;
  const normalizedOffset = ((Math.trunc(rotationOffset) % len) + len) % len;
  if (normalizedOffset === 0) {
    return [...ads];
  }
  return [...ads.slice(normalizedOffset), ...ads.slice(0, normalizedOffset)];
}

/**
 * Reads the current rotation index and advances it in localStorage so
 * subsequent visits/reloads alternate partner ad card positions fairly.
 */
export function consumeNextAdRotationOffset(totalAds: number = CUSTOM_FEED_ADS.length): number {
  if (totalAds <= 1) return 0;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return 0;
    }
    const raw = window.localStorage.getItem(AD_ROTATION_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    const current = Number.isFinite(parsed) && parsed >= 0 ? parsed % totalAds : 0;
    const next = (current + 1) % totalAds;
    window.localStorage.setItem(AD_ROTATION_STORAGE_KEY, String(next));
    return current;
  } catch {
    return 0;
  }
}

export function cargoPartnerToCustomFeedAd(partner: CargoPartner): CustomFeedAd {
  const firstFb = partner.contacts?.facebook?.[0]?.url;
  const href = firstFb || partner.websiteUrl || `/${encodeURIComponent(partner.id)}`;
  const countries = (partner.serviceRegions || [])
    .map((r) => r.country)
    .filter(Boolean);
  const freightBadges = (partner.freightModes || [])
    .map((m) => m.title)
    .filter(Boolean)
    .slice(0, 3);

  return {
    id: `custom-ad-${partner.id}`,
    category: 'cargo_partner',
    partnerId: partner.id,
    logoUrl: resolveCargoPartnerLogoUrl(partner.id, partner.logoUrl || partner.fallbackLogoUrl),
    fallbackLogoUrl: resolveCargoPartnerFallbackLogoUrl(partner.id, partner.fallbackLogoUrl, partner.logoUrl),
    title: partner.name,
    text:
      partner.feedText ||
      partner.tagline ||
      (partner.categoryLabel === 'Cargo Partner' ? 'Cargo Service' : partner.categoryLabel) ||
      'Cargo Service',
    href,
    serviceCountries: countries,
    freightBadges: freightBadges.length > 0 ? freightBadges : ['Cargo Service'],
  };
}

export function cargoPartnerFreightModeToFeedAd(
  partner: CargoPartner,
  freightMode: PartnerFreightMode,
  modeIndex: number
): CustomFeedAd {
  const firstFb = partner.contacts?.facebook?.[0]?.url;
  const href = firstFb || partner.websiteUrl || `/${encodeURIComponent(partner.id)}`;
  const countries = (partner.serviceRegions || [])
    .map((r) => r.country)
    .filter(Boolean);

  return {
    id: `freight-mode-${partner.id}-${modeIndex}`,
    category: 'cargo_freight_mode',
    partnerId: partner.id,
    partnerName: partner.name,
    logoUrl: resolveCargoPartnerLogoUrl(partner.id, partner.logoUrl || partner.fallbackLogoUrl),
    fallbackLogoUrl: resolveCargoPartnerFallbackLogoUrl(partner.id, partner.fallbackLogoUrl, partner.logoUrl),
    title: freightMode.title || partner.name,
    text: [freightMode.transitTime, freightMode.cutOffSchedule].filter(Boolean).join(' · ') || partner.tagline || 'Freight & Schedule',
    href,
    serviceCountries: countries,
    freightMode,
  };
}

export function buildShuffledFreightModeFeedAds(
  partners: readonly CargoPartner[],
  options?: { rng?: () => number }
): CustomFeedAd[] {
  const activePartners = (partners || []).filter(
    (p) => p && !p.isDeleted && p.isActive !== false
  );
  const modeAds: CustomFeedAd[] = [];

  for (const partner of activePartners) {
    const modes = Array.isArray(partner.freightModes) ? partner.freightModes : [];
    modes.forEach((mode, idx) => {
      if (!mode) return;
      const hasContent = Boolean(
        mode.title?.trim() || mode.transitTime?.trim() || mode.cutOffSchedule?.trim()
      );
      if (!hasContent) return;
      modeAds.push(cargoPartnerFreightModeToFeedAd(partner, mode, idx));
    });
  }

  const rng = options?.rng ?? Math.random;
  for (let i = modeAds.length - 1; i > 0; i--) {
    const raw = rng();
    const bounded = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const j = Math.floor(bounded * (i + 1));
    [modeAds[i], modeAds[j]] = [modeAds[j], modeAds[i]];
  }

  return modeAds;
}

export function buildCustomFeedAdsWithPartners(
  partners: readonly CargoPartner[]
): CustomFeedAd[] {
  const baseAds = CUSTOM_FEED_ADS.filter((ad) => ad.category !== 'cargo_partner');
  const activePartners = (partners || []).filter((p) => p && !p.isDeleted && p.isActive !== false);
  const partnerAds = activePartners.map(cargoPartnerToCustomFeedAd);
  return [...baseAds, ...partnerAds];
}

/**
 * Builds search-result feed cards strictly from Freight Modes & Schedules
 * matching the user's search query and location filters (never direct Cargo Partner overview cards),
 * interleaved round-robin across matched partners so every partner gets fair visibility.
 */
export function buildMatchedPartnerFeedAds(
  partners: readonly CargoPartner[],
  filtersOrQuery?: string | Pick<TripFilters, 'query' | 'departureCity' | 'arrivalCity'>
): CustomFeedAd[] {
  const safePartners = (partners || []).filter(
    (p) => p && !p.isDeleted && p.isActive !== false
  );
  if (safePartners.length === 0) return [];

  const filters: Pick<TripFilters, 'query' | 'departureCity' | 'arrivalCity'> =
    typeof filtersOrQuery === 'string'
      ? { query: filtersOrQuery, departureCity: '', arrivalCity: '' }
      : {
          query: filtersOrQuery?.query || '',
          departureCity: filtersOrQuery?.departureCity || '',
          arrivalCity: filtersOrQuery?.arrivalCity || '',
        };

  const perPartnerBuckets = safePartners
    .map((partner) =>
      getRelevantFreightModesForSearch(partner, filters).map((match) =>
        cargoPartnerFreightModeToFeedAd(partner, match.freightMode, match.index)
      )
    )
    .filter((bucket) => bucket.length > 0);

  if (perPartnerBuckets.length === 0) return [];

  const interleaved: CustomFeedAd[] = [];
  let round = 0;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (const bucket of perPartnerBuckets) {
      if (round < bucket.length) {
        interleaved.push(bucket[round]);
        remaining = true;
      }
    }
    round += 1;
  }

  return interleaved;
}

export function getCustomFeedAd(
  adSlotIndex: number,
  rotationOffset: number = 0,
  ads: readonly CustomFeedAd[] = CUSTOM_FEED_ADS
): CustomFeedAd | null {
  if (!Array.isArray(ads) || adSlotIndex < 0 || adSlotIndex >= ads.length) {
    return null;
  }
  const rotatedAds = getRotatedCustomFeedAds(ads, rotationOffset);
  return rotatedAds[adSlotIndex] || null;
}

export type FeedItem<T> =
  | { type: 'trip'; trip: T; index: number }
  | {
      type: 'ad';
      id: string;
      afterIndex: number;
      adSlotIndex: number;
      customAd: CustomFeedAd | null;
    };

export interface BuildFeedWithAdsOptions {
  appendRemainingAds?: boolean;
  includeFallbackAds?: boolean;
}

/**
 * Interleaves an ad slot after every `interval` trip items
 * (by default after indices 4, 9, 14, 19, etc.).
 * Slots map to rotated custom ads (including Cargo Services);
 * later slots optionally fall back to the Adsterra feed ad when `includeFallbackAds` is true.
 * When `appendRemainingAds` is true (default, e.g. when scrolling has ended),
 * any remaining unshown custom ads are appended at the end of the feed.
 */
export function buildFeedWithAds<T>(
  trips: readonly T[],
  interval: number = 5,
  rotationOffset: number = 0,
  ads: readonly CustomFeedAd[] = CUSTOM_FEED_ADS,
  options: BuildFeedWithAdsOptions = {}
): FeedItem<T>[] {
  const { appendRemainingAds = true, includeFallbackAds = false } = options;
  const safeInterval = interval > 0 ? Math.floor(interval) : 5;
  const rotatedAds = getRotatedCustomFeedAds(ads, rotationOffset);
  const items: FeedItem<T>[] = [];
  let adSlotIndex = 0;

  if (!Array.isArray(trips) || trips.length === 0) {
    if (!appendRemainingAds) {
      return [];
    }
    return rotatedAds.map((ad, idx) => ({
      type: 'ad' as const,
      id: `remaining-ad-${idx}-${ad.id}`,
      afterIndex: -1,
      adSlotIndex: idx,
      customAd: ad,
    }));
  }

  for (let i = 0; i < trips.length; i++) {
    items.push({ type: 'trip', trip: trips[i], index: i });
    if ((i + 1) % safeInterval === 0) {
      const customAd = rotatedAds[adSlotIndex] || null;
      if (customAd || includeFallbackAds) {
        items.push({
          type: 'ad',
          id: customAd ? `partner-slot-${adSlotIndex}-${customAd.id}` : `adsterra-feed-after-${i}`,
          afterIndex: i,
          adSlotIndex,
          customAd,
        });
      }
      adSlotIndex += 1;
    }
  }

  if (appendRemainingAds) {
    while (adSlotIndex < rotatedAds.length) {
      const customAd = rotatedAds[adSlotIndex];
      items.push({
        type: 'ad',
        id: `remaining-ad-${adSlotIndex}-${customAd.id}`,
        afterIndex: trips.length - 1,
        adSlotIndex,
        customAd,
      });
      adSlotIndex += 1;
    }
  }

  return items;
}

/**
 * Builds filtered search results interleaving country/route-matched Cargo Partner cards
 * near the top of results (after index 1, then every 5 trips) so partners serving the
 * searched country always appear even when fewer than 5 trips match.
 */
export function buildFilteredFeedWithPartners<T>(
  trips: readonly T[],
  matchedPartnerAds: readonly CustomFeedAd[]
): FeedItem<T>[] {
  const safeTrips = Array.isArray(trips) ? trips : [];
  const safePartners = Array.isArray(matchedPartnerAds) ? matchedPartnerAds : [];

  if (safeTrips.length === 0) {
    return safePartners.map((ad, idx) => ({
      type: 'ad' as const,
      id: `filtered-partner-${idx}-${ad.id}`,
      afterIndex: -1,
      adSlotIndex: idx,
      customAd: ad,
    }));
  }

  if (safePartners.length === 0) {
    return safeTrips.map((trip, index) => ({ type: 'trip' as const, trip, index }));
  }

  const items: FeedItem<T>[] = [];
  let partnerIdx = 0;

  for (let i = 0; i < safeTrips.length; i++) {
    items.push({ type: 'trip', trip: safeTrips[i], index: i });
    const shouldInsertPartnerHere =
      partnerIdx < safePartners.length &&
      (i === 1 || (i > 1 && (i - 1) % 5 === 0));

    if (shouldInsertPartnerHere) {
      const ad = safePartners[partnerIdx];
      items.push({
        type: 'ad',
        id: `filtered-partner-${partnerIdx}-${ad.id}`,
        afterIndex: i,
        adSlotIndex: partnerIdx,
        customAd: ad,
      });
      partnerIdx += 1;
    }
  }

  while (partnerIdx < safePartners.length) {
    const ad = safePartners[partnerIdx];
    items.push({
      type: 'ad',
      id: `filtered-partner-${partnerIdx}-${ad.id}`,
      afterIndex: safeTrips.length - 1,
      adSlotIndex: partnerIdx,
      customAd: ad,
    });
    partnerIdx += 1;
  }

  return items;
}

/**
 * Generates an isolated HTML document for a 320x50 Adsterra iframe banner slot
 * so `atOptions` and `document.write` execute cleanly per slot without
 * colliding across multiple cards in the feed.
 */
export function buildAdsterraBannerSrcDoc(): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script type="text/javascript">
      atOptions = {
        'key' : '${ADSTERRA_BANNER_KEY}',
        'format' : 'iframe',
        'height' : ${ADSTERRA_BANNER_HEIGHT},
        'width' : ${ADSTERRA_BANNER_WIDTH},
        'params' : {}
      };
    </script>
    <script type="text/javascript" src="${ADSTERRA_BANNER_SCRIPT_SRC}"></script>
  </body>
</html>`;
}

export function normalizeImageInputUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.includes('google.') && parsed.pathname === '/imgres') {
        const extracted = parsed.searchParams.get('imgurl');
        if (extracted && /^https?:\/\//i.test(extracted)) {
          return extracted;
        }
      }
    } catch {}
  }
  return trimmed;
}

export function getProxiedImageUrl(url?: string): string {
  const normalized = normalizeImageInputUrl(url);
  if (!normalized) return '';
  if (normalized.startsWith('/') || normalized.startsWith('data:')) {
    return normalized;
  }
  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    if (normalized.includes('/api/proxy-image')) {
      return normalized;
    }
    return `/api/proxy-image?url=${encodeURIComponent(normalized)}`;
  }
  return normalized;
}

/**
 * Returns an ordered, deduplicated list of image URLs to try:
 * 1) Direct URL (fast path for local /ads/*, data:image/*, Supabase Storage, CORS-friendly CDNs)
 * 2) Server proxy URL (bypass hotlink/CORS restrictions on external http(s) URLs)
 * 3) Fallback URL (direct, then proxied if external)
 */
export function getLogoCandidateUrls(logoUrl?: string, fallbackLogoUrl?: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (val?: string) => {
    if (val && !candidates.includes(val)) {
      candidates.push(val);
    }
  };

  const primary = normalizeImageInputUrl(logoUrl);
  if (primary) {
    pushUnique(primary);
    if (/^https?:\/\//i.test(primary) && !primary.includes('/api/proxy-image')) {
      pushUnique(`/api/proxy-image?url=${encodeURIComponent(primary)}`);
    }
  }

  const fallback = normalizeImageInputUrl(fallbackLogoUrl);
  if (fallback && fallback !== primary) {
    pushUnique(fallback);
    if (/^https?:\/\//i.test(fallback) && !fallback.includes('/api/proxy-image')) {
      pushUnique(`/api/proxy-image?url=${encodeURIComponent(fallback)}`);
    }
  }

  return candidates;
}

