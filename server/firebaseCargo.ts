import { FIREBASE_PUBLIC_CONFIG } from '../src/config/firebasePublicConfig.ts';
import type { CargoPartner } from '../src/types/partner.ts';
import {
  getFirebaseProjectId,
  sanitizeCargoPartnerForPublic,
  sanitizeText,
  verifyRequestAuth,
  type VerifiedFirebaseUser,
} from './security.ts';
import { parseFirestorePartnerDocument, parseFirestoreValue } from './firestorePartners.ts';
import { findCargoCredentialByUid, getAllPartners, getPartnerById } from './storage.ts';

export interface FirebaseAuthCredentialsResult {
  idToken: string;
  email: string;
  refreshToken?: string;
  expiresIn?: string;
  localId: string;
}

export interface FirebaseRestResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  code?: string;
  error?: string;
}

export interface CargoAccountDocument {
  uid: string;
  partnerId: string;
  identifier: string;
  email?: string;
  username?: string;
  loginHash: string;
  authRevision: number;
  authEmail: string;
  role: 'cargo';
  createdAt: string;
  updatedAt: string;
}

export function getFirebaseWebApiKey(): string {
  return (
    process.env.FIREBASE_WEB_API_KEY?.trim() ||
    process.env.VITE_FIREBASE_API_KEY?.trim() ||
    FIREBASE_PUBLIC_CONFIG.apiKey
  );
}

export function isFirestoreRestSyncDisabled(): boolean {
  return process.env.DISABLE_FIRESTORE_REST_SYNC === '1';
}

export function extractBearerToken(rawHeader?: string | null): string {
  if (!rawHeader || typeof rawHeader !== 'string') return '';
  const trimmed = rawHeader.trim();
  if (!trimmed) return '';
  return trimmed.toLowerCase().startsWith('bearer ') ? trimmed.slice(7).trim() : trimmed;
}

/**
 * Returns true if the token looks like an RS256 Firebase Auth ID token
 * (as opposed to an internal HS256 LKA/LKC/LKU token).
 */
export function isFirebaseJwtToken(rawToken?: string | null): boolean {
  const token = extractBearerToken(rawToken);
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0]) return false;
  try {
    const normalized = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const header = JSON.parse(Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8'));
    return Boolean(header && typeof header === 'object' && header.alg === 'RS256');
  } catch {
    return false;
  }
}

export function mapIdentityToolkitError(codeRaw?: string): { status: number; message: string } {
  const code = String(codeRaw || '').toUpperCase();
  if (code.includes('EMAIL_EXISTS')) {
    return { status: 409, message: 'An account with this email already exists. Please sign in instead.' };
  }
  if (code.includes('INVALID_LOGIN_CREDENTIALS') || code.includes('INVALID_PASSWORD') || code.includes('EMAIL_NOT_FOUND')) {
    return { status: 401, message: 'Invalid cargo service login email/username or password.' };
  }
  if (code.includes('USER_DISABLED')) {
    return { status: 403, message: 'This cargo service account has been disabled.' };
  }
  if (code.includes('WEAK_PASSWORD')) {
    return { status: 400, message: 'Password must be at least 8 characters long.' };
  }
  if (code.includes('TOO_MANY_ATTEMPTS')) {
    return { status: 429, message: 'Too many login attempts. Please try again shortly.' };
  }
  if (code.includes('INVALID_ID_TOKEN') || code.includes('TOKEN_EXPIRED')) {
    return { status: 401, message: 'Your session has expired. Please sign in again.' };
  }
  if (code.includes('INVALID_EMAIL')) {
    return { status: 400, message: 'Valid email address is required.' };
  }
  return { status: 400, message: code ? `Authentication failed (${code}).` : 'Authentication failed.' };
}

export async function firebaseSignUpWithEmailPassword(
  email: string,
  password: string
): Promise<FirebaseRestResponse<FirebaseAuthCredentialsResult>> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, code: 'MISSING_API_KEY', error: 'Firebase API key is not configured.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          returnSecureToken: true,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !body?.idToken || !body?.localId) {
      const code = body?.error?.message || 'SIGNUP_FAILED';
      const mapped = mapIdentityToolkitError(code);
      return { ok: false, status: mapped.status, code, error: mapped.message };
    }
    return {
      ok: true,
      status: 200,
      data: {
        idToken: String(body.idToken),
        email: String(body.email || email).trim().toLowerCase(),
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        expiresIn: typeof body.expiresIn === 'string' ? body.expiresIn : undefined,
        localId: String(body.localId),
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Unable to reach Firebase Authentication.',
    };
  }
}

export async function firebaseSignInWithEmailPassword(
  email: string,
  password: string
): Promise<FirebaseRestResponse<FirebaseAuthCredentialsResult>> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, code: 'MISSING_API_KEY', error: 'Firebase API key is not configured.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          returnSecureToken: true,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !body?.idToken || !body?.localId) {
      const code = body?.error?.message || 'SIGNIN_FAILED';
      const mapped = mapIdentityToolkitError(code);
      return { ok: false, status: mapped.status, code, error: mapped.message };
    }
    return {
      ok: true,
      status: 200,
      data: {
        idToken: String(body.idToken),
        email: String(body.email || email).trim().toLowerCase(),
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        expiresIn: typeof body.expiresIn === 'string' ? body.expiresIn : undefined,
        localId: String(body.localId),
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Unable to reach Firebase Authentication.',
    };
  }
}

export async function firebaseUpdatePasswordWithIdToken(
  idToken: string,
  newPassword: string
): Promise<FirebaseRestResponse<FirebaseAuthCredentialsResult>> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, code: 'MISSING_API_KEY', error: 'Firebase API key is not configured.' };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          password: newPassword,
          returnSecureToken: true,
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !body?.localId) {
      const code = body?.error?.message || 'UPDATE_FAILED';
      const mapped = mapIdentityToolkitError(code);
      return { ok: false, status: mapped.status, code, error: mapped.message };
    }
    return {
      ok: true,
      status: 200,
      data: {
        idToken: String(body.idToken || idToken),
        email: String(body.email || '').trim().toLowerCase(),
        refreshToken: typeof body.refreshToken === 'string' ? body.refreshToken : undefined,
        expiresIn: typeof body.expiresIn === 'string' ? body.expiresIn : undefined,
        localId: String(body.localId),
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Unable to reach Firebase Authentication.',
    };
  }
}

export async function firebaseDeleteUserWithIdToken(idToken: string): Promise<boolean> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey || !idToken) return false;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(6000),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export function toFirestoreValue(value: unknown): Record<string, any> | undefined {
  if (value === undefined) return undefined;
  if (value === null) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (value instanceof Date) {
    return { stringValue: value.toISOString() };
  }
  if (Array.isArray(value)) {
    const values = value.map((item) => toFirestoreValue(item)).filter((item): item is Record<string, any> => Boolean(item));
    return { arrayValue: { values } };
  }
  if (typeof value === 'object') {
    const fields = toFirestoreFields(value as Record<string, unknown>);
    return { mapValue: { fields } };
  }
  return undefined;
}

export function toFirestoreFields(obj: Record<string, unknown>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const encoded = toFirestoreValue(v);
    if (encoded !== undefined) {
      fields[k] = encoded;
    }
  }
  return fields;
}

/**
 * Strips private credential fields from the public `/partners/{id}` document while preserving
 * non-PII ownership/auth routing metadata (`ownerUid`, `loginHash`, `authRevision`, `hasAccount`).
 */
export function buildFirestorePartnerPayload(partner: CargoPartner): Record<string, unknown> {
  const publicSafe = sanitizeCargoPartnerForPublic(partner) as unknown as Record<string, unknown>;
  const clean: Record<string, unknown> = {
    ...publicSafe,
    id: partner.id.trim().toLowerCase(),
    isActive: partner.isActive !== false,
    isDeleted: Boolean(partner.isDeleted),
    subscriptionTier: partner.subscriptionTier === 'cargo_partner' ? 'cargo_partner' : 'free',
    createdAt: partner.createdAt || new Date().toISOString(),
    updatedAt: partner.updatedAt || new Date().toISOString(),
  };

  if (typeof partner.ownerUid === 'string' && partner.ownerUid.trim()) {
    clean.ownerUid = partner.ownerUid.trim();
  }
  if (typeof partner.loginHash === 'string' && partner.loginHash.trim()) {
    clean.loginHash = partner.loginHash.trim();
  }
  if (typeof partner.authRevision === 'number' && Number.isFinite(partner.authRevision)) {
    clean.authRevision = Math.max(0, Math.floor(partner.authRevision));
  }
  if (partner.hasAccount || clean.ownerUid || clean.loginHash) {
    clean.hasAccount = true;
  }

  return clean;
}

const VALID_DOC_ID_RE = /^[A-Za-z0-9_-]{3,128}$/;

export async function writePartnerToFirestoreRest(
  partner: CargoPartner,
  bearerIdToken?: string | null
): Promise<FirebaseRestResponse<CargoPartner>> {
  if (isFirestoreRestSyncDisabled()) {
    return { ok: true, status: 200, data: partner };
  }
  const cleanId = partner.id.trim().toLowerCase();
  if (!VALID_DOC_ID_RE.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid partner ID format' };
  }
  const token = extractBearerToken(bearerIdToken);
  if (!token || !isFirebaseJwtToken(token)) {
    return { ok: false, status: 401, code: 'NO_FIREBASE_TOKEN', error: 'Firebase session token unavailable for remote sync' };
  }

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/partners/${encodeURIComponent(cleanId)}`;
  const payload = buildFirestorePartnerPayload({ ...partner, id: cleanId });

  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ fields: toFirestoreFields(payload) }),
      signal: AbortSignal.timeout(7000),
    });
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: body?.error?.status || 'FIRESTORE_WRITE_FAILED',
        error: body?.error?.message || `Firestore write rejected (${res.status})`,
      };
    }
    const parsed = parseFirestorePartnerDocument(body) || partner;
    return { ok: true, status: 200, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Unable to write partner profile to Firestore',
    };
  }
}

export async function deletePartnerInFirestoreRest(
  partnerId: string,
  bearerIdToken?: string | null
): Promise<boolean> {
  if (isFirestoreRestSyncDisabled()) return true;
  const cleanId = partnerId.trim().toLowerCase();
  const token = extractBearerToken(bearerIdToken);
  if (!VALID_DOC_ID_RE.test(cleanId) || !token || !isFirebaseJwtToken(token)) return false;

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/partners/${encodeURIComponent(cleanId)}?updateMask.fieldPaths=isActive&updateMask.fieldPaths=isDeleted&updateMask.fieldPaths=updatedAt`;

  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fields: toFirestoreFields({
          isActive: false,
          isDeleted: true,
          updatedAt: new Date().toISOString(),
        }),
      }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function parseFirestoreCargoAccountDocument(doc: any): CargoAccountDocument | null {
  if (!doc || typeof doc !== 'object' || !doc.fields) return null;
  const raw: Record<string, any> = {};
  for (const [k, fv] of Object.entries(doc.fields)) {
    const parsed = parseFirestoreValue(fv);
    if (parsed !== undefined) raw[k] = parsed;
  }
  const docId =
    typeof doc.name === 'string' && doc.name.includes('/')
      ? doc.name.split('/').pop()?.trim() || ''
      : '';
  const uid = (typeof raw.uid === 'string' && raw.uid.trim()) || docId;
  const partnerId = typeof raw.partnerId === 'string' ? raw.partnerId.trim().toLowerCase() : '';
  const identifier = sanitizeText(raw.identifier || raw.username || raw.email || '', 160).toLowerCase();
  if (!uid || !partnerId || !identifier) return null;

  return {
    uid,
    partnerId,
    identifier,
    ...(typeof raw.email === 'string' && raw.email.trim() ? { email: raw.email.trim().toLowerCase() } : {}),
    ...(typeof raw.username === 'string' && raw.username.trim() ? { username: raw.username.trim().toLowerCase() } : {}),
    loginHash: typeof raw.loginHash === 'string' ? raw.loginHash.trim() : '',
    authRevision: typeof raw.authRevision === 'number' && Number.isFinite(raw.authRevision) ? raw.authRevision : 0,
    authEmail: typeof raw.authEmail === 'string' && raw.authEmail.trim()
      ? raw.authEmail.trim().toLowerCase()
      : typeof raw.email === 'string'
      ? raw.email.trim().toLowerCase()
      : '',
    role: 'cargo',
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

export async function writeCargoAccountToFirestoreRest(
  account: CargoAccountDocument,
  bearerIdToken?: string | null
): Promise<FirebaseRestResponse<CargoAccountDocument>> {
  if (isFirestoreRestSyncDisabled()) {
    return { ok: true, status: 200, data: account };
  }
  if (!VALID_DOC_ID_RE.test(account.uid)) {
    return { ok: false, status: 400, error: 'Invalid UID for cargo account' };
  }
  const token = extractBearerToken(bearerIdToken);
  if (!token || !isFirebaseJwtToken(token)) {
    return { ok: false, status: 401, code: 'NO_FIREBASE_TOKEN', error: 'Firebase session token unavailable' };
  }

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/cargo_accounts/${encodeURIComponent(account.uid)}`;

  try {
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fields: toFirestoreFields({
          uid: account.uid,
          partnerId: account.partnerId.trim().toLowerCase(),
          identifier: account.identifier.trim().toLowerCase(),
          ...(account.email ? { email: account.email.trim().toLowerCase() } : {}),
          ...(account.username ? { username: account.username.trim().toLowerCase() } : {}),
          loginHash: account.loginHash,
          authRevision: account.authRevision,
          authEmail: account.authEmail.trim().toLowerCase(),
          role: 'cargo',
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
        }),
      }),
      signal: AbortSignal.timeout(7000),
    });
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: body?.error?.status || 'FIRESTORE_WRITE_FAILED',
        error: body?.error?.message || `Firestore cargo_accounts write failed (${res.status})`,
      };
    }
    return { ok: true, status: 200, data: parseFirestoreCargoAccountDocument(body) || account };
  } catch (err: any) {
    return {
      ok: false,
      status: 503,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Unable to save cargo account in Firestore',
    };
  }
}

export async function fetchCargoAccountFromFirestoreRest(
  uid: string,
  bearerIdToken?: string | null
): Promise<CargoAccountDocument | null> {
  if (isFirestoreRestSyncDisabled()) return null;
  if (!VALID_DOC_ID_RE.test(uid)) return null;
  const token = extractBearerToken(bearerIdToken);
  if (!token || !isFirebaseJwtToken(token)) return null;

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/cargo_accounts/${encodeURIComponent(uid)}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return parseFirestoreCargoAccountDocument(body);
  } catch {
    return null;
  }
}

export async function fetchAllCargoAccountsFromFirestoreRest(
  adminBearerIdToken?: string | null
): Promise<CargoAccountDocument[]> {
  if (isFirestoreRestSyncDisabled()) return [];
  const token = extractBearerToken(adminBearerIdToken);
  if (!token || !isFirebaseJwtToken(token)) return [];

  const projectId = getFirebaseProjectId();
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/cargo_accounts`;
  const collected: CargoAccountDocument[] = [];
  let pageToken = '';
  let pages = 0;

  try {
    do {
      pages += 1;
      const url = `${baseUrl}?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) break;
      const body = (await res.json().catch(() => ({}))) as any;
      const docs = Array.isArray(body.documents) ? body.documents : [];
      for (const doc of docs) {
        const parsed = parseFirestoreCargoAccountDocument(doc);
        if (parsed) collected.push(parsed);
      }
      pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : '';
    } while (pageToken && pages < 10);
  } catch {
    // Return collected entries cleanly
  }

  return collected;
}

export async function deleteCargoAccountFromFirestoreRest(
  uid: string,
  bearerIdToken?: string | null
): Promise<boolean> {
  if (isFirestoreRestSyncDisabled()) return true;
  if (!VALID_DOC_ID_RE.test(uid)) return false;
  const token = extractBearerToken(bearerIdToken);
  if (!token || !isFirebaseJwtToken(token)) return false;

  const projectId = getFirebaseProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/cargo_accounts/${encodeURIComponent(uid)}`;

  try {
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export interface ResolvedCargoCaller {
  authUser: VerifiedFirebaseUser;
  partnerId: string;
  partner: CargoPartner;
  cargoAccount: CargoAccountDocument | null;
  bearerToken: string;
  isFirebaseCargo: boolean;
}

/**
 * Resolves either an LKC HMAC Cargo Session token OR an RS256 Firebase ID token belonging
 * to a verified Cargo Service vendor (`/cargo_accounts/{uid}` or matching `partner.ownerUid`).
 */
export async function resolveCargoCaller(rawAuthHeader?: string | null): Promise<ResolvedCargoCaller | null> {
  const bearerToken = extractBearerToken(rawAuthHeader);
  if (!bearerToken) return null;

  const authUser = await verifyRequestAuth(bearerToken);
  if (!authUser) return null;

  // Path 1: Legacy / offline LKC HMAC cargo session token
  if (authUser.isCargoSession && authUser.cargoPartnerId) {
    const partner = await getPartnerById(authUser.cargoPartnerId);
    if (!partner || partner.isDeleted) return null;
    return {
      authUser,
      partnerId: partner.id,
      partner,
      cargoAccount: null,
      bearerToken,
      isFirebaseCargo: false,
    };
  }

  // Never treat admin tokens/sessions as cargo vendor sessions unless explicitly resolved via partner ownership
  if (authUser.isAdminSession) {
    return null;
  }

  // Path 2: RS256 Firebase ID token -> resolve via /cargo_accounts/{uid} first
  const cargoAccount = await fetchCargoAccountFromFirestoreRest(authUser.uid, bearerToken);
  if (cargoAccount?.partnerId) {
    const partner = await getPartnerById(cargoAccount.partnerId);
    if (partner && !partner.isDeleted && (!partner.ownerUid || partner.ownerUid === authUser.uid)) {
      return {
        authUser: {
          ...authUser,
          isCargoSession: true,
          cargoPartnerId: partner.id,
          signInProvider: 'cargo_token',
        },
        partnerId: partner.id,
        partner,
        cargoAccount,
        bearerToken,
        isFirebaseCargo: true,
      };
    }
  }

  // Path 3: Fallback resolution via partner.ownerUid (supports Firestore partners without /cargo_accounts doc)
  const partners = await getAllPartners();
  const ownedPartner = partners.find(
    (p) => !p.isDeleted && p.ownerUid && p.ownerUid === authUser.uid
  );
  if (ownedPartner) {
    return {
      authUser: {
        ...authUser,
        isCargoSession: true,
        cargoPartnerId: ownedPartner.id,
        signInProvider: 'cargo_token',
      },
      partnerId: ownedPartner.id,
      partner: ownedPartner,
      cargoAccount,
      bearerToken,
      isFirebaseCargo: true,
    };
  }

  // Path 4: Local credential store UID mapping fallback
  const localCred = await findCargoCredentialByUid(authUser.uid);
  if (localCred?.partnerId) {
    const partner = await getPartnerById(localCred.partnerId);
    if (partner && !partner.isDeleted && (!partner.ownerUid || partner.ownerUid === authUser.uid)) {
      return {
        authUser: {
          ...authUser,
          isCargoSession: true,
          cargoPartnerId: partner.id,
          signInProvider: 'cargo_token',
        },
        partnerId: partner.id,
        partner,
        cargoAccount: null,
        bearerToken,
        isFirebaseCargo: true,
      };
    }
  }

  return null;
}
