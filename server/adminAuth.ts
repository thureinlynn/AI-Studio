import crypto from 'crypto';

const EPHEMERAL_ADMIN_SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 hours

export interface AdminTokenPayload {
  uid: string;
  email: string;
  name: string;
  role: 'admin';
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_ADMIN_SECRET;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

/**
 * Hashes a password with a per-user 16-byte random salt using Node's scrypt.
 */
export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

/**
 * Verifies a plaintext password against a stored `salt:hash` string in constant time.
 */
export function verifyAdminPassword(password: string, storedHash?: string | null): boolean {
  if (!password || !storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return false;
  }
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(password, salt, expectedBuf.length);
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Issues a signed HMAC-SHA256 admin session token for server-authenticated admin logins.
 */
export function issueAdminSessionToken(
  admin: { uid: string; email: string; name: string },
  options?: { nowSeconds?: number; secret?: string; ttlSeconds?: number }
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? ADMIN_TOKEN_TTL_SECONDS;
  const secret = options?.secret || getSigningSecret();

  const header = { alg: 'HS256', typ: 'LKA' };
  const payload: AdminTokenPayload = {
    uid: admin.uid,
    email: admin.email.trim().toLowerCase(),
    name: admin.name.trim() || 'Administrator',
    role: 'admin',
    iat: now,
    exp: now + ttl,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();

  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(sig)}`;
}

/**
 * Verifies an HMAC-SHA256 admin session token in constant time and checks expiration.
 */
export function verifyAdminSessionToken(
  authHeaderOrToken?: string | null,
  options?: { nowSeconds?: number; secret?: string }
): AdminTokenPayload | null {
  if (!authHeaderOrToken || typeof authHeaderOrToken !== 'string') {
    return null;
  }
  const raw = authHeaderOrToken.trim();
  const token = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : raw;
  if (!token || token.length > 4096) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) return null;

  try {
    const header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
    if (!header || header.alg !== 'HS256' || header.typ !== 'LKA') {
      return null;
    }

    const secret = options?.secret || getSigningSecret();
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actualSig = base64UrlDecode(encodedSig);
    if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as AdminTokenPayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      !payload ||
      payload.role !== 'admin' ||
      typeof payload.uid !== 'string' ||
      !payload.uid.trim() ||
      typeof payload.email !== 'string' ||
      !payload.email.trim() ||
      typeof payload.exp !== 'number' ||
      payload.exp <= now
    ) {
      return null;
    }

    return {
      ...payload,
      uid: payload.uid.trim(),
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name.trim() : 'Administrator',
    };
  } catch {
    return null;
  }
}

export interface CargoTokenPayload {
  uid: string;
  email: string;
  name: string;
  role: 'cargo';
  cargoPartnerId: string;
  iat: number;
  exp: number;
}

/**
 * Issues a signed HMAC-SHA256 Cargo Service session token scoped to a single cargoPartnerId.
 */
export function issueCargoSessionToken(
  cargo: { uid: string; email: string; name: string; cargoPartnerId: string },
  options?: { nowSeconds?: number; secret?: string; ttlSeconds?: number }
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? ADMIN_TOKEN_TTL_SECONDS;
  const secret = options?.secret || getSigningSecret();

  const header = { alg: 'HS256', typ: 'LKC' };
  const payload: CargoTokenPayload = {
    uid: cargo.uid.trim(),
    email: cargo.email.trim().toLowerCase(),
    name: cargo.name.trim() || 'Cargo Service',
    role: 'cargo',
    cargoPartnerId: cargo.cargoPartnerId.trim().toLowerCase(),
    iat: now,
    exp: now + ttl,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();

  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(sig)}`;
}

/**
 * Verifies an HMAC-SHA256 Cargo Service session token in constant time and checks expiration.
 */
export function verifyCargoSessionToken(
  authHeaderOrToken?: string | null,
  options?: { nowSeconds?: number; secret?: string }
): CargoTokenPayload | null {
  if (!authHeaderOrToken || typeof authHeaderOrToken !== 'string') {
    return null;
  }
  const raw = authHeaderOrToken.trim();
  const token = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : raw;
  if (!token || token.length > 4096) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) return null;

  try {
    const header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
    if (!header || header.alg !== 'HS256' || header.typ !== 'LKC') {
      return null;
    }

    const secret = options?.secret || getSigningSecret();
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actualSig = base64UrlDecode(encodedSig);
    if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as CargoTokenPayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      !payload ||
      payload.role !== 'cargo' ||
      typeof payload.uid !== 'string' ||
      !payload.uid.trim() ||
      typeof payload.email !== 'string' ||
      !payload.email.trim() ||
      typeof payload.cargoPartnerId !== 'string' ||
      !payload.cargoPartnerId.trim() ||
      typeof payload.exp !== 'number' ||
      payload.exp <= now
    ) {
      return null;
    }

    return {
      ...payload,
      uid: payload.uid.trim(),
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name.trim() : 'Cargo Service',
      cargoPartnerId: payload.cargoPartnerId.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

export interface UserTokenPayload {
  uid: string;
  email: string;
  name: string;
  role: 'user';
  iat: number;
  exp: number;
}

/**
 * Issues a signed HMAC-SHA256 standard Traveler session token for admin-created server user accounts.
 */
export function issueUserSessionToken(
  user: { uid: string; email: string; name: string },
  options?: { nowSeconds?: number; secret?: string; ttlSeconds?: number }
): string {
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? ADMIN_TOKEN_TTL_SECONDS;
  const secret = options?.secret || getSigningSecret();

  const header = { alg: 'HS256', typ: 'LKU' };
  const payload: UserTokenPayload = {
    uid: user.uid.trim(),
    email: user.email.trim().toLowerCase(),
    name: user.name.trim() || 'Traveler',
    role: 'user',
    iat: now,
    exp: now + ttl,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();

  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(sig)}`;
}

/**
 * Verifies an HMAC-SHA256 Traveler session token in constant time and checks expiration.
 */
export function verifyUserSessionToken(
  authHeaderOrToken?: string | null,
  options?: { nowSeconds?: number; secret?: string }
): UserTokenPayload | null {
  if (!authHeaderOrToken || typeof authHeaderOrToken !== 'string') {
    return null;
  }
  const raw = authHeaderOrToken.trim();
  const token = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : raw;
  if (!token || token.length > 4096) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) return null;

  try {
    const header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
    if (!header || header.alg !== 'HS256' || header.typ !== 'LKU') {
      return null;
    }

    const secret = options?.secret || getSigningSecret();
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actualSig = base64UrlDecode(encodedSig);
    if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8')) as UserTokenPayload;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (
      !payload ||
      payload.role !== 'user' ||
      typeof payload.uid !== 'string' ||
      !payload.uid.trim() ||
      typeof payload.email !== 'string' ||
      !payload.email.trim() ||
      typeof payload.exp !== 'number' ||
      payload.exp <= now
    ) {
      return null;
    }

    return {
      ...payload,
      uid: payload.uid.trim(),
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name.trim() : 'Traveler',
    };
  } catch {
    return null;
  }
}

