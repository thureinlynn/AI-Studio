import fs from 'fs';
import path from 'path';
import type { TripPost } from '../src/types/trip.ts';
import type { CargoPartner } from '../src/types/partner.ts';
import { CARGO_PARTNERS } from '../src/data/cargoPartners.ts';
import { hashAdminPassword } from './adminAuth.ts';
import {
  fetchAllPartnersFromFirestoreRest,
  fetchPartnerFromFirestoreRest,
} from './firestorePartners.ts';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  bio?: string;
  role?: 'user' | 'admin';
  passwordHash?: string;
  isVerified?: boolean;
  isGoogleVerified?: boolean;
  authProvider?: 'google' | 'password' | 'demo' | 'admin_token';
  contacts?: {
    whatsapp?: string;
    viber?: string;
    telegram?: string;
    facebook?: string;
    phone?: string;
    preferred?: string;
  };
  rating?: number;
  tripsCompleted?: number;
  memberSince?: string;
  languages?: string[];
  createdAt?: string;
}

export interface CargoCredentialRecord {
  partnerId: string;
  email: string;
  username?: string;
  identifier?: string;
  uid?: string;
  authRevision?: number;
  authEmail?: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

// In-memory cache
let inMemoryTrips: TripPost[] = [];
let inMemoryUsers: UserAccount[] = [];
let inMemoryPartners: CargoPartner[] = [];
let inMemoryCargoCredentials: CargoCredentialRecord[] = [];
let isInitialized = false;
let bootstrapChecked = false;
let lastFirestorePartnersSyncAt = 0;
let firestorePartnersSyncInFlight: Promise<void> | null = null;
const FIRESTORE_PARTNERS_SYNC_TTL_MS = 60_000;

function parsePartnerUpdatedTs(partner?: Pick<CargoPartner, 'updatedAt' | 'createdAt'> | null): number {
  if (!partner) return 0;
  const raw = partner.updatedAt || partner.createdAt || '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

// KV Configuration (Vercel KV / Upstash Redis native integration)
function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.VERCEL_KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.VERCEL_KV_REST_API_TOKEN;
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

async function getKvData<T>(key: string): Promise<T | null> {
  const kv = getKvConfig();
  if (!kv) return null;
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${kv.token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const body: any = await res.json();
    if (body && body.result !== null && body.result !== undefined) {
      if (typeof body.result === 'string') {
        try {
          return JSON.parse(body.result);
        } catch {
          return body.result as unknown as T;
        }
      }
      return body.result as T;
    }
  } catch (err) {
    console.warn(`[Vercel KV] Error reading key "${key}":`, err);
  }
  return null;
}

async function setKvData<T>(key: string, value: T): Promise<boolean> {
  const kv = getKvConfig();
  if (!kv) return false;
  try {
    const stringVal = JSON.stringify(value);
    const res = await fetch(`${kv.url}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([stringVal]),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch (err) {
    console.warn(`[Vercel KV] Error writing key "${key}":`, err);
    return false;
  }
}

// Local File Paths
const TMP_TRIPS = path.join('/tmp', 'trips.json');
const TMP_USERS = path.join('/tmp', 'users.json');
const TMP_PARTNERS = path.join('/tmp', 'partners.json');
const TMP_CARGO_CREDS = path.join('/tmp', 'cargo_credentials.json');
const LOCAL_DATA_DIR = path.resolve(process.cwd(), 'data');
const LOCAL_TRIPS = path.join(LOCAL_DATA_DIR, 'trips.json');
const LOCAL_USERS = path.join(LOCAL_DATA_DIR, 'users.json');
const LOCAL_PARTNERS = path.join(LOCAL_DATA_DIR, 'partners.json');
const LOCAL_CARGO_CREDS = path.join(LOCAL_DATA_DIR, 'cargo_credentials.json');

function readFileTrips(): TripPost[] {
  try {
    if (fs.existsSync(TMP_TRIPS)) {
      const content = fs.readFileSync(TMP_TRIPS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  try {
    if (fs.existsSync(LOCAL_TRIPS)) {
      const content = fs.readFileSync(LOCAL_TRIPS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        try {
          fs.writeFileSync(TMP_TRIPS, content, 'utf-8');
        } catch {}
        return parsed;
      }
    }
  } catch {}

  return [];
}

function writeFileTrips(trips: TripPost[]) {
  const json = JSON.stringify(trips, null, 2);

  try {
    fs.writeFileSync(TMP_TRIPS, json, 'utf-8');
  } catch (e) {
    console.warn('Failed writing /tmp/trips.json:', e);
  }

  try {
    if (!fs.existsSync(LOCAL_DATA_DIR)) {
      fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_TRIPS, json, 'utf-8');
  } catch {}
}

function readFileUsers(): UserAccount[] {
  try {
    if (fs.existsSync(TMP_USERS)) {
      const content = fs.readFileSync(TMP_USERS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  try {
    if (fs.existsSync(LOCAL_USERS)) {
      const content = fs.readFileSync(LOCAL_USERS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        try {
          fs.writeFileSync(TMP_USERS, content, 'utf-8');
        } catch {}
        return parsed;
      }
    }
  } catch {}

  return [];
}

function writeFileUsers(users: UserAccount[]) {
  const json = JSON.stringify(users, null, 2);
  try {
    fs.writeFileSync(TMP_USERS, json, 'utf-8');
  } catch {}
  try {
    if (!fs.existsSync(LOCAL_DATA_DIR)) {
      fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_USERS, json, 'utf-8');
  } catch {}
}

function readFilePartners(): CargoPartner[] {
  try {
    if (fs.existsSync(TMP_PARTNERS)) {
      const content = fs.readFileSync(TMP_PARTNERS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  try {
    if (fs.existsSync(LOCAL_PARTNERS)) {
      const content = fs.readFileSync(LOCAL_PARTNERS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        try {
          fs.writeFileSync(TMP_PARTNERS, content, 'utf-8');
        } catch {}
        return parsed;
      }
    }
  } catch {}

  return CARGO_PARTNERS.map((p) => ({
    ...p,
    isActive: p.isActive !== false,
    subscriptionTier: p.subscriptionTier || 'free',
  }));
}

function writeFilePartners(partners: CargoPartner[]) {
  const json = JSON.stringify(partners, null, 2);
  try {
    fs.writeFileSync(TMP_PARTNERS, json, 'utf-8');
  } catch {}
  try {
    if (!fs.existsSync(LOCAL_DATA_DIR)) {
      fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_PARTNERS, json, 'utf-8');
  } catch {}
}

function readFileCargoCredentials(): CargoCredentialRecord[] {
  try {
    if (fs.existsSync(TMP_CARGO_CREDS)) {
      const content = fs.readFileSync(TMP_CARGO_CREDS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  try {
    if (fs.existsSync(LOCAL_CARGO_CREDS)) {
      const content = fs.readFileSync(LOCAL_CARGO_CREDS, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        try {
          fs.writeFileSync(TMP_CARGO_CREDS, content, 'utf-8');
        } catch {}
        return parsed;
      }
    }
  } catch {}

  return [];
}

function writeFileCargoCredentials(records: CargoCredentialRecord[]) {
  const json = JSON.stringify(records, null, 2);
  try {
    fs.writeFileSync(TMP_CARGO_CREDS, json, 'utf-8');
  } catch {}
  try {
    if (!fs.existsSync(LOCAL_DATA_DIR)) {
      fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_CARGO_CREDS, json, 'utf-8');
  } catch {}
}

function initStorageSync() {
  if (isInitialized) return;
  inMemoryTrips = readFileTrips();
  inMemoryUsers = readFileUsers();
  inMemoryPartners = readFilePartners();
  inMemoryCargoCredentials = readFileCargoCredentials();
  isInitialized = true;
}

/**
 * Seeds a password-based administrator account ONLY when explicitly configured
 * via ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD environment variables.
 */
export async function ensureBootstrapAdmin(): Promise<void> {
  if (bootstrapChecked) return;
  bootstrapChecked = true;

  await getAllUsers();
  let modified = false;
  for (let i = 0; i < inMemoryUsers.length; i++) {
    if (inMemoryUsers[i].role === 'admin' && inMemoryUsers[i].email.toLowerCase() !== 'luukyone.app@gmail.com') {
      inMemoryUsers[i] = { ...inMemoryUsers[i], role: 'user' };
      modified = true;
    }
  }

  const bootstrapEmail = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (bootstrapEmail === 'luukyone.app@gmail.com' && bootstrapPassword && bootstrapPassword.length >= 8) {
    const existingIdx = inMemoryUsers.findIndex((u) => u.email.toLowerCase() === bootstrapEmail);
    const passwordHash = hashAdminPassword(bootstrapPassword);

    if (existingIdx !== -1) {
      inMemoryUsers[existingIdx] = {
        ...inMemoryUsers[existingIdx],
        role: 'admin',
        isVerified: true,
        passwordHash,
        authProvider: inMemoryUsers[existingIdx].authProvider || 'admin_token',
      };
    } else {
      const nowIso = new Date().toISOString();
      inMemoryUsers.push({
        id: `admin-${Date.now()}`,
        name: process.env.ADMIN_BOOTSTRAP_NAME?.trim() || 'LuuKyone Admin',
        email: bootstrapEmail,
        role: 'admin',
        passwordHash,
        isVerified: true,
        authProvider: 'admin_token',
        bio: 'Platform Administrator',
        contacts: { whatsapp: '', viber: '', telegram: '', facebook: '', phone: '', preferred: 'whatsapp' },
        rating: 5.0,
        tripsCompleted: 0,
        memberSince: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        languages: ['English', 'Myanmar'],
        createdAt: nowIso,
      });
    }
    modified = true;
  }

  if (modified) {
    writeFileUsers(inMemoryUsers);
    await setKvData('luukyone_users', inMemoryUsers);
  }
}

// Trips API
export async function getAllTrips(): Promise<TripPost[]> {
  initStorageSync();

  const kvTrips = await getKvData<TripPost[]>('luukyone_trips');
  if (kvTrips && Array.isArray(kvTrips)) {
    inMemoryTrips = kvTrips;
    writeFileTrips(kvTrips);
    return inMemoryTrips;
  }

  const fileTrips = readFileTrips();
  if (fileTrips.length > 0 || inMemoryTrips.length === 0) {
    inMemoryTrips = fileTrips;
  }

  return inMemoryTrips;
}

export function getAllTripsSync(): TripPost[] {
  initStorageSync();
  const fileTrips = readFileTrips();
  if (fileTrips.length > 0) inMemoryTrips = fileTrips;
  return inMemoryTrips;
}

export async function getTripById(id: string): Promise<TripPost | null> {
  const trips = await getAllTrips();
  return trips.find((t) => t.id === id) || null;
}

export async function saveTrip(newTrip: TripPost): Promise<TripPost> {
  await getAllTrips();
  inMemoryTrips = [newTrip, ...inMemoryTrips.filter((t) => t.id !== newTrip.id)];
  writeFileTrips(inMemoryTrips);
  await setKvData('luukyone_trips', inMemoryTrips);
  return newTrip;
}

export async function updateTripById(id: string, updatedTrip: TripPost): Promise<TripPost | null> {
  await getAllTrips();
  const index = inMemoryTrips.findIndex((t) => t.id === id);
  if (index === -1) {
    // If trip exists on client/Firestore only and an admin edits it via API, upsert safely
    inMemoryTrips = [updatedTrip, ...inMemoryTrips];
  } else {
    inMemoryTrips[index] = updatedTrip;
  }
  writeFileTrips(inMemoryTrips);
  await setKvData('luukyone_trips', inMemoryTrips);
  return updatedTrip;
}

export async function updateTripStatus(
  id: string,
  status: 'active' | 'fully_booked' | 'completed'
): Promise<TripPost | null> {
  await getAllTrips();
  const index = inMemoryTrips.findIndex((t) => t.id === id);
  if (index === -1) return null;
  inMemoryTrips[index] = {
    ...inMemoryTrips[index],
    status,
    updatedAt: new Date().toISOString(),
  };
  writeFileTrips(inMemoryTrips);
  await setKvData('luukyone_trips', inMemoryTrips);
  return inMemoryTrips[index];
}

export async function deleteTripById(id: string): Promise<boolean> {
  await getAllTrips();
  const initialLength = inMemoryTrips.length;
  inMemoryTrips = inMemoryTrips.filter((t) => t.id !== id);
  if (inMemoryTrips.length !== initialLength) {
    writeFileTrips(inMemoryTrips);
    await setKvData('luukyone_trips', inMemoryTrips);
    return true;
  }
  return false;
}

// Users API
export async function getAllUsers(): Promise<UserAccount[]> {
  initStorageSync();
  const kvUsers = await getKvData<UserAccount[]>('luukyone_users');
  if (kvUsers && Array.isArray(kvUsers)) {
    inMemoryUsers = kvUsers;
    writeFileUsers(kvUsers);
    return inMemoryUsers;
  }
  const fileUsers = readFileUsers();
  if (fileUsers.length > 0 || inMemoryUsers.length === 0) {
    inMemoryUsers = fileUsers;
  }
  return inMemoryUsers;
}

export async function findUserById(id: string): Promise<UserAccount | null> {
  const users = await getAllUsers();
  const cleanId = id.trim();
  return users.find((u) => u.id === cleanId) || null;
}

export async function findUserByEmail(email: string): Promise<UserAccount | null> {
  const users = await getAllUsers();
  const cleanEmail = email.trim().toLowerCase();
  return users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
}

export async function saveUser(user: UserAccount): Promise<UserAccount> {
  await getAllUsers();
  const cleanEmail = user.email.trim().toLowerCase();
  const existingIdx = inMemoryUsers.findIndex((u) => u.id === user.id || u.email.toLowerCase() === cleanEmail);
  let savedUser: UserAccount;

  if (existingIdx !== -1) {
    const existing = inMemoryUsers[existingIdx];
    savedUser = {
      ...existing,
      ...user,
      id: existing.id,
      passwordHash: user.passwordHash ?? existing.passwordHash,
      role: user.role ?? existing.role ?? 'user',
    };
    inMemoryUsers[existingIdx] = savedUser;
  } else {
    savedUser = {
      ...user,
      role: user.role ?? 'user',
    };
    inMemoryUsers.push(savedUser);
  }

  writeFileUsers(inMemoryUsers);
  await setKvData('luukyone_users', inMemoryUsers);
  return savedUser;
}

export async function updateUserById(id: string, updated: UserAccount): Promise<UserAccount | null> {
  await getAllUsers();
  const idx = inMemoryUsers.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const existing = inMemoryUsers[idx];
  const merged: UserAccount = {
    ...existing,
    ...updated,
    id: existing.id,
    passwordHash: updated.passwordHash ?? existing.passwordHash,
  };
  inMemoryUsers[idx] = merged;
  writeFileUsers(inMemoryUsers);
  await setKvData('luukyone_users', inMemoryUsers);
  return merged;
}

export async function deleteTripsByUserId(userId: string): Promise<number> {
  await getAllTrips();
  const cleanUserId = userId.trim();
  if (!cleanUserId) return 0;
  const before = inMemoryTrips.length;
  inMemoryTrips = inMemoryTrips.filter((t) => t.userId !== cleanUserId);
  const removed = before - inMemoryTrips.length;
  if (removed > 0) {
    writeFileTrips(inMemoryTrips);
    await setKvData('luukyone_trips', inMemoryTrips);
  }
  return removed;
}

export async function deleteUserById(id: string): Promise<boolean> {
  await getAllUsers();
  const cleanId = id.trim();
  if (!cleanId) return false;
  const before = inMemoryUsers.length;
  inMemoryUsers = inMemoryUsers.filter((u) => u.id !== cleanId);
  if (inMemoryUsers.length !== before) {
    writeFileUsers(inMemoryUsers);
    await setKvData('luukyone_users', inMemoryUsers);
    return true;
  }
  return false;
}

export async function syncUserInfoToTrips(targetUser: UserAccount): Promise<number> {
  await getAllTrips();
  let updatedCount = 0;
  const nowIso = new Date().toISOString();
  inMemoryTrips = inMemoryTrips.map((trip) => {
    if (trip.userId !== targetUser.id) return trip;
    updatedCount += 1;
    return {
      ...trip,
      updatedAt: nowIso,
      contacts: {
        ...trip.contacts,
        ...(targetUser.contacts?.whatsapp !== undefined ? { whatsapp: targetUser.contacts.whatsapp } : {}),
        ...(targetUser.contacts?.viber !== undefined ? { viber: targetUser.contacts.viber } : {}),
        ...(targetUser.contacts?.telegram !== undefined ? { telegram: targetUser.contacts.telegram } : {}),
        ...(targetUser.contacts?.facebook !== undefined ? { facebook: targetUser.contacts.facebook } : {}),
        ...(targetUser.contacts?.phone !== undefined ? { phone: targetUser.contacts.phone } : {}),
      },
      traveler: {
        ...trip.traveler,
        name: targetUser.name || trip.traveler.name,
        ...(targetUser.bio !== undefined ? { bio: targetUser.bio } : {}),
        ...(Array.isArray(targetUser.languages) ? { languages: targetUser.languages } : {}),
      },
    };
  });

  if (updatedCount > 0) {
    writeFileTrips(inMemoryTrips);
    await setKvData('luukyone_trips', inMemoryTrips);
  }
  return updatedCount;
}

// Cargo Partners API
async function hydratePartnersFromFirestoreIfNeeded(force: boolean = false): Promise<void> {
  if (process.env.DISABLE_FIRESTORE_REST_SYNC === '1') return;
  const now = Date.now();
  if (!force && lastFirestorePartnersSyncAt > 0 && now - lastFirestorePartnersSyncAt < FIRESTORE_PARTNERS_SYNC_TTL_MS) {
    return;
  }
  if (firestorePartnersSyncInFlight) {
    return firestorePartnersSyncInFlight;
  }

  firestorePartnersSyncInFlight = (async () => {
    try {
      const remotePartners = await fetchAllPartnersFromFirestoreRest();
      lastFirestorePartnersSyncAt = Date.now();
      if (remotePartners.length === 0) return;

      let changed = false;
      const byId = new Map<string, CargoPartner>();
      for (const p of inMemoryPartners) {
        if (p?.id) byId.set(p.id.trim().toLowerCase(), p);
      }

      for (const remote of remotePartners) {
        if (!remote?.id) continue;
        const cleanId = remote.id.trim().toLowerCase();
        const existing = byId.get(cleanId);
        if (!existing) {
          if (!remote.isDeleted) {
            byId.set(cleanId, remote);
            changed = true;
          }
          continue;
        }
        if (existing.isDeleted) {
          continue;
        }
        if (remote.isDeleted) {
          if (parsePartnerUpdatedTs(remote) >= parsePartnerUpdatedTs(existing)) {
            byId.set(cleanId, remote);
            changed = true;
          }
          continue;
        }
        if (
          parsePartnerUpdatedTs(remote) > parsePartnerUpdatedTs(existing) ||
          (parsePartnerUpdatedTs(remote) === parsePartnerUpdatedTs(existing) &&
            Boolean(remote.ownerUid) &&
            !existing.ownerUid)
        ) {
          byId.set(cleanId, remote);
          changed = true;
        }
      }

      if (changed) {
        inMemoryPartners = Array.from(byId.values());
        writeFilePartners(inMemoryPartners);
      }
    } finally {
      firestorePartnersSyncInFlight = null;
    }
  })();

  return firestorePartnersSyncInFlight;
}

export async function getAllPartners(options?: { forceRemoteSync?: boolean }): Promise<CargoPartner[]> {
  initStorageSync();
  const kvPartners = await getKvData<CargoPartner[]>('luukyone_partners');
  if (kvPartners && Array.isArray(kvPartners) && kvPartners.length > 0) {
    inMemoryPartners = kvPartners;
    writeFilePartners(kvPartners);
  } else {
    const filePartners = readFilePartners();
    if (filePartners.length > 0 || inMemoryPartners.length === 0) {
      inMemoryPartners = filePartners;
    }
  }

  await hydratePartnersFromFirestoreIfNeeded(Boolean(options?.forceRemoteSync));

  // Ensure built-in default partners exist unless explicitly deleted
  const knownIds = new Set(inMemoryPartners.map((p) => p.id.toLowerCase()));
  for (const def of CARGO_PARTNERS) {
    if (!knownIds.has(def.id.toLowerCase())) {
      inMemoryPartners = [
        ...inMemoryPartners,
        { ...def, isActive: def.isActive !== false, subscriptionTier: def.subscriptionTier || 'free' },
      ];
    }
  }
  return inMemoryPartners;
}

export async function getPartnerById(id: string): Promise<CargoPartner | null> {
  const cleanId = id.trim().toLowerCase();
  if (!cleanId) return null;

  const partners = await getAllPartners();
  const existing = partners.find((p) => p.id.toLowerCase() === cleanId) || null;
  if (existing) {
    return existing;
  }

  if (process.env.DISABLE_FIRESTORE_REST_SYNC !== '1') {
    const remote = await fetchPartnerFromFirestoreRest(cleanId);
    if (remote && !remote.isDeleted) {
      await savePartner(remote);
      return remote;
    }
  }

  return null;
}

export async function savePartner(partner: CargoPartner): Promise<CargoPartner> {
  await getAllPartners();
  const cleanId = partner.id.toLowerCase();
  const idx = inMemoryPartners.findIndex((p) => p.id.toLowerCase() === cleanId);
  if (idx !== -1) {
    inMemoryPartners[idx] = partner;
  } else {
    inMemoryPartners = [...inMemoryPartners, partner];
  }
  writeFilePartners(inMemoryPartners);
  await setKvData('luukyone_partners', inMemoryPartners);
  return partner;
}

export async function updatePartnerById(id: string, updated: CargoPartner): Promise<CargoPartner | null> {
  await getAllPartners();
  const cleanId = id.trim().toLowerCase();
  const idx = inMemoryPartners.findIndex((p) => p.id.toLowerCase() === cleanId);
  if (idx === -1) {
    inMemoryPartners = [...inMemoryPartners, updated];
  } else {
    inMemoryPartners[idx] = updated;
  }
  writeFilePartners(inMemoryPartners);
  await setKvData('luukyone_partners', inMemoryPartners);
  return updated;
}

export async function deletePartnerById(id: string): Promise<boolean> {
  await getAllPartners();
  const cleanId = id.trim().toLowerCase();
  const idx = inMemoryPartners.findIndex((p) => p.id.toLowerCase() === cleanId);
  if (idx === -1) {
    return false;
  }
  const existing = inMemoryPartners[idx];
  if (existing.isDeleted) {
    return false;
  }
  inMemoryPartners[idx] = {
    ...existing,
    id: cleanId,
    isActive: false,
    isDeleted: true,
    updatedAt: new Date().toISOString(),
  };
  writeFilePartners(inMemoryPartners);
  await setKvData('luukyone_partners', inMemoryPartners);
  await deleteCargoCredentialByPartnerId(cleanId);
  return true;
}

// Cargo Credentials API (Server-side only — NEVER expose passwordHash to clients)
export async function getAllCargoCredentials(): Promise<CargoCredentialRecord[]> {
  initStorageSync();
  const kvCreds = await getKvData<CargoCredentialRecord[]>('luukyone_cargo_credentials');
  if (kvCreds && Array.isArray(kvCreds)) {
    inMemoryCargoCredentials = kvCreds;
    writeFileCargoCredentials(kvCreds);
    return inMemoryCargoCredentials;
  }
  const fileCreds = readFileCargoCredentials();
  if (fileCreds.length > 0 || inMemoryCargoCredentials.length === 0) {
    inMemoryCargoCredentials = fileCreds;
  }
  return inMemoryCargoCredentials;
}

export async function findCargoCredentialByEmail(email: string): Promise<CargoCredentialRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  const list = await getAllCargoCredentials();
  return list.find((c) => c.email.toLowerCase() === cleanEmail) || null;
}

export async function findCargoCredentialByIdentifier(identifier: string): Promise<CargoCredentialRecord | null> {
  const clean = identifier.trim().replace(/^@+/, '').toLowerCase();
  const rawLower = identifier.trim().toLowerCase();
  if (!clean && !rawLower) return null;
  const list = await getAllCargoCredentials();
  return (
    list.find((c) => {
      const cEmail = c.email?.toLowerCase() || '';
      const cUser = c.username?.toLowerCase() || '';
      const cId = c.identifier?.toLowerCase() || '';
      return (
        cEmail === rawLower ||
        cEmail === clean ||
        (cUser && cUser === clean) ||
        (cId && (cId === rawLower || cId === clean))
      );
    }) || null
  );
}

export async function findCargoCredentialByUid(uid: string): Promise<CargoCredentialRecord | null> {
  const cleanUid = uid.trim();
  if (!cleanUid) return null;
  const list = await getAllCargoCredentials();
  return list.find((c) => c.uid === cleanUid) || null;
}

export async function findCargoCredentialByPartnerId(partnerId: string): Promise<CargoCredentialRecord | null> {
  const cleanId = partnerId.trim().toLowerCase();
  if (!cleanId) return null;
  const list = await getAllCargoCredentials();
  return list.find((c) => c.partnerId.toLowerCase() === cleanId) || null;
}

export async function upsertCargoCredential(params: {
  partnerId: string;
  email: string;
  username?: string;
  identifier?: string;
  uid?: string;
  authRevision?: number;
  authEmail?: string;
  passwordHash?: string;
  firebaseManaged?: boolean;
}): Promise<{ credential?: CargoCredentialRecord; error?: string; status?: number }> {
  await getAllCargoCredentials();
  const cleanId = params.partnerId.trim().toLowerCase();
  const cleanIdentifier = (params.identifier || params.username || params.email || '').trim().toLowerCase();
  const cleanEmail = (params.email || (!cleanIdentifier.includes('@') ? '' : cleanIdentifier) || '').trim().toLowerCase();
  const cleanUsername = params.username?.trim().replace(/^@+/, '').toLowerCase() || (!cleanIdentifier.includes('@') ? cleanIdentifier.replace(/^@+/, '') : undefined);
  const lookupToken = cleanEmail || cleanIdentifier || cleanUsername || '';
  if (!cleanId || !lookupToken) {
    return { error: 'Partner ID and login email or username are required', status: 400 };
  }

  const normalizedCheck = (val?: string) => (val ? val.trim().replace(/^@+/, '').toLowerCase() : '');
  const candidateTokens = new Set(
    [cleanEmail, cleanIdentifier, cleanUsername, normalizedCheck(cleanIdentifier)].filter(Boolean) as string[]
  );

  const ownerConflict = inMemoryCargoCredentials.find((c) => {
    if (c.partnerId.toLowerCase() === cleanId) return false;
    return (
      candidateTokens.has(c.email.toLowerCase()) ||
      (c.username ? candidateTokens.has(c.username.toLowerCase()) : false) ||
      (c.identifier ? candidateTokens.has(c.identifier.toLowerCase()) : false)
    );
  });
  if (ownerConflict) {
    return { error: 'That login email or username is already assigned to another Cargo Service.', status: 409 };
  }

  const existingIdx = inMemoryCargoCredentials.findIndex((c) => c.partnerId.toLowerCase() === cleanId);
  const existing = existingIdx !== -1 ? inMemoryCargoCredentials[existingIdx] : null;
  const resolvedHash =
    params.passwordHash ||
    existing?.passwordHash ||
    (params.firebaseManaged ? '__firebase_auth__' : '');
  if (!resolvedHash) {
    return { error: 'Password (at least 8 characters) is required when setting up login credentials.', status: 400 };
  }

  const nowIso = new Date().toISOString();
  const record: CargoCredentialRecord = {
    partnerId: cleanId,
    email: cleanEmail || cleanIdentifier,
    ...(cleanUsername ? { username: cleanUsername } : {}),
    identifier: cleanIdentifier || cleanEmail,
    ...(params.uid || existing?.uid ? { uid: params.uid || existing?.uid } : {}),
    ...(params.authRevision !== undefined
      ? { authRevision: params.authRevision }
      : existing?.authRevision !== undefined
      ? { authRevision: existing.authRevision }
      : {}),
    ...(params.authEmail || existing?.authEmail ? { authEmail: (params.authEmail || existing?.authEmail)!.toLowerCase() } : {}),
    passwordHash: resolvedHash,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (existingIdx !== -1) {
    inMemoryCargoCredentials[existingIdx] = record;
  } else {
    inMemoryCargoCredentials = [...inMemoryCargoCredentials, record];
  }

  writeFileCargoCredentials(inMemoryCargoCredentials);
  await setKvData('luukyone_cargo_credentials', inMemoryCargoCredentials);
  return { credential: record };
}

export async function deleteCargoCredentialByPartnerId(partnerId: string): Promise<boolean> {
  await getAllCargoCredentials();
  const cleanId = partnerId.trim().toLowerCase();
  if (!cleanId) return false;
  const before = inMemoryCargoCredentials.length;
  inMemoryCargoCredentials = inMemoryCargoCredentials.filter((c) => c.partnerId.toLowerCase() !== cleanId);
  if (inMemoryCargoCredentials.length !== before) {
    writeFileCargoCredentials(inMemoryCargoCredentials);
    await setKvData('luukyone_cargo_credentials', inMemoryCargoCredentials);
    return true;
  }
  return false;
}
