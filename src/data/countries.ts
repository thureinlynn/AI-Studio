export interface CountryOption {
  code: string;
  name: string;
  flag: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'AF', name: 'Afghanistan', flag: '🇦🇫' },
  { code: 'AL', name: 'Albania', flag: '🇦🇱' },
  { code: 'DZ', name: 'Algeria', flag: '🇩🇿' },
  { code: 'AD', name: 'Andorra', flag: '🇦🇩' },
  { code: 'AO', name: 'Angola', flag: '🇦🇴' },
  { code: 'AG', name: 'Antigua and Barbuda', flag: '🇦🇬' },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷' },
  { code: 'AM', name: 'Armenia', flag: '🇦🇲' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'AT', name: 'Austria', flag: '🇦🇹' },
  { code: 'AZ', name: 'Azerbaijan', flag: '🇦🇿' },
  { code: 'BS', name: 'Bahamas', flag: '🇧🇸' },
  { code: 'BH', name: 'Bahrain', flag: '🇧🇭' },
  { code: 'BD', name: 'Bangladesh', flag: '🇧🇩' },
  { code: 'BB', name: 'Barbados', flag: '🇧🇧' },
  { code: 'BY', name: 'Belarus', flag: '🇧🇾' },
  { code: 'BE', name: 'Belgium', flag: '🇧🇪' },
  { code: 'BZ', name: 'Belize', flag: '🇧🇿' },
  { code: 'BJ', name: 'Benin', flag: '🇧🇯' },
  { code: 'BT', name: 'Bhutan', flag: '🇧🇹' },
  { code: 'BO', name: 'Bolivia', flag: '🇧🇴' },
  { code: 'BA', name: 'Bosnia and Herzegovina', flag: '🇧🇦' },
  { code: 'BW', name: 'Botswana', flag: '🇧🇼' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'BN', name: 'Brunei', flag: '🇧🇳' },
  { code: 'BG', name: 'Bulgaria', flag: '🇧🇬' },
  { code: 'BF', name: 'Burkina Faso', flag: '🇧🇫' },
  { code: 'BI', name: 'Burundi', flag: '🇧🇮' },
  { code: 'CV', name: 'Cabo Verde', flag: '🇨🇻' },
  { code: 'KH', name: 'Cambodia', flag: '🇰🇭' },
  { code: 'CM', name: 'Cameroon', flag: '🇨🇲' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'CF', name: 'Central African Republic', flag: '🇨🇫' },
  { code: 'TD', name: 'Chad', flag: '🇹🇩' },
  { code: 'CL', name: 'Chile', flag: '🇨🇱' },
  { code: 'CN', name: 'China', flag: '🇨🇳' },
  { code: 'CO', name: 'Colombia', flag: '🇨🇴' },
  { code: 'KM', name: 'Comoros', flag: '🇰🇲' },
  { code: 'CG', name: 'Congo', flag: '🇨🇬' },
  { code: 'CR', name: 'Costa Rica', flag: '🇨🇷' },
  { code: 'HR', name: 'Croatia', flag: '🇭🇷' },
  { code: 'CU', name: 'Cuba', flag: '🇨🇺' },
  { code: 'CY', name: 'Cyprus', flag: '🇨🇾' },
  { code: 'CZ', name: 'Czechia', flag: '🇨🇿' },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰' },
  { code: 'DJ', name: 'Djibouti', flag: '🇩🇯' },
  { code: 'DM', name: 'Dominica', flag: '🇩🇲' },
  { code: 'DO', name: 'Dominican Republic', flag: '🇩🇴' },
  { code: 'EC', name: 'Ecuador', flag: '🇪🇨' },
  { code: 'EG', name: 'Egypt', flag: '🇪🇬' },
  { code: 'SV', name: 'El Salvador', flag: '🇸🇻' },
  { code: 'GQ', name: 'Equatorial Guinea', flag: '🇬🇶' },
  { code: 'ER', name: 'Eritrea', flag: '🇪🇷' },
  { code: 'EE', name: 'Estonia', flag: '🇪🇪' },
  { code: 'SZ', name: 'Eswatini', flag: '🇸🇿' },
  { code: 'ET', name: 'Ethiopia', flag: '🇪🇹' },
  { code: 'FJ', name: 'Fiji', flag: '🇫🇯' },
  { code: 'FI', name: 'Finland', flag: '🇫🇮' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'GA', name: 'Gabon', flag: '🇬🇦' },
  { code: 'GM', name: 'Gambia', flag: '🇬🇲' },
  { code: 'GE', name: 'Georgia', flag: '🇬🇪' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'GH', name: 'Ghana', flag: '🇬🇭' },
  { code: 'GR', name: 'Greece', flag: '🇬🇷' },
  { code: 'GD', name: 'Grenada', flag: '🇬🇩' },
  { code: 'GT', name: 'Guatemala', flag: '🇬🇹' },
  { code: 'GN', name: 'Guinea', flag: '🇬🇳' },
  { code: 'GW', name: 'Guinea-Bissau', flag: '🇬🇼' },
  { code: 'GY', name: 'Guyana', flag: '🇬🇾' },
  { code: 'HT', name: 'Haiti', flag: '🇭🇹' },
  { code: 'HN', name: 'Honduras', flag: '🇭🇳' },
  { code: 'HK', name: 'Hong Kong', flag: '🇭🇰' },
  { code: 'HU', name: 'Hungary', flag: '🇭🇺' },
  { code: 'IS', name: 'Iceland', flag: '🇮🇸' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
  { code: 'IR', name: 'Iran', flag: '🇮🇷' },
  { code: 'IQ', name: 'Iraq', flag: '🇮🇶' },
  { code: 'IE', name: 'Ireland', flag: '🇮🇪' },
  { code: 'IL', name: 'Israel', flag: '🇮🇱' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
  { code: 'JM', name: 'Jamaica', flag: '🇯🇲' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'JO', name: 'Jordan', flag: '🇯🇴' },
  { code: 'KZ', name: 'Kazakhstan', flag: '🇰🇿' },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: 'KI', name: 'Kiribati', flag: '🇰🇮' },
  { code: 'KW', name: 'Kuwait', flag: '🇰🇼' },
  { code: 'KG', name: 'Kyrgyzstan', flag: '🇰🇬' },
  { code: 'LA', name: 'Laos', flag: '🇱🇦' },
  { code: 'LV', name: 'Latvia', flag: '🇱🇻' },
  { code: 'LB', name: 'Lebanon', flag: '🇱🇧' },
  { code: 'LS', name: 'Lesotho', flag: '🇱🇸' },
  { code: 'LR', name: 'Liberia', flag: '🇱🇷' },
  { code: 'LY', name: 'Libya', flag: '🇱🇾' },
  { code: 'LI', name: 'Liechtenstein', flag: '🇱🇮' },
  { code: 'LT', name: 'Lithuania', flag: '🇱🇹' },
  { code: 'LU', name: 'Luxembourg', flag: '🇱🇺' },
  { code: 'MO', name: 'Macau', flag: '🇲🇴' },
  { code: 'MG', name: 'Madagascar', flag: '🇲🇬' },
  { code: 'MW', name: 'Malawi', flag: '🇲🇼' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾' },
  { code: 'MV', name: 'Maldives', flag: '🇲🇻' },
  { code: 'ML', name: 'Mali', flag: '🇲🇱' },
  { code: 'MT', name: 'Malta', flag: '🇲🇹' },
  { code: 'MH', name: 'Marshall Islands', flag: '🇲🇭' },
  { code: 'MR', name: 'Mauritania', flag: '🇲🇷' },
  { code: 'MU', name: 'Mauritius', flag: '🇲🇺' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'FM', name: 'Micronesia', flag: '🇫🇲' },
  { code: 'MD', name: 'Moldova', flag: '🇲🇩' },
  { code: 'MC', name: 'Monaco', flag: '🇲🇨' },
  { code: 'MN', name: 'Mongolia', flag: '🇲🇳' },
  { code: 'ME', name: 'Montenegro', flag: '🇲🇪' },
  { code: 'MA', name: 'Morocco', flag: '🇲🇦' },
  { code: 'MZ', name: 'Mozambique', flag: '🇲🇿' },
  { code: 'MM', name: 'Myanmar', flag: '🇲🇲' },
  { code: 'NA', name: 'Namibia', flag: '🇳🇦' },
  { code: 'NR', name: 'Nauru', flag: '🇳🇷' },
  { code: 'NP', name: 'Nepal', flag: '🇳🇵' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿' },
  { code: 'NI', name: 'Nicaragua', flag: '🇳🇮' },
  { code: 'NE', name: 'Niger', flag: '🇳🇪' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: 'KP', name: 'North Korea', flag: '🇰🇵' },
  { code: 'MK', name: 'North Macedonia', flag: '🇲🇰' },
  { code: 'NO', name: 'Norway', flag: '🇳🇴' },
  { code: 'OM', name: 'Oman', flag: '🇴🇲' },
  { code: 'PK', name: 'Pakistan', flag: '🇵🇰' },
  { code: 'PW', name: 'Palau', flag: '🇵🇼' },
  { code: 'PS', name: 'Palestine', flag: '🇵🇸' },
  { code: 'PA', name: 'Panama', flag: '🇵🇦' },
  { code: 'PG', name: 'Papua New Guinea', flag: '🇵🇬' },
  { code: 'PY', name: 'Paraguay', flag: '🇵🇾' },
  { code: 'PE', name: 'Peru', flag: '🇵🇪' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
  { code: 'PL', name: 'Poland', flag: '🇵🇱' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹' },
  { code: 'QA', name: 'Qatar', flag: '🇶🇦' },
  { code: 'RO', name: 'Romania', flag: '🇷🇴' },
  { code: 'RU', name: 'Russia', flag: '🇷🇺' },
  { code: 'RW', name: 'Rwanda', flag: '🇷🇼' },
  { code: 'KN', name: 'Saint Kitts and Nevis', flag: '🇰🇳' },
  { code: 'LC', name: 'Saint Lucia', flag: '🇱🇨' },
  { code: 'VC', name: 'Saint Vincent and the Grenadines', flag: '🇻🇨' },
  { code: 'WS', name: 'Samoa', flag: '🇼🇸' },
  { code: 'SM', name: 'San Marino', flag: '🇸🇲' },
  { code: 'ST', name: 'Sao Tome and Principe', flag: '🇸🇹' },
  { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦' },
  { code: 'SN', name: 'Senegal', flag: '🇸🇳' },
  { code: 'RS', name: 'Serbia', flag: '🇷🇸' },
  { code: 'SC', name: 'Seychelles', flag: '🇸🇨' },
  { code: 'SL', name: 'Sierra Leone', flag: '🇸🇱' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
  { code: 'SK', name: 'Slovakia', flag: '🇸🇰' },
  { code: 'SI', name: 'Slovenia', flag: '🇸🇮' },
  { code: 'SB', name: 'Solomon Islands', flag: '🇸🇧' },
  { code: 'SO', name: 'Somalia', flag: '🇸🇴' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'SS', name: 'South Sudan', flag: '🇸🇸' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'LK', name: 'Sri Lanka', flag: '🇱🇰' },
  { code: 'SD', name: 'Sudan', flag: '🇸🇩' },
  { code: 'SR', name: 'Suriname', flag: '🇸🇷' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭' },
  { code: 'SY', name: 'Syria', flag: '🇸🇾' },
  { code: 'TW', name: 'Taiwan', flag: '🇹🇼' },
  { code: 'TJ', name: 'Tajikistan', flag: '🇹🇯' },
  { code: 'TZ', name: 'Tanzania', flag: '🇹🇿' },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭' },
  { code: 'TL', name: 'Timor-Leste', flag: '🇹🇱' },
  { code: 'TG', name: 'Togo', flag: '🇹🇬' },
  { code: 'TO', name: 'Tonga', flag: '🇹🇴' },
  { code: 'TT', name: 'Trinidad and Tobago', flag: '🇹🇹' },
  { code: 'TN', name: 'Tunisia', flag: '🇹🇳' },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷' },
  { code: 'TM', name: 'Turkmenistan', flag: '🇹🇲' },
  { code: 'TV', name: 'Tuvalu', flag: '🇹🇻' },
  { code: 'UG', name: 'Uganda', flag: '🇺🇬' },
  { code: 'UA', name: 'Ukraine', flag: '🇺🇦' },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'UY', name: 'Uruguay', flag: '🇺🇾' },
  { code: 'UZ', name: 'Uzbekistan', flag: '🇺🇿' },
  { code: 'VU', name: 'Vanuatu', flag: '🇻🇺' },
  { code: 'VA', name: 'Vatican City', flag: '🇻🇦' },
  { code: 'VE', name: 'Venezuela', flag: '🇻🇪' },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳' },
  { code: 'YE', name: 'Yemen', flag: '🇾🇪' },
  { code: 'ZM', name: 'Zambia', flag: '🇿🇲' },
  { code: 'ZW', name: 'Zimbabwe', flag: '🇿🇼' },
];

const COUNTRY_ALIASES: Record<string, string> = {
  // UK & territories
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  gbr: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  'great britain': 'United Kingdom',
  britain: 'United Kingdom',
  england: 'United Kingdom',
  scotland: 'United Kingdom',
  wales: 'United Kingdom',
  'northern ireland': 'United Kingdom',
  // US
  us: 'United States',
  usa: 'United States',
  america: 'United States',
  'united states': 'United States',
  'united states of america': 'United States',
  // UAE
  ae: 'United Arab Emirates',
  uae: 'United Arab Emirates',
  emirates: 'United Arab Emirates',
  'united arab emirates': 'United Arab Emirates',
  dubai: 'United Arab Emirates',
  'abu dhabi': 'United Arab Emirates',
  sharjah: 'United Arab Emirates',
  // Asia-Pacific common names & shorthands
  mm: 'Myanmar',
  mmr: 'Myanmar',
  burma: 'Myanmar',
  'myanmar burma': 'Myanmar',
  th: 'Thailand',
  tha: 'Thailand',
  thai: 'Thailand',
  siam: 'Thailand',
  sg: 'Singapore',
  sgp: 'Singapore',
  singapura: 'Singapore',
  my: 'Malaysia',
  mys: 'Malaysia',
  malay: 'Malaysia',
  jp: 'Japan',
  jpn: 'Japan',
  nippon: 'Japan',
  kr: 'South Korea',
  kor: 'South Korea',
  korea: 'South Korea',
  's korea': 'South Korea',
  'south korea': 'South Korea',
  'republic of korea': 'South Korea',
  rok: 'South Korea',
  kp: 'North Korea',
  dprk: 'North Korea',
  'n korea': 'North Korea',
  cn: 'China',
  chn: 'China',
  prc: 'China',
  'mainland china': 'China',
  hk: 'Hong Kong',
  hkg: 'Hong Kong',
  hongkong: 'Hong Kong',
  'hong kong sar': 'Hong Kong',
  mo: 'Macau',
  macao: 'Macau',
  'macau sar': 'Macau',
  tw: 'Taiwan',
  twn: 'Taiwan',
  taipei: 'Taiwan',
  'chinese taipei': 'Taiwan',
  roc: 'Taiwan',
  vn: 'Vietnam',
  vnm: 'Vietnam',
  'viet nam': 'Vietnam',
  la: 'Laos',
  lao: 'Laos',
  'lao pdr': 'Laos',
  kh: 'Cambodia',
  khm: 'Cambodia',
  kampuchea: 'Cambodia',
  id: 'Indonesia',
  idn: 'Indonesia',
  indo: 'Indonesia',
  ph: 'Philippines',
  phl: 'Philippines',
  philippine: 'Philippines',
  pilipinas: 'Philippines',
  bn: 'Brunei',
  'brunei darussalam': 'Brunei',
  in: 'India',
  ind: 'India',
  bharat: 'India',
  au: 'Australia',
  aus: 'Australia',
  nz: 'New Zealand',
  nzl: 'New Zealand',
  // Europe & Middle East common aliases
  nl: 'Netherlands',
  holland: 'Netherlands',
  'the netherlands': 'Netherlands',
  cz: 'Czechia',
  'czech republic': 'Czechia',
  czech: 'Czechia',
  de: 'Germany',
  deu: 'Germany',
  deutschland: 'Germany',
  fr: 'France',
  fra: 'France',
  ch: 'Switzerland',
  che: 'Switzerland',
  swiss: 'Switzerland',
  ru: 'Russia',
  rus: 'Russia',
  'russian federation': 'Russia',
  tr: 'Turkey',
  tur: 'Turkey',
  turkiye: 'Turkey',
  sa: 'Saudi Arabia',
  ksa: 'Saudi Arabia',
  saudi: 'Saudi Arabia',
  qa: 'Qatar',
  qat: 'Qatar',
  doha: 'Qatar',
  tl: 'Timor-Leste',
  'east timor': 'Timor-Leste',
  cv: 'Cabo Verde',
  'cape verde': 'Cabo Verde',
  sz: 'Eswatini',
  swaziland: 'Eswatini',
  mk: 'North Macedonia',
  macedonia: 'North Macedonia',
  va: 'Vatican City',
  'holy see': 'Vatican City',
  ps: 'Palestine',
};

const POPULAR_CARGO_COUNTRY_CODES = [
  'MM', 'TH', 'SG', 'MY', 'JP', 'KR', 'CN', 'VN', 'TW', 'HK',
  'US', 'GB', 'AE', 'AU', 'DE', 'IN', 'CA', 'FR', 'QA', 'ID',
  'PH', 'KH', 'LA', 'BN', 'NZ', 'NL', 'CH', 'IT', 'ES', 'SA',
];

const POPULAR_PRIORITY_MAP = new Map<string, number>(
  POPULAR_CARGO_COUNTRY_CODES.map((code, idx) => [code, POPULAR_CARGO_COUNTRY_CODES.length - idx])
);

const COUNTRY_BY_NAME_LOWER = new Map<string, CountryOption>(
  COUNTRIES.map((c) => [c.name.toLowerCase(), c])
);

const COUNTRY_BY_CODE_LOWER = new Map<string, CountryOption>(
  COUNTRIES.map((c) => [c.code.toLowerCase(), c])
);

const ALIAS_ENTRIES_BY_COUNTRY_CODE: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const [alias, canonical] of Object.entries(COUNTRY_ALIASES)) {
    const country = COUNTRY_BY_NAME_LOWER.get(canonical.toLowerCase());
    if (!country) continue;
    const list = map.get(country.code) || [];
    list.push(alias);
    map.set(country.code, list);
  }
  return map;
})();

import { POPULAR_CITIES } from './cities';

/**
 * Normalizes a country query/label by stripping emoji flags, variation selectors,
 * diacritics, dots inside abbreviations (e.g. "U.S.A." -> "usa"), and extra spaces.
 */
export function normalizeCountryLookupText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\u{1F1E6}-\u{1F1FF}\uFE0F]/gu, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistanceBounded(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  if (al === 0) return bl;
  if (bl === 0) return al;

  let prev = new Array<number>(bl + 1);
  let curr = new Array<number>(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[bl];
}

function buildLookupCandidates(raw: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (val: string) => {
    const clean = normalizeCountryLookupText(val);
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  pushUnique(raw);
  // Handle forms like "Myanmar (Burma)" or "United States (US)"
  const withoutParens = raw.replace(/\([^)]*\)/g, ' ');
  pushUnique(withoutParens);

  const parenMatches = raw.match(/\(([^)]+)\)/g);
  if (parenMatches) {
    for (const match of parenMatches) {
      pushUnique(match.slice(1, -1));
    }
  }

  return candidates;
}

function resolveCountryScore(country: CountryOption, cleanQuery: string): number {
  const nameLower = normalizeCountryLookupText(country.name);
  const codeLower = country.code.toLowerCase();
  const aliases = ALIAS_ENTRIES_BY_COUNTRY_CODE.get(country.code) || [];

  if (nameLower === cleanQuery) return 1000;
  if (COUNTRY_ALIASES[cleanQuery]?.toLowerCase() === nameLower) return 960;
  if (codeLower === cleanQuery) return 930;

  if (nameLower.startsWith(cleanQuery)) return 820 - (nameLower.length - cleanQuery.length) * 0.2;

  const words = nameLower.split(/\s+/);
  if (words.some((w) => w.startsWith(cleanQuery))) return 760;

  for (const alias of aliases) {
    if (alias === cleanQuery) return 960;
    if (cleanQuery.length >= 2 && alias.startsWith(cleanQuery)) return 720;
    if (cleanQuery.length >= 3 && alias.includes(cleanQuery)) return 640;
  }

  if (cleanQuery.length >= 3 && nameLower.includes(cleanQuery)) {
    return 600;
  }

  // City / IATA lookup score
  const cityHit = POPULAR_CITIES.some((c) => {
    const cityNorm = normalizeCountryLookupText(c.city);
    const iataNorm = (c.code || '').toLowerCase();
    const mappedCountry = COUNTRY_BY_NAME_LOWER.get(
      (COUNTRY_ALIASES[c.country.toLowerCase()] || c.country).toLowerCase()
    );
    if (mappedCountry?.code !== country.code) return false;
    if (cityNorm === cleanQuery || (cleanQuery.length === 3 && iataNorm === cleanQuery)) return true;
    return cleanQuery.length >= 3 && cityNorm.startsWith(cleanQuery);
  });
  if (cityHit) return 680;

  // Typo tolerance for queries >= 4 characters
  if (cleanQuery.length >= 4) {
    const maxDist = cleanQuery.length >= 7 ? 2 : 1;
    const dist = editDistanceBounded(cleanQuery, nameLower, maxDist);
    if (dist <= maxDist) {
      return 480 - dist * 60;
    }
    for (const w of words) {
      if (w.length >= 4 && editDistanceBounded(cleanQuery, w, 1) <= 1) {
        return 420;
      }
    }
    for (const alias of aliases) {
      if (alias.length >= 4 && editDistanceBounded(cleanQuery, alias, 1) <= 1) {
        return 410;
      }
    }
  }

  return 0;
}

export function findCountryByName(name: string): CountryOption | undefined {
  const candidates = buildLookupCandidates(name);
  if (candidates.length === 0) return undefined;

  for (const clean of candidates) {
    const exact = COUNTRY_BY_NAME_LOWER.get(clean);
    if (exact) return exact;

    const aliasTarget = COUNTRY_ALIASES[clean];
    if (aliasTarget) {
      const aliased = COUNTRY_BY_NAME_LOWER.get(aliasTarget.toLowerCase());
      if (aliased) return aliased;
    }

    const byCode = COUNTRY_BY_CODE_LOWER.get(clean);
    if (byCode) return byCode;

    const cityMatch = POPULAR_CITIES.find(
      (c) =>
        normalizeCountryLookupText(c.city) === clean ||
        (c.code && c.code.toLowerCase() === clean)
    );
    if (cityMatch) {
      const cityCountry = findCountryByName(cityMatch.country);
      if (cityCountry) return cityCountry;
    }
  }

  const primary = candidates[0];
  if (primary.length < 3) return undefined;

  let bestCountry: CountryOption | undefined;
  let bestScore = 0;
  let bestPriority = -1;

  for (const country of COUNTRIES) {
    const score = resolveCountryScore(country, primary);
    if (score >= 400) {
      const priority = POPULAR_PRIORITY_MAP.get(country.code) || 0;
      if (score > bestScore || (score === bestScore && priority > bestPriority)) {
        bestScore = score;
        bestPriority = priority;
        bestCountry = country;
      }
    }
  }

  return bestCountry;
}

export function filterCountries(query: string): CountryOption[] {
  const clean = normalizeCountryLookupText(query);
  if (!clean) return COUNTRIES;

  const scored: { country: CountryOption; score: number; priority: number }[] = [];
  for (const country of COUNTRIES) {
    const score = resolveCountryScore(country, clean);
    if (score > 0) {
      scored.push({
        country,
        score,
        priority: POPULAR_PRIORITY_MAP.get(country.code) || 0,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.country.name.localeCompare(b.country.name);
  });

  return scored.map((s) => s.country);
}

/**
 * Returns preloaded country options for quick-tap selection:
 * - When `query` is empty, prioritizes popular cargo hubs first, followed alphabetically.
 * - When `query` is typed, returns relevance-ranked matches (including aliases, cities, and typos).
 */
export function getPreloadedCountryOptions(query: string, limit: number = 12): CountryOption[] {
  const clean = normalizeCountryLookupText(query);
  if (!clean) {
    const ordered = [...COUNTRIES].sort((a, b) => {
      const pa = POPULAR_PRIORITY_MAP.get(a.code) || 0;
      const pb = POPULAR_PRIORITY_MAP.get(b.code) || 0;
      if (pb !== pa) return pb - pa;
      return a.name.localeCompare(b.name);
    });
    return ordered.slice(0, limit);
  }
  return filterCountries(clean).slice(0, limit);
}

export function parseCommaSeparatedCountries(raw: string): string[] {
  return (raw || '')
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export interface ActiveCountrySegment {
  query: string;
  segmentStart: number;
  segmentEnd: number;
}

export function getActiveCountrySegment(text: string, cursorPos?: number | null): ActiveCountrySegment {
  const safeText = text || '';
  const pos =
    typeof cursorPos === 'number' && cursorPos >= 0 && cursorPos <= safeText.length
      ? cursorPos
      : safeText.length;

  let start = pos;
  while (start > 0 && safeText[start - 1] !== ',' && safeText[start - 1] !== '\n') {
    start--;
  }
  let end = pos;
  while (end < safeText.length && safeText[end] !== ',' && safeText[end] !== '\n') {
    end++;
  }

  return {
    query: safeText.slice(start, end).trim(),
    segmentStart: start,
    segmentEnd: end,
  };
}

export function insertCountryIntoRegionsText(
  text: string,
  countryName: string,
  cursorPos?: number | null
): { nextText: string; nextCursorPos: number } {
  const safeText = text || '';
  const { segmentStart, segmentEnd } = getActiveCountrySegment(safeText, cursorPos);

  const beforeTokens = parseCommaSeparatedCountries(safeText.slice(0, segmentStart));
  const afterTokens = parseCommaSeparatedCountries(safeText.slice(segmentEnd));
  const canonicalTarget = findCountryByName(countryName)?.name || countryName.trim();
  const targetNorm = canonicalTarget.toLowerCase();

  const seen = new Set<string>();
  const dedupedBefore: string[] = [];
  for (const token of beforeTokens) {
    const resolved = (findCountryByName(token)?.name || token).toLowerCase();
    if (!seen.has(resolved)) {
      seen.add(resolved);
      dedupedBefore.push(token);
    }
  }

  const dedupedAfter: string[] = [];
  for (const token of afterTokens) {
    const resolved = (findCountryByName(token)?.name || token).toLowerCase();
    if (resolved !== targetNorm && !seen.has(resolved)) {
      seen.add(resolved);
      dedupedAfter.push(token);
    }
  }

  const merged = seen.has(targetNorm)
    ? [...dedupedBefore, ...dedupedAfter]
    : [...dedupedBefore, canonicalTarget, ...dedupedAfter];

  if (dedupedAfter.length === 0) {
    const nextText = merged.length > 0 ? `${merged.join(', ')}, ` : '';
    return { nextText, nextCursorPos: nextText.length };
  }

  const nextText = merged.join(', ');
  const prefixText = [...dedupedBefore, canonicalTarget].join(', ');
  return { nextText, nextCursorPos: prefixText.length };
}

export function removeCountryFromRegionsText(text: string, indexToRemove: number): string {
  const tokens = parseCommaSeparatedCountries(text);
  const remaining = tokens.filter((_, idx) => idx !== indexToRemove);
  return remaining.join(', ');
}

