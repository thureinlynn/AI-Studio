import type { TripPost, TripStatus } from '../src/types/trip.ts';
import { parseFirestoreValue } from './firestorePartners.ts';
import { getFirebaseProjectId } from './security.ts';
import { getAllTrips } from './storage.ts';

interface FirestoreTripDocumentResponse {
  name?: string;
  fields?: Record<string, unknown>;
}

interface FirestoreTripListResponse {
  documents?: FirestoreTripDocumentResponse[];
  nextPageToken?: string;
}

const TRIPS_CACHE_TTL_MS = 15_000;
let cachedFirestoreTrips: TripPost[] = [];
let lastFirestoreTripsFetchedAt = 0;
let firestoreTripsInFlight: Promise<TripPost[]> | null = null;

function asString(value: unknown, fallback: string = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function normalizeStatus(raw: unknown): TripStatus {
  if (raw === 'fully_booked' || raw === 'completed' || raw === 'active') {
    return raw;
  }
  return 'active';
}

function normalizeServiceFeeType(raw: unknown): TripPost['serviceFeeType'] {
  if (raw === 'free' || raw === 'voluntary_tip' || raw === 'shared_cost') {
    return raw;
  }
  return 'free';
}

function normalizePreferredContact(raw: unknown): NonNullable<TripPost['contacts']['preferred']> {
  if (
    raw === 'whatsapp' ||
    raw === 'viber' ||
    raw === 'telegram' ||
    raw === 'facebook' ||
    raw === 'phone' ||
    raw === 'any'
  ) {
    return raw;
  }
  return 'whatsapp';
}

export function parseFirestoreTripDocument(
  doc: FirestoreTripDocumentResponse | null | undefined
): TripPost | null {
  if (!doc || typeof doc !== 'object' || !doc.fields) {
    return null;
  }

  const raw: Record<string, any> = {};
  for (const [key, fieldVal] of Object.entries(doc.fields)) {
    const parsed = parseFirestoreValue(fieldVal);
    if (parsed !== undefined) {
      raw[key] = parsed;
    }
  }

  if (raw.isDeleted === true) {
    return null;
  }

  const docId =
    typeof doc.name === 'string' && doc.name.includes('/')
      ? doc.name.split('/').pop()?.trim() || ''
      : '';
  const id = asString(raw.id) || docId;
  const departureCity = asString(raw.departureCity);
  const arrivalCity = asString(raw.arrivalCity);

  if (!id || !departureCity || !arrivalCity) {
    return null;
  }

  const rawContacts = raw.contacts && typeof raw.contacts === 'object' ? raw.contacts : {};
  const rawTraveler = raw.traveler && typeof raw.traveler === 'object' ? raw.traveler : {};

  const lastDropOffDate = asString(raw.lastDropOffDate) || asString(raw.departureDate);
  const checkOutDate = asString(raw.checkOutDate) || asString(raw.arrivalDate) || lastDropOffDate;
  const weightAvailableKg = Math.max(0, asNumber(raw.weightAvailableKg, asNumber(raw.weightCapacityKg, 0)));
  const weightCapacityKg = Math.max(weightAvailableKg, asNumber(raw.weightCapacityKg, weightAvailableKg));

  return {
    id,
    userId: asString(raw.userId),
    departureCity,
    departureCountry: asString(raw.departureCountry, 'Global'),
    ...(asString(raw.departureAirportCode) ? { departureAirportCode: asString(raw.departureAirportCode) } : {}),
    arrivalCity,
    arrivalCountry: asString(raw.arrivalCountry, 'Global'),
    ...(asString(raw.arrivalAirportCode) ? { arrivalAirportCode: asString(raw.arrivalAirportCode) } : {}),
    ...(asString(raw.departureDate) ? { departureDate: asString(raw.departureDate) } : {}),
    ...(asString(raw.arrivalDate) ? { arrivalDate: asString(raw.arrivalDate) } : {}),
    lastDropOffDate,
    checkOutDate,
    weightCapacityKg,
    weightAvailableKg,
    serviceFeeType: normalizeServiceFeeType(raw.serviceFeeType),
    ...(asString(raw.feeDescription) ? { feeDescription: asString(raw.feeDescription) } : {}),
    announcement: asString(raw.announcement),
    ...(asString(raw.flightNumber) ? { flightNumber: asString(raw.flightNumber) } : {}),
    dropOffLocationNote: asString(raw.dropOffLocationNote),
    pickUpLocationNote: asString(raw.pickUpLocationNote),
    acceptedItems: asStringArray(raw.acceptedItems),
    prohibitedItems: asStringArray(raw.prohibitedItems),
    contacts: {
      whatsapp: asString(rawContacts.whatsapp),
      viber: asString(rawContacts.viber),
      telegram: asString(rawContacts.telegram),
      facebook: asString(rawContacts.facebook),
      phone: asString(rawContacts.phone),
      preferred: normalizePreferredContact(rawContacts.preferred),
    },
    traveler: {
      name: asString(rawTraveler.name, 'LuuKyone Traveler'),
      avatarUrl: asString(rawTraveler.avatarUrl),
      rating: asNumber(rawTraveler.rating, 5.0),
      reviewCount: asNumber(rawTraveler.reviewCount, 0),
      tripsCompleted: asNumber(rawTraveler.tripsCompleted, 0),
      isVerified: Boolean(rawTraveler.isVerified),
      isGoogleVerified: Boolean(rawTraveler.isGoogleVerified),
      ...(rawTraveler.authProvider === 'google' || rawTraveler.authProvider === 'password'
        ? { authProvider: rawTraveler.authProvider }
        : {}),
      ...(asString(rawTraveler.createdAt) ? { createdAt: asString(rawTraveler.createdAt) } : {}),
      memberSince: asString(rawTraveler.memberSince, '2026'),
      bio: asString(rawTraveler.bio),
      languages: asStringArray(rawTraveler.languages).length > 0
        ? asStringArray(rawTraveler.languages)
        : ['English'],
    },
    createdAt: asString(raw.createdAt),
    ...(asString(raw.updatedAt) ? { updatedAt: asString(raw.updatedAt) } : {}),
    status: normalizeStatus(raw.status),
  };
}

async function fetchAllTripsFromFirestoreRest(): Promise<TripPost[]> {
  if (process.env.DISABLE_FIRESTORE_REST_SYNC === '1') {
    return [];
  }

  const projectId = getFirebaseProjectId();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/trips`;

  const collected: TripPost[] = [];
  let pageToken = '';
  let pages = 0;

  try {
    do {
      pages += 1;
      const url = `${baseUrl}?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) break;
      const body = (await res.json()) as FirestoreTripListResponse;
      const docs = Array.isArray(body.documents) ? body.documents : [];
      for (const doc of docs) {
        const parsed = parseFirestoreTripDocument(doc);
        if (parsed) {
          collected.push(parsed);
        }
      }
      pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : '';
    } while (pageToken && pages < 5);
  } catch {
    // Keep partial or empty result cleanly so assistant chat stays responsive
  }

  return collected;
}

async function getCachedFirestoreTrips(forceRefresh: boolean = false): Promise<TripPost[]> {
  if (process.env.DISABLE_FIRESTORE_REST_SYNC === '1') {
    return [];
  }

  const now = Date.now();
  if (!forceRefresh && lastFirestoreTripsFetchedAt > 0 && now - lastFirestoreTripsFetchedAt < TRIPS_CACHE_TTL_MS) {
    return cachedFirestoreTrips;
  }

  if (firestoreTripsInFlight) {
    return firestoreTripsInFlight;
  }

  firestoreTripsInFlight = (async () => {
    const fresh = await fetchAllTripsFromFirestoreRest();
    if (fresh.length > 0 || lastFirestoreTripsFetchedAt === 0) {
      cachedFirestoreTrips = fresh;
      lastFirestoreTripsFetchedAt = Date.now();
    }
    return cachedFirestoreTrips;
  })().finally(() => {
    firestoreTripsInFlight = null;
  });

  return firestoreTripsInFlight;
}

/**
 * Returns live merged trips from local storage + public Firestore catalog (cached 15s)
 * so assistant search_trips and list_my_trips see real data before replying.
 */
export async function fetchTripsForAssistantServer(options?: {
  forceRefresh?: boolean;
}): Promise<TripPost[]> {
  const [localTrips, firestoreTrips] = await Promise.all([
    getAllTrips().catch(() => [] as TripPost[]),
    getCachedFirestoreTrips(Boolean(options?.forceRefresh)),
  ]);

  const byId = new Map<string, TripPost>();
  for (const trip of localTrips) {
    if (trip && trip.id) {
      byId.set(trip.id, trip);
    }
  }
  for (const fsTrip of firestoreTrips) {
    if (fsTrip && fsTrip.id) {
      byId.set(fsTrip.id, fsTrip);
    }
  }
  return Array.from(byId.values());
}

export function clearTripsServerCacheForTests(): void {
  cachedFirestoreTrips = [];
  lastFirestoreTripsFetchedAt = 0;
  firestoreTripsInFlight = null;
}
