import crypto from 'crypto';
import type { TripPost, TripStatus } from '../src/types/trip.ts';
import type {
  CargoPartner,
  PartnerAnnouncement,
  PartnerBranchAddress,
  PartnerFreightMode,
  PartnerServiceRegion,
} from '../src/types/partner.ts';
import type { UserAccount } from './storage.ts';
import {
  verifyAdminSessionToken,
  verifyCargoSessionToken,
  verifyUserSessionToken,
} from './adminAuth.ts';

export const DEFAULT_FIREBASE_PROJECT_ID = 'luukyone-b17b7';
export const EXCLUSIVE_ADMIN_EMAIL = 'luukyone.app@gmail.com';
export const DEFAULT_ADMIN_EMAILS = [EXCLUSIVE_ADMIN_EMAIL];
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  picture?: string;
  signInProvider?: string;
  isAdminSession?: boolean;
  isCargoSession?: boolean;
  cargoPartnerId?: string;
}

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCacheEntry | null = null;

export function getFirebaseProjectId(): string {
  return (process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
}

export function getAdminEmails(): string[] {
  return [EXCLUSIVE_ADMIN_EMAIL];
}

export function isServerAdmin(
  authUser: VerifiedFirebaseUser | null | undefined,
  _storedUser?: Pick<UserAccount, 'id' | 'role'> | null
): boolean {
  if (!authUser || authUser.isCargoSession || typeof authUser.email !== 'string') return false;
  const email = authUser.email.trim().toLowerCase();
  if (email !== EXCLUSIVE_ADMIN_EMAIL) return false;
  if (authUser.isAdminSession === true) return true;
  if (authUser.emailVerified === true) return true;
  return false;
}

export function sanitizeUserForClient(user: UserAccount): Omit<UserAccount, 'passwordHash'> {
  const { passwordHash: _omitted, ...safeUser } = user;
  return safeUser;
}

export function sanitizeCargoPartnerForPublic(partner: CargoPartner): CargoPartner {
  const {
    accountEmail: _omittedEmail,
    accountUsername: _omittedUsername,
    hasAccount: _omittedHasAccount,
    ownerUid: _omittedOwnerUid,
    loginHash: _omittedLoginHash,
    authRevision: _omittedAuthRevision,
    ...publicPartner
  } = partner as CargoPartner & Record<string, unknown>;
  return {
    ...(publicPartner as CargoPartner),
    subscriptionTier: partner.subscriptionTier === 'cargo_partner' ? 'cargo_partner' : 'free',
  };
}

const SERVER_CARGO_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SERVER_CARGO_USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,58}[a-z0-9]$/;

export interface NormalizedServerCargoIdentifier {
  kind: 'email' | 'username' | 'invalid';
  value: string;
  error?: string;
}

export function normalizeServerCargoLoginIdentifier(raw: unknown): NormalizedServerCargoIdentifier {
  const clean = sanitizeText(raw, 160).toLowerCase();
  if (!clean) {
    return { kind: 'invalid', value: '', error: 'Valid login email or username is required' };
  }
  if (clean.includes('@') && !clean.startsWith('@')) {
    if (!SERVER_CARGO_EMAIL_RE.test(clean)) {
      return { kind: 'invalid', value: '', error: 'Valid login email address is required' };
    }
    return { kind: 'email', value: clean };
  }
  const username = clean.replace(/^@+/, '');
  if (!username || username.includes('..') || !SERVER_CARGO_USERNAME_RE.test(username)) {
    return {
      kind: 'invalid',
      value: '',
      error: 'Username must be 3-60 characters using lowercase letters, numbers, dots, underscores, or hyphens',
    };
  }
  return { kind: 'username', value: username };
}

export function computeCargoLoginHash(identifier: string): string {
  const clean = identifier.trim().toLowerCase();
  return crypto.createHash('sha256').update(`luukyone-cargo-login:${clean}`).digest('hex');
}

export function buildRevisionAuthEmail(partnerId: string, revision: number): string {
  const safeId = partnerId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  const safeRev = Math.max(1, Math.floor(revision));
  return `cargo-${safeId}-v${safeRev}@cargo.luukyone.app`;
}

function base64UrlDecodeToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

function parseMaxAgeSeconds(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return 3600;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const seconds = parseInt(match[1], 10);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86400) : 3600;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const maxAge = parseMaxAgeSeconds(res.headers.get('cache-control'));
  certCache = {
    certs,
    expiresAt: now + maxAge * 1000,
  };
  return certs;
}

export function clearCertCacheForTests(): void {
  certCache = null;
}

/**
 * Verifies a Firebase Auth ID token (RS256 JWT) using Google's public X.509 certificates.
 * Requires no IAM credentials or service account JSON.
 */
export async function verifyFirebaseIdToken(
  authHeaderOrToken?: string | null,
  options?: {
    getCerts?: () => Promise<Record<string, string>>;
    projectId?: string;
    nowSeconds?: number;
  }
): Promise<VerifiedFirebaseUser | null> {
  if (!authHeaderOrToken || typeof authHeaderOrToken !== 'string') {
    return null;
  }

  const raw = authHeaderOrToken.trim();
  const token = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : raw;
  if (!token || token.length > 8192) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    return null;
  }

  let header: any;
  let payload: any;
  try {
    header = JSON.parse(base64UrlDecodeToBuffer(encodedHeader).toString('utf8'));
    payload = JSON.parse(base64UrlDecodeToBuffer(encodedPayload).toString('utf8'));
  } catch {
    return null;
  }

  if (!header || typeof header !== 'object' || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const projectId = options?.projectId || getFirebaseProjectId();
  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const clockSkew = 300; // 5 minutes tolerance

  if (payload.aud !== projectId) {
    return null;
  }

  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    return null;
  }

  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds - clockSkew) {
    return null;
  }

  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + clockSkew) {
    return null;
  }

  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSeconds + clockSkew) {
    return null;
  }

  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    return null;
  }

  let certs: Record<string, string>;
  try {
    certs = options?.getCerts ? await options.getCerts() : await fetchGooglePublicCerts();
  } catch {
    return null;
  }

  const pem = certs[header.kid];
  if (!pem || typeof pem !== 'string') {
    return null;
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const signature = base64UrlDecodeToBuffer(encodedSignature);
    const valid = verifier.verify(pem, signature);
    if (!valid) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    uid: payload.sub.trim(),
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined,
    emailVerified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture.trim() : undefined,
    signInProvider:
      typeof payload.firebase?.sign_in_provider === 'string'
        ? payload.firebase.sign_in_provider
        : undefined,
  };
}

/**
 * Verifies either a signed server Admin session token OR a Firebase Auth ID token.
 */
export async function verifyRequestAuth(
  authHeaderOrToken?: string | null
): Promise<VerifiedFirebaseUser | null> {
  const adminPayload = verifyAdminSessionToken(authHeaderOrToken);
  if (adminPayload) {
    return {
      uid: adminPayload.uid,
      email: adminPayload.email,
      emailVerified: true,
      name: adminPayload.name,
      signInProvider: 'admin_token',
      isAdminSession: true,
    };
  }
  const cargoPayload = verifyCargoSessionToken(authHeaderOrToken);
  if (cargoPayload) {
    return {
      uid: cargoPayload.uid,
      email: cargoPayload.email,
      emailVerified: true,
      name: cargoPayload.name,
      signInProvider: 'cargo_token',
      isCargoSession: true,
      cargoPartnerId: cargoPayload.cargoPartnerId,
    };
  }
  const userPayload = verifyUserSessionToken(authHeaderOrToken);
  if (userPayload) {
    return {
      uid: userPayload.uid,
      email: userPayload.email,
      emailVerified: true,
      name: userPayload.name,
      signInProvider: 'user_token',
    };
  }
  return verifyFirebaseIdToken(authHeaderOrToken);
}

/**
 * Strips ASCII control characters and caps string length.
 */
export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates HTTP(S) URLs to block javascript:, data:, vbscript:, or malformed schemes.
 */
export function sanitizeHttpUrl(value: unknown, maxLen: number = 512): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, maxLen);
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

export function isValidTripStatus(status: unknown): status is TripStatus {
  return status === 'active' || status === 'fully_booked' || status === 'completed';
}

export function isValidTripId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(id);
}

export function isTripOwner(trip: Pick<TripPost, 'userId'> | null | undefined, uid: string): boolean {
  return Boolean(trip && typeof trip.userId === 'string' && trip.userId.trim() !== '' && trip.userId === uid);
}

export function sanitizeTripInput(
  rawBody: unknown,
  authUser: VerifiedFirebaseUser
): { trip?: TripPost; error?: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid trip payload' };
  }

  const body = rawBody as Record<string, any>;
  const departureCity = sanitizeText(body.departureCity, 100);
  const arrivalCity = sanitizeText(body.arrivalCity, 100);
  if (!departureCity || !arrivalCity) {
    return { error: 'Departure and arrival cities are required' };
  }

  const lastDropOffDate = sanitizeText(body.lastDropOffDate, 30);
  const checkOutDate = sanitizeText(body.checkOutDate, 30);
  if (!lastDropOffDate || !checkOutDate) {
    return { error: 'Drop-off and delivery dates are required' };
  }

  const weightCapacityKg = Number(body.weightCapacityKg ?? body.weightAvailableKg);
  const weightAvailableKg = Number(body.weightAvailableKg ?? body.weightCapacityKg);
  if (
    !Number.isFinite(weightCapacityKg) ||
    !Number.isFinite(weightAvailableKg) ||
    weightAvailableKg < 0.5 ||
    weightAvailableKg > 200 ||
    weightCapacityKg < 0.5 ||
    weightCapacityKg > 200
  ) {
    return { error: 'Weight capacity must be between 0.5 kg and 200 kg' };
  }

  const allowedFees = new Set(['free', 'voluntary_tip', 'shared_cost']);
  const serviceFeeType = allowedFees.has(body.serviceFeeType)
    ? (body.serviceFeeType as TripPost['serviceFeeType'])
    : 'free';

  const status: TripStatus = isValidTripStatus(body.status) ? body.status : 'active';
  const id = isValidTripId(body.id)
    ? body.id
    : `trip-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  const rawContacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
  const allowedPreferred = new Set(['whatsapp', 'viber', 'telegram', 'facebook', 'phone', 'any']);
  const preferred = allowedPreferred.has(rawContacts.preferred) ? rawContacts.preferred : 'whatsapp';

  const rawTraveler = body.traveler && typeof body.traveler === 'object' ? body.traveler : {};
  const isGoogle = authUser.signInProvider === 'google.com';

  const trip: TripPost = {
    id,
    userId: authUser.uid, // Enforced strictly from verified token
    departureCity,
    departureCountry: sanitizeText(body.departureCountry, 100) || 'Global',
    ...(body.departureAirportCode ? { departureAirportCode: sanitizeText(body.departureAirportCode, 10) } : {}),
    arrivalCity,
    arrivalCountry: sanitizeText(body.arrivalCountry, 100) || 'Global',
    ...(body.arrivalAirportCode ? { arrivalAirportCode: sanitizeText(body.arrivalAirportCode, 10) } : {}),
    departureDate: sanitizeText(body.departureDate, 30) || lastDropOffDate,
    arrivalDate: sanitizeText(body.arrivalDate, 30) || checkOutDate,
    lastDropOffDate,
    checkOutDate,
    weightCapacityKg,
    weightAvailableKg,
    serviceFeeType,
    feeDescription: sanitizeText(body.feeDescription, 200) || 'Free peer-to-peer baggage carrier',
    announcement: sanitizeText(body.announcement, 2000),
    ...(body.flightNumber ? { flightNumber: sanitizeText(body.flightNumber, 20) } : {}),
    dropOffLocationNote: sanitizeText(body.dropOffLocationNote, 500),
    pickUpLocationNote: sanitizeText(body.pickUpLocationNote, 500),
    acceptedItems: Array.isArray(body.acceptedItems)
      ? body.acceptedItems.slice(0, 20).map((item: unknown) => sanitizeText(item, 80)).filter(Boolean)
      : [],
    prohibitedItems: Array.isArray(body.prohibitedItems)
      ? body.prohibitedItems.slice(0, 20).map((item: unknown) => sanitizeText(item, 100)).filter(Boolean)
      : [],
    contacts: {
      whatsapp: sanitizeText(rawContacts.whatsapp, 40),
      viber: sanitizeText(rawContacts.viber, 40),
      telegram: sanitizeText(rawContacts.telegram, 64),
      facebook: sanitizeText(rawContacts.facebook, 200),
      phone: sanitizeText(rawContacts.phone, 40),
      preferred,
    },
    traveler: {
      name: sanitizeText(rawTraveler.name, 80) || authUser.name || 'Traveler',
      avatarUrl: sanitizeHttpUrl(rawTraveler.avatarUrl, 512) || sanitizeHttpUrl(authUser.picture, 512),
      rating: 5.0,
      reviewCount: 0,
      tripsCompleted: 0,
      isVerified: false, // Never allow client spoofing of platform verification badge
      isGoogleVerified: isGoogle,
      authProvider: isGoogle ? 'google' : 'password',
      createdAt: sanitizeText(rawTraveler.createdAt, 40) || new Date().toISOString(),
      memberSince: sanitizeText(rawTraveler.memberSince, 40) || '2026',
      bio: sanitizeText(rawTraveler.bio, 400),
      languages: Array.isArray(rawTraveler.languages)
        ? rawTraveler.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
        : ['English'],
    },
    createdAt: sanitizeText(body.createdAt, 40) || new Date().toISOString(),
    status,
  };

  return { trip };
}

/**
 * Validates and applies an owner or admin update to an existing trip while preserving
 * immutable ownership (`userId`), `id`, and original `createdAt`.
 */
export function sanitizeTripUpdate(
  existingTrip: TripPost,
  rawBody: unknown,
  authUser: VerifiedFirebaseUser,
  isAdmin: boolean
): { trip?: TripPost; error?: string } {
  if (!isTripOwner(existingTrip, authUser.uid) && !isAdmin) {
    return { error: 'Forbidden: you do not have permission to edit this trip' };
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid trip update payload' };
  }

  const body = rawBody as Record<string, any>;

  const departureCity =
    body.departureCity !== undefined ? sanitizeText(body.departureCity, 100) : existingTrip.departureCity;
  const arrivalCity =
    body.arrivalCity !== undefined ? sanitizeText(body.arrivalCity, 100) : existingTrip.arrivalCity;
  if (!departureCity || !arrivalCity) {
    return { error: 'Departure and arrival cities are required' };
  }

  const lastDropOffDate =
    body.lastDropOffDate !== undefined ? sanitizeText(body.lastDropOffDate, 30) : existingTrip.lastDropOffDate;
  const checkOutDate =
    body.checkOutDate !== undefined ? sanitizeText(body.checkOutDate, 30) : existingTrip.checkOutDate;
  if (!lastDropOffDate || !checkOutDate) {
    return { error: 'Drop-off and delivery dates are required' };
  }
  if (checkOutDate < lastDropOffDate) {
    return { error: 'Delivery date cannot be earlier than drop-off date' };
  }

  const weightAvailableKg =
    body.weightAvailableKg !== undefined ? Number(body.weightAvailableKg) : existingTrip.weightAvailableKg;
  const weightCapacityKg =
    body.weightCapacityKg !== undefined
      ? Number(body.weightCapacityKg)
      : Math.max(existingTrip.weightCapacityKg, weightAvailableKg);
  if (
    !Number.isFinite(weightAvailableKg) ||
    !Number.isFinite(weightCapacityKg) ||
    weightAvailableKg < 0.5 ||
    weightAvailableKg > 200 ||
    weightCapacityKg < 0.5 ||
    weightCapacityKg > 200
  ) {
    return { error: 'Weight capacity must be between 0.5 kg and 200 kg' };
  }

  const allowedFees = new Set(['free', 'voluntary_tip', 'shared_cost']);
  const serviceFeeType =
    body.serviceFeeType !== undefined && allowedFees.has(body.serviceFeeType)
      ? (body.serviceFeeType as TripPost['serviceFeeType'])
      : existingTrip.serviceFeeType;

  let status: TripStatus = existingTrip.status;
  if (body.status !== undefined) {
    if (!isValidTripStatus(body.status)) {
      return { error: 'Invalid trip status' };
    }
    status = body.status;
  }

  const rawContacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
  const allowedPreferred = new Set(['whatsapp', 'viber', 'telegram', 'facebook', 'phone', 'any']);
  const preferred = allowedPreferred.has(rawContacts.preferred)
    ? rawContacts.preferred
    : existingTrip.contacts?.preferred || 'whatsapp';

  const rawTraveler = body.traveler && typeof body.traveler === 'object' ? body.traveler : {};

  const updated: TripPost = {
    ...existingTrip,
    id: existingTrip.id,
    userId: existingTrip.userId, // Immutable ownership
    createdAt: existingTrip.createdAt,
    updatedAt: new Date().toISOString(),
    departureCity,
    departureCountry:
      body.departureCountry !== undefined
        ? sanitizeText(body.departureCountry, 100) || 'Global'
        : existingTrip.departureCountry,
    ...(body.departureAirportCode !== undefined
      ? sanitizeText(body.departureAirportCode, 10)
        ? { departureAirportCode: sanitizeText(body.departureAirportCode, 10) }
        : {}
      : existingTrip.departureAirportCode
      ? { departureAirportCode: existingTrip.departureAirportCode }
      : {}),
    arrivalCity,
    arrivalCountry:
      body.arrivalCountry !== undefined
        ? sanitizeText(body.arrivalCountry, 100) || 'Global'
        : existingTrip.arrivalCountry,
    ...(body.arrivalAirportCode !== undefined
      ? sanitizeText(body.arrivalAirportCode, 10)
        ? { arrivalAirportCode: sanitizeText(body.arrivalAirportCode, 10) }
        : {}
      : existingTrip.arrivalAirportCode
      ? { arrivalAirportCode: existingTrip.arrivalAirportCode }
      : {}),
    departureDate:
      body.departureDate !== undefined ? sanitizeText(body.departureDate, 30) || lastDropOffDate : lastDropOffDate,
    arrivalDate:
      body.arrivalDate !== undefined ? sanitizeText(body.arrivalDate, 30) || checkOutDate : checkOutDate,
    lastDropOffDate,
    checkOutDate,
    weightCapacityKg,
    weightAvailableKg,
    serviceFeeType,
    feeDescription:
      body.feeDescription !== undefined
        ? sanitizeText(body.feeDescription, 200) || 'Free peer-to-peer baggage carrier'
        : existingTrip.feeDescription,
    announcement:
      body.announcement !== undefined ? sanitizeText(body.announcement, 2000) : existingTrip.announcement,
    ...(body.flightNumber !== undefined
      ? sanitizeText(body.flightNumber, 20)
        ? { flightNumber: sanitizeText(body.flightNumber, 20) }
        : {}
      : existingTrip.flightNumber
      ? { flightNumber: existingTrip.flightNumber }
      : {}),
    dropOffLocationNote:
      body.dropOffLocationNote !== undefined
        ? sanitizeText(body.dropOffLocationNote, 500)
        : existingTrip.dropOffLocationNote,
    pickUpLocationNote:
      body.pickUpLocationNote !== undefined
        ? sanitizeText(body.pickUpLocationNote, 500)
        : existingTrip.pickUpLocationNote,
    acceptedItems: Array.isArray(body.acceptedItems)
      ? body.acceptedItems.slice(0, 20).map((item: unknown) => sanitizeText(item, 80)).filter(Boolean)
      : existingTrip.acceptedItems,
    prohibitedItems: Array.isArray(body.prohibitedItems)
      ? body.prohibitedItems.slice(0, 20).map((item: unknown) => sanitizeText(item, 100)).filter(Boolean)
      : existingTrip.prohibitedItems,
    contacts: {
      whatsapp:
        rawContacts.whatsapp !== undefined
          ? sanitizeText(rawContacts.whatsapp, 40)
          : existingTrip.contacts?.whatsapp || '',
      viber:
        rawContacts.viber !== undefined ? sanitizeText(rawContacts.viber, 40) : existingTrip.contacts?.viber || '',
      telegram:
        rawContacts.telegram !== undefined
          ? sanitizeText(rawContacts.telegram, 64)
          : existingTrip.contacts?.telegram || '',
      facebook:
        rawContacts.facebook !== undefined
          ? sanitizeText(rawContacts.facebook, 200)
          : existingTrip.contacts?.facebook || '',
      phone:
        rawContacts.phone !== undefined
          ? sanitizeText(rawContacts.phone, 40)
          : existingTrip.contacts?.phone || '',
      preferred,
    },
    traveler: {
      ...existingTrip.traveler,
      name:
        rawTraveler.name !== undefined
          ? sanitizeText(rawTraveler.name, 80) || existingTrip.traveler.name
          : existingTrip.traveler.name,
      bio: rawTraveler.bio !== undefined ? sanitizeText(rawTraveler.bio, 400) : existingTrip.traveler.bio,
      languages: Array.isArray(rawTraveler.languages)
        ? rawTraveler.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
        : existingTrip.traveler.languages,
      isVerified:
        isAdmin && typeof rawTraveler.isVerified === 'boolean'
          ? rawTraveler.isVerified
          : Boolean(existingTrip.traveler.isVerified),
    },
    status,
  };

  return { trip: updated };
}

export function sanitizeUserInput(
  rawBody: unknown,
  authUser: VerifiedFirebaseUser,
  options?: { existingUser?: UserAccount | null; isAdmin?: boolean }
): { user?: UserAccount; error?: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid user payload' };
  }

  const body = rawBody as Record<string, any>;
  const existing = options?.existingUser;
  const email = authUser.email || sanitizeText(body.email, 160).toLowerCase();
  const name = sanitizeText(body.name, 80) || authUser.name || existing?.name || (email ? email.split('@')[0] : 'Traveler');

  if (!email) {
    return { error: 'Verified email is required' };
  }

  const rawContacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
  const allowedPreferred = new Set(['whatsapp', 'viber', 'telegram', 'facebook', 'phone', 'any']);
  const callerIsAdmin = Boolean(options?.isAdmin || isServerAdmin(authUser, existing));
  const resolvedRole: 'user' | 'admin' =
    callerIsAdmin && email.toLowerCase() === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user';

  const user: UserAccount = {
    id: authUser.uid, // Enforced strictly from verified token
    email,
    name,
    role: resolvedRole,
    avatarUrl: sanitizeHttpUrl(body.avatarUrl, 512) || sanitizeHttpUrl(authUser.picture, 512) || existing?.avatarUrl || '',
    bio: sanitizeText(body.bio, 400) || existing?.bio || 'Community luggage traveler',
    isVerified: Boolean(authUser.emailVerified || existing?.isVerified),
    contacts: {
      whatsapp: sanitizeText(rawContacts.whatsapp, 40),
      viber: sanitizeText(rawContacts.viber, 40),
      telegram: sanitizeText(rawContacts.telegram, 64),
      facebook: sanitizeText(rawContacts.facebook, 200),
      phone: sanitizeText(rawContacts.phone, 40),
      preferred: allowedPreferred.has(rawContacts.preferred) ? rawContacts.preferred : 'whatsapp',
    },
    rating: 5.0,
    tripsCompleted: existing?.tripsCompleted ?? 0,
    memberSince:
      sanitizeText(body.memberSince, 40) ||
      existing?.memberSince ||
      new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    languages: Array.isArray(body.languages)
      ? body.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
      : existing?.languages || ['English', 'Myanmar'],
    createdAt: existing?.createdAt || sanitizeText(body.createdAt, 40) || new Date().toISOString(),
  };

  return { user };
}

/**
 * Sanitizes administrator updates on behalf of a target user account.
 */
export function sanitizeAdminUserUpdate(
  existingUser: UserAccount,
  rawBody: unknown
): { user?: UserAccount; error?: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid user update payload' };
  }

  const body = rawBody as Record<string, any>;
  const name = body.name !== undefined ? sanitizeText(body.name, 80) : existingUser.name;
  if (!name) {
    return { error: 'User name cannot be empty' };
  }

  const rawContacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
  const allowedPreferred = new Set(['whatsapp', 'viber', 'telegram', 'facebook', 'phone', 'any']);
  const role: 'user' | 'admin' =
    existingUser.email.trim().toLowerCase() === EXCLUSIVE_ADMIN_EMAIL ? 'admin' : 'user';

  const updated: UserAccount = {
    ...existingUser,
    id: existingUser.id,
    email: existingUser.email,
    name,
    bio: body.bio !== undefined ? sanitizeText(body.bio, 400) : existingUser.bio,
    role,
    isVerified: typeof body.isVerified === 'boolean' ? body.isVerified : existingUser.isVerified,
    contacts: {
      whatsapp:
        rawContacts.whatsapp !== undefined
          ? sanitizeText(rawContacts.whatsapp, 40)
          : existingUser.contacts?.whatsapp || '',
      viber:
        rawContacts.viber !== undefined ? sanitizeText(rawContacts.viber, 40) : existingUser.contacts?.viber || '',
      telegram:
        rawContacts.telegram !== undefined
          ? sanitizeText(rawContacts.telegram, 64)
          : existingUser.contacts?.telegram || '',
      facebook:
        rawContacts.facebook !== undefined
          ? sanitizeText(rawContacts.facebook, 200)
          : existingUser.contacts?.facebook || '',
      phone:
        rawContacts.phone !== undefined
          ? sanitizeText(rawContacts.phone, 40)
          : existingUser.contacts?.phone || '',
      preferred: allowedPreferred.has(rawContacts.preferred)
        ? rawContacts.preferred
        : existingUser.contacts?.preferred || 'whatsapp',
    },
    languages: Array.isArray(body.languages)
      ? body.languages.slice(0, 10).map((l: unknown) => sanitizeText(l, 40)).filter(Boolean)
      : existingUser.languages || ['English', 'Myanmar'],
  };

  return { user: updated };
}

export function isValidPartnerId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{1,78}[a-z0-9]$/.test(id.trim().toLowerCase());
}

export function slugifyPartnerId(name: string): string {
  const base = sanitizeText(name, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (base.length >= 3) return base;
  return `partner-${crypto.randomBytes(3).toString('hex')}`;
}

export const DEFAULT_CARGO_LOGO_URL = '/pwa-192x192.png';
const KHINT_POWER_DEFAULT_LOGO_URL = '/ads/khint-power-logo.jpg';

const SAFE_RASTER_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i;
const MAX_DATA_IMAGE_LEN = 450_000;

export function sanitizeAssetOrHttpUrl(value: unknown, maxLen: number = 2048): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_DATA_IMAGE_LEN) return '';
    return SAFE_RASTER_DATA_IMAGE_RE.test(trimmed) ? trimmed : '';
  }
  const capped = trimmed.slice(0, maxLen);
  // Allow safe local relative asset paths (e.g. /pwa-192x192.png or /ads/...) without protocol injection
  if (capped.startsWith('/') && !capped.startsWith('//') && !/[<>"'\s]/.test(capped)) {
    return capped;
  }
  return sanitizeHttpUrl(capped, maxLen);
}

export function sanitizeCargoPartnerInput(
  rawBody: unknown,
  existingPartner?: CargoPartner | null
): { partner?: CargoPartner; error?: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid cargo partner payload' };
  }

  const body = rawBody as Record<string, any>;
  const name = sanitizeText(body.name, 120);
  if (!name) {
    return { error: 'Partner business name is required' };
  }

  const requestedId = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
  const id = existingPartner
    ? existingPartner.id
    : requestedId && isValidPartnerId(requestedId)
    ? requestedId
    : slugifyPartnerId(name);

  if (!isValidPartnerId(id)) {
    return { error: 'Partner ID must use 3-80 lowercase letters, numbers, or hyphens' };
  }

  const description = sanitizeText(body.description, 2000);
  if (!description) {
    return { error: 'Partner description is required' };
  }

  const allowedFreightModes = new Set<PartnerFreightMode['mode']>(['air', 'sea', 'land', 'express', 'ecommerce']);
  const freightModes: PartnerFreightMode[] = Array.isArray(body.freightModes)
    ? body.freightModes
        .slice(0, 25)
        .map((m: any) => {
          if (!m || typeof m !== 'object') return null;
          const title = sanitizeText(m.title, 80);
          if (!title) return null;
          const mode: PartnerFreightMode['mode'] = allowedFreightModes.has(m.mode) ? m.mode : 'air';
          return {
            mode,
            title,
            transitTime: sanitizeText(m.transitTime, 120) || 'Contact for schedule',
            cutOffSchedule: sanitizeText(m.cutOffSchedule, 120) || 'Contact desk for cut-off',
            ...(sanitizeText(m.minWeight, 60) ? { minWeight: sanitizeText(m.minWeight, 60) } : {}),
            rateNote: sanitizeText(m.rateNote, 240) || 'Contact partner for kilo rates',
            highlights: Array.isArray(m.highlights)
              ? m.highlights.slice(0, 10).map((h: unknown) => sanitizeText(h, 160)).filter(Boolean)
              : [],
          };
        })
        .filter(Boolean) as PartnerFreightMode[]
    : existingPartner?.freightModes || [];

  const serviceRegions: PartnerServiceRegion[] = Array.isArray(body.serviceRegions)
    ? (body.serviceRegions
        .slice(0, 50)
        .map((r: any) => {
          if (typeof r === 'string') {
            const country = sanitizeText(r, 80);
            return country ? { country } : null;
          }
          if (!r || typeof r !== 'object') return null;
          const country = sanitizeText(r.country, 80);
          if (!country) return null;
          return {
            country,
            ...(sanitizeText(r.corridorLabel, 80) ? { corridorLabel: sanitizeText(r.corridorLabel, 80) } : {}),
            ...(sanitizeText(r.transitEstimate, 80) ? { transitEstimate: sanitizeText(r.transitEstimate, 80) } : {}),
          };
        })
        .filter((r): r is PartnerServiceRegion => r !== null))
    : existingPartner?.serviceRegions || [];

  const addresses: PartnerBranchAddress[] = Array.isArray(body.addresses)
    ? body.addresses
        .slice(0, 20)
        .map((a: any, idx: number) => {
          if (!a || typeof a !== 'object') return null;
          const country = sanitizeText(a.country, 80);
          const city = sanitizeText(a.city, 80);
          const branchName = sanitizeText(a.branchName, 120);
          const addressLine = sanitizeText(a.addressLine, 300);
          if (!branchName && !addressLine) return null;
          return {
            id: sanitizeText(a.id, 64) || `branch-${idx + 1}-${Date.now()}`,
            country: country || 'Myanmar',
            city: city || 'Yangon',
            branchName: branchName || `${city || 'Main'} Branch`,
            addressLine: addressLine || city || country,
            ...(sanitizeText(a.postalCode, 30) ? { postalCode: sanitizeText(a.postalCode, 30) } : {}),
            ...(sanitizeText(a.receivingCodeHint, 200) ? { receivingCodeHint: sanitizeText(a.receivingCodeHint, 200) } : {}),
            ...(sanitizeText(a.hoursNote, 160) ? { hoursNote: sanitizeText(a.hoursNote, 160) } : {}),
          };
        })
        .filter(Boolean) as PartnerBranchAddress[]
    : existingPartner?.addresses || [];

  const allowedAnnCategories = new Set<PartnerAnnouncement['category']>(['rate_update', 'schedule', 'notice', 'promotion']);
  const announcements: PartnerAnnouncement[] = Array.isArray(body.announcements)
    ? body.announcements
        .slice(0, 20)
        .map((ann: any, idx: number) => {
          if (!ann || typeof ann !== 'object') return null;
          const title = sanitizeText(ann.title, 160);
          const content = sanitizeText(ann.content, 2000);
          if (!title && !content) return null;
          return {
            id: sanitizeText(ann.id, 64) || `ann-${idx + 1}-${Date.now()}`,
            title: title || 'Partner Announcement',
            date: sanitizeText(ann.date, 30) || new Date().toISOString().slice(0, 10),
            pinned: Boolean(ann.pinned),
            category: allowedAnnCategories.has(ann.category) ? ann.category : 'notice',
            content: content || title,
          };
        })
        .filter(Boolean) as PartnerAnnouncement[]
    : existingPartner?.announcements || [];

  const rawHours = body.businessHours && typeof body.businessHours === 'object' ? body.businessHours : {};
  const businessHours = {
    timezone: sanitizeText(rawHours.timezone, 80) || existingPartner?.businessHours?.timezone || 'MMT (UTC+6:30)',
    summary: sanitizeText(rawHours.summary, 120) || existingPartner?.businessHours?.summary || 'Mon – Sat: 09:00 AM – 06:00 PM',
    schedule: Array.isArray(rawHours.schedule)
      ? rawHours.schedule
          .slice(0, 10)
          .map((row: any) => {
            if (!row || typeof row !== 'object') return null;
            const days = sanitizeText(row.days, 80);
            const hours = sanitizeText(row.hours, 80);
            if (!days || !hours) return null;
            const note = sanitizeText(row.note, 160);
            return { days, hours, ...(note ? { note } : {}) };
          })
          .filter(Boolean)
      : existingPartner?.businessHours?.schedule || [],
  };

  const rawContacts = body.contacts && typeof body.contacts === 'object' ? body.contacts : {};
  const phones = Array.isArray(rawContacts.phones)
    ? rawContacts.phones
        .slice(0, 15)
        .map((p: any, idx: number) => {
          if (!p || typeof p !== 'object') return null;
          const number = sanitizeText(p.number, 40);
          if (!number) return null;
          const country = sanitizeText(p.country, 60);
          return {
            id: sanitizeText(p.id, 64) || `phone-${idx + 1}`,
            label: sanitizeText(p.label, 80) || 'Support Desk',
            ...(country ? { country } : {}),
            number,
          };
        })
        .filter(Boolean)
    : existingPartner?.contacts?.phones || [];

  const sanitizeMessagingList = (list: unknown, prefix: string, fallback: any[]) =>
    Array.isArray(list)
      ? list
          .slice(0, 15)
          .map((item: any, idx: number) => {
            if (!item || typeof item !== 'object') return null;
            const value = sanitizeText(item.value, 60);
            if (!value) return null;
            return {
              id: sanitizeText(item.id, 64) || `${prefix}-${idx + 1}`,
              label: sanitizeText(item.label, 80) || 'Support',
              value,
            };
          })
          .filter(Boolean)
      : fallback;

  const facebook = Array.isArray(rawContacts.facebook)
    ? rawContacts.facebook
        .slice(0, 10)
        .map((fb: any) => {
          if (!fb || typeof fb !== 'object') return null;
          const url = sanitizeHttpUrl(fb.url, 300);
          if (!url) return null;
          return {
            label: sanitizeText(fb.label, 100) || 'Facebook Page',
            url,
          };
        })
        .filter(Boolean)
    : existingPartner?.contacts?.facebook || [];

  if (
    typeof body.logoUrl === 'string' &&
    body.logoUrl.trim().toLowerCase().startsWith('data:') &&
    !sanitizeAssetOrHttpUrl(body.logoUrl, 2048)
  ) {
    return {
      error:
        'Uploaded logo image exceeds the maximum supported size (450 KB) or uses an unsupported image format. Please upload a PNG, JPG, GIF, or WebP image.',
    };
  }

  const sanitizedIncomingLogo = sanitizeAssetOrHttpUrl(body.logoUrl, 2048);
  const resolvedIncomingLogo =
    sanitizedIncomingLogo &&
    (id === 'khint-power' || sanitizedIncomingLogo !== KHINT_POWER_DEFAULT_LOGO_URL)
      ? sanitizedIncomingLogo
      : '';
  const existingSafeLogo =
    existingPartner?.logoUrl &&
    (id === 'khint-power' || existingPartner.logoUrl !== KHINT_POWER_DEFAULT_LOGO_URL)
      ? existingPartner.logoUrl
      : DEFAULT_CARGO_LOGO_URL;
  const logoUrl = resolvedIncomingLogo || existingSafeLogo;
  const requestedFallback = sanitizeAssetOrHttpUrl(body.fallbackLogoUrl, 2048);
  const safeRequestedFallback =
    requestedFallback &&
    (id === 'khint-power' || requestedFallback !== KHINT_POWER_DEFAULT_LOGO_URL)
      ? requestedFallback
      : '';
  const existingCompactFallback =
    existingPartner?.fallbackLogoUrl &&
    !existingPartner.fallbackLogoUrl.startsWith('data:') &&
    (id === 'khint-power' || existingPartner.fallbackLogoUrl !== KHINT_POWER_DEFAULT_LOGO_URL)
      ? existingPartner.fallbackLogoUrl
      : DEFAULT_CARGO_LOGO_URL;
  const fallbackLogoUrl =
    safeRequestedFallback &&
    (!safeRequestedFallback.startsWith('data:') || safeRequestedFallback.length <= 2048)
      ? safeRequestedFallback
      : logoUrl.startsWith('data:')
      ? existingCompactFallback
      : logoUrl;
  const hasWebsiteField = Object.prototype.hasOwnProperty.call(body, 'websiteUrl');
  const rawWebsiteInput = typeof body.websiteUrl === 'string' ? body.websiteUrl.trim().slice(0, 300) : '';
  const candidateWebsiteUrl =
    rawWebsiteInput &&
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(rawWebsiteInput) &&
    rawWebsiteInput.includes('.') &&
    !/\s/.test(rawWebsiteInput) &&
    !rawWebsiteInput.startsWith('/') &&
    !rawWebsiteInput.startsWith('.')
      ? `https://${rawWebsiteInput}`
      : rawWebsiteInput;
  const websiteUrl = hasWebsiteField
    ? sanitizeHttpUrl(candidateWebsiteUrl, 300)
    : sanitizeHttpUrl(existingPartner?.websiteUrl, 300);
  const email = sanitizeText(rawContacts.email, 160).toLowerCase();
  const nowIso = new Date().toISOString();

  const resolvedSubscriptionTier: CargoPartner['subscriptionTier'] =
    body.subscriptionTier === 'cargo_partner'
      ? 'cargo_partner'
      : body.subscriptionTier === 'free'
      ? 'free'
      : existingPartner?.subscriptionTier === 'cargo_partner'
      ? 'cargo_partner'
      : 'free';

  const resolvedOwnerUid = sanitizeText(body.ownerUid, 128) || existingPartner?.ownerUid;
  const resolvedLoginHash = sanitizeText(body.loginHash, 128) || existingPartner?.loginHash;
  const resolvedAuthRevision =
    typeof body.authRevision === 'number' && Number.isFinite(body.authRevision)
      ? Math.max(0, Math.floor(body.authRevision))
      : existingPartner?.authRevision;
  const resolvedAccountUsername = sanitizeText(body.accountUsername, 80).toLowerCase() || existingPartner?.accountUsername;
  const resolvedHasAccount =
    Boolean(body.hasAccount) || Boolean(existingPartner?.hasAccount) || Boolean(resolvedOwnerUid);

  const partner: CargoPartner = {
    id,
    name,
    shortName: sanitizeText(body.shortName, 80) || name,
    categoryLabel: sanitizeText(body.categoryLabel, 60) || 'Cargo Service',
    tagline: sanitizeText(body.tagline, 160) || 'International Cargo & Forwarding Service',
    feedText: sanitizeText(body.feedText, 120) || sanitizeText(body.tagline, 120) || 'Cargo & Logistics',
    description,
    logoUrl,
    fallbackLogoUrl,
    ...(hasWebsiteField ? { websiteUrl } : websiteUrl ? { websiteUrl } : {}),
    ...(sanitizeText(body.establishedYear, 16) ? { establishedYear: sanitizeText(body.establishedYear, 16) } : {}),
    isActive: body.isActive !== false,
    subscriptionTier: resolvedSubscriptionTier,
    ...(resolvedOwnerUid ? { ownerUid: resolvedOwnerUid } : {}),
    ...(resolvedLoginHash ? { loginHash: resolvedLoginHash } : {}),
    ...(resolvedAuthRevision !== undefined ? { authRevision: resolvedAuthRevision } : {}),
    ...(resolvedAccountUsername ? { accountUsername: resolvedAccountUsername } : {}),
    ...(resolvedHasAccount ? { hasAccount: true } : {}),
    createdAt: existingPartner?.createdAt || nowIso,
    updatedAt: nowIso,
    servicesOffered: Array.isArray(body.servicesOffered)
      ? body.servicesOffered.slice(0, 20).map((s: unknown) => sanitizeText(s, 120)).filter(Boolean)
      : existingPartner?.servicesOffered || [],
    serviceRegions,
    freightModes,
    addresses,
    businessHours,
    announcements,
    contacts: {
      phones,
      whatsapp: sanitizeMessagingList(rawContacts.whatsapp, 'wa', existingPartner?.contacts?.whatsapp || []),
      viber: sanitizeMessagingList(rawContacts.viber, 'viber', existingPartner?.contacts?.viber || []),
      facebook,
      ...(email ? { email } : {}),
    },
    volumetricRule:
      sanitizeText(body.volumetricRule, 500) ||
      existingPartner?.volumetricRule ||
      'Length (cm) × Width (cm) × Height (cm) ÷ 6,000 = Volumetric Weight (kg).',
    warehouseLabelingSteps: Array.isArray(body.warehouseLabelingSteps)
      ? body.warehouseLabelingSteps.slice(0, 15).map((s: unknown) => sanitizeText(s, 240)).filter(Boolean)
      : existingPartner?.warehouseLabelingSteps || [],
    acceptedCargo: Array.isArray(body.acceptedCargo)
      ? body.acceptedCargo.slice(0, 25).map((s: unknown) => sanitizeText(s, 140)).filter(Boolean)
      : existingPartner?.acceptedCargo || [],
    restrictedCargo: Array.isArray(body.restrictedCargo)
      ? body.restrictedCargo.slice(0, 25).map((s: unknown) => sanitizeText(s, 140)).filter(Boolean)
      : existingPartner?.restrictedCargo || [],
  };

  return { partner };
}

function normalizeFreightModesForCompare(modes: unknown): string {
  if (!Array.isArray(modes)) return '[]';
  const normalized = modes
    .map((m: any) => {
      if (!m || typeof m !== 'object') return null;
      const title = sanitizeText(m.title, 80);
      if (!title) return null;
      return {
        mode: sanitizeText(m.mode, 20) || 'air',
        title,
        transitTime: sanitizeText(m.transitTime, 120),
        cutOffSchedule: sanitizeText(m.cutOffSchedule, 120),
        minWeight: sanitizeText(m.minWeight, 60),
        rateNote: sanitizeText(m.rateNote, 240),
        highlights: Array.isArray(m.highlights)
          ? m.highlights.slice(0, 10).map((h: unknown) => sanitizeText(h, 160)).filter(Boolean)
          : [],
      };
    })
    .filter(Boolean);
  return JSON.stringify(normalized);
}

/**
 * Sanitizes Cargo Service self-service updates while strictly enforcing server-side
 * Cargo Partner subscription gating for Freight Modes & Schedules.
 */
export function sanitizeCargoPartnerOwnerUpdate(
  existingPartner: CargoPartner,
  rawBody: unknown
): { partner?: CargoPartner; error?: string; statusCode?: number } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid cargo service update payload', statusCode: 400 };
  }

  const body = rawBody as Record<string, any>;
  const isSubscribed = existingPartner.subscriptionTier === 'cargo_partner';

  if (!isSubscribed && body.freightModes !== undefined) {
    const existingNormalized = normalizeFreightModesForCompare(existingPartner.freightModes || []);
    const incomingNormalized = normalizeFreightModesForCompare(body.freightModes);
    if (incomingNormalized !== existingNormalized) {
      return {
        error:
          'Cargo Partner subscription is required to add or update Freight Modes & Schedules. Please contact our Facebook page for a premium subscription.',
        statusCode: 403,
      };
    }
  }

  const guardedBody: Record<string, any> = {
    ...body,
    id: existingPartner.id,
    subscriptionTier: existingPartner.subscriptionTier === 'cargo_partner' ? 'cargo_partner' : 'free',
    isActive: existingPartner.isActive !== false,
    ownerUid: existingPartner.ownerUid,
    loginHash: existingPartner.loginHash,
    authRevision: existingPartner.authRevision,
    accountUsername: existingPartner.accountUsername,
    hasAccount: existingPartner.hasAccount,
    ...(isSubscribed ? {} : { freightModes: existingPartner.freightModes || [] }),
  };

  const result = sanitizeCargoPartnerInput(guardedBody, existingPartner);
  if (result.error || !result.partner) {
    return { error: result.error || 'Invalid cargo service payload', statusCode: 400 };
  }

  return { partner: result.partner };
}

/**
 * Validates self-registration payload for a new Cargo Service account (strictly email + password, no social login).
 */
export function sanitizeCargoRegistrationInput(rawBody: unknown): {
  email?: string;
  password?: string;
  partner?: CargoPartner;
  error?: string;
} {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { error: 'Invalid registration payload' };
  }
  const body = rawBody as Record<string, any>;
  const email = sanitizeText(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const name = sanitizeText(body.name || body.businessName, 120);

  if (!name) {
    return { error: 'Cargo service business name is required' };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { error: 'Valid email address is required' };
  }
  if (email === EXCLUSIVE_ADMIN_EMAIL) {
    return { error: 'This email is reserved and cannot be used for a Cargo Service account' };
  }
  if (!password || password.length < 8 || password.length > 128) {
    return { error: 'Password must be between 8 and 128 characters' };
  }

  const tagline = sanitizeText(body.tagline, 160) || 'International Cargo & Forwarding Service';
  const description =
    sanitizeText(body.description, 2000) ||
    `${name} cargo service profile on LuuKyone.`;
  const phone = sanitizeText(body.phone, 40);
  const whatsapp = sanitizeText(body.whatsapp, 40) || phone;
  const city = sanitizeText(body.city, 80) || 'Yangon';
  const country = sanitizeText(body.country, 80) || 'Myanmar';

  if (
    typeof body.logoUrl === 'string' &&
    body.logoUrl.trim().toLowerCase().startsWith('data:') &&
    !sanitizeAssetOrHttpUrl(body.logoUrl, 2048)
  ) {
    return {
      error:
        'Uploaded logo image exceeds the maximum supported size (450 KB) or uses an unsupported image format. Please upload a PNG, JPG, GIF, or WebP image.',
    };
  }
  const uploadedLogoUrl = sanitizeAssetOrHttpUrl(body.logoUrl, 2048) || DEFAULT_CARGO_LOGO_URL;

  const { partner, error } = sanitizeCargoPartnerInput({
    name,
    shortName: sanitizeText(body.shortName, 80) || name,
    categoryLabel: 'Cargo Service',
    tagline,
    feedText: tagline,
    description,
    logoUrl: uploadedLogoUrl,
    fallbackLogoUrl: uploadedLogoUrl.startsWith('data:') ? DEFAULT_CARGO_LOGO_URL : uploadedLogoUrl,
    subscriptionTier: 'free',
    isActive: true,
    serviceRegions: [{ country }],
    servicesOffered: ['Cargo Forwarding'],
    freightModes: [],
    addresses: [
      {
        id: `branch-1-${Date.now()}`,
        country,
        city,
        branchName: `${city} Office`,
        addressLine: sanitizeText(body.addressLine, 300) || `${city}, ${country}`,
      },
    ],
    contacts: {
      phones: phone ? [{ id: `phone-1`, label: 'Dispatch Desk', country, number: phone }] : [],
      whatsapp: whatsapp ? [{ id: `wa-1`, label: 'WhatsApp Support', value: whatsapp }] : [],
      viber: [],
      facebook: [],
      email,
    },
  });

  if (error || !partner) {
    return { error: error || 'Invalid cargo service profile' };
  }

  return {
    email,
    password,
    partner: {
      ...partner,
      subscriptionTier: 'free',
      freightModes: [],
    },
  };
}

/**
 * Computes allowed CORS origin (strict allowlist, no wildcard '*').
 */
export function resolveAllowedCorsOrigin(req: any): string | null {
  const origin = req?.headers?.origin;
  if (!origin || typeof origin !== 'string') return null;

  const allowed = new Set<string>(['https://luukyone.astronerd.me']);

  if (process.env.APP_URL) {
    try {
      allowed.add(new URL(process.env.APP_URL).origin);
    } catch {}
  }

  if (process.env.VERCEL_URL) {
    allowed.add(`https://${process.env.VERCEL_URL}`);
  }

  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  if (typeof host === 'string' && host.trim()) {
    allowed.add(`https://${host.trim()}`);
    allowed.add(`http://${host.trim()}`);
  }

  if (process.env.NODE_ENV !== 'production') {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
  }

  return allowed.has(origin) ? origin : null;
}

export function applyCorsHeaders(req: any, res: any, methods: string = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'): void {
  const allowedOrigin = resolveAllowedCorsOrigin(req);
  res.setHeader('Vary', 'Origin');
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export function applySecurityHeaders(req: any, res: any): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');

  const proto = req?.headers?.['x-forwarded-proto'];
  if (process.env.NODE_ENV === 'production' || proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

// Lightweight sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  req: any,
  bucket: string,
  maxRequests: number,
  windowMs: number = 60_000
): boolean {
  const forwarded = req?.headers?.['x-forwarded-for'];
  const ip =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();

  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
    }
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  existing.count += 1;
  return true;
}

function normalizeServerDuplicateToken(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isServerTripExpired(trip: TripPost, now: Date = new Date()): boolean {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const dateStr = trip.lastDropOffDate || trip.checkOutDate || trip.arrivalDate || trip.departureDate || '';
  if (!dateStr) return false;
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setHours(0, 0, 0, 0);
    return d.getTime() < today.getTime();
  }
  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) return false;
  parsed.setHours(0, 0, 0, 0);
  return parsed.getTime() < today.getTime();
}

/**
 * Checks if the traveler already has an active, non-expired trip with the same
 * route, dates, and announcement text so server POST /api/trips prevents exact duplicate postings
 * while still allowing distinct trips on the same route and dates.
 */
export function findServerDuplicateActiveTrip(
  existingTrips: readonly TripPost[],
  candidate: TripPost,
  referenceDate?: Date
): TripPost | null {
  if (!Array.isArray(existingTrips) || candidate.status !== 'active') return null;
  const userId = (candidate.userId || '').trim();
  const dep = normalizeServerDuplicateToken(candidate.departureCity);
  const arr = normalizeServerDuplicateToken(candidate.arrivalCity);
  const dropOff = (candidate.lastDropOffDate || '').trim();
  const checkOut = (candidate.checkOutDate || '').trim();
  const announcement = normalizeServerDuplicateToken(candidate.announcement);
  if (!userId || !dep || !arr || !dropOff || !checkOut || !announcement) return null;

  for (const trip of existingTrips) {
    if (!trip || trip.id === candidate.id || trip.status !== 'active') continue;
    if (isServerTripExpired(trip, referenceDate)) continue;
    if (
      (trip.userId || '').trim() === userId &&
      normalizeServerDuplicateToken(trip.departureCity) === dep &&
      normalizeServerDuplicateToken(trip.arrivalCity) === arr &&
      (trip.lastDropOffDate || '').trim() === dropOff &&
      (trip.checkOutDate || '').trim() === checkOut &&
      normalizeServerDuplicateToken(trip.announcement) === announcement
    ) {
      return trip;
    }
  }
  return null;
}

