import type { TripPost } from '../types/trip';
import type { CargoPartner } from '../types/partner';

export const SITE_URL = 'https://luukyone.astronerd.me';
export const SITE_NAME = 'LuuKyone';
export const SITE_TITLE = 'LuuKyone - Traveler Extra Space Classifieds | Peer Baggage Sharing';
export const DEFAULT_DESCRIPTION =
  'Free peer-to-peer baggage space classifieds connecting international travelers with extra luggage allowance to senders needing parcels, documents, and gifts delivered.';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/aistudio/1793174899099_3f8af047.png`;
export const DEFAULT_KEYWORDS =
  'LuuKyone, traveler classifieds, luggage space sharing, extra baggage allowance, peer-to-peer package delivery, send parcel overseas, Bangkok to Yangon luggage, travel baggage space, international parcel courier alternative';

/**
 * Escapes HTML/script-breaking characters when embedding JSON-LD into <script> tags.
 */
export function safeJsonLdStringify(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Escapes XML special characters for safe sitemap generation.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const RESERVED_ROOT_PATHS = new Set([
  'api',
  'assets',
  'ads',
  'icons',
  'health',
  'healthz',
  '_ah',
  'robots.txt',
  'sitemap.xml',
  'manifest.webmanifest',
  'sw.js',
  'registersw.js',
  'favicon.ico',
  'apple-touch-icon.png',
  'index.html',
]);

const APP_TAB_SLUGS = new Set([
  'browse',
  'cargo',
  'how_it_works',
  'safety',
  'my_trips',
  'settings',
  'admin',
]);

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function buildPartnerPublicUrl(partnerId: string, siteUrl: string = SITE_URL): string {
  const cleanId = partnerId.trim();
  if (!cleanId) return `${siteUrl}/`;
  return `${siteUrl}/${encodeURIComponent(cleanId)}`;
}

export function buildTripPublicUrl(tripId: string, siteUrl: string = SITE_URL): string {
  const cleanId = tripId.trim();
  if (!cleanId) return `${siteUrl}/`;
  return `${siteUrl}/trip/${encodeURIComponent(cleanId)}`;
}

export function buildAppUrlPath(options: {
  tripId?: string | null;
  partnerId?: string | null;
  tab?: string | null;
}): string {
  if (options.partnerId && options.partnerId.trim()) {
    return `/${encodeURIComponent(options.partnerId.trim())}`;
  }
  if (options.tripId && options.tripId.trim()) {
    return `/trip/${encodeURIComponent(options.tripId.trim())}`;
  }
  if (options.tab && options.tab.trim() && options.tab.trim() !== 'browse') {
    return `/?tab=${encodeURIComponent(options.tab.trim())}`;
  }
  return '/';
}

export function parseAppLocation(
  pathname: string = '/',
  search: string = ''
): { tripId: string | null; partnerId: string | null; tab: string | null } {
  let queryPartner: string | null = null;
  let queryTrip: string | null = null;
  let queryTab: string | null = null;

  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    queryPartner = params.get('partner')?.trim() || null;
    queryTrip = params.get('trip')?.trim() || null;
    const rawTab = params.get('tab')?.trim() || null;
    if (rawTab && APP_TAB_SLUGS.has(rawTab)) {
      queryTab = rawTab;
    }
  } catch {}

  if (queryPartner) {
    return { partnerId: queryPartner, tripId: null, tab: queryTab };
  }
  if (queryTrip) {
    return { tripId: queryTrip, partnerId: null, tab: queryTab };
  }

  const cleanPath = (pathname || '/').split('?')[0].split('#')[0];
  const segments = cleanPath.split('/').filter(Boolean).map(safeDecodeSegment);

  if (segments.length === 2 && segments[0].toLowerCase() === 'trip' && segments[1].trim()) {
    return {
      tripId: segments[1].trim(),
      partnerId: null,
      tab: null,
    };
  }

  if (segments.length === 1) {
    const slug = segments[0].trim();
    const lowerSlug = slug.toLowerCase();

    if (APP_TAB_SLUGS.has(lowerSlug)) {
      return {
        tripId: null,
        partnerId: null,
        tab: lowerSlug,
      };
    }

    const isReservedOrAsset =
      !slug ||
      lowerSlug === 'trip' ||
      RESERVED_ROOT_PATHS.has(lowerSlug) ||
      (lowerSlug.startsWith('google') && lowerSlug.endsWith('.html')) ||
      /\.[a-z0-9]{1,8}$/i.test(lowerSlug);

    if (!isReservedOrAsset) {
      return {
        tripId: null,
        partnerId: slug,
        tab: null,
      };
    }
  }

  return {
    tripId: null,
    partnerId: null,
    tab: queryTab,
  };
}

/**
 * Returns a standardized canonical URL for search engines and public sharing
 */
export function formatCanonicalUrl(tripId?: string | null, tab?: string | null, partnerId?: string | null): string {
  if (partnerId && partnerId.trim()) {
    return buildPartnerPublicUrl(partnerId, SITE_URL);
  }
  if (tripId && tripId.trim()) {
    return buildTripPublicUrl(tripId, SITE_URL);
  }
  if (tab && tab.trim() && tab !== 'browse') {
    return `${SITE_URL}/?tab=${encodeURIComponent(tab.trim())}`;
  }
  return `${SITE_URL}/`;
}

/**
 * Generates Schema.org WebSite JSON-LD
 */
export function generateWebSiteSchema(siteUrl: string = SITE_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${siteUrl}/#website`,
    url: `${siteUrl}/`,
    name: 'LuuKyone',
    alternateName: 'LuuKyone - Traveler Classifieds',
    description: DEFAULT_DESCRIPTION,
    inLanguage: ['en', 'my'],
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl}/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/**
 * Generates Schema.org Organization JSON-LD
 */
export function generateOrganizationSchema(siteUrl: string = SITE_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${siteUrl}/#organization`,
    name: 'LuuKyone',
    url: `${siteUrl}/`,
    logo: DEFAULT_OG_IMAGE,
    description: 'Community platform connecting verified travelers and senders for mutual baggage allowance sharing.',
    sameAs: [],
  };
}

/**
 * Generates rich Schema.org structured data for an individual trip listing
 * Combines TravelAction, Service, and Offer for rich Google Search indexing
 */
export function generateTripJsonLd(trip: TripPost, siteUrl: string = SITE_URL) {
  const tripUrl = buildTripPublicUrl(trip.id, siteUrl);
  const tripTitle = `${trip.departureCity} to ${trip.arrivalCity} (${trip.weightAvailableKg}kg Luggage Space)`;
  const description =
    trip.announcement ||
    `Traveler ${trip.traveler.name} is offering ${trip.weightAvailableKg}kg spare baggage capacity from ${trip.departureCity}, ${trip.departureCountry} to ${trip.arrivalCity}, ${trip.arrivalCountry}. Drop-off deadline: ${trip.lastDropOffDate}.`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      // 1. TravelAction schema
      {
        '@type': 'TravelAction',
        '@id': `${tripUrl}#travelaction`,
        name: tripTitle,
        description,
        fromLocation: {
          '@type': 'Place',
          name: `${trip.departureCity}, ${trip.departureCountry}`,
          address: {
            '@type': 'PostalAddress',
            addressLocality: trip.departureCity,
            addressCountry: trip.departureCountry,
          },
        },
        toLocation: {
          '@type': 'Place',
          name: `${trip.arrivalCity}, ${trip.arrivalCountry}`,
          address: {
            '@type': 'PostalAddress',
            addressLocality: trip.arrivalCity,
            addressCountry: trip.arrivalCountry,
          },
        },
        agent: {
          '@type': 'Person',
          name: trip.traveler.name,
          description: trip.traveler.bio || 'Verified Community Traveler',
        },
        startTime: trip.lastDropOffDate,
        endTime: trip.checkOutDate,
      },
      // 2. Service & Offer schema for search snippet enhancement
      {
        '@type': 'Service',
        '@id': `${tripUrl}#service`,
        name: `Luggage Space Delivery: ${trip.departureCity} to ${trip.arrivalCity}`,
        serviceType: 'Luggage Transport & Parcel Courier Peer Service',
        provider: {
          '@type': 'Person',
          name: trip.traveler.name,
        },
        areaServed: [
          {
            '@type': 'AdministrativeArea',
            name: trip.departureCity,
          },
          {
            '@type': 'AdministrativeArea',
            name: trip.arrivalCity,
          },
        ],
        offers: {
          '@type': 'Offer',
          url: tripUrl,
          price: trip.serviceFeeType === 'free' ? '0' : '1',
          priceCurrency: 'USD',
          description:
            trip.feeDescription ||
            (trip.serviceFeeType === 'free' ? 'Free voluntary space sharing' : 'Traveler expense contribution'),
          availability: trip.status === 'active' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
          validFrom: trip.createdAt || new Date().toISOString(),
        },
      },
      // 3. BreadcrumbList schema
      {
        '@type': 'BreadcrumbList',
        '@id': `${tripUrl}#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${siteUrl}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: `${trip.departureCity} to ${trip.arrivalCity}`,
            item: tripUrl,
          },
        ],
      },
    ],
  };
}

/**
 * Generates Schema.org BreadcrumbList for static views
 */
export function generateBreadcrumbJsonLd(items: Array<{ name: string; url: string }>, siteUrl: string = SITE_URL) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${siteUrl}${item.url.startsWith('/') ? '' : '/'}${item.url}`,
    })),
  };
}

/**
 * Generates standard XML sitemap
 */
export function generateSitemapXml(
  trips: TripPost[] = [],
  siteUrl: string = SITE_URL,
  partners: CargoPartner[] = []
): string {
  const today = new Date().toISOString().split('T')[0];

  const staticUrls = [
    { loc: `${siteUrl}/`, priority: '1.0', changefreq: 'daily', lastmod: today },
    { loc: `${siteUrl}/?tab=cargo`, priority: '0.9', changefreq: 'daily', lastmod: today },
    { loc: `${siteUrl}/?tab=how_it_works`, priority: '0.8', changefreq: 'weekly', lastmod: today },
    { loc: `${siteUrl}/?tab=safety`, priority: '0.8', changefreq: 'weekly', lastmod: today },
  ];

  const partnerUrls = (partners || [])
    .filter((partner) => partner && !partner.isDeleted && partner.isActive !== false && partner.id)
    .map((partner) => {
      let lastmod = today;
      const rawDate = partner.updatedAt || partner.createdAt;
      if (rawDate) {
        try {
          lastmod = new Date(rawDate).toISOString().split('T')[0];
        } catch {
          lastmod = today;
        }
      }
      return {
        loc: buildPartnerPublicUrl(partner.id, siteUrl),
        priority: '0.9',
        changefreq: 'daily',
        lastmod,
      };
    });

  const tripUrls = trips.map((trip) => {
    let lastmod = today;
    if (trip.createdAt) {
      try {
        lastmod = new Date(trip.createdAt).toISOString().split('T')[0];
      } catch {
        lastmod = today;
      }
    }
    return {
      loc: buildTripPublicUrl(trip.id, siteUrl),
      priority: trip.status === 'active' ? '0.9' : '0.6',
      changefreq: 'daily',
      lastmod,
    };
  });

  const allUrls = [...staticUrls, ...partnerUrls, ...tripUrls];

  const urlElements = allUrls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>${escapeXml(u.changefreq)}</changefreq>
    <priority>${escapeXml(u.priority)}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${urlElements}
</urlset>
`;
}

/**
 * Generates Schema.org Organization & Freight Service JSON-LD for a Cargo Partner page
 */
export function generatePartnerJsonLd(partner: CargoPartner, siteUrl: string = SITE_URL) {
  const partnerUrl = buildPartnerPublicUrl(partner.id, siteUrl);
  const sameAs = partner.contacts.facebook.map((fb) => fb.url).filter(Boolean);

  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${partnerUrl}#organization`,
    name: partner.name,
    url: partnerUrl,
    description: partner.description,
    sameAs,
    areaServed: partner.serviceRegions.map((r) => ({
      '@type': 'Country',
      name: r.country,
    })),
    address: partner.addresses.map((addr) => ({
      '@type': 'PostalAddress',
      streetAddress: addr.addressLine,
      addressLocality: addr.city,
      addressCountry: addr.country,
      postalCode: addr.postalCode,
    })),
    contactPoint: partner.contacts.phones.map((phone) => ({
      '@type': 'ContactPoint',
      telephone: phone.number,
      contactType: phone.label,
      areaServed: phone.country,
    })),
  };
}

