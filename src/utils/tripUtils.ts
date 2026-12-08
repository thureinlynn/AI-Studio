import Fuse from 'fuse.js';
import { TripPost, TripFilters } from '../types/trip';
import { parseSmartSearchQuery } from './searchEngine';

const ALLOWED_FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.com',
  'www.fb.com',
  'fb.me',
]);

/**
 * Validates that an external link strictly uses http: or https: protocol.
 */
export function sanitizeExternalHttpUrl(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Strips formatting symbols from phone numbers while preserving digits.
 * If leading plus is present or required, formats for WhatsApp (digits only, e.g. 15551234567 or 66812345678).
 */
export function sanitizePhoneNumber(phone: string): string {
  if (!phone || typeof phone !== 'string') return '';
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length < 5 || digits.length > 15) return '';
  return digits;
}

/**
 * Builds direct WhatsApp click-to-chat URL with optional pre-filled message.
 */
export function formatWhatsAppUrl(phone: string, message?: string): string {
  const digits = sanitizePhoneNumber(phone);
  if (!digits) return '';
  const baseUrl = `https://wa.me/${digits}`;
  if (message && message.trim()) {
    return `${baseUrl}?text=${encodeURIComponent(message.trim())}`;
  }
  return baseUrl;
}

/**
 * Sanitizes Telegram username and builds direct Telegram link.
 */
export function formatTelegramUrl(username: string): string {
  if (!username || typeof username !== 'string') return '';
  const clean = username.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '');
  if (!clean) return '';
  return `https://t.me/${clean}`;
}

/**
 * Formats Facebook profile URL safely.
 * Allows only genuine Facebook domains when a full URL is supplied, or safe handle characters.
 */
export function formatFacebookUrl(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  const clean = input.trim();
  if (!clean) return '';

  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return '';
      }
      if (!ALLOWED_FACEBOOK_HOSTS.has(parsed.hostname.toLowerCase())) {
        return '';
      }
      return parsed.toString();
    } catch {
      return '';
    }
  }

  const handle = clean
    .replace(/^@+/, '')
    .replace(/^(www\.)?(facebook|fb)\.com\//i, '')
    .replace(/[^a-zA-Z0-9._?=&/-]/g, '')
    .replace(/^\/+/, '');
  if (!handle) return '';
  return `https://facebook.com/${handle}`;
}

/**
 * Extracts clean readable display label for a Facebook link or handle.
 */
export function getFacebookDisplay(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  const clean = input.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    try {
      const url = new URL(clean);
      const path = url.pathname.replace(/^\//, '').replace(/\/$/, '');
      if (path && !path.includes('profile.php')) return path;
      return url.hostname + url.pathname;
    } catch {
      return clean;
    }
  }
  return clean.replace(/^@+/, '');
}

/**
 * Formats Viber link.
 * Supports native app protocol viber://chat?number=%2B<digits>
 */
export function formatViberUrl(phone: string): string {
  const digits = sanitizePhoneNumber(phone);
  if (!digits) return '';
  // Viber protocol requires URL encoded + followed by digits
  return `viber://chat?number=%2B${digits}`;
}

/**
 * Formats a direct phone dialer link (`tel:+<digits>`).
 */
export function formatTelUrl(phone: string): string {
  const digits = sanitizePhoneNumber(phone);
  if (!digits) return '';
  return `tel:+${digits}`;
}

/**
 * Builds a safe Google Maps search URL for a physical branch address.
 */
export function formatGoogleMapsSearchUrl(query: string): string {
  if (!query || typeof query !== 'string') return '';
  const trimmed = query.trim();
  if (!trimmed) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
}

/**
 * Formats dates for human display (e.g. "Nov 15, 2026").
 */
export function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return dateStr;
  }
}

/**
 * Calculates drop-off urgency relative to today.
 */
export function getDropOffStatus(lastDropOffDateStr?: string, referenceDateStr?: string): {
  daysRemaining: number;
  label: string;
  isUrgent: boolean;
  isExpired: boolean;
} {
  if (!lastDropOffDateStr || typeof lastDropOffDateStr !== 'string') {
    return {
      daysRemaining: 0,
      label: 'Drop-off date TBD',
      isUrgent: false,
      isExpired: false,
    };
  }

  const refDate = referenceDateStr ? new Date(referenceDateStr) : new Date();
  refDate.setHours(0, 0, 0, 0);

  const parts = lastDropOffDateStr.split('-').map(Number);
  const targetDate =
    parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(lastDropOffDateStr);

  if (isNaN(targetDate.getTime())) {
    return {
      daysRemaining: 0,
      label: 'Drop-off date TBD',
      isUrgent: false,
      isExpired: false,
    };
  }

  targetDate.setHours(0, 0, 0, 0);

  const diffTime = targetDate.getTime() - refDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      daysRemaining: diffDays,
      label: 'Drop-off closed',
      isUrgent: false,
      isExpired: true,
    };
  }

  if (diffDays === 0) {
    return {
      daysRemaining: 0,
      label: 'Drop-off today!',
      isUrgent: true,
      isExpired: false,
    };
  }

  if (diffDays === 1) {
    return {
      daysRemaining: 1,
      label: '1 day left to drop off',
      isUrgent: true,
      isExpired: false,
    };
  }

  return {
    daysRemaining: diffDays,
    label: `${diffDays} days left to drop off`,
    isUrgent: diffDays <= 3,
    isExpired: false,
  };
}

/**
 * Checks if a trip has expired based on its delivery date (checkOutDate or arrivalDate).
 * If delivery date is strictly earlier than today, returns true.
 */
export function isTripExpired(
  trip: { checkOutDate?: string; arrivalDate?: string; departureDate?: string },
  referenceDate?: Date
): boolean {
  const deliveryDateStr = trip.checkOutDate || trip.arrivalDate || trip.departureDate;
  if (!deliveryDateStr) return false;

  const today = referenceDate ? new Date(referenceDate) : new Date();
  today.setHours(0, 0, 0, 0);

  const parts = deliveryDateStr.split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    const deliveryDate = new Date(parts[0], parts[1] - 1, parts[2]);
    deliveryDate.setHours(0, 0, 0, 0);
    return deliveryDate.getTime() < today.getTime();
  }

  const d = new Date(deliveryDateStr);
  if (isNaN(d.getTime())) return false;
  d.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}

/**
 * Checks if a trip's last drop-off date has passed (strictly earlier than today).
 * Used for traveler profile trip history to auto-expire trips once drop-off passes.
 */
export function isDropOffDatePassed(dropOffDateStr: string, referenceDate?: Date): boolean {
  if (!dropOffDateStr) return false;
  const today = referenceDate ? new Date(referenceDate) : new Date();
  today.setHours(0, 0, 0, 0);

  const parts = dropOffDateStr.split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  }
  const d = new Date(dropOffDateStr);
  if (isNaN(d.getTime())) return false;
  d.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}

export interface FilterOptions {
  hideExpired?: boolean;
  hideFullyBooked?: boolean;
  referenceDate?: Date;
}

const TRIP_FUSE_OPTIONS = {
  includeScore: true,
  ignoreLocation: true,
  threshold: 0.35,
  minMatchCharLength: 2,
  shouldSort: true,
  keys: [
    { name: 'departureCity', weight: 2.5 },
    { name: 'arrivalCity', weight: 2.5 },
    { name: 'departureCountry', weight: 1.8 },
    { name: 'arrivalCountry', weight: 1.8 },
    { name: 'traveler.name', weight: 1.5 },
    { name: 'acceptedItems', weight: 1.2 },
    { name: 'announcement', weight: 1.0 },
    { name: 'dropOffLocationNote', weight: 0.8 },
    { name: 'pickUpLocationNote', weight: 0.8 },
    { name: 'flightNumber', weight: 0.8 },
  ],
};

function matchesSingleCharToken(trip: TripPost, token: string): boolean {
  const haystack = [
    trip.departureCity,
    trip.arrivalCity,
    trip.departureCountry,
    trip.arrivalCountry,
    trip.traveler?.name || '',
    trip.announcement || '',
    trip.dropOffLocationNote || '',
    trip.pickUpLocationNote || '',
    trip.flightNumber || '',
    ...(Array.isArray(trip.acceptedItems) ? trip.acceptedItems : []),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(token);
}

function matchesLocationValue(city: string, country: string, target: string): boolean {
  const normTarget = target.trim().toLowerCase();
  if (!normTarget) return true;
  const cLower = (city || '').trim().toLowerCase();
  const coLower = (country || '').trim().toLowerCase();
  if (cLower.includes(normTarget) || coLower.includes(normTarget)) {
    return true;
  }
  const fuse = new Fuse([{ city, country }], {
    includeScore: true,
    threshold: 0.35,
    keys: ['city', 'country'],
  });
  return fuse.search(normTarget).length > 0;
}

/**
 * Performs intelligent typo-tolerant fuzzy search across trip fields using Fuse.js
 * combined with natural-language intent extraction (directional routes, minimum kg,
 * fee types, IATA/city shorthands, and parcel category synonyms).
 */
export function fuzzyMatchAndRankTrips(
  trips: readonly TripPost[],
  rawQuery: string
): Array<{ trip: TripPost; score: number }> {
  const trimmed = (rawQuery || '').trim();
  if (!trimmed || !Array.isArray(trips) || trips.length === 0) {
    return trips.map((trip) => ({ trip, score: 0 }));
  }

  const parsed = parseSmartSearchQuery(trimmed);

  // Step 1: Narrow candidates by any structured intent parsed from natural language
  const candidates = trips.filter((trip) => {
    if (parsed.isDirectionalRoute && parsed.routeFrom && parsed.routeTo) {
      if (!matchesLocationValue(trip.departureCity, trip.departureCountry, parsed.routeFrom)) {
        return false;
      }
      if (!matchesLocationValue(trip.arrivalCity, trip.arrivalCountry, parsed.routeTo)) {
        return false;
      }
    }
    if (parsed.minWeightKg !== undefined && trip.weightAvailableKg < parsed.minWeightKg) {
      return false;
    }
    if (parsed.serviceFeeType !== undefined && trip.serviceFeeType !== parsed.serviceFeeType) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    return [];
  }

  // If query was purely structured (e.g. "BKK to RGN 10kg free"), return candidates ordered by spare weight & recency
  if (parsed.keywords.length === 0) {
    return [...candidates]
      .sort((a, b) => {
        if (b.weightAvailableKg !== a.weightAvailableKg) {
          return b.weightAvailableKg - a.weightAvailableKg;
        }
        return (a.departureDate || a.lastDropOffDate || '').localeCompare(
          b.departureDate || b.lastDropOffDate || ''
        );
      })
      .map((trip, idx) => ({ trip, score: Math.min(0.4, idx * 0.01) }));
  }

  const tokens = parsed.keywords;
  const fuse = new Fuse(candidates as TripPost[], TRIP_FUSE_OPTIONS);

  if (tokens.length === 1) {
    const token = tokens[0];
    if (token.length === 1) {
      const lower = token.toLowerCase();
      return candidates
        .filter((trip) => matchesSingleCharToken(trip, lower))
        .map((trip) => ({ trip, score: 0.1 }));
    }
    return fuse.search(token).map((result) => ({
      trip: result.item,
      score: typeof result.score === 'number' ? result.score : 0.5,
    }));
  }

  // Multi-word query: require every token to match and aggregate scores
  const scoreByIndex = new Map<number, number>();
  const matchCountByIndex = new Map<number, number>();

  for (const token of tokens) {
    if (token.length === 1) {
      const lower = token.toLowerCase();
      candidates.forEach((trip, index) => {
        if (matchesSingleCharToken(trip, lower)) {
          scoreByIndex.set(index, (scoreByIndex.get(index) || 0) + 0.1);
          matchCountByIndex.set(index, (matchCountByIndex.get(index) || 0) + 1);
        }
      });
    } else {
      const tokenResults = fuse.search(token);
      for (const res of tokenResults) {
        const idx = res.refIndex;
        const s = typeof res.score === 'number' ? res.score : 0.5;
        scoreByIndex.set(idx, (scoreByIndex.get(idx) || 0) + s);
        matchCountByIndex.set(idx, (matchCountByIndex.get(idx) || 0) + 1);
      }
    }
  }

  const ranked: Array<{ trip: TripPost; score: number }> = [];
  for (const [idx, count] of matchCountByIndex.entries()) {
    if (count === tokens.length) {
      ranked.push({
        trip: candidates[idx],
        score: (scoreByIndex.get(idx) || 0) / tokens.length,
      });
    }
  }

  ranked.sort((a, b) => a.score - b.score);
  return ranked;
}

function normalizeIsoDateOnly(value?: string): string {
  if (!value || typeof value !== 'string') return '';
  const trimmed = value.trim();
  const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];
  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function matchesExactTripDate(
  trip: Pick<TripPost, 'lastDropOffDate' | 'departureDate' | 'checkOutDate' | 'arrivalDate'>,
  exactDate?: string
): boolean {
  const target = normalizeIsoDateOnly(exactDate);
  if (!target) return true;
  const tripDates = [
    trip.lastDropOffDate,
    trip.departureDate,
    trip.checkOutDate,
    trip.arrivalDate,
  ]
    .map(normalizeIsoDateOnly)
    .filter(Boolean);
  return tripDates.includes(target);
}

/**
 * Filters and sorts trip posts according to search parameters.
 * Uses Fuse.js fuzzy search for text queries and excludes expired / fully booked trips by default.
 */
export function filterAndSortTrips(
  trips: TripPost[],
  filters: TripFilters,
  options: FilterOptions = { hideExpired: true, hideFullyBooked: true }
): TripPost[] {
  const query = (filters.query || '').trim();
  const dep = (filters.departureCity || '').trim().toLowerCase();
  const arr = (filters.arrivalCity || '').trim().toLowerCase();
  const { hideExpired = true, hideFullyBooked = true, referenceDate } = options;

  const baseFiltered = trips.filter((trip) => {
    // 1. Fully Booked Status: hide from public home list
    if (hideFullyBooked && trip.status === 'fully_booked') {
      return false;
    }

    // 2. Auto-expire: hide from public home list once Drop-off date is over
    if (hideExpired && (isDropOffDatePassed(trip.lastDropOffDate, referenceDate) || isTripExpired(trip, referenceDate))) {
      return false;
    }

    // Departure city match
    if (dep && dep !== 'all') {
      const matchDep = trip.departureCity.toLowerCase().includes(dep) || trip.departureCountry.toLowerCase().includes(dep);
      if (!matchDep) return false;
    }

    // Arrival city match
    if (arr && arr !== 'all') {
      const matchArr = trip.arrivalCity.toLowerCase().includes(arr) || trip.arrivalCountry.toLowerCase().includes(arr);
      if (!matchArr) return false;
    }

    // Weight range
    if (filters.minWeight !== undefined && trip.weightAvailableKg < filters.minWeight) {
      return false;
    }
    if (filters.maxWeight !== undefined && trip.weightAvailableKg > filters.maxWeight) {
      return false;
    }

    // Exact date filter
    if (filters.exactDate && !matchesExactTripDate(trip, filters.exactDate)) {
      return false;
    }

    // Date from / Date to (Drop-off window)
    if (filters.dateFrom) {
      const tripDate = trip.departureDate || trip.lastDropOffDate || '';
      if (tripDate < filters.dateFrom) {
        return false;
      }
    }
    if (filters.dateTo) {
      const dropOffOrDep = trip.lastDropOffDate || trip.departureDate || '';
      if (dropOffOrDep && dropOffOrDep > filters.dateTo) {
        return false;
      }
    }

    // Service fee filter
    if (filters.serviceFeeType && filters.serviceFeeType !== 'all') {
      if (trip.serviceFeeType !== filters.serviceFeeType) {
        return false;
      }
    }

    return true;
  });

  let filtered = baseFiltered;
  const relevanceRankMap = new Map<string, number>();

  if (query) {
    const ranked = fuzzyMatchAndRankTrips(baseFiltered, query);
    filtered = ranked.map((entry, idx) => {
      relevanceRankMap.set(entry.trip.id, idx);
      return entry.trip;
    });
  }

  // Sort
  if (filters.sortBy === 'relevance' && query) {
    return [...filtered].sort(
      (a, b) => (relevanceRankMap.get(a.id) ?? 0) - (relevanceRankMap.get(b.id) ?? 0)
    );
  }

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'newest') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    // 'date_asc' (default) or fallback when query is empty
    const dateA = a.departureDate || a.lastDropOffDate || '';
    const dateB = b.departureDate || b.lastDropOffDate || '';
    return dateA.localeCompare(dateB);
  });
}

/**
 * Formats account creation date for "Member since" display (e.g. "Nov 9, 2026").
 * Formats clean human dates from ISO dates, creation timestamps, or date strings.
 */
export function formatMemberSince(dateInput?: string): string {
  if (!dateInput) {
    return '2026';
  }

  const trimmed = dateInput.trim();
  if (!trimmed || trimmed.toLowerCase() === 'today') {
    return '2026';
  }

  // Preserve 4-digit year like "2026" or "2025"
  if (/^\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  // Already formatted like "Nov 9, 2026", "Nov 2026", or "Jan 2025"
  if (/^[A-Za-z]{3,9}\s+(\d{1,2},\s+)?\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
  } catch {
    // fallback
  }

  return trimmed;
}

export interface CompletedTripsIndex {
  byUserId: Map<string, Set<string>>;
  byName: Map<string, Set<string>>;
}

/**
 * Pre-indexes completed trips in a single O(N) pass so card renders can look up counts in O(1).
 */
export function buildCompletedTripsCountMap(
  trips: TripPost[],
  referenceDate?: Date
): CompletedTripsIndex {
  const byUserId = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();

  if (!Array.isArray(trips)) {
    return { byUserId, byName };
  }

  for (let i = 0; i < trips.length; i++) {
    const trip = trips[i];
    if (!isDropOffDatePassed(trip.lastDropOffDate, referenceDate) && trip.status !== 'completed') {
      continue;
    }

    const tripKey = trip.id || `idx-${i}`;
    if (trip.userId) {
      let set = byUserId.get(trip.userId);
      if (!set) {
        set = new Set<string>();
        byUserId.set(trip.userId, set);
      }
      set.add(tripKey);
    }

    const normalizedName = trip.traveler?.name?.trim().toLowerCase();
    if (normalizedName) {
      let set = byName.get(normalizedName);
      if (!set) {
        set = new Set<string>();
        byName.set(normalizedName, set);
      }
      set.add(tripKey);
    }
  }

  return { byUserId, byName };
}

/**
 * Resolves completed trips count for a traveler using a precomputed index.
 */
export function getCompletedTripsCount(
  index: CompletedTripsIndex,
  traveler: { name?: string; userId?: string }
): number {
  if (!traveler) return 0;
  const uid = traveler.userId;
  const name = traveler.name?.trim().toLowerCase();

  const userSet = uid ? index.byUserId.get(uid) : undefined;
  const nameSet = name ? index.byName.get(name) : undefined;

  if (!userSet && !nameSet) return 0;
  if (!userSet) return nameSet!.size;
  if (!nameSet) return userSet.size;
  if (userSet.size === nameSet.size && [...userSet].every((id) => nameSet.has(id))) {
    return userSet.size;
  }

  const union = new Set<string>(userSet);
  for (const id of nameSet) union.add(id);
  return union.size;
}

/**
 * Lightweight trip-array comparison to prevent redundant state updates and localStorage writes.
 */
export function areTripListsEquivalent(a: TripPost[], b: TripPost[]): boolean {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.status !== y.status ||
      x.createdAt !== y.createdAt ||
      x.updatedAt !== y.updatedAt ||
      x.weightAvailableKg !== y.weightAvailableKg ||
      x.lastDropOffDate !== y.lastDropOffDate ||
      x.checkOutDate !== y.checkOutDate ||
      x.departureCity !== y.departureCity ||
      x.arrivalCity !== y.arrivalCity ||
      x.traveler?.name !== y.traveler?.name ||
      x.announcement !== y.announcement
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Calculates completed trips count for a given traveler.
 * A trip is counted as completed when its drop-off date has passed (it disappears from active board)
 * or its status is marked completed.
 */
export function countCompletedTripsForTraveler(
  trips: TripPost[],
  traveler: { name?: string; userId?: string }
): number {
  if (!traveler || !Array.isArray(trips)) return 0;
  const name = traveler.name?.trim().toLowerCase();
  const uid = traveler.userId;

  return trips.filter((trip) => {
    const matchUser = Boolean(uid && trip.userId && trip.userId === uid);
    const matchName = Boolean(name && trip.traveler?.name && trip.traveler.name.trim().toLowerCase() === name);
    if (!matchUser && !matchName) return false;
    return isDropOffDatePassed(trip.lastDropOffDate) || trip.status === 'completed';
  }).length;
}

function normalizeTripDuplicateToken(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Builds a canonical duplicate key for an owner's active trip on a specific route,
 * dates, and announcement text.
 * Ensures the same user cannot accidentally post duplicate active listings for the exact same trip,
 * while still allowing distinct trips on the same route/dates when announcement details differ.
 */
export function buildTripDuplicateSignature(
  trip: Partial<
    Pick<
      TripPost,
      'userId' | 'departureCity' | 'arrivalCity' | 'lastDropOffDate' | 'checkOutDate' | 'announcement'
    >
  >
): string {
  const userId = (trip.userId || '').trim();
  const dep = normalizeTripDuplicateToken(trip.departureCity);
  const arr = normalizeTripDuplicateToken(trip.arrivalCity);
  const dropOff = (trip.lastDropOffDate || '').trim();
  const checkOut = (trip.checkOutDate || '').trim();
  const announcement = normalizeTripDuplicateToken(trip.announcement);
  if (!userId || !dep || !arr || !dropOff || !checkOut || !announcement) {
    return '';
  }
  return JSON.stringify([userId, dep, arr, dropOff, checkOut, announcement]);
}

function isActiveNonExpiredTrip(trip?: TripPost | null, referenceDate?: Date): boolean {
  if (!trip || trip.status !== 'active') return false;
  return !isDropOffDatePassed(trip.lastDropOffDate, referenceDate) && !isTripExpired(trip, referenceDate);
}

/**
 * Returns an existing active, non-expired trip by the same traveler with the same
 * departure city, arrival city, drop-off date, delivery date, and announcement text.
 */
export function findDuplicateActiveTrip(
  trips: readonly TripPost[],
  candidate: Partial<
    Pick<
      TripPost,
      'userId' | 'departureCity' | 'arrivalCity' | 'lastDropOffDate' | 'checkOutDate' | 'announcement'
    >
  >,
  options: { excludeTripId?: string; referenceDate?: Date } = {}
): TripPost | null {
  if (!Array.isArray(trips) || trips.length === 0) return null;
  const sig = buildTripDuplicateSignature(candidate);
  if (!sig) return null;

  for (const trip of trips) {
    if (!trip || (options.excludeTripId && trip.id === options.excludeTripId)) {
      continue;
    }
    if (!isActiveNonExpiredTrip(trip, options.referenceDate)) {
      continue;
    }
    if (buildTripDuplicateSignature(trip) === sig) {
      return trip;
    }
  }
  return null;
}

function getTripTimestamp(trip: TripPost): number {
  const raw = trip.updatedAt || trip.createdAt || '';
  const ts = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Collapses accidental duplicate active listings (same traveler, route, dates, and announcement)
 * keeping the most recently updated entry, while preserving all completed/booked/distinct trips.
 */
export function deduplicateActiveTrips(
  trips: readonly TripPost[],
  referenceDate?: Date
): TripPost[] {
  if (!Array.isArray(trips) || trips.length === 0) return [];

  const winnerBySig = new Map<string, TripPost>();
  for (const trip of trips) {
    if (!trip || !isActiveNonExpiredTrip(trip, referenceDate)) continue;
    const sig = buildTripDuplicateSignature(trip);
    if (!sig) continue;
    const existing = winnerBySig.get(sig);
    if (!existing || getTripTimestamp(trip) > getTripTimestamp(existing)) {
      winnerBySig.set(sig, trip);
    }
  }

  const seenSigs = new Set<string>();
  const result: TripPost[] = [];
  for (const trip of trips) {
    if (!trip) continue;
    if (!isActiveNonExpiredTrip(trip, referenceDate)) {
      result.push(trip);
      continue;
    }
    const sig = buildTripDuplicateSignature(trip);
    if (!sig) {
      result.push(trip);
      continue;
    }
    if (seenSigs.has(sig)) {
      continue;
    }
    const winner = winnerBySig.get(sig);
    if (winner && winner.id === trip.id) {
      seenSigs.add(sig);
      result.push(trip);
    }
  }
  return result;
}

export function mergeTripLists(params: {
  existingTrips?: readonly TripPost[];
  firestoreTrips?: readonly TripPost[];
  serverTrips?: readonly TripPost[];
  ownerOnlyFirestore?: boolean;
}): TripPost[] {
  const existing = Array.isArray(params.existingTrips) ? params.existingTrips : [];
  const firestore = Array.isArray(params.firestoreTrips) ? params.firestoreTrips : [];
  const server = Array.isArray(params.serverTrips) ? params.serverTrips : [];

  const byId = new Map<string, TripPost>();
  const pickPreferred = (current: TripPost | undefined, incoming: TripPost): TripPost => {
    if (!current) return incoming;
    return getTripTimestamp(incoming) >= getTripTimestamp(current) ? incoming : current;
  };

  if (params.ownerOnlyFirestore) {
    for (const trip of existing) {
      if (trip?.id) byId.set(trip.id, trip);
    }
    for (const trip of server) {
      if (trip?.id) byId.set(trip.id, pickPreferred(byId.get(trip.id), trip));
    }
    for (const trip of firestore) {
      if (trip?.id) byId.set(trip.id, pickPreferred(byId.get(trip.id), trip));
    }
  } else {
    for (const trip of server) {
      if (trip?.id) byId.set(trip.id, trip);
    }
    for (const trip of firestore) {
      if (trip?.id) byId.set(trip.id, pickPreferred(byId.get(trip.id), trip));
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt || '').getTime() - new Date(a.createdAt || '').getTime()
  );
}



