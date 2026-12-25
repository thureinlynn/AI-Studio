import type { TripPost } from '../types/trip';
import type { User } from '../types/user';

export interface PendingTripDraft {
  origin: string;
  destination: string;
  departureCity: string;
  departureCountry: string;
  arrivalCity: string;
  arrivalCountry: string;
  travelDate: string; // YYYY-MM-DD (departure)
  dropOffLastDay: string; // YYYY-MM-DD (default travelDate - 1 day)
  arrivalDate: string; // YYYY-MM-DD (default travelDate + 2 days)
  availableWeight: number; // kg (0.5 - 200)
  notes: string;
  phone?: string;
  whatsapp?: string;
  viber?: string;
  telegram?: string;
  facebook?: string;
}

export interface TripSearchQuery {
  origin?: string;
  destination?: string;
  travelDate?: string; // YYYY-MM-DD
  minWeightKg?: number;
  serviceFeeType?: 'free' | 'voluntary_tip' | 'shared_cost';
  keyword?: string;
  findIdenticalOrSimilar?: boolean;
}

export interface PendingTripUpdateDraft {
  tripId?: string;
  travelDate?: string;
  dropOffLastDay?: string;
  arrivalDate?: string;
  availableWeight?: number;
  notes?: string;
  phone?: string;
  whatsapp?: string;
  viber?: string;
  telegram?: string;
  facebook?: string;
  destination?: string;
  origin?: string;
  summaryText: string;
}

export interface TripStatusUpdateDraft {
  tripId?: string;
  status: 'active' | 'fully_booked' | 'completed';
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
  searchResults?: TripPost[];
  isListingMyTrips?: boolean;
  myTripsResults?: TripPost[];
  error?: string;
}

export const MAX_CHAT_HISTORY_MESSAGES = 20;
export const MAX_CHAT_MESSAGE_LENGTH = 2000;
export const MIN_TRIP_WEIGHT_KG = 0.5;
export const MAX_TRIP_WEIGHT_KG = 200;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BURMESE_SCRIPT_RE = /[\u1000-\u109F\uAA60-\uAA7F]/;

// Fast city / airport-code / script alias -> canonical { city, country }
const KNOWN_CITY_COUNTRIES: Record<string, { city: string; country: string }> = {
  // Myanmar
  yangon: { city: 'Yangon', country: 'Myanmar' },
  rangoon: { city: 'Yangon', country: 'Myanmar' },
  rgn: { city: 'Yangon', country: 'Myanmar' },
  ygn: { city: 'Yangon', country: 'Myanmar' },
  'ရန်ကုန်': { city: 'Yangon', country: 'Myanmar' },
  mandalay: { city: 'Mandalay', country: 'Myanmar' },
  mdl: { city: 'Mandalay', country: 'Myanmar' },
  'မန္တလေး': { city: 'Mandalay', country: 'Myanmar' },
  naypyidaw: { city: 'Naypyidaw', country: 'Myanmar' },
  npt: { city: 'Naypyidaw', country: 'Myanmar' },
  'နေပြည်တော်': { city: 'Naypyidaw', country: 'Myanmar' },
  mawlamyine: { city: 'Mawlamyine', country: 'Myanmar' },
  taunggyi: { city: 'Taunggyi', country: 'Myanmar' },
  bago: { city: 'Bago', country: 'Myanmar' },
  myawaddy: { city: 'Myawaddy', country: 'Myanmar' },
  // Thailand
  bangkok: { city: 'Bangkok', country: 'Thailand' },
  bangkook: { city: 'Bangkok', country: 'Thailand' },
  bkk: { city: 'Bangkok', country: 'Thailand' },
  dmk: { city: 'Bangkok', country: 'Thailand' },
  'krung thep': { city: 'Bangkok', country: 'Thailand' },
  'ဘန်ကောက်': { city: 'Bangkok', country: 'Thailand' },
  'chiang mai': { city: 'Chiang Mai', country: 'Thailand' },
  cnx: { city: 'Chiang Mai', country: 'Thailand' },
  'ချင်းမိုင်': { city: 'Chiang Mai', country: 'Thailand' },
  'mae sot': { city: 'Mae Sot', country: 'Thailand' },
  'မဲဆောက်': { city: 'Mae Sot', country: 'Thailand' },
  phuket: { city: 'Phuket', country: 'Thailand' },
  hkt: { city: 'Phuket', country: 'Thailand' },
  pattaya: { city: 'Pattaya', country: 'Thailand' },
  // Singapore & Malaysia
  singapore: { city: 'Singapore', country: 'Singapore' },
  sg: { city: 'Singapore', country: 'Singapore' },
  sin: { city: 'Singapore', country: 'Singapore' },
  'စင်ကာပူ': { city: 'Singapore', country: 'Singapore' },
  'kuala lumpur': { city: 'Kuala Lumpur', country: 'Malaysia' },
  kl: { city: 'Kuala Lumpur', country: 'Malaysia' },
  kul: { city: 'Kuala Lumpur', country: 'Malaysia' },
  penang: { city: 'Penang', country: 'Malaysia' },
  malaysia: { city: 'Kuala Lumpur', country: 'Malaysia' },
  'မလေးရှား': { city: 'Kuala Lumpur', country: 'Malaysia' },
  // Japan & Korea
  tokyo: { city: 'Tokyo', country: 'Japan' },
  nrt: { city: 'Tokyo', country: 'Japan' },
  hnd: { city: 'Tokyo', country: 'Japan' },
  tyo: { city: 'Tokyo', country: 'Japan' },
  'တိုကျို': { city: 'Tokyo', country: 'Japan' },
  'ဂျပန်': { city: 'Tokyo', country: 'Japan' },
  osaka: { city: 'Osaka', country: 'Japan' },
  kix: { city: 'Osaka', country: 'Japan' },
  nagoya: { city: 'Nagoya', country: 'Japan' },
  ngo: { city: 'Nagoya', country: 'Japan' },
  seoul: { city: 'Seoul', country: 'South Korea' },
  incheon: { city: 'Seoul', country: 'South Korea' },
  icn: { city: 'Seoul', country: 'South Korea' },
  gmp: { city: 'Seoul', country: 'South Korea' },
  sel: { city: 'Seoul', country: 'South Korea' },
  'ဆိုးလ်': { city: 'Seoul', country: 'South Korea' },
  'ကိုရီးယား': { city: 'Seoul', country: 'South Korea' },
  busan: { city: 'Busan', country: 'South Korea' },
  pus: { city: 'Busan', country: 'South Korea' },
  // Middle East
  dubai: { city: 'Dubai', country: 'United Arab Emirates' },
  dxb: { city: 'Dubai', country: 'United Arab Emirates' },
  'abu dhabi': { city: 'Abu Dhabi', country: 'United Arab Emirates' },
  auh: { city: 'Abu Dhabi', country: 'United Arab Emirates' },
  doha: { city: 'Doha', country: 'Qatar' },
  doh: { city: 'Doha', country: 'Qatar' },
  // Europe
  london: { city: 'London', country: 'United Kingdom' },
  lhr: { city: 'London', country: 'United Kingdom' },
  lgw: { city: 'London', country: 'United Kingdom' },
  lon: { city: 'London', country: 'United Kingdom' },
  manchester: { city: 'Manchester', country: 'United Kingdom' },
  man: { city: 'Manchester', country: 'United Kingdom' },
  paris: { city: 'Paris', country: 'France' },
  cdg: { city: 'Paris', country: 'France' },
  ory: { city: 'Paris', country: 'France' },
  par: { city: 'Paris', country: 'France' },
  'ပဲရစ်': { city: 'Paris', country: 'France' },
  lyon: { city: 'Lyon', country: 'France' },
  marseille: { city: 'Marseille', country: 'France' },
  nice: { city: 'Nice', country: 'France' },
  berlin: { city: 'Berlin', country: 'Germany' },
  ber: { city: 'Berlin', country: 'Germany' },
  frankfurt: { city: 'Frankfurt', country: 'Germany' },
  fra: { city: 'Frankfurt', country: 'Germany' },
  munich: { city: 'Munich', country: 'Germany' },
  muc: { city: 'Munich', country: 'Germany' },
  amsterdam: { city: 'Amsterdam', country: 'Netherlands' },
  ams: { city: 'Amsterdam', country: 'Netherlands' },
  // East / South / SE Asia
  taipei: { city: 'Taipei', country: 'Taiwan' },
  tpe: { city: 'Taipei', country: 'Taiwan' },
  tsa: { city: 'Taipei', country: 'Taiwan' },
  'hong kong': { city: 'Hong Kong', country: 'Hong Kong' },
  hkg: { city: 'Hong Kong', country: 'Hong Kong' },
  macau: { city: 'Macau', country: 'Macau' },
  mfm: { city: 'Macau', country: 'Macau' },
  delhi: { city: 'New Delhi', country: 'India' },
  'new delhi': { city: 'New Delhi', country: 'India' },
  del: { city: 'New Delhi', country: 'India' },
  kolkata: { city: 'Kolkata', country: 'India' },
  ccu: { city: 'Kolkata', country: 'India' },
  mumbai: { city: 'Mumbai', country: 'India' },
  bom: { city: 'Mumbai', country: 'India' },
  hanoi: { city: 'Hanoi', country: 'Vietnam' },
  han: { city: 'Hanoi', country: 'Vietnam' },
  'ho chi minh': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'ho chi minh city': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  sgn: { city: 'Ho Chi Minh City', country: 'Vietnam' },
  saigon: { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'phnom penh': { city: 'Phnom Penh', country: 'Cambodia' },
  pnh: { city: 'Phnom Penh', country: 'Cambodia' },
  jakarta: { city: 'Jakarta', country: 'Indonesia' },
  cgk: { city: 'Jakarta', country: 'Indonesia' },
  manila: { city: 'Manila', country: 'Philippines' },
  mnl: { city: 'Manila', country: 'Philippines' },
  beijing: { city: 'Beijing', country: 'China' },
  pek: { city: 'Beijing', country: 'China' },
  shanghai: { city: 'Shanghai', country: 'China' },
  pvg: { city: 'Shanghai', country: 'China' },
  guangzhou: { city: 'Guangzhou', country: 'China' },
  can: { city: 'Guangzhou', country: 'China' },
  kunming: { city: 'Kunming', country: 'China' },
  kmg: { city: 'Kunming', country: 'China' },
  // Oceania & North America
  sydney: { city: 'Sydney', country: 'Australia' },
  syd: { city: 'Sydney', country: 'Australia' },
  melbourne: { city: 'Melbourne', country: 'Australia' },
  mel: { city: 'Melbourne', country: 'Australia' },
  perth: { city: 'Perth', country: 'Australia' },
  per: { city: 'Perth', country: 'Australia' },
  'new york': { city: 'New York', country: 'United States' },
  nyc: { city: 'New York', country: 'United States' },
  jfk: { city: 'New York', country: 'United States' },
  lga: { city: 'New York', country: 'United States' },
  ewr: { city: 'New York', country: 'United States' },
  'los angeles': { city: 'Los Angeles', country: 'United States' },
  la: { city: 'Los Angeles', country: 'United States' },
  lax: { city: 'Los Angeles', country: 'United States' },
  'san francisco': { city: 'San Francisco', country: 'United States' },
  sf: { city: 'San Francisco', country: 'United States' },
  sfo: { city: 'San Francisco', country: 'United States' },
  chicago: { city: 'Chicago', country: 'United States' },
  ord: { city: 'Chicago', country: 'United States' },
  seattle: { city: 'Seattle', country: 'United States' },
  sea: { city: 'Seattle', country: 'United States' },
  washington: { city: 'Washington', country: 'United States' },
  iad: { city: 'Washington', country: 'United States' },
  toronto: { city: 'Toronto', country: 'Canada' },
  yyz: { city: 'Toronto', country: 'Canada' },
  vancouver: { city: 'Vancouver', country: 'Canada' },
  yvr: { city: 'Vancouver', country: 'Canada' },
};

// Well-known city names that exist in multiple countries unless country is explicitly supplied
const AMBIGUOUS_CITY_OPTIONS: Record<string, string[]> = {
  springfield: ['United States', 'Australia', 'United Kingdom'],
  'san jose': ['United States', 'Costa Rica'],
  portland: ['United States', 'Australia'],
  cambridge: ['United Kingdom', 'United States'],
  richmond: ['United States', 'United Kingdom', 'Canada', 'Australia'],
  victoria: ['Canada', 'Seychelles', 'Australia'],
  tripoli: ['Libya', 'Lebanon'],
  alexandria: ['Egypt', 'United States'],
  hyderabad: ['India', 'Pakistan'],
  'george town': ['Malaysia', 'Cayman Islands'],
  georgetown: ['Malaysia', 'Guyana', 'United States'],
  hamilton: ['Canada', 'New Zealand', 'Bermuda'],
  kingston: ['Jamaica', 'Canada', 'United Kingdom'],
  santiago: ['Chile', 'Dominican Republic', 'Spain'],
};

interface DialRule {
  iso: string;
  dial: string;
  country: string;
  stripTrunkZero: boolean;
  aliases: string[];
}

const DIAL_RULES: DialRule[] = [
  {
    iso: 'MM',
    dial: '95',
    country: 'Myanmar',
    stripTrunkZero: true,
    aliases: [
      'myanmar', 'burma', 'yangon', 'rangoon', 'mandalay', 'naypyidaw', 'bago',
      'taunggyi', 'mawlamyine', 'myawaddy', 'rgn', 'mdl', 'mm',
      'မြန်မာ', 'ရန်ကုန်', 'မန္တလေး', 'နေပြည်တော်', 'မြဝတီ',
    ],
  },
  {
    iso: 'TH',
    dial: '66',
    country: 'Thailand',
    stripTrunkZero: true,
    aliases: [
      'thailand', 'thai', 'bangkok', 'bangkook', 'bkk', 'dmk', 'chiang mai', 'mae sot',
      'phuket', 'pattaya', 'th', 'cnx', 'ထိုင်း', 'ဘန်ကောက်', 'ချင်းမိုင်', 'မဲဆောက်',
    ],
  },
  {
    iso: 'SG',
    dial: '65',
    country: 'Singapore',
    stripTrunkZero: false,
    aliases: ['singapore', 'sg', 'sin', 'စင်ကာပူ'],
  },
  {
    iso: 'MY',
    dial: '60',
    country: 'Malaysia',
    stripTrunkZero: true,
    aliases: ['malaysia', 'kuala lumpur', 'kl', 'penang', 'johor', 'kul', 'my', 'မလေးရှား'],
  },
  {
    iso: 'JP',
    dial: '81',
    country: 'Japan',
    stripTrunkZero: true,
    aliases: ['japan', 'tokyo', 'osaka', 'nagoya', 'jp', 'nrt', 'hnd', 'kix', 'ဂျပန်', 'တိုကျို'],
  },
  {
    iso: 'KR',
    dial: '82',
    country: 'South Korea',
    stripTrunkZero: true,
    aliases: ['south korea', 'korea', 'seoul', 'incheon', 'busan', 'kr', 'icn', 'ကိုရီးယား', 'ဆိုးလ်'],
  },
  {
    iso: 'FR',
    dial: '33',
    country: 'France',
    stripTrunkZero: true,
    aliases: ['france', 'french', 'paris', 'cdg', 'ory', 'lyon', 'marseille', 'nice', 'fr', 'ပဲရစ်', 'ပြင်သစ်'],
  },
  {
    iso: 'US',
    dial: '1',
    country: 'United States',
    stripTrunkZero: false,
    aliases: [
      'united states', 'usa', 'us', 'america', 'los angeles', 'new york', 'san francisco',
      'chicago', 'seattle', 'washington', 'la', 'lax', 'nyc', 'jfk', 'sfo', 'canada', 'toronto', 'vancouver',
    ],
  },
  {
    iso: 'GB',
    dial: '44',
    country: 'United Kingdom',
    stripTrunkZero: true,
    aliases: ['united kingdom', 'uk', 'england', 'london', 'manchester', 'gb', 'lhr', 'lgw'],
  },
  {
    iso: 'AU',
    dial: '61',
    country: 'Australia',
    stripTrunkZero: true,
    aliases: ['australia', 'sydney', 'melbourne', 'perth', 'au', 'syd', 'mel'],
  },
  {
    iso: 'AE',
    dial: '971',
    country: 'United Arab Emirates',
    stripTrunkZero: true,
    aliases: ['uae', 'united arab emirates', 'dubai', 'abu dhabi', 'dxb', 'ae'],
  },
  {
    iso: 'TW',
    dial: '886',
    country: 'Taiwan',
    stripTrunkZero: true,
    aliases: ['taiwan', 'taipei', 'tw', 'tpe', 'ထိုင်ဝမ်'],
  },
  {
    iso: 'HK',
    dial: '852',
    country: 'Hong Kong',
    stripTrunkZero: false,
    aliases: ['hong kong', 'hk', 'hkg', 'ဟောင်ကောင်'],
  },
  {
    iso: 'DE',
    dial: '49',
    country: 'Germany',
    stripTrunkZero: true,
    aliases: ['germany', 'frankfurt', 'berlin', 'munich', 'de', 'fra', 'ဂျာမနီ'],
  },
  {
    iso: 'CN',
    dial: '86',
    country: 'China',
    stripTrunkZero: true,
    aliases: ['china', 'beijing', 'shanghai', 'guangzhou', 'kunming', 'cn', 'တရုတ်'],
  },
  {
    iso: 'VN',
    dial: '84',
    country: 'Vietnam',
    stripTrunkZero: true,
    aliases: ['vietnam', 'hanoi', 'ho chi minh', 'sgn', 'vn', 'ဗီယက်နမ်'],
  },
  {
    iso: 'IN',
    dial: '91',
    country: 'India',
    stripTrunkZero: true,
    aliases: ['india', 'delhi', 'new delhi', 'kolkata', 'mumbai', 'in', 'အိန္ဒိယ'],
  },
  {
    iso: 'QA',
    dial: '974',
    country: 'Qatar',
    stripTrunkZero: false,
    aliases: ['qatar', 'doha', 'doh', 'qa'],
  },
  {
    iso: 'ID',
    dial: '62',
    country: 'Indonesia',
    stripTrunkZero: true,
    aliases: ['indonesia', 'jakarta', 'id'],
  },
  {
    iso: 'PH',
    dial: '63',
    country: 'Philippines',
    stripTrunkZero: true,
    aliases: ['philippines', 'manila', 'ph'],
  },
  {
    iso: 'KH',
    dial: '855',
    country: 'Cambodia',
    stripTrunkZero: true,
    aliases: ['cambodia', 'phnom penh', 'kh'],
  },
  {
    iso: 'LA',
    dial: '856',
    country: 'Laos',
    stripTrunkZero: true,
    aliases: ['laos', 'vientiane', 'la'],
  },
];

const DIAL_BY_CODE = new Map<string, DialRule>(DIAL_RULES.map((r) => [r.dial, r]));

const ALLOWED_FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.com',
  'www.fb.com',
  'fb.me',
]);

export function containsBurmese(text: string): boolean {
  return BURMESE_SCRIPT_RE.test(text);
}

/**
 * Converts Burmese digits (၀-၉) and Fullwidth digits (０-９) to ASCII 0-9.
 */
export function normalizeUnicodeDigits(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/[\u1040-\u1049]/g, (ch) => String(ch.charCodeAt(0) - 0x1040))
    .replace(/[\uFF10-\uFF19]/g, (ch) => String(ch.charCodeAt(0) - 0xff10))
    .replace(/[\u200B\uFEFF]/g, '');
}

function cleanSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function cleanMultilineText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function isValidIsoCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Safely adds or subtracts calendar days in UTC on a YYYY-MM-DD date string.
 * Handles month and year rollovers accurately.
 */
export function addIsoDays(isoDate: string, deltaDays: number): string {
  if (!isValidIsoCalendarDate(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function detectMentionedDialRules(text: string): DialRule[] {
  const lower = (text || '').toLowerCase();
  if (!lower.trim()) return [];
  const hits: DialRule[] = [];
  for (const rule of DIAL_RULES) {
    const matched = rule.aliases.some((alias) => {
      if (BURMESE_SCRIPT_RE.test(alias)) {
        return lower.includes(alias);
      }
      return new RegExp(
        `(?:^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`,
        'i'
      ).test(lower);
    });
    if (matched) hits.push(rule);
  }
  return hits;
}

export interface PhoneNormalizeContext {
  origin?: string;
  destination?: string;
  textHint?: string;
}

export interface PhoneInspectionResult {
  raw: string;
  normalized: string;
  inferredCountry: boolean;
  ambiguous: boolean;
  countryLabel?: string;
}

function stripRedundantTrunkZeroFromIntlDigits(digits: string): string {
  for (const len of [3, 2]) {
    const prefix = digits.slice(0, len);
    const rule = DIAL_BY_CODE.get(prefix);
    if (rule && rule.stripTrunkZero && digits.length > len + 6 && digits[len] === '0') {
      return `${prefix}${digits.slice(len + 1)}`;
    }
  }
  return digits;
}

/**
 * Detailed phone inspector returning normalized number + metadata on whether the country
 * code was inferred or whether the number is too ambiguous to guess silently.
 */
export function inspectPhoneWithCountryCode(
  raw: string | undefined | null,
  context?: PhoneNormalizeContext
): PhoneInspectionResult {
  if (!raw || typeof raw !== 'string') {
    return { raw: '', normalized: '', inferredCountry: false, ambiguous: false };
  }
  const ascii = normalizeUnicodeDigits(raw).trim();
  if (!ascii) {
    return { raw: '', normalized: '', inferredCountry: false, ambiguous: false };
  }

  const inlineHints = detectMentionedDialRules(ascii);
  const routeHints = detectMentionedDialRules(
    `${context?.origin || ''} ${context?.destination || ''}`
  );
  const textHints = detectMentionedDialRules(context?.textHint || '');

  const hasPlus = ascii.startsWith('+') || /(?:^|\s)\+\d/.test(ascii);
  const rawDigitsOnly = ascii.replace(/[^0-9]/g, '');
  if (!rawDigitsOnly || rawDigitsOnly.length < 6 || rawDigitsOnly.length > 17) {
    return { raw: ascii, normalized: '', inferredCountry: false, ambiguous: true };
  }

  // Already has explicit + prefix -> not inferred (user supplied international format)
  if (hasPlus) {
    const normalized = stripRedundantTrunkZeroFromIntlDigits(rawDigitsOnly);
    return {
      raw: ascii,
      normalized: normalized.length >= 7 && normalized.length <= 15 ? `+${normalized}` : `+${normalized.slice(0, 15)}`,
      inferredCountry: false,
      ambiguous: false,
    };
  }

  // Explicit 00 international prefix -> +
  if (ascii.replace(/[\s\-()]/g, '').startsWith('00') && rawDigitsOnly.length >= 9) {
    const without00 = stripRedundantTrunkZeroFromIntlDigits(rawDigitsOnly.slice(2));
    return {
      raw: ascii,
      normalized: `+${without00.slice(0, 15)}`,
      inferredCountry: false,
      ambiguous: false,
    };
  }

  // Un-prefixed full international numbers (e.g. "959791234567" or "66812345678")
  const explicitIntlMatch: Array<[RegExp, string]> = [
    [/^95(9\d{7,9}|[12]\d{6,8})$/, 'Myanmar (+95)'],
    [/^66([689]\d{8}|2\d{7})$/, 'Thailand (+66)'],
    [/^65([689]\d{7})$/, 'Singapore (+65)'],
    [/^60(1\d{8,9}|3\d{8})$/, 'Malaysia (+60)'],
    [/^81([789]0\d{8}|3\d{8})$/, 'Japan (+81)'],
    [/^82(10\d{7,8})$/, 'South Korea (+82)'],
    [/^33([1-9]\d{8})$/, 'France (+33)'],
    [/^886(9\d{8})$/, 'Taiwan (+886)'],
    [/^852([569]\d{7})$/, 'Hong Kong (+852)'],
    [/^971(5\d{8})$/, 'UAE (+971)'],
    [/^44(7\d{9})$/, 'United Kingdom (+44)'],
    [/^61(4\d{8})$/, 'Australia (+61)'],
    [/^49(1[567]\d{8,9})$/, 'Germany (+49)'],
    [/^1([2-9]\d{9})$/, 'US/Canada (+1)'],
  ];
  for (const [pattern, countryLabel] of explicitIntlMatch) {
    if (pattern.test(rawDigitsOnly)) {
      return {
        raw: ascii,
        normalized: `+${rawDigitsOnly}`,
        inferredCountry: false,
        ambiguous: false,
        countryLabel,
      };
    }
  }

  const allHints = [...inlineHints, ...routeHints, ...textHints];
  const hasIso = (iso: string) => allHints.some((h) => h.iso === iso);
  const inlineHasIso = (iso: string) => inlineHints.some((h) => h.iso === iso);
  const routeOrInlineHasIso = (iso: string) => inlineHasIso(iso) || routeHints.some((h) => h.iso === iso);

  // French 10-digit mobile 06 / 07 vs Thai 06 / 08 / 09 vs UK 07 (11 digits)
  if (/^0[67]\d{8}$/.test(rawDigitsOnly)) {
    const frenchCtx = routeOrInlineHasIso('FR') || hasIso('FR');
    const thaiCtx = routeOrInlineHasIso('TH') || hasIso('TH');
    if (inlineHasIso('FR') || (frenchCtx && !thaiCtx)) {
      return {
        raw: ascii,
        normalized: `+33${rawDigitsOnly.slice(1)}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: 'France (+33)',
      };
    }
    if (frenchCtx && thaiCtx && /^06\d{8}$/.test(rawDigitsOnly)) {
      // Both France and Thailand use 06 + 8 digits — do NOT guess!
      return { raw: ascii, normalized: '', inferredCountry: false, ambiguous: true };
    }
    if (/^06\d{8}$/.test(rawDigitsOnly)) {
      return {
        raw: ascii,
        normalized: `+66${rawDigitsOnly.slice(1)}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: 'Thailand (+66)',
      };
    }
    // 07xxxxxxxx (10 digits)
    if (frenchCtx) {
      return {
        raw: ascii,
        normalized: `+33${rawDigitsOnly.slice(1)}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: 'France (+33)',
      };
    }
    // Cannot reliably infer 10-digit 07 without country context
    return { raw: ascii, normalized: '', inferredCountry: false, ambiguous: true };
  }

  // French fixed-line 01-05, 09 (10 digits) when France context exists
  if (/^0[1-5]\d{8}$/.test(rawDigitsOnly) && (inlineHasIso('FR') || (routeOrInlineHasIso('FR') && !routeOrInlineHasIso('AU')))) {
    return {
      raw: ascii,
      normalized: `+33${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'France (+33)',
    };
  }

  // Thai 08x (10 digits)
  if (/^08\d{8}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+66${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Thailand (+66)',
    };
  }

  // 09xxxxxxxx: Myanmar vs Thailand vs Taiwan vs France (09 landline) vs Philippines
  if (/^09\d{7,9}$/.test(rawDigitsOnly)) {
    if (rawDigitsOnly.length === 10 && inlineHasIso('TH')) {
      return { raw: ascii, normalized: `+66${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Thailand (+66)' };
    }
    if (rawDigitsOnly.length === 10 && inlineHasIso('TW')) {
      return { raw: ascii, normalized: `+886${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Taiwan (+886)' };
    }
    if (rawDigitsOnly.length === 10 && inlineHasIso('FR')) {
      return { raw: ascii, normalized: `+33${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'France (+33)' };
    }
    if (rawDigitsOnly.length === 11 && inlineHasIso('PH')) {
      return { raw: ascii, normalized: `+63${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Philippines (+63)' };
    }
    // Note: if 10-digit 09 in a Thailand <-> France/Singapore route with NO Myanmar context, or TH vs MM ambiguity:
    if (
      rawDigitsOnly.length === 10 &&
      routeOrInlineHasIso('TH') &&
      !routeOrInlineHasIso('MM') &&
      !containsBurmese(raw)
    ) {
      return { raw: ascii, normalized: `+66${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Thailand (+66)' };
    }
    if (rawDigitsOnly.length === 10 && hasIso('TW') && !hasIso('MM')) {
      return { raw: ascii, normalized: `+886${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Taiwan (+886)' };
    }
    return {
      raw: ascii,
      normalized: `+95${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Myanmar (+95)',
    };
  }

  // Singapore vs Hong Kong 8-digit
  if (/^[5689]\d{7}$/.test(rawDigitsOnly)) {
    if (inlineHasIso('HK') || (hasIso('HK') && !hasIso('SG') && /^[569]\d{7}$/.test(rawDigitsOnly))) {
      return {
        raw: ascii,
        normalized: `+852${rawDigitsOnly}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: 'Hong Kong (+852)',
      };
    }
    if (/^[689]\d{7}$/.test(rawDigitsOnly)) {
      return {
        raw: ascii,
        normalized: `+65${rawDigitsOnly}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: 'Singapore (+65)',
      };
    }
  }

  // South Korea 010 vs Malaysia 01x
  if (/^010\d{7,8}$/.test(rawDigitsOnly)) {
    if (inlineHasIso('KR') || (hasIso('KR') && !inlineHasIso('MY'))) {
      return { raw: ascii, normalized: `+82${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'South Korea (+82)' };
    }
    if (inlineHasIso('MY') || hasIso('MY')) {
      return { raw: ascii, normalized: `+60${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'Malaysia (+60)' };
    }
    if (rawDigitsOnly.length === 11) {
      return { raw: ascii, normalized: `+82${rawDigitsOnly.slice(1)}`, inferredCountry: true, ambiguous: false, countryLabel: 'South Korea (+82)' };
    }
  }
  if (/^01\d{8,9}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+60${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Malaysia (+60)',
    };
  }

  // Japan 070 / 080 / 090 (11 digits)
  if (/^0[789]0\d{8}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+81${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Japan (+81)',
    };
  }

  // UK mobile 07xxxxxxxxx (11 digits)
  if (/^07\d{9}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+44${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'United Kingdom (+44)',
    };
  }

  // Australia mobile 04xxxxxxxx (10 digits)
  if (/^04\d{8}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+61${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Australia (+61)',
    };
  }

  // UAE mobile 05xxxxxxxx (10 digits)
  if (/^05[024568]\d{7}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+971${rawDigitsOnly.slice(1)}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'UAE (+971)',
    };
  }

  // US / Canada 10-digit NANP when US/CA context exists
  if (/^[2-9]\d{9}$/.test(rawDigitsOnly) && hasIso('US')) {
    return {
      raw: ascii,
      normalized: `+1${rawDigitsOnly}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'US/Canada (+1)',
    };
  }

  // Explicit single-country hint fallback (e.g. "MM 9791234567" or "Bangkok 021234567")
  const primaryHint = inlineHints[0] || (routeHints.length === 1 ? routeHints[0] : textHints.length === 1 ? textHints[0] : undefined);
  if (primaryHint) {
    const body =
      primaryHint.stripTrunkZero && rawDigitsOnly.startsWith('0')
        ? rawDigitsOnly.slice(1)
        : rawDigitsOnly;
    if (body.length >= 6 && primaryHint.dial.length + body.length <= 15) {
      return {
        raw: ascii,
        normalized: `+${primaryHint.dial}${body}`,
        inferredCountry: true,
        ambiguous: false,
        countryLabel: `${primaryHint.country} (+${primaryHint.dial})`,
      };
    }
  }

  // Fallback: Myanmar 9xxxxxxxx (9-10 digits without 0)
  if (/^9\d{8,9}$/.test(rawDigitsOnly)) {
    return {
      raw: ascii,
      normalized: `+95${rawDigitsOnly}`,
      inferredCountry: true,
      ambiguous: false,
      countryLabel: 'Myanmar (+95)',
    };
  }

  // Ambiguous local number — do NOT guess!
  return { raw: ascii, normalized: '', inferredCountry: false, ambiguous: true };
}

/**
 * Convenience wrapper returning normalized E.164 string when unambiguous, or cleaned raw otherwise.
 */
export function normalizePhoneWithCountryCode(
  raw: string | undefined | null,
  context?: PhoneNormalizeContext
): string {
  const inspected = inspectPhoneWithCountryCode(raw, context);
  if (inspected.normalized) return inspected.normalized;
  return cleanSingleLine(normalizeUnicodeDigits(typeof raw === 'string' ? raw : ''), 40);
}

export interface FacebookInspectionResult {
  normalized: string;
  status: 'empty' | 'valid' | 'malformed';
}

/**
 * Strictly validates Facebook URLs (profile, post, or page) and flags malformed/non-Facebook URLs
 * so the assistant asks the user to confirm or re-enter instead of guessing silently.
 */
export function inspectFacebookContact(raw?: unknown): FacebookInspectionResult {
  if (typeof raw !== 'string') return { normalized: '', status: 'empty' };
  let clean = raw.trim().replace(/[),.;]+$/, '');
  if (!clean) return { normalized: '', status: 'empty' };

  if (/^(javascript|data|vbscript|file):/i.test(clean)) {
    return { normalized: '', status: 'malformed' };
  }

  if (/^(?:www\.|web\.|m\.)?(?:facebook|fb)\.com\b/i.test(clean) || /^fb\.me\b/i.test(clean)) {
    clean = `https://${clean}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { normalized: '', status: 'malformed' };
      }
      const host = parsed.hostname.toLowerCase();
      if (!ALLOWED_FACEBOOK_HOSTS.has(host)) {
        return { normalized: '', status: 'malformed' };
      }

      const trackingParams = ['fbclid', 'mibextid', 'ref', 'refid', '__tn__', 'paipv', 'eav'];
      for (const p of trackingParams) {
        parsed.searchParams.delete(p);
      }

      const pathname = parsed.pathname.replace(/\/+$/, '');
      const hasQueryId = Boolean(parsed.searchParams.get('id'));
      if ((!pathname || pathname === '/') && !hasQueryId) {
        // Incomplete link like "https://facebook.com/" with no profile/page path
        return { normalized: '', status: 'malformed' };
      }

      const cleanUrl = parsed.toString().replace(/\/$/, '').slice(0, 200);
      return { normalized: cleanUrl, status: 'valid' };
    } catch {
      return { normalized: '', status: 'malformed' };
    }
  }

  // Non-URL input provided in Facebook field -> treat as incomplete/ambiguous URL so user confirms or re-enters
  return { normalized: '', status: 'malformed' };
}

/**
 * Legacy helper returning canonical Facebook URL if valid (or safe `@handle` URL), else `''`.
 */
export function normalizeFacebookContact(raw?: unknown): string {
  const inspected = inspectFacebookContact(raw);
  if (inspected.status === 'valid') return inspected.normalized;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    // Allow plain @handle if explicitly formatted like "@username" (e.g. from legacy manual input)
    if (/^@[a-zA-Z0-9._-]{2,64}$/.test(trimmed)) {
      return `https://www.facebook.com/${trimmed.slice(1)}`;
    }
  }
  return '';
}

export function normalizeTelegramContact(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().replace(/[),.;]+$/, '');
  if (!clean) return '';
  if (/^(javascript|data|vbscript|file):/i.test(clean)) return '';

  const tmeMatch = clean.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([a-zA-Z0-9_]{3,64})/i);
  if (tmeMatch) {
    return `@${tmeMatch[1]}`;
  }
  const handle = clean.replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '');
  return handle.length >= 3 ? `@${handle.slice(0, 60)}` : '';
}

export interface ExtractedContactBundle {
  phone: string;
  whatsapp: string;
  viber: string;
  telegram: string;
  facebook: string;
  inferredContacts: string[];
  ambiguousContacts: string[];
  malformedFacebook?: string;
}

/**
 * Deterministic contact entity extractor (NER) from raw natural language / Burmese text.
 */
export function extractContactsFromText(
  text: string,
  context?: PhoneNormalizeContext
): ExtractedContactBundle {
  const result: ExtractedContactBundle = {
    phone: '',
    whatsapp: '',
    viber: '',
    telegram: '',
    facebook: '',
    inferredContacts: [],
    ambiguousContacts: [],
  };
  if (!text || typeof text !== 'string') return result;

  const normalizedDigitsText = normalizeUnicodeDigits(text);

  // 1. Extract Facebook links anywhere in the text
  const fbUrlMatch = normalizedDigitsText.match(
    /(?:https?:\/\/)?(?:www\.|web\.|m\.)?(?:facebook\.com|fb\.com|fb\.me)\S*/i
  );
  if (fbUrlMatch) {
    const fbCheck = inspectFacebookContact(fbUrlMatch[0]);
    if (fbCheck.status === 'valid') {
      result.facebook = fbCheck.normalized;
    } else if (fbCheck.status === 'malformed') {
      result.malformedFacebook = fbUrlMatch[0];
    }
  } else {
    const fbLabeledMatch = normalizedDigitsText.match(
      /(?:facebook|fb(?:\s*acc(?:ount)?|\s*link|\s*page)?|ဖေ့စ်ဘွတ်|ဖေ့စ်ဘုတ်)\s*[:：\-]?\s*([^\n,;]+)/i
    );
    if (fbLabeledMatch) {
      const candidate = fbLabeledMatch[1].trim();
      const fbCheck = inspectFacebookContact(candidate);
      if (fbCheck.status === 'valid') {
        result.facebook = fbCheck.normalized;
      } else if (fbCheck.status === 'malformed') {
        result.malformedFacebook = candidate;
      }
    }
  }

  // 2. Extract Telegram handle or t.me link
  const tgUrlMatch = normalizedDigitsText.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/[a-zA-Z0-9_]{3,64}/i);
  if (tgUrlMatch) {
    result.telegram = normalizeTelegramContact(tgUrlMatch[0]);
  } else {
    const tgLabeledMatch = normalizedDigitsText.match(
      /(?:telegram|tg|တီလီဂရမ်)\s*[:：\-]?\s*(@?[a-zA-Z0-9_]{3,64})/i
    );
    if (tgLabeledMatch) {
      result.telegram = normalizeTelegramContact(tgLabeledMatch[1]);
    }
  }

  // 3. Extract labeled phone / WhatsApp / Viber segments per line or clause
  const PHONE_TOKEN_RE = /(?:\+?\d[\d\s\-().]{5,18}\d)/g;
  const lines = normalizedDigitsText.split(/[\n;|]+/);

  const recordPhone = (channel: 'Phone' | 'WhatsApp' | 'Viber', insp: PhoneInspectionResult) => {
    if (insp.ambiguous) {
      result.ambiguousContacts.push(`${channel}: ${insp.raw}`);
      return '';
    }
    if (insp.inferredCountry) {
      result.inferredContacts.push(`${channel}: ${insp.raw} → ${insp.normalized} (${insp.countryLabel || 'inferred'})`);
    }
    return insp.normalized;
  };

  for (const rawSegment of lines) {
    const seg = rawSegment.trim();
    if (!seg) continue;

    const hasWaLabel = /(whatsapp|whats\s*app|\bwa\b|w\/a|ဝပ်စ်အက်ပ်)/i.test(seg);
    const hasViberLabel = /(viber|\bvb\b|ဗိုက်ဘာ)/i.test(seg);
    const hasPhoneLabel = /(phone|\bph\b|\btel\b|call|mobile|ဖုန်း|ဆက်သွယ်ရန်)/i.test(seg);

    const nums = seg.match(PHONE_TOKEN_RE) || [];
    const segCtx: PhoneNormalizeContext = {
      origin: context?.origin,
      destination: context?.destination,
      textHint: `${seg} ${context?.textHint || ''}`,
    };

    if (nums.length > 0) {
      const firstInsp = inspectPhoneWithCountryCode(nums[0], segCtx);
      if (hasWaLabel && hasViberLabel) {
        if (!result.whatsapp) result.whatsapp = recordPhone('WhatsApp', firstInsp);
        if (!result.viber) result.viber = firstInsp.ambiguous ? '' : firstInsp.normalized;
      } else if (hasWaLabel) {
        if (!result.whatsapp) result.whatsapp = recordPhone('WhatsApp', firstInsp);
      } else if (hasViberLabel) {
        if (!result.viber) result.viber = recordPhone('Viber', firstInsp);
      }
      if (hasPhoneLabel && !result.phone) {
        result.phone = recordPhone('Phone', firstInsp);
      }
    }
  }

  // Handle cross-channel references like "same number for WhatsApp and Viber"
  if (/(same|all|both|တူတူ|အတူတူ|ဖုန်းနံပါတ်အတိုင်း)/i.test(normalizedDigitsText)) {
    const anchor = result.phone || result.whatsapp || result.viber;
    if (anchor) {
      if (/(whatsapp|\bwa\b)/i.test(normalizedDigitsText) && !result.whatsapp) {
        result.whatsapp = anchor;
      }
      if (/(viber|\bvb\b)/i.test(normalizedDigitsText) && !result.viber) {
        result.viber = anchor;
      }
      if (/(phone|\bph\b|call|ဖုန်း)/i.test(normalizedDigitsText) && !result.phone) {
        result.phone = anchor;
      }
    }
  }

  // Standalone unlabeled phone fallback
  if (!result.phone && !result.whatsapp && !result.viber) {
    const standalone = normalizedDigitsText.match(PHONE_TOKEN_RE);
    if (standalone) {
      for (const candidate of standalone) {
        if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(candidate.trim())) continue;
        const insp = inspectPhoneWithCountryCode(candidate, context);
        if (insp.ambiguous || insp.normalized) {
          result.phone = recordPhone('Phone', insp);
          break;
        }
      }
    }
  }

  return result;
}

export function normalizeContactBundle(
  explicit: {
    phone?: unknown;
    whatsapp?: unknown;
    viber?: unknown;
    telegram?: unknown;
    facebook?: unknown;
  },
  fallbackText: string = '',
  context?: PhoneNormalizeContext
): ExtractedContactBundle {
  const extracted = fallbackText
    ? extractContactsFromText(fallbackText, context)
    : {
        phone: '',
        whatsapp: '',
        viber: '',
        telegram: '',
        facebook: '',
        inferredContacts: [],
        ambiguousContacts: [],
      };

  const inferredContacts: string[] = [];
  const ambiguousContacts: string[] = [];

  const resolveChannel = (
    channel: 'Phone' | 'WhatsApp' | 'Viber',
    rawVal: string,
    fallbackVal: string
  ): string => {
    if (!rawVal) return fallbackVal;
    const insp = inspectPhoneWithCountryCode(rawVal, context);
    if (insp.ambiguous) {
      ambiguousContacts.push(`${channel}: ${rawVal}`);
      return '';
    }
    if (insp.inferredCountry) {
      inferredContacts.push(`${channel}: ${insp.raw} → ${insp.normalized} (${insp.countryLabel || 'inferred'})`);
    }
    return insp.normalized;
  };

  const phoneRaw = cleanSingleLine(explicit.phone, 80);
  const waRaw = cleanSingleLine(explicit.whatsapp, 80);
  const viberRaw = cleanSingleLine(explicit.viber, 80);
  const tgRaw = cleanSingleLine(explicit.telegram, 80);
  const fbRaw = cleanSingleLine(explicit.facebook, 200);

  const phone = resolveChannel('Phone', phoneRaw, extracted.phone);
  const whatsapp = resolveChannel('WhatsApp', waRaw, extracted.whatsapp);
  const viber = resolveChannel('Viber', viberRaw, extracted.viber);
  const telegram = tgRaw ? normalizeTelegramContact(tgRaw) : extracted.telegram;

  let facebook = extracted.facebook;
  let malformedFacebook = extracted.malformedFacebook;
  if (fbRaw) {
    const fbCheck = inspectFacebookContact(fbRaw);
    if (fbCheck.status === 'valid') {
      facebook = fbCheck.normalized;
      malformedFacebook = undefined;
    } else if (fbCheck.status === 'malformed') {
      facebook = '';
      malformedFacebook = fbRaw;
    }
  }

  // Merge unique fallback notes for channels that came from fallback extraction
  for (const inf of extracted.inferredContacts) {
    if (
      (inf.startsWith('Phone:') && !phoneRaw) ||
      (inf.startsWith('WhatsApp:') && !waRaw) ||
      (inf.startsWith('Viber:') && !viberRaw)
    ) {
      inferredContacts.push(inf);
    }
  }
  for (const amb of extracted.ambiguousContacts) {
    if (
      (amb.startsWith('Phone:') && !phoneRaw) ||
      (amb.startsWith('WhatsApp:') && !waRaw) ||
      (amb.startsWith('Viber:') && !viberRaw)
    ) {
      ambiguousContacts.push(amb);
    }
  }

  return {
    phone,
    whatsapp,
    viber,
    telegram,
    facebook,
    inferredContacts: Array.from(new Set(inferredContacts)),
    ambiguousContacts: Array.from(new Set(ambiguousContacts)),
    malformedFacebook,
  };
}

export interface ParsedLocationResult {
  city: string;
  country: string;
  ambiguous: boolean;
  possibleCountries?: string[];
}

export function parseLocationPair(raw: string): ParsedLocationResult {
  const cleaned = cleanSingleLine(raw, 160);
  if (!cleaned) return { city: '', country: '', ambiguous: false };

  const commaParts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (commaParts.length >= 2) {
    const cityPart = commaParts[0].slice(0, 100);
    const countryPart = commaParts.slice(1).join(', ').slice(0, 100);
    const knownCity = KNOWN_CITY_COUNTRIES[cityPart.toLowerCase()];
    return {
      city: knownCity ? knownCity.city : cityPart,
      country: countryPart,
      ambiguous: false,
    };
  }

  // Handle "Yangon / RGN", "CDG / Paris 18e", "Paris 18e"
  const slashParts = cleaned.split('/').map((s) => s.trim()).filter(Boolean);
  for (const seg of slashParts) {
    const segLower = seg.toLowerCase();
    if (KNOWN_CITY_COUNTRIES[segLower]) {
      return { ...KNOWN_CITY_COUNTRIES[segLower], ambiguous: false };
    }
    const strippedArrondissement = segLower
      .replace(/\s+\d{1,2}(?:e|er|eme|st|nd|rd|th)?$/i, '')
      .trim();
    if (KNOWN_CITY_COUNTRIES[strippedArrondissement]) {
      return { ...KNOWN_CITY_COUNTRIES[strippedArrondissement], ambiguous: false };
    }
  }

  const key = cleaned.toLowerCase();
  const known = KNOWN_CITY_COUNTRIES[key];
  if (known) {
    return { ...known, ambiguous: false };
  }

  // Strip parentheses e.g. "Bangkok (BKK)" or French arrondissement suffix "Paris 18e"
  const withoutParens = cleaned
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+\d{1,2}(?:e|er|eme)$/i, '')
    .trim();
  const knownWithoutParens = KNOWN_CITY_COUNTRIES[withoutParens.toLowerCase()];
  if (knownWithoutParens) {
    return { ...knownWithoutParens, ambiguous: false };
  }

  // Check multi-country ambiguous city names
  const ambiguousOptions = AMBIGUOUS_CITY_OPTIONS[withoutParens.toLowerCase()];
  if (ambiguousOptions) {
    return {
      city: (withoutParens || cleaned).slice(0, 100),
      country: 'International',
      ambiguous: true,
      possibleCountries: ambiguousOptions,
    };
  }

  return {
    city: (withoutParens || cleaned).slice(0, 100),
    country: 'International',
    ambiguous: true,
  };
}

export interface CreateTripValidationResult {
  draft?: PendingTripDraft;
  missing: string[];
  invalid: string[];
  needsConfirmation: string[];
  preview?: {
    origin: string;
    destination: string;
    travelDate: string;
    dropOffLastDay: string;
    arrivalDate: string;
    derivedDates: boolean;
    contacts: ExtractedContactBundle;
  };
}

export function validateCreateTripArgs(
  rawArgs: unknown,
  todayIso: string = getTodayIsoDate(),
  fallbackUserText: string = ''
): CreateTripValidationResult {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const missing: string[] = [];
  const invalid: string[] = [];
  const needsConfirmation: string[] = [];

  const origin = cleanSingleLine(args.origin, 160);
  const destination = cleanSingleLine(args.destination, 160);
  const travelDate = cleanSingleLine(args.travelDate, 40);
  const rawDropOff = cleanSingleLine(args.dropOffLastDay, 40);
  const rawArrival = cleanSingleLine(args.arrivalDate, 40);
  const notes = cleanMultilineText(args.notes, 2000);
  const userConfirmed = args.userConfirmed === true;

  let availableWeight = NaN;
  if (typeof args.availableWeight === 'number') {
    availableWeight = args.availableWeight;
  } else if (typeof args.availableWeight === 'string' && args.availableWeight.trim()) {
    const parsed = Number(normalizeUnicodeDigits(args.availableWeight).replace(/[^0-9.]/g, ''));
    availableWeight = parsed;
  }

  if (!origin) missing.push('origin');
  if (!destination) missing.push('destination');

  let travelDateValid = false;
  if (!travelDate) {
    missing.push('travelDate');
  } else if (!isValidIsoCalendarDate(travelDate)) {
    invalid.push('travelDate (must be a valid YYYY-MM-DD date)');
  } else if (travelDate < todayIso) {
    invalid.push(`travelDate (must be today ${todayIso} or a future date)`);
  } else {
    travelDateValid = true;
  }

  if (args.availableWeight === undefined || args.availableWeight === null || args.availableWeight === '') {
    missing.push('availableWeight');
  } else if (!Number.isFinite(availableWeight)) {
    invalid.push('availableWeight (must be a number in kg)');
  } else if (availableWeight < MIN_TRIP_WEIGHT_KG || availableWeight > MAX_TRIP_WEIGHT_KG) {
    invalid.push(`availableWeight (must be between ${MIN_TRIP_WEIGHT_KG} and ${MAX_TRIP_WEIGHT_KG} kg)`);
  }

  const originLoc = parseLocationPair(origin);
  const destLoc = parseLocationPair(destination);

  if (origin && destination) {
    if (originLoc.city && destLoc.city && originLoc.city.toLowerCase() === destLoc.city.toLowerCase()) {
      invalid.push('destination (must be different from origin)');
    }
  }

  // Country & city ambiguity gate
  if (origin && originLoc.ambiguous && !userConfirmed) {
    const choices = originLoc.possibleCountries ? ` (${originLoc.possibleCountries.join(' / ')})` : '';
    needsConfirmation.push(`origin country for "${originLoc.city}"${choices}`);
  }
  if (destination && destLoc.ambiguous && !userConfirmed) {
    const choices = destLoc.possibleCountries ? ` (${destLoc.possibleCountries.join(' / ')})` : '';
    needsConfirmation.push(`destination country for "${destLoc.city}"${choices}`);
  }

  // Date math: drop_off_last_day = travelDate - 1 day, arrival_date = travelDate + 2 days
  let dropOffLastDay = rawDropOff;
  let arrivalDate = rawArrival;
  let derivedDates = false;

  if (travelDateValid) {
    if (!dropOffLastDay) {
      dropOffLastDay = addIsoDays(travelDate, -1);
      derivedDates = true;
    } else if (!isValidIsoCalendarDate(dropOffLastDay)) {
      invalid.push('dropOffLastDay (must be a valid YYYY-MM-DD date)');
    }

    if (!arrivalDate) {
      arrivalDate = addIsoDays(travelDate, 2);
      derivedDates = true;
    } else if (!isValidIsoCalendarDate(arrivalDate)) {
      invalid.push('arrivalDate (must be a valid YYYY-MM-DD date)');
    }

    if (dropOffLastDay && isValidIsoCalendarDate(dropOffLastDay)) {
      if (dropOffLastDay > travelDate) {
        invalid.push(`dropOffLastDay (${dropOffLastDay}) cannot be after departure date (${travelDate})`);
      } else if (dropOffLastDay < todayIso) {
        invalid.push(
          `dropOffLastDay (${dropOffLastDay}) falls in the past — please adjust departure or confirm a valid drop-off date on/after ${todayIso}`
        );
      }
    }
    if (arrivalDate && isValidIsoCalendarDate(arrivalDate) && arrivalDate < travelDate) {
      invalid.push(`arrivalDate (${arrivalDate}) cannot be earlier than departure date (${travelDate})`);
    }
  }

  // Contact rules (mandatory at least 1 + strict Facebook + country/area code gate)
  const combinedText = [fallbackUserText, notes].filter(Boolean).join('\n');
  const contacts = normalizeContactBundle(
    {
      phone: args.phone,
      whatsapp: args.whatsapp,
      viber: args.viber,
      telegram: args.telegram,
      facebook: args.facebook,
    },
    combinedText,
    {
      origin: `${originLoc.city} ${originLoc.country}`,
      destination: `${destLoc.city} ${destLoc.country}`,
      textHint: combinedText,
    }
  );

  if (contacts.malformedFacebook) {
    invalid.push(
      `facebook link "${contacts.malformedFacebook}" is incomplete or not a valid Facebook URL — please re-enter a valid Facebook profile, post, or page URL`
    );
  }

  if (contacts.ambiguousContacts.length > 0) {
    for (const amb of contacts.ambiguousContacts) {
      invalid.push(
        `cannot reliably determine country/area code for ${amb} — please include the full international dial code (e.g. +95, +66, +33, +1)`
      );
    }
  }

  const hasAnyContact = Boolean(
    contacts.phone || contacts.whatsapp || contacts.viber || contacts.telegram || contacts.facebook
  );
  if (!hasAnyContact) {
    missing.push('at least one contact method (WhatsApp, Viber, Telegram, Facebook URL, or Phone)');
  }

  // Confirmation gate for derived dates or inferred phone country codes
  if (!userConfirmed) {
    if (derivedDates && travelDateValid && dropOffLastDay && arrivalDate) {
      needsConfirmation.push(
        `derived dates — Departure: ${travelDate} → Drop-off last day: ${dropOffLastDay}, Arrival: ${arrivalDate}`
      );
    }
    for (const inf of contacts.inferredContacts) {
      needsConfirmation.push(`inferred country code — ${inf}`);
    }
  }

  const resolvedOriginStr = originLoc.country !== 'International' ? `${originLoc.city}, ${originLoc.country}` : originLoc.city;
  const resolvedDestStr = destLoc.country !== 'International' ? `${destLoc.city}, ${destLoc.country}` : destLoc.city;

  const preview = travelDateValid
    ? {
        origin: resolvedOriginStr,
        destination: resolvedDestStr,
        travelDate,
        dropOffLastDay,
        arrivalDate,
        derivedDates,
        contacts,
      }
    : undefined;

  if (missing.length > 0 || invalid.length > 0 || needsConfirmation.length > 0) {
    return { missing, invalid, needsConfirmation, preview };
  }

  const roundedWeight = Math.round(availableWeight * 10) / 10;

  return {
    missing: [],
    invalid: [],
    needsConfirmation: [],
    preview,
    draft: {
      origin: resolvedOriginStr,
      destination: resolvedDestStr,
      departureCity: originLoc.city,
      departureCountry: originLoc.country,
      arrivalCity: destLoc.city,
      arrivalCountry: destLoc.country,
      travelDate,
      dropOffLastDay,
      arrivalDate,
      availableWeight: roundedWeight,
      notes: notes || `Flying from ${originLoc.city} to ${destLoc.city} with ${roundedWeight} kg available.`,
      phone: contacts.phone,
      whatsapp: contacts.whatsapp,
      viber: contacts.viber,
      telegram: contacts.telegram,
      facebook: contacts.facebook,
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
    return `အောက်ပါ ခရီးစဉ်အချက်အလက်များကို စစ်ဆေးပြီး "Confirm & Post Trip" ခလုတ်ကို နှိပ်၍ တင်နိုင်ပါပြီ။\n• လမ်းကြောင်း: ${draft.departureCity} → ${draft.arrivalCity}\n• ထွက်ခွာမည့်ရက်: ${draft.travelDate} (ပစ္စည်းနောက်ဆုံးပေးရန်: ${draft.dropOffLastDay}, ရောက်ရှိမည့်ရက်: ${draft.arrivalDate})\n• လက်ခံနိုင်သော အလေးချိန်: ${draft.availableWeight} kg`;
  }
  return `Your trip listing is ready below. Departure: ${draft.travelDate} → Drop-off last day: ${draft.dropOffLastDay}, Arrival: ${draft.arrivalDate}. Please click "Confirm & Post Trip" to publish it.`;
}

export function sanitizeSearchTripsArgs(rawArgs: unknown): TripSearchQuery {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const origin = cleanSingleLine(args.origin, 120);
  const destination = cleanSingleLine(args.destination, 120);
  const rawDate = cleanSingleLine(args.travelDate, 40);
  const keyword = cleanSingleLine(args.keyword, 120);

  let minWeightKg: number | undefined;
  if (typeof args.minWeightKg === 'number' && Number.isFinite(args.minWeightKg)) {
    minWeightKg = args.minWeightKg;
  } else if (typeof args.minWeightKg === 'string' && args.minWeightKg.trim()) {
    const parsed = Number(normalizeUnicodeDigits(args.minWeightKg).replace(/[^0-9.]/g, ''));
    if (Number.isFinite(parsed)) minWeightKg = parsed;
  }

  const rawFee = cleanSingleLine(args.serviceFeeType, 40).toLowerCase();
  const serviceFeeType: TripSearchQuery['serviceFeeType'] =
    rawFee === 'free' || rawFee === 'voluntary_tip' || rawFee === 'shared_cost'
      ? rawFee
      : undefined;

  const query: TripSearchQuery = {};
  if (origin) query.origin = origin;
  if (destination) query.destination = destination;
  if (rawDate && isValidIsoCalendarDate(rawDate)) {
    query.travelDate = rawDate;
  }
  if (typeof minWeightKg === 'number' && minWeightKg > 0 && minWeightKg <= MAX_TRIP_WEIGHT_KG) {
    query.minWeightKg = Math.round(minWeightKg * 10) / 10;
  }
  if (serviceFeeType) query.serviceFeeType = serviceFeeType;
  if (keyword) query.keyword = keyword;
  if (args.findIdenticalOrSimilar === true) {
    query.findIdenticalOrSimilar = true;
  }
  return query;
}

export function formatSearchConfirmationReply(
  query: TripSearchQuery,
  preferBurmese: boolean,
  resultCount?: number
): string {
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
  if (typeof query.minWeightKg === 'number') {
    parts.push(`≥ ${query.minWeightKg} kg`);
  }
  if (query.serviceFeeType) {
    parts.push(query.serviceFeeType.replace('_', ' '));
  }
  if (query.keyword) {
    parts.push(`"${query.keyword}"`);
  }
  const summary = parts.join(' · ');

  if (resultCount === 0) {
    if (preferBurmese) {
      return summary
        ? `${summary} အတွက် လက်ရှိကိုက်ညီသော ခရီးစဉ် မတွေ့သေးပါ။ တခြားရက်စွဲ သို့မဟုတ် လမ်းကြောင်းဖြင့် ထပ်မံရှာဖွေနိုင်ပါသည်။`
        : 'လက်ရှိကိုက်ညီသော ခရီးစဉ် မတွေ့သေးပါ။';
    }
    return summary
      ? `No active trips currently match (${summary}). Try broadening the date, weight, or route.`
      : 'No active trips are currently listed matching that criteria.';
  }

  if (preferBurmese) {
    return summary
      ? `${summary} အတွက် ကိုက်ညီသော ခရီးစဉ် ${typeof resultCount === 'number' ? `${resultCount} ခု` : ''} ကို တွေ့ရှိထားပါတယ်:`
      : `လက်ရှိတင်ထားသော ခရီးစဉ် ${typeof resultCount === 'number' ? `${resultCount} ခု` : ''} ကို တွေ့ရှိထားပါတယ်:`;
  }
  return summary
    ? `Found ${typeof resultCount === 'number' ? resultCount : 'matching'} active trip(s) for ${summary}:`
    : `Found ${typeof resultCount === 'number' ? resultCount : 'active'} trip(s) on LuuKyone:`;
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
  cdg: ['paris'],
  ory: ['paris'],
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

function matchesTripKeyword(trip: TripPost, keyword: string): boolean {
  const cleanKw = keyword.trim().toLowerCase();
  if (!cleanKw) return true;

  const haystack = [
    trip.departureCity,
    trip.departureCountry,
    trip.arrivalCity,
    trip.arrivalCountry,
    trip.announcement,
    trip.dropOffLocationNote,
    trip.pickUpLocationNote,
    trip.feeDescription,
    trip.flightNumber,
    trip.traveler?.name,
    ...(Array.isArray(trip.acceptedItems) ? trip.acceptedItems : []),
    trip.contacts?.phone,
    trip.contacts?.whatsapp,
    trip.contacts?.viber,
    trip.contacts?.telegram,
    trip.contacts?.facebook,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (haystack.includes(cleanKw)) return true;
  const tokens = cleanKw.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length > 1) {
    return tokens.every((tok) => haystack.includes(tok));
  }
  return false;
}

function isActiveNonExpiredTrip(trip: TripPost, todayIso: string): boolean {
  if (!trip || trip.status !== 'active') return false;
  const latestDate = trip.checkOutDate || trip.lastDropOffDate || trip.departureDate || '';
  if (latestDate && ISO_DATE_RE.test(latestDate) && latestDate < todayIso) {
    return false;
  }
  return true;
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
  const minWeight = typeof query.minWeightKg === 'number' && Number.isFinite(query.minWeightKg) ? query.minWeightKg : 0;
  const feeFilter = query.serviceFeeType;
  const kwFilter = (query.keyword || '').trim();

  const matches = trips.filter((trip) => {
    if (!isActiveNonExpiredTrip(trip, todayIso)) return false;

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

    if (minWeight > 0 && Number(trip.weightAvailableKg || 0) < minWeight) {
      return false;
    }

    if (feeFilter && trip.serviceFeeType !== feeFilter) {
      return false;
    }

    if (kwFilter && !matchesTripKeyword(trip, kwFilter)) {
      return false;
    }

    return true;
  });

  return matches
    .sort((a, b) => (a.lastDropOffDate || '').localeCompare(b.lastDropOffDate || ''))
    .slice(0, Math.max(1, limit));
}

export interface SimilarTripSearchComparison {
  exactMatches: TripPost[];
  sameRouteOtherInfo: TripPost[];
  totalActiveCount: number;
}

/**
 * Finds both exact criteria matches AND same-corridor / similar trips carrying different
 * dates, weights, fee types, announcements, or traveler details so the assistant can
 * compare "identical trips" vs "same trip with other info" dynamically.
 */
export function findSimilarAndIdenticalTrips(
  trips: TripPost[],
  query: TripSearchQuery,
  todayIso: string = getTodayIsoDate(),
  limit: number = 6
): SimilarTripSearchComparison {
  const activePool = trips.filter((t) => isActiveNonExpiredTrip(t, todayIso));
  const exactMatches = filterTripsForAssistant(activePool, query, todayIso, limit);
  const exactIds = new Set(exactMatches.map((t) => t.id));

  const originFilter = (query.origin || '').trim();
  const destFilter = (query.destination || '').trim();
  const kwFilter = (query.keyword || '').trim();

  // Same route corridor (origin+destination if both provided, or single endpoint) with different dates/details
  let sameRouteOtherInfo: TripPost[] = [];
  if (originFilter || destFilter) {
    sameRouteOtherInfo = activePool
      .filter((trip) => {
        if (exactIds.has(trip.id)) return false;
        const okOrigin = originFilter
          ? matchesLocationField(
              originFilter,
              trip.departureCity || '',
              trip.departureCountry || '',
              trip.departureAirportCode
            )
          : true;
        const okDest = destFilter
          ? matchesLocationField(
              destFilter,
              trip.arrivalCity || '',
              trip.arrivalCountry || '',
              trip.arrivalAirportCode
            )
          : true;
        return okOrigin && okDest;
      })
      .sort((a, b) => (a.lastDropOffDate || '').localeCompare(b.lastDropOffDate || ''))
      .slice(0, Math.max(1, limit));
  }

  // If user asked about identical/similar trips without a route or when exact corridor had 0 other hits,
  // also surface partial-route / keyword-related trips or detect duplicate route pairs in activePool
  if (sameRouteOtherInfo.length === 0 && (originFilter || destFilter || kwFilter || query.findIdenticalOrSimilar)) {
    const partialPool = activePool.filter((trip) => {
      if (exactIds.has(trip.id)) return false;
      const matchesOrigin = originFilter
        ? matchesLocationField(originFilter, trip.departureCity || '', trip.departureCountry || '', trip.departureAirportCode)
        : false;
      const matchesDest = destFilter
        ? matchesLocationField(destFilter, trip.arrivalCity || '', trip.arrivalCountry || '', trip.arrivalAirportCode)
        : false;
      const matchesKw = kwFilter ? matchesTripKeyword(trip, kwFilter) : false;
      return matchesOrigin || matchesDest || matchesKw;
    });

    if (partialPool.length > 0) {
      sameRouteOtherInfo = partialPool
        .sort((a, b) => (a.lastDropOffDate || '').localeCompare(b.lastDropOffDate || ''))
        .slice(0, Math.max(1, limit));
    } else if (query.findIdenticalOrSimilar && exactMatches.length === 0) {
      // Detect trips sharing identical city-to-city corridors so assistant can compare them
      const routeCounts = new Map<string, number>();
      for (const t of activePool) {
        const key = `${(t.departureCity || '').toLowerCase()}->${(t.arrivalCity || '').toLowerCase()}`;
        routeCounts.set(key, (routeCounts.get(key) || 0) + 1);
      }
      sameRouteOtherInfo = activePool
        .filter((t) => {
          const key = `${(t.departureCity || '').toLowerCase()}->${(t.arrivalCity || '').toLowerCase()}`;
          return (routeCounts.get(key) || 0) > 1;
        })
        .sort((a, b) => (a.lastDropOffDate || '').localeCompare(b.lastDropOffDate || ''))
        .slice(0, Math.max(1, limit));
    }
  }

  return {
    exactMatches,
    sameRouteOtherInfo,
    totalActiveCount: activePool.length,
  };
}

export interface CompactAssistantTripSummary {
  id: string;
  route: string;
  departureDate: string;
  lastDropOffDate: string;
  arrivalDate: string;
  weightAvailableKg: number;
  serviceFeeType: string;
  feeDescription: string;
  travelerName: string;
  isVerified: boolean;
  flightNumber?: string;
  announcement: string;
  dropOffLocationNote: string;
  acceptedItems: string[];
  contactChannels: string[];
  status: string;
}

export function summarizeTripForAssistant(trip: TripPost): CompactAssistantTripSummary {
  const contactChannels: string[] = [];
  if (trip.contacts?.whatsapp) contactChannels.push('WhatsApp');
  if (trip.contacts?.viber) contactChannels.push('Viber');
  if (trip.contacts?.telegram) contactChannels.push('Telegram');
  if (trip.contacts?.facebook) contactChannels.push('Facebook');
  if (trip.contacts?.phone) contactChannels.push('Phone');

  return {
    id: trip.id,
    route: `${trip.departureCity}, ${trip.departureCountry} -> ${trip.arrivalCity}, ${trip.arrivalCountry}`,
    departureDate: trip.departureDate || trip.lastDropOffDate || '',
    lastDropOffDate: trip.lastDropOffDate || '',
    arrivalDate: trip.arrivalDate || trip.checkOutDate || '',
    weightAvailableKg: trip.weightAvailableKg,
    serviceFeeType: trip.serviceFeeType,
    feeDescription: (trip.feeDescription || '').slice(0, 120),
    travelerName: trip.traveler?.name || 'LuuKyone Traveler',
    isVerified: Boolean(trip.traveler?.isVerified || trip.traveler?.isGoogleVerified),
    ...(trip.flightNumber ? { flightNumber: trip.flightNumber } : {}),
    announcement: (trip.announcement || '').slice(0, 220),
    dropOffLocationNote: (trip.dropOffLocationNote || '').slice(0, 140),
    acceptedItems: Array.isArray(trip.acceptedItems) ? trip.acceptedItems.slice(0, 6) : [],
    contactChannels,
    status: trip.status,
  };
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

  const ctx: PhoneNormalizeContext = {
    origin: `${draft.departureCity} ${draft.departureCountry}`,
    destination: `${draft.arrivalCity} ${draft.arrivalCountry}`,
  };

  const whatsapp = normalizePhoneWithCountryCode(draft.whatsapp || user.contacts?.whatsapp || '', ctx).slice(0, 80);
  const viber = normalizePhoneWithCountryCode(draft.viber || user.contacts?.viber || '', ctx).slice(0, 80);
  const phone = normalizePhoneWithCountryCode(draft.phone || user.contacts?.phone || '', ctx).slice(0, 80);
  const telegram = normalizeTelegramContact(draft.telegram || user.contacts?.telegram || '').slice(0, 80);
  const facebook = normalizeFacebookContact(draft.facebook || user.contacts?.facebook || '').slice(0, 200);

  const preferred: 'whatsapp' | 'viber' | 'telegram' | 'facebook' | 'phone' | 'any' = whatsapp
    ? 'whatsapp'
    : viber
      ? 'viber'
      : facebook
        ? 'facebook'
        : telegram
          ? 'telegram'
          : phone
            ? 'phone'
            : (user.contacts?.preferred || 'any');

  const contacts = {
    whatsapp,
    viber,
    telegram,
    facebook,
    phone,
    preferred,
  };

  const dropOffLastDay = draft.dropOffLastDay || addIsoDays(draft.travelDate, -1) || draft.travelDate;
  const arrivalDate = draft.arrivalDate || addIsoDays(draft.travelDate, 2) || draft.travelDate;

  return {
    id: safeId,
    userId: safeUid,
    departureCity: draft.departureCity.trim().slice(0, 100),
    departureCountry: (draft.departureCountry || 'International').trim().slice(0, 100),
    arrivalCity: draft.arrivalCity.trim().slice(0, 100),
    arrivalCountry: (draft.arrivalCountry || 'International').trim().slice(0, 100),
    departureDate: draft.travelDate,
    arrivalDate,
    lastDropOffDate: dropOffLastDay,
    checkOutDate: arrivalDate,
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
