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
  telegram?: string;
  facebook?: string;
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
  perth: { city: 'Perth', country: 'Australia' },
  'new york': { city: 'New York', country: 'United States' },
  'los angeles': { city: 'Los Angeles', country: 'United States' },
  'san francisco': { city: 'San Francisco', country: 'United States' },
  toronto: { city: 'Toronto', country: 'Canada' },
  vancouver: { city: 'Vancouver', country: 'Canada' },
  doha: { city: 'Doha', country: 'Qatar' },
  hanoi: { city: 'Hanoi', country: 'Vietnam' },
  'ho chi minh': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'ho chi minh city': { city: 'Ho Chi Minh City', country: 'Vietnam' },
  'phnom penh': { city: 'Phnom Penh', country: 'Cambodia' },
  jakarta: { city: 'Jakarta', country: 'Indonesia' },
  manila: { city: 'Manila', country: 'Philippines' },
  beijing: { city: 'Beijing', country: 'China' },
  shanghai: { city: 'Shanghai', country: 'China' },
  guangzhou: { city: 'Guangzhou', country: 'China' },
  kunming: { city: 'Kunming', country: 'China' },
  paris: { city: 'Paris', country: 'France' },
  berlin: { city: 'Berlin', country: 'Germany' },
  frankfurt: { city: 'Frankfurt', country: 'Germany' },
  amsterdam: { city: 'Amsterdam', country: 'Netherlands' },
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
      'thailand', 'thai', 'bangkok', 'bkk', 'chiang mai', 'mae sot', 'phuket',
      'pattaya', 'th', 'cnx', 'ထိုင်း', 'ဘန်ကောက်', 'ချင်းမိုင်', 'မဲဆောက်',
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
    iso: 'US',
    dial: '1',
    country: 'United States',
    stripTrunkZero: false,
    aliases: [
      'united states', 'usa', 'us', 'america', 'los angeles', 'new york', 'san francisco',
      'washington', 'la', 'lax', 'nyc', 'sfo', 'canada', 'toronto', 'vancouver',
    ],
  },
  {
    iso: 'GB',
    dial: '44',
    country: 'United Kingdom',
    stripTrunkZero: true,
    aliases: ['united kingdom', 'uk', 'england', 'london', 'manchester', 'gb', 'lhr'],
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
    aliases: ['germany', 'frankfurt', 'berlin', 'de', 'fra', 'ဂျာမနီ'],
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
    aliases: ['vietnam', 'hanoi', 'ho chi minh', 'vn', 'ဗီယက်နမ်'],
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
    aliases: ['qatar', 'doha', 'qa'],
  },
  {
    iso: 'FR',
    dial: '33',
    country: 'France',
    stripTrunkZero: true,
    aliases: ['france', 'paris', 'fr'],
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
      if (alias.length <= 2) {
        return new RegExp(`(?:^|[^a-z0-9])${alias}(?:$|[^a-z0-9])`, 'i').test(lower);
      }
      return new RegExp(`(?:^|[^a-z0-9])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i').test(lower);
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

function stripRedundantTrunkZeroFromIntlDigits(digits: string): string {
  // Check 3-digit dial codes first, then 2-digit, then 1-digit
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
 * Intelligently detects country dial codes and normalizes local/Burmese/international
 * phone numbers into E.164 format (+<country><subscriber>) for Phone, WhatsApp, and Viber.
 */
export function normalizePhoneWithCountryCode(
  raw: string | undefined | null,
  context?: PhoneNormalizeContext
): string {
  if (!raw || typeof raw !== 'string') return '';
  const ascii = normalizeUnicodeDigits(raw).trim();
  if (!ascii) return '';

  // Inline hint inside the phone field itself (e.g. "(Thai) 0812345678", "MM 0979...")
  const inlineHints = detectMentionedDialRules(ascii);
  const routeHints = detectMentionedDialRules(
    `${context?.origin || ''} ${context?.destination || ''}`
  );
  const textHints = detectMentionedDialRules(context?.textHint || '');

  // Detect explicit international prefix (+ or 00)
  const hasPlus = ascii.startsWith('+') || /(?:^|\s)\+\d/.test(ascii);
  const rawDigitsOnly = ascii.replace(/[^0-9]/g, '');
  if (!rawDigitsOnly || rawDigitsOnly.length < 6 || rawDigitsOnly.length > 17) {
    return cleanSingleLine(ascii, 40);
  }

  if (hasPlus) {
    const normalized = stripRedundantTrunkZeroFromIntlDigits(rawDigitsOnly);
    return normalized.length >= 7 && normalized.length <= 15 ? `+${normalized}` : `+${normalized.slice(0, 15)}`;
  }

  if (ascii.replace(/[\s\-()]/g, '').startsWith('00') && rawDigitsOnly.length >= 9) {
    const without00 = stripRedundantTrunkZeroFromIntlDigits(rawDigitsOnly.slice(2));
    return `+${without00.slice(0, 15)}`;
  }

  // Detect un-prefixed country codes already typed without `+`
  if (
    /^95(9\d{7,9}|[12]\d{6,8})$/.test(rawDigitsOnly) ||
    /^66([689]\d{8}|2\d{7})$/.test(rawDigitsOnly) ||
    /^65([689]\d{7})$/.test(rawDigitsOnly) ||
    /^60(1\d{8,9}|3\d{8})$/.test(rawDigitsOnly) ||
    /^81([789]0\d{8}|3\d{8})$/.test(rawDigitsOnly) ||
    /^82(10\d{7,8})$/.test(rawDigitsOnly) ||
    /^886(9\d{8})$/.test(rawDigitsOnly) ||
    /^852([569]\d{7})$/.test(rawDigitsOnly) ||
    /^971(5\d{8})$/.test(rawDigitsOnly) ||
    /^44(7\d{9})$/.test(rawDigitsOnly) ||
    /^61(4\d{8})$/.test(rawDigitsOnly) ||
    /^49(1[567]\d{8,9})$/.test(rawDigitsOnly) ||
    /^1([2-9]\d{9})$/.test(rawDigitsOnly)
  ) {
    return `+${rawDigitsOnly}`;
  }

  // Distinct local carrier patterns (high confidence even without country label)
  const allHints = [...inlineHints, ...routeHints, ...textHints];
  const hasIso = (iso: string) => allHints.some((h) => h.iso === iso);
  const inlineHasIso = (iso: string) => inlineHints.some((h) => h.iso === iso);

  // Thai 06x / 08x (10 digits)
  if (/^0[68]\d{8}$/.test(rawDigitsOnly)) {
    return `+66${rawDigitsOnly.slice(1)}`;
  }
  // 09xxxxxxxx: Myanmar vs Thailand vs Taiwan vs Philippines
  if (/^09\d{7,9}$/.test(rawDigitsOnly)) {
    if (rawDigitsOnly.length === 10 && inlineHasIso('TH')) {
      return `+66${rawDigitsOnly.slice(1)}`;
    }
    if (rawDigitsOnly.length === 10 && inlineHasIso('TW')) {
      return `+886${rawDigitsOnly.slice(1)}`;
    }
    if (rawDigitsOnly.length === 11 && inlineHasIso('PH')) {
      return `+63${rawDigitsOnly.slice(1)}`;
    }
    // If inline didn't specify Thai/TW/PH and there is Burmese script or Myanmar route context (or general 09 SE Asia), prefer Myanmar +95
    if (
      rawDigitsOnly.length === 10 &&
      hasIso('TH') &&
      !hasIso('MM') &&
      !containsBurmese(raw)
    ) {
      return `+66${rawDigitsOnly.slice(1)}`;
    }
    if (rawDigitsOnly.length === 10 && hasIso('TW') && !hasIso('MM')) {
      return `+886${rawDigitsOnly.slice(1)}`;
    }
    return `+95${rawDigitsOnly.slice(1)}`;
  }

  // Singapore vs Hong Kong 8-digit mobile/landline
  if (/^[5689]\d{7}$/.test(rawDigitsOnly)) {
    if (inlineHasIso('HK') || (hasIso('HK') && !hasIso('SG') && /^[569]\d{7}$/.test(rawDigitsOnly))) {
      return `+852${rawDigitsOnly}`;
    }
    if (/^[689]\d{7}$/.test(rawDigitsOnly)) {
      return `+65${rawDigitsOnly}`;
    }
  }

  // South Korea 010 vs Malaysia 01x
  if (/^010\d{7,8}$/.test(rawDigitsOnly)) {
    if (inlineHasIso('KR') || (hasIso('KR') && !inlineHasIso('MY'))) {
      return `+82${rawDigitsOnly.slice(1)}`;
    }
    if (inlineHasIso('MY') || hasIso('MY')) {
      return `+60${rawDigitsOnly.slice(1)}`;
    }
    if (rawDigitsOnly.length === 11) {
      return `+82${rawDigitsOnly.slice(1)}`;
    }
  }
  if (/^01\d{8,9}$/.test(rawDigitsOnly)) {
    return `+60${rawDigitsOnly.slice(1)}`;
  }

  // Japan 070 / 080 / 090 (11 digits)
  if (/^0[789]0\d{8}$/.test(rawDigitsOnly)) {
    return `+81${rawDigitsOnly.slice(1)}`;
  }

  // UK mobile 07xxxxxxxxx (11 digits)
  if (/^07\d{9}$/.test(rawDigitsOnly)) {
    return `+44${rawDigitsOnly.slice(1)}`;
  }

  // Australia mobile 04xxxxxxxx (10 digits)
  if (/^04\d{8}$/.test(rawDigitsOnly)) {
    return `+61${rawDigitsOnly.slice(1)}`;
  }

  // UAE mobile 05xxxxxxxx (10 digits)
  if (/^05[024568]\d{7}$/.test(rawDigitsOnly)) {
    return `+971${rawDigitsOnly.slice(1)}`;
  }

  // US / Canada 10-digit NANP when US/CA context exists
  if (/^[2-9]\d{9}$/.test(rawDigitsOnly) && hasIso('US')) {
    return `+1${rawDigitsOnly}`;
  }

  // Explicit inline country rule fallback (e.g. "MM 9791234567" or "Bangkok 021234567")
  const primaryHint = inlineHints[0] || (routeHints.length === 1 ? routeHints[0] : textHints[0]);
  if (primaryHint) {
    const body =
      primaryHint.stripTrunkZero && rawDigitsOnly.startsWith('0')
        ? rawDigitsOnly.slice(1)
        : rawDigitsOnly;
    if (body.length >= 6 && primaryHint.dial.length + body.length <= 15) {
      return `+${primaryHint.dial}${body}`;
    }
  }

  // Fallback: Myanmar 9xxxxxxxx (9 digits starting with 9 without 0)
  if (/^9\d{8,9}$/.test(rawDigitsOnly)) {
    return `+95${rawDigitsOnly}`;
  }

  return cleanSingleLine(ascii, 40);
}

/**
 * Normalizes Facebook profile links or handles into a safe canonical Facebook URL.
 * Rejects javascript:, data:, or unrelated non-Facebook domains.
 */
export function normalizeFacebookContact(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  let clean = raw.trim().replace(/[),.;]+$/, '');
  if (!clean) return '';

  // Block unsafe schemes explicitly
  if (/^(javascript|data|vbscript|file):/i.test(clean)) {
    return '';
  }

  // Prepend https:// if user wrote facebook.com/... or fb.com/... without protocol
  if (/^(?:www\.|web\.|m\.)?(?:facebook|fb)\.com\//i.test(clean) || /^fb\.me\//i.test(clean)) {
    clean = `https://${clean}`;
  }

  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
      const host = parsed.hostname.toLowerCase();
      if (!ALLOWED_FACEBOOK_HOSTS.has(host)) return '';

      // Strip noisy tracking params while preserving profile.php?id=...
      const trackingParams = ['fbclid', 'mibextid', 'ref', 'refid', '__tn__', 'paipv', 'eav'];
      for (const p of trackingParams) {
        parsed.searchParams.delete(p);
      }
      const cleanUrl = parsed.toString().replace(/\/$/, '');
      return cleanUrl.slice(0, 200);
    } catch {
      return '';
    }
  }

  // Plain handle like "@kyaw.zin" or "kyaw.zin"
  const handle = clean
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/^\/+|\/+$/g, '');
  if (!handle || handle.length < 2) return '';
  return `https://www.facebook.com/${handle}`.slice(0, 200);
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
}

/**
 * Deterministic contact entity extractor (NER) from raw natural language / Burmese text.
 * Distinguishes Phone, WhatsApp, Viber, Telegram, and Facebook profile links, and adds
 * country area codes to numbers automatically.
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
  };
  if (!text || typeof text !== 'string') return result;

  const normalizedDigitsText = normalizeUnicodeDigits(text);

  // 1. Extract Facebook links anywhere in the text
  const fbUrlMatch = normalizedDigitsText.match(
    /(?:https?:\/\/)?(?:www\.|web\.|m\.)?(?:facebook\.com|fb\.com|fb\.me)\/[^\s<>"']+/i
  );
  if (fbUrlMatch) {
    result.facebook = normalizeFacebookContact(fbUrlMatch[0]);
  } else {
    const fbLabeledMatch = normalizedDigitsText.match(
      /(?:facebook|fb(?:\s*acc(?:ount)?|\s*link|\s*page)?|ဖေ့စ်ဘွတ်|ဖေ့စ်ဘုတ်)\s*[:：\-]?\s*([^\n,;]+)/i
    );
    if (fbLabeledMatch) {
      result.facebook = normalizeFacebookContact(fbLabeledMatch[1]);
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

  for (const rawSegment of lines) {
    const seg = rawSegment.trim();
    if (!seg) continue;

    // Look for "same for whatsapp / viber" style phrasing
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
      const normalizedNums = nums
        .map((n) => normalizePhoneWithCountryCode(n, segCtx))
        .filter((n) => n.replace(/[^0-9]/g, '').length >= 7);

      if (normalizedNums.length > 0) {
        const firstNum = normalizedNums[0];
        if (hasWaLabel && hasViberLabel) {
          if (!result.whatsapp) result.whatsapp = firstNum;
          if (!result.viber) result.viber = firstNum;
        } else if (hasWaLabel) {
          if (!result.whatsapp) result.whatsapp = firstNum;
        } else if (hasViberLabel) {
          if (!result.viber) result.viber = firstNum;
        }
        if (hasPhoneLabel && !result.phone) {
          result.phone = firstNum;
        }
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

  // Final unlabeled standalone phone fallback if nothing labeled matched
  if (!result.phone && !result.whatsapp && !result.viber) {
    const standalone = normalizedDigitsText.match(PHONE_TOKEN_RE);
    if (standalone) {
      for (const candidate of standalone) {
        // Avoid accidentally treating dimensions/dates like 2026-12-25 as phone numbers
        if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(candidate.trim())) continue;
        const normalized = normalizePhoneWithCountryCode(candidate, context);
        if (normalized.replace(/[^0-9]/g, '').length >= 8) {
          result.phone = normalized;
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
  const extracted = fallbackText ? extractContactsFromText(fallbackText, context) : {
    phone: '',
    whatsapp: '',
    viber: '',
    telegram: '',
    facebook: '',
  };

  const phoneRaw = cleanSingleLine(explicit.phone, 80);
  const waRaw = cleanSingleLine(explicit.whatsapp, 80);
  const viberRaw = cleanSingleLine(explicit.viber, 80);
  const tgRaw = cleanSingleLine(explicit.telegram, 80);
  const fbRaw = cleanSingleLine(explicit.facebook, 200);

  return {
    phone: phoneRaw ? normalizePhoneWithCountryCode(phoneRaw, context) : extracted.phone,
    whatsapp: waRaw ? normalizePhoneWithCountryCode(waRaw, context) : extracted.whatsapp,
    viber: viberRaw ? normalizePhoneWithCountryCode(viberRaw, context) : extracted.viber,
    telegram: tgRaw ? normalizeTelegramContact(tgRaw) : extracted.telegram,
    facebook: fbRaw ? normalizeFacebookContact(fbRaw) : extracted.facebook,
  };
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
  todayIso: string = getTodayIsoDate(),
  fallbackUserText: string = ''
): CreateTripValidationResult {
  const args = rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const missing: string[] = [];
  const invalid: string[] = [];

  const origin = cleanSingleLine(args.origin, 160);
  const destination = cleanSingleLine(args.destination, 160);
  const travelDate = cleanSingleLine(args.travelDate, 40);
  const notes = cleanMultilineText(args.notes, 2000);

  let availableWeight = NaN;
  if (typeof args.availableWeight === 'number') {
    availableWeight = args.availableWeight;
  } else if (typeof args.availableWeight === 'string' && args.availableWeight.trim()) {
    const parsed = Number(normalizeUnicodeDigits(args.availableWeight).replace(/[^0-9.]/g, ''));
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
