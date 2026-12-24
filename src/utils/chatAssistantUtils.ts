import type { TripPost } from '../types/trip';
import type { User } from '../types/user';

export interface PendingTripDraft {
  origin: string;
  destination: string;
  departureCity: string;
  departureCountry: string;
  arrivalCity: string;
  arrivalCountry: string;
  travelDate: string; // YYYY-MM-DD
  availableWeight: number; // kg (0.5 - 200)
  notes: string;
  phone?: string;
  whatsapp?: string;
  viber?: string;
}

export interface TripSearchQuery {
  origin?: string;
  destination?: string;
  travelDate?: string; // YYYY-MM-DD
}

export interface PendingTripUpdateDraft {
  tripId?: string;
  travelDate?: string;
  availableWeight?: number;
  notes?: string;
  phone?: string;
  whatsapp?: string;
  viber?: string;
  destination?: string;
  origin?: string;
  summaryText: string;
}

export interface TripStatusUpdateDraft {
  tripId?: string;
  status: 'active' | 'completed' | 'paused';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  pendingTrip?: PendingTripDraft;
  pendingTripUpdate?: PendingTripUpdateDraft;
  tripStatusUpdate?: TripStatusUpdateDraft;
  postedTripId?: string;
  updatedTripId?: string;
  statusUpdatedTripId?: string;
  searchQuery?: TripSearchQuery;
  searchResults?: TripPost[];
  myTripsResults?: TripPost[];
  searchError?: string;
  isSearchingTrips?: boolean;
  isListingMyTrips?: boolean;
}

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatApiResponse {
  reply: string;
  pendingTrip?: PendingTripDraft | null;
  pendingTripUpdate?: PendingTripUpdateDraft | null;
  tripStatusUpdate?: TripStatusUpdateDraft | null;
  searchQuery?: TripSearchQuery | null;
  isListingMyTrips?: boolean;
  error?: string;
}

export const MAX_CHAT_HISTORY_MESSAGES = 20;
export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const MIN_TRIP_WEIGHT_KG = 0.5;
export const MAX_TRIP_WEIGHT_KG = 200;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BURMESE_SCRIPT_RE = /[\u1000-\u109F\uAA60-\uAA7F]/;

// Fast city -> country lookup for common LuuKyone traveler corridors (English + Burmese aliases)
const KNOWN_CITY_COUNTRIES: Record<string, { city: string; country: string }> = {
  yangon: { city: 'Yangon', country: 'Myanmar' },
  rangoon: { city: 'Yangon', country: 'Myanmar' },
  'ရန်ကုန်': { city: 'Yangon', country: 'Myanmar' },
  mandalay: { city: 'Mandalay', country: 'Myanmar' },
  'မန္တလေး': { city: 'Mandalay', country: 'Myanmar' },
  naypyidaw: { city: 'Naypyidaw', country: 'Myanmar' },
  'နေပြည်တော်': { city: 'Naypyidaw', country: 'Myanmar' },
  mawlamyine: { city: 'Mawlamyine', country: 'Myanmar' },
  taunggyi: { city: 'Taunggyi', country: 'Myanmar' },
  bago: { city: 'Bago', country: 'Myanmar' },
  myawaddy: { city: 'Myawaddy', country: 'Myanmar' },
  bangkok: { city: 'Bangkok', country: 'Thailand' },
  bkk: { city: 'Bangkok', country: 'Thailand' },
  'ဘန်ကောက်': { city: 'Bangkok', country: 'Thailand' },
  'chiang mai': { city: 'Chiang Mai', country: 'Thailand' },
  'ချင်းမိုင်': { city: 'Chiang Mai', country: 'Thailand' },
  'mae sot': { city: 'Mae Sot', country: 'Thailand' },
  'မဲဆောက်': { city: 'Mae Sot', country: 'Thailand' },
  phuket: { city: 'Phuket', country: 'Thailand' },
  pattaya: { city: 'Pattaya', country: 'Thailand' },
  singapore: { city: 'Singapore', country: 'Singapore' },
  sg: { city: 'Singapore', country: 'Singapore' },
  'စင်ကာပူ': { city: 'Singapore', country: 'Singapore' },
  'kuala lumpur': { city: 'Kuala Lumpur', country: 'Malaysia' },
  kl: { city: 'Kuala Lumpur', country: 'Malaysia' },
  penang: { city: 'Penang', country: 'Malaysia' },
  malaysia: { city: 'Kuala Lumpur', country: 'Malaysia' },
  'မလေးရှား': { city: 'Kuala Lumpur', country: 'Malaysia' },
  tokyo: { city: 'Tokyo', country: 'Japan' },
  osaka: { city: 'Osaka', country: 'Japan' },
  nagoya: { city: 'Nagoya', country: 'Japan' },
  'တိုကျို': { city: 'Tokyo', country: 'Japan' },
  'ဂျပန်': { city: 'Tokyo', country: 'Japan' },
  seoul: { city: 'Seoul', country: 'South Korea' },
  incheon: { city: 'Seoul', country: 'South Korea' },
  busan: { city: 'Busan', country: 'South Korea' },
  'ဆိုးလ်': { city: 'Seoul', country: 'South Korea' },
  'ကိုရီးယား': { city: 'Seoul', country: 'South Korea' },
  dubai: { city: 'Dubai', country: 'United Arab Emirates' },
  'abu dhabi': { city: 'Abu Dhabi', country: 'United Arab Emirates' },
  london: { city: 'London', country: 'United Kingdom' },
  manchester: { city: 'Manchester', country: 'United Kingdom' },
  taipei: { city: 'Taipei', country: 'Taiwan' },
  'hong kong': { city: 'Hong Kong', country: 'Hong Kong' },
  macau: { city: 'Macau', country: 'Macau' },
  delhi: { city: 'New Delhi', country: 'India' },
  'new delhi': { city: 'New Delhi', country: 'India' },
  kolkata: { city: 'Kolkata', country: 'India' },
  sydney: { city: 'Sydney', country: 'Australia' },
  melbourne: { city: 'Melbourne', country: 'Australia' },
  'perth': { city: 'Perth', country: 'Australia' },
  'new york': { city: 'New York', country: 'United States' },
  'los angeles': { city: 'Los Angeles', country: 'United States' },
  'san francisco': { city: 'San Francisco', country: 'United States' },
  toronto: { city: 'Toronto', country: 'Canada' },
  vancouver: { city: 'Vancouver', country: 'Canada' },
  doha: { city: 'Doha', country: 'Qatar' },
  'hanoi': { city: 'Hanoi', country: 'Vietnam' },
  'ho chi minh': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'ho chi minh city': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'phnom penh': { city: 'Phnom Penh', country: 'Cambodia' },
  'jakarta': { city: 'Jakarta', country: 'Indonesia' },
  'manila': { city: 'Manila', country: 'Philippines' },
  'beijing': { city: 'Beijing', country: 'China' },
  'shanghai': { city: 'Shanghai', country: 'China' },
  'guangzhou': { city: 'Guangzhou', country: 'China' },
  'kunming': { city: 'Kunming', country: 'China' },
  'paris': { city: 'Paris', country: 'France' },
  'berlin': { city: 'Berlin', country: 'Germany' },
  'frankfurt': { city: 'Frankfurt', country: 'Germany' },
  'amsterdam': { city: 'Amsterdam', country: 'Netherlands' },
};

export function containsBurmese(text: string): boolean {
  return BURMESE_SCRIPT_RE.test(text);
}

function cleanSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function isValidIsoCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function parseLocationPair(raw: string): { city: string; country: string } {
  const cleaned = cleanSingleLine(raw, 160);
  if (!cleaned) return { city: '', country: '' };

  const commaParts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (commaParts.length >= 2) {
    const cityPart = commaParts[0].slice(0, 100);
    const countryPart = commaParts.slice(1).join(', ').slice(0, 100);
    return { city: cityPart, country: countryPart };
  }

  const key = cleaned.toLowerCase();
  const known = KNOWN_CITY_COUNTRIES[key];
  if (known) {
    return { city: known.city, country: known.country };
  }

  // Fallback: match city inside parentheses, e.g. "Bangkok (BKK)"
  const withoutParens = cleaned.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  const knownWithoutParens = KNOWN_CITY_COUNTRIES[withoutParens.toLowerCase()];
  if (knownWithoutParens) {
    return { city: knownWithoutParens.city, country: knownWithoutParens.country };
  }

  return {
    city: (withoutParens || cleaned).slice(0, 100),
    country: 'International',
  };
}

export interface CreateTripValidationResult {
  draft?: PendingTripDraft;
  missing: string[];
  invalid: string[];
}

export function validateCreateTripArgs(
  rawArgs: unknown,
  todayIso: string = getTodayIsoDate()
): CreateTripValidationResult {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const missing: string[] = [];
  const invalid: string[] = [];

  const origin = cleanSingleLine(args.origin, 160);
  const destination = cleanSingleLine(args.destination, 160);
  const travelDate = cleanSingleLine(args.travelDate, 40);
  const notes = cleanSingleLine(args.notes, 2000);
  const phone = cleanSingleLine(args.phone, 80);
  const whatsapp = cleanSingleLine(args.whatsapp, 80);
  const viber = cleanSingleLine(args.viber, 80);

  let availableWeight = NaN;
  if (typeof args.availableWeight === 'number') {
    availableWeight = args.availableWeight;
  } else if (typeof args.availableWeight === 'string' && args.availableWeight.trim()) {
    const parsed = Number(args.availableWeight.replace(/[^0-9.]/g, ''));
    availableWeight = parsed;
  }

  if (!origin) missing.push('origin');
  if (!destination) missing.push('destination');

  if (!travelDate) {
    missing.push('travelDate');
  } else if (!isValidIsoCalendarDate(travelDate)) {
    invalid.push('travelDate (must be a valid YYYY-MM-DD date)');
  } else if (travelDate < todayIso) {
    invalid.push(`travelDate (must be today ${todayIso} or a future date)`);
  }

  if (args.availableWeight === undefined || args.availableWeight === null || args.availableWeight === '') {
    missing.push('availableWeight');
  } else if (!Number.isFinite(availableWeight)) {
    invalid.push('availableWeight (must be a number in kg)');
  } else if (availableWeight < MIN_TRIP_WEIGHT_KG || availableWeight > MAX_TRIP_WEIGHT_KG) {
    invalid.push(`availableWeight (must be between ${MIN_TRIP_WEIGHT_KG} and ${MAX_TRIP_WEIGHT_KG} kg)`);
  }

  if (origin && destination) {
    const o = parseLocationPair(origin);
    const d = parseLocationPair(destination);
    if (o.city && d.city && o.city.toLowerCase() === d.city.toLowerCase()) {
      invalid.push('destination (must be different from origin)');
    }
  }

  if (missing.length > 0 || invalid.length > 0) {
    return { missing, invalid };
  }

  const originLoc = parseLocationPair(origin);
  const destLoc = parseLocationPair(destination);
  const roundedWeight = Math.round(availableWeight * 10) / 10;

  return {
    missing: [],
    invalid: [],
    draft: {
      origin: originLoc.country !== 'International' ? `${originLoc.city}, ${originLoc.country}` : originLoc.city,
      destination: destLoc.country !== 'International' ? `${destLoc.city}, ${destLoc.country}` : destLoc.city,
      departureCity: originLoc.city,
      departureCountry: originLoc.country,
      arrivalCity: destLoc.city,
      arrivalCountry: destLoc.country,
      travelDate,
      availableWeight: roundedWeight,
      notes: notes || `Flying from ${originLoc.city} to ${destLoc.city} with ${roundedWeight} kg available.`,
      phone,
      whatsapp,
      viber,
    },
  };
}

export function sanitizeChatHistory(raw: unknown): ChatHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: ChatHistoryItem[] = [];
  for (const item of raw.slice(-MAX_CHAT_HISTORY_MESSAGES)) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as Record<string, unknown>).role;
    const content = (item as Record<string, unknown>).content;
    if (role !== 'user' && role !== 'assistant') continue;
    if (typeof content !== 'string') continue;
    const trimmed = content.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
    if (!trimmed) continue;
    cleaned.push({ role, content: trimmed });
  }
  return cleaned;
}

export function formatDraftConfirmationReply(draft: PendingTripDraft, preferBurmese: boolean): string {
  if (preferBurmese) {
    return `အောက်ပါ ခရီးစဉ်အချက်အလက်များကို စစ်ဆေးပြီး "Confirm & Post Trip" ခလုတ်ကို နှိပ်၍ တင်နိုင်ပါပြီ။\n• လမ်းကြောင်း: ${draft.departureCity} → ${draft.arrivalCity}\n• ရက်စွဲ: ${draft.travelDate}\n• လက်ခံနိုင်သော အလေးချိန်: ${draft.availableWeight} kg`;
  }
  return `I have prepared your trip listing below. Please review the details and click "Confirm & Post Trip" to publish it to LuuKyone.`;
}

export function sanitizeSearchTripsArgs(rawArgs: unknown): TripSearchQuery {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const origin = cleanSingleLine(args.origin, 120);
  const destination = cleanSingleLine(args.destination, 120);
  const rawDate = cleanSingleLine(args.travelDate, 40);

  const query: TripSearchQuery = {};
  if (origin) query.origin = origin;
  if (destination) query.destination = destination;
  if (rawDate && isValidIsoCalendarDate(rawDate)) {
    query.travelDate = rawDate;
  }
  return query;
}

export function formatSearchConfirmationReply(query: TripSearchQuery, preferBurmese: boolean): string {
  const parts: string[] = [];
  if (query.origin && query.destination) {
    parts.push(`${query.origin} → ${query.destination}`);
  } else if (query.origin) {
    parts.push(preferBurmese ? `${query.origin} မှ ထွက်ခွာ` : `from ${query.origin}`);
  } else if (query.destination) {
    parts.push(preferBurmese ? `${query.destination} သို့` : `to ${query.destination}`);
  }
  if (query.travelDate) {
    parts.push(query.travelDate);
  }
  const summary = parts.join(' · ');
  if (preferBurmese) {
    return summary
      ? `${summary} အတွက် လက်ရှိတင်ထားသော ခရီးစဉ်များကို ရှာဖွေပေးထားပါတယ်:`
      : 'လက်ရှိတင်ထားသော ခရီးစဉ်များကို ရှာဖွေပေးထားပါတယ်:';
  }
  return summary
    ? `Here is what I found for active trips (${summary}):`
    : 'Here are the active trips currently listed on LuuKyone:';
}

const SEARCH_LOCATION_ALIASES: Record<string, string[]> = {
  la: ['los angeles'],
  lax: ['los angeles'],
  nyc: ['new york'],
  sf: ['san francisco'],
  sfo: ['san francisco'],
  dc: ['washington'],
  rgn: ['yangon'],
  mdl: ['mandalay'],
  bkk: ['bangkok'],
  sg: ['singapore'],
  sin: ['singapore'],
  kl: ['kuala lumpur'],
  kul: ['kuala lumpur'],
  myanmar: ['myanmar', 'burma', 'yangon', 'mandalay', 'naypyidaw'],
  burma: ['myanmar', 'burma', 'yangon', 'mandalay', 'naypyidaw'],
  usa: ['united states', 'usa', 'us', 'new york', 'los angeles', 'san francisco', 'washington'],
  us: ['united states', 'usa', 'us', 'new york', 'los angeles', 'san francisco', 'washington'],
  uk: ['united kingdom', 'uk', 'london', 'manchester'],
  'မြန်မာ': ['myanmar', 'yangon', 'mandalay'],
  'မြန်မာပြည်': ['myanmar', 'yangon', 'mandalay'],
  'ရန်ကုန်': ['yangon'],
  'မန္တလေး': ['mandalay'],
  'ဘန်ကောက်': ['bangkok'],
  'စင်ကာပူ': ['singapore'],
  'မလေးရှား': ['malaysia', 'kuala lumpur'],
  'ဂျပန်': ['japan', 'tokyo', 'osaka'],
  'ကိုရီးယား': ['south korea', 'korea', 'seoul'],
};

function matchesLocationField(
  queryValue: string,
  city: string,
  country: string,
  airportCode?: string
): boolean {
  const normalizedQuery = queryValue.trim().toLowerCase();
  if (!normalizedQuery) return true;

  const haystack = `${city} ${country} ${airportCode || ''}`.toLowerCase();
  if (haystack.includes(normalizedQuery)) return true;

  // Handle "City, Country" inputs by checking each comma segment
  const segments = normalizedQuery
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length > 1 && segments.some((seg) => haystack.includes(seg))) {
    return true;
  }

  const known = KNOWN_CITY_COUNTRIES[normalizedQuery];
  if (known && (haystack.includes(known.city.toLowerCase()) || haystack.includes(known.country.toLowerCase()))) {
    return true;
  }

  const aliases = SEARCH_LOCATION_ALIASES[normalizedQuery];
  if (aliases && aliases.some((alias) => haystack.includes(alias))) {
    return true;
  }

  return false;
}

export function filterTripsForAssistant(
  trips: TripPost[],
  query: TripSearchQuery,
  todayIso: string = getTodayIsoDate(),
  limit: number = 8
): TripPost[] {
  const originFilter = (query.origin || '').trim();
  const destFilter = (query.destination || '').trim();
  const dateFilter = (query.travelDate || '').trim().toLowerCase();

  const matches = trips.filter((trip) => {
    if (!trip || trip.status !== 'active') return false;
    const latestDate = trip.checkOutDate || trip.lastDropOffDate || trip.departureDate || '';
    if (latestDate && ISO_DATE_RE.test(latestDate) && latestDate < todayIso) {
      return false;
    }

    if (
      originFilter &&
      !matchesLocationField(
        originFilter,
        trip.departureCity || '',
        trip.departureCountry || '',
        trip.departureAirportCode
      )
    ) {
      return false;
    }

    if (
      destFilter &&
      !matchesLocationField(
        destFilter,
        trip.arrivalCity || '',
        trip.arrivalCountry || '',
        trip.arrivalAirportCode
      )
    ) {
      return false;
    }

    if (dateFilter) {
      const tripDates = [trip.lastDropOffDate, trip.departureDate, trip.arrivalDate, trip.checkOutDate]
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => d.trim().toLowerCase());
      if (!tripDates.some((d) => d.includes(dateFilter))) {
        return false;
      }
    }

    return true;
  });

  return matches
    .sort((a, b) => (a.lastDropOffDate || '').localeCompare(b.lastDropOffDate || ''))
    .slice(0, Math.max(1, limit));
}

/**
 * Builds a Firestore-rules-compliant TripPost document tied strictly to the
 * authenticated Firebase UID. Includes only keys allowed by firestore.rules.
 */
export function buildTripPostFromDraft(
  draft: PendingTripDraft,
  user: User,
  uid: string,
  now: Date = new Date()
): TripPost {
  const safeUid = uid.trim();
  const safeId = `trip-${now.getTime()}-${Math.random().toString(36).substring(2, 7)}`;
  const travelerName = (user.name || 'LuuKyone Traveler').trim().slice(0, 80) || 'LuuKyone Traveler';
  const weight = Math.min(
    MAX_TRIP_WEIGHT_KG,
    Math.max(MIN_TRIP_WEIGHT_KG, Math.round(draft.availableWeight * 10) / 10)
  );
  const nowIso = now.toISOString();

  const contacts = {
    whatsapp: (draft.whatsapp || user.contacts?.whatsapp || '').trim().slice(0, 80),
    viber: (draft.viber || user.contacts?.viber || '').trim().slice(0, 80),
    telegram: (user.contacts?.telegram || '').trim().slice(0, 80),
    facebook: (user.contacts?.facebook || '').trim().slice(0, 160),
    phone: (draft.phone || user.contacts?.phone || '').trim().slice(0, 80),
    preferred: draft.whatsapp ? 'whatsapp' : draft.viber ? 'viber' : draft.phone ? 'phone' : (user.contacts?.preferred || 'any'),
  };

  return {
    id: safeId,
    userId: safeUid,
    departureCity: draft.departureCity.trim().slice(0, 100),
    departureCountry: (draft.departureCountry || 'International').trim().slice(0, 100),
    arrivalCity: draft.arrivalCity.trim().slice(0, 100),
    arrivalCountry: (draft.arrivalCountry || 'International').trim().slice(0, 100),
    departureDate: draft.travelDate,
    arrivalDate: draft.travelDate,
    lastDropOffDate: draft.travelDate,
    checkOutDate: draft.travelDate,
    weightCapacityKg: weight,
    weightAvailableKg: weight,
    serviceFeeType: 'shared_cost',
    announcement: (draft.notes || '').trim().slice(0, 2000),
    dropOffLocationNote: `Meet in ${draft.departureCity} (confirm exact point via chat)`.slice(0, 500),
    pickUpLocationNote: `Pick up in ${draft.arrivalCity} (confirm exact point via chat)`.slice(0, 500),
    acceptedItems: ['Documents', 'Clothes', 'Personal items', 'Packaged dry goods'],
    prohibitedItems: ['Batteries / Powerbanks', 'Flammables', 'Illegal substances', 'Liquids >100ml'],
    contacts,
    traveler: {
      name: travelerName,
      avatarUrl: (user.avatarUrl || '').trim().slice(0, 500),
      rating: 5,
      reviewCount: 0,
      tripsCompleted: 0,
      isVerified: false, // Required by firestore.rules for non-admin creates
      memberSince: (user.memberSince || String(now.getUTCFullYear())).slice(0, 40),
      bio: (user.bio || '').trim().slice(0, 500),
      languages: Array.isArray(user.languages) && user.languages.length > 0 ? user.languages.slice(0, 10) : ['English', 'Burmese'],
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'active',
  };
}
