import Fuse from 'fuse.js';

export interface CityOption {
  city: string;
  country: string;
  code?: string;
}

export const POPULAR_CITIES: CityOption[] = [
  // Primary Global & Southeast Asian Hubs
  { city: 'Bangkok', country: 'Thailand', code: 'BKK' },
  { city: 'Yangon', country: 'Myanmar', code: 'RGN' },
  { city: 'Mandalay', country: 'Myanmar', code: 'MDL' },
  { city: 'Naypyidaw', country: 'Myanmar', code: 'NYT' },
  { city: 'Singapore', country: 'Singapore', code: 'SIN' },
  { city: 'Tokyo', country: 'Japan', code: 'HND' },
  { city: 'Osaka', country: 'Japan', code: 'KIX' },
  { city: 'London', country: 'United Kingdom', code: 'LHR' },
  { city: 'New York', country: 'United States', code: 'JFK' },
  { city: 'Dubai', country: 'United Arab Emirates', code: 'DXB' },
  { city: 'Mumbai', country: 'India', code: 'BOM' },
  { city: 'Paris', country: 'France', code: 'CDG' },
  { city: 'Montreal', country: 'Canada', code: 'YUL' },
  { city: 'Sydney', country: 'Australia', code: 'SYD' },
  { city: 'Denpasar (Bali)', country: 'Indonesia', code: 'DPS' },
  { city: 'Kuala Lumpur', country: 'Malaysia', code: 'KUL' },
  { city: 'Seoul', country: 'South Korea', code: 'ICN' },
  { city: 'Hong Kong', country: 'Hong Kong', code: 'HKG' },
  { city: 'Taipei', country: 'Taiwan', code: 'TPE' },
  { city: 'Hanoi', country: 'Vietnam', code: 'HAN' },
  { city: 'Ho Chi Minh City', country: 'Vietnam', code: 'SGN' },
  { city: 'Manila', country: 'Philippines', code: 'MNL' },
  { city: 'Jakarta', country: 'Indonesia', code: 'CGK' },
  { city: 'Phnom Penh', country: 'Cambodia', code: 'PNH' },
  { city: 'Vientiane', country: 'Laos', code: 'VTE' },
  { city: 'Doha', country: 'Qatar', code: 'DOH' },
  { city: 'Istanbul', country: 'Turkey', code: 'IST' },
  { city: 'Frankfurt', country: 'Germany', code: 'FRA' },
  { city: 'Amsterdam', country: 'Netherlands', code: 'AMS' },
  { city: 'Los Angeles', country: 'United States', code: 'LAX' },
  { city: 'San Francisco', country: 'United States', code: 'SFO' },
  { city: 'Melbourne', country: 'Australia', code: 'MEL' },
  { city: 'Auckland', country: 'New Zealand', code: 'AKL' },
  { city: 'Chiang Mai', country: 'Thailand', code: 'CNX' },
  { city: 'Phuket', country: 'Thailand', code: 'HKT' },
  { city: 'Beijing', country: 'China', code: 'PEK' },
  { city: 'Shanghai', country: 'China', code: 'PVG' },

  // Major United States Cities
  { city: 'Chicago', country: 'United States', code: 'ORD' },
  { city: 'Dallas', country: 'United States', code: 'DFW' },
  { city: 'Houston', country: 'United States', code: 'IAH' },
  { city: 'Miami', country: 'United States', code: 'MIA' },
  { city: 'Atlanta', country: 'United States', code: 'ATL' },
  { city: 'Washington, D.C.', country: 'United States', code: 'IAD' },
  { city: 'Boston', country: 'United States', code: 'BOS' },
  { city: 'Seattle', country: 'United States', code: 'SEA' },
  { city: 'Las Vegas', country: 'United States', code: 'LAS' },
  { city: 'Denver', country: 'United States', code: 'DEN' },
  { city: 'Phoenix', country: 'United States', code: 'PHX' },
  { city: 'Orlando', country: 'United States', code: 'MCO' },
  { city: 'Philadelphia', country: 'United States', code: 'PHL' },
  { city: 'Austin', country: 'United States', code: 'AUS' },
  { city: 'San Diego', country: 'United States', code: 'SAN' },
  { city: 'Minneapolis', country: 'United States', code: 'MSP' },
  { city: 'Detroit', country: 'United States', code: 'DTW' },
  { city: 'Charlotte', country: 'United States', code: 'CLT' },
  { city: 'Portland', country: 'United States', code: 'PDX' },
  { city: 'Honolulu', country: 'United States', code: 'HNL' },
  { city: 'San Jose', country: 'United States', code: 'SJC' },
  { city: 'Newark', country: 'United States', code: 'EWR' },
  { city: 'Tampa', country: 'United States', code: 'TPA' },
  { city: 'Salt Lake City', country: 'United States', code: 'SLC' },
  { city: 'Fort Wayne', country: 'United States', code: 'FWA' },
  { city: 'Indianapolis', country: 'United States', code: 'IND' },

  // Major European Cities
  { city: 'Manchester', country: 'United Kingdom', code: 'MAN' },
  { city: 'Edinburgh', country: 'United Kingdom', code: 'EDI' },
  { city: 'Birmingham', country: 'United Kingdom', code: 'BHX' },
  { city: 'Glasgow', country: 'United Kingdom', code: 'GLA' },
  { city: 'Berlin', country: 'Germany', code: 'BER' },
  { city: 'Munich', country: 'Germany', code: 'MUC' },
  { city: 'Hamburg', country: 'Germany', code: 'HAM' },
  { city: 'Dusseldorf', country: 'Germany', code: 'DUS' },
  { city: 'Lyon', country: 'France', code: 'LYS' },
  { city: 'Nice', country: 'France', code: 'NCE' },
  { city: 'Marseille', country: 'France', code: 'MRS' },
  { city: 'Rome', country: 'Italy', code: 'FCO' },
  { city: 'Milan', country: 'Italy', code: 'MXP' },
  { city: 'Venice', country: 'Italy', code: 'VCE' },
  { city: 'Florence', country: 'Italy', code: 'FLR' },
  { city: 'Madrid', country: 'Spain', code: 'MAD' },
  { city: 'Barcelona', country: 'Spain', code: 'BCN' },
  { city: 'Valencia', country: 'Spain', code: 'VLC' },
  { city: 'Lisbon', country: 'Portugal', code: 'LIS' },
  { city: 'Porto', country: 'Portugal', code: 'OPO' },
  { city: 'Zurich', country: 'Switzerland', code: 'ZRH' },
  { city: 'Geneva', country: 'Switzerland', code: 'GVA' },
  { city: 'Basel', country: 'Switzerland', code: 'BSL' },
  { city: 'Vienna', country: 'Austria', code: 'VIE' },
  { city: 'Brussels', country: 'Belgium', code: 'BRU' },
  { city: 'Dublin', country: 'Ireland', code: 'DUB' },
  { city: 'Copenhagen', country: 'Denmark', code: 'CPH' },
  { city: 'Stockholm', country: 'Sweden', code: 'ARN' },
  { city: 'Oslo', country: 'Norway', code: 'OSL' },
  { city: 'Helsinki', country: 'Finland', code: 'HEL' },
  { city: 'Warsaw', country: 'Poland', code: 'WAW' },
  { city: 'Krakow', country: 'Poland', code: 'KRK' },
  { city: 'Prague', country: 'Czechia', code: 'PRG' },
  { city: 'Budapest', country: 'Hungary', code: 'BUD' },
  { city: 'Athens', country: 'Greece', code: 'ATH' },
  { city: 'Bucharest', country: 'Romania', code: 'OTP' },
  { city: 'Luxembourg', country: 'Luxembourg', code: 'LUX' },
  { city: 'Reykjavik', country: 'Iceland', code: 'KEF' },
  { city: 'Rotterdam', country: 'Netherlands', code: 'RTM' },

  // Additional Canada, Middle East & Asia-Pacific Hubs
  { city: 'Toronto', country: 'Canada', code: 'YYZ' },
  { city: 'Vancouver', country: 'Canada', code: 'YVR' },
  { city: 'Calgary', country: 'Canada', code: 'YYC' },
  { city: 'Ottawa', country: 'Canada', code: 'YOW' },
  { city: 'Edmonton', country: 'Canada', code: 'YEG' },
  { city: 'Abu Dhabi', country: 'United Arab Emirates', code: 'AUH' },
  { city: 'Riyadh', country: 'Saudi Arabia', code: 'RUH' },
  { city: 'Jeddah', country: 'Saudi Arabia', code: 'JED' },
  { city: 'Muscat', country: 'Oman', code: 'MCT' },
  { city: 'Kuwait City', country: 'Kuwait', code: 'KWI' },
  { city: 'New Delhi', country: 'India', code: 'DEL' },
  { city: 'Bengaluru', country: 'India', code: 'BLR' },
  { city: 'Chennai', country: 'India', code: 'MAA' },
  { city: 'Kolkata', country: 'India', code: 'CCU' },
  { city: 'Dhaka', country: 'Bangladesh', code: 'DAC' },
  { city: 'Kathmandu', country: 'Nepal', code: 'KTM' },
  { city: 'Colombo', country: 'Sri Lanka', code: 'CMB' },
  { city: 'Guangzhou', country: 'China', code: 'CAN' },
  { city: 'Shenzhen', country: 'China', code: 'SZX' },
  { city: 'Chengdu', country: 'China', code: 'CTU' },
  { city: 'Kunming', country: 'China', code: 'KMG' },
  { city: 'Macau', country: 'Macau', code: 'MFM' },
  { city: 'Busan', country: 'South Korea', code: 'PUS' },
  { city: 'Nagoya', country: 'Japan', code: 'NGO' },
  { city: 'Fukuoka', country: 'Japan', code: 'FUK' },
  { city: 'Sapporo', country: 'Japan', code: 'CTS' },
  { city: 'Brisbane', country: 'Australia', code: 'BNE' },
  { city: 'Perth', country: 'Australia', code: 'PER' },
  { city: 'Penang', country: 'Malaysia', code: 'PEN' },
  { city: 'Johor Bahru', country: 'Malaysia', code: 'JHB' },
  { city: 'Da Nang', country: 'Vietnam', code: 'DAD' },
  { city: 'Cebu', country: 'Philippines', code: 'CEB' },
  { city: 'Mae Sot', country: 'Thailand', code: 'MAQ' },
  { city: 'Tachileik', country: 'Myanmar', code: 'THL' },
  { city: 'Myawaddy', country: 'Myanmar' },
];

const cityFuse = new Fuse(POPULAR_CITIES, {
  includeScore: true,
  threshold: 0.32,
  minMatchCharLength: 2,
  keys: [
    { name: 'city', weight: 2.5 },
    { name: 'code', weight: 2.0 },
    { name: 'country', weight: 1.2 },
  ],
});

export function filterCities(query: string): CityOption[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return POPULAR_CITIES;

  const exactAndSubstring = POPULAR_CITIES.filter(
    (c) =>
      c.city.toLowerCase().includes(normalized) ||
      c.country.toLowerCase().includes(normalized) ||
      (c.code && c.code.toLowerCase().includes(normalized))
  );

  // Rank exact IATA code and prefix city matches first
  exactAndSubstring.sort((a, b) => {
    const score = (c: CityOption): number => {
      const cityLower = c.city.toLowerCase();
      const codeLower = (c.code || '').toLowerCase();
      if (codeLower === normalized || cityLower === normalized) return 0;
      if (cityLower.startsWith(normalized)) return 1;
      if (codeLower.startsWith(normalized)) return 2;
      if (cityLower.includes(normalized)) return 3;
      return 4;
    };
    return score(a) - score(b);
  });

  if (exactAndSubstring.length > 0 || normalized.length < 3) {
    return exactAndSubstring;
  }

  // Fallback to Fuse.js fuzzy typo tolerance (e.g. "Bangok" -> "Bangkok", "Singapor" -> "Singapore")
  return cityFuse.search(normalized).map((r) => r.item);
}

export function getCustomCityCandidate(query: string): string {
  const candidate = (query || '').trim();
  if (!candidate) return '';
  const lower = candidate.toLowerCase();
  const exactExists = POPULAR_CITIES.some(
    (c) =>
      c.city.toLowerCase() === lower ||
      (c.code && c.code.toLowerCase() === lower)
  );
  return exactExists ? '' : candidate;
}

