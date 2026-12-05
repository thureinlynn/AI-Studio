import { User } from '../types/user';
import { TripPost } from '../types/trip';

export const EXCLUSIVE_ADMIN_EMAIL = 'luukyone.app@gmail.com';
export const PRIMARY_ADMIN_EMAILS = [EXCLUSIVE_ADMIN_EMAIL];

export interface FirebaseAuthErrorLike {
  code?: string;
  message?: string;
}

export interface ProviderProfileLike {
  photoURL?: string | null;
}

export interface AuthVerificationSubject {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean;
}

/**
 * Strictly determines whether the current user is the single authorized administrator
 * (luukyone.app@gmail.com). Never grants admin privileges to other Google logins,
 * demo sessions, unverified emails, or stale role fields.
 */
export function isVerifiedAdminUser(
  user: User | null | undefined,
  firebaseUser?: AuthVerificationSubject | null,
  serverAdminToken?: string | null
): boolean {
  if (!user) return false;
  if (user.authProvider === 'demo' || user.authProvider === 'cargo_token' || user.role === 'cargo') {
    return false;
  }

  const userEmail = (user.email || '').trim().toLowerCase();

  if (
    user.authProvider === 'admin_token' &&
    user.role === 'admin' &&
    userEmail === EXCLUSIVE_ADMIN_EMAIL &&
    Boolean(serverAdminToken && serverAdminToken.trim())
  ) {
    return true;
  }

  if (firebaseUser && firebaseUser.uid) {
    const fbEmail = (firebaseUser.email || '').trim().toLowerCase();
    return firebaseUser.emailVerified === true && fbEmail === EXCLUSIVE_ADMIN_EMAIL;
  }

  return false;
}

/**
 * Returns true if the active user is the trip owner OR the verified administrator.
 */
export function canManageTrip(
  user: User | null | undefined,
  trip: Pick<TripPost, 'userId'> | null | undefined,
  options?: {
    firebaseUser?: AuthVerificationSubject | null;
    serverAdminToken?: string | null;
  }
): boolean {
  if (!user || !trip) return false;
  if (Boolean(trip.userId && user.id === trip.userId)) return true;
  return isVerifiedAdminUser(user, options?.firebaseUser, options?.serverAdminToken);
}

/**
 * Strictly verifies an authenticated Cargo Service account session bound to a specific partnerId.
 */
export function isVerifiedCargoUser(
  user: User | null | undefined,
  cargoToken?: string | null,
  partnerId?: string | null
): boolean {
  if (!user) return false;
  if (user.role !== 'cargo' || user.authProvider !== 'cargo_token') return false;
  if (!user.cargoPartnerId || !user.cargoPartnerId.trim()) return false;
  if (!cargoToken || !cargoToken.trim()) return false;
  if (partnerId && user.cargoPartnerId.trim().toLowerCase() !== partnerId.trim().toLowerCase()) {
    return false;
  }
  return true;
}

/**
 * Maps Firebase Auth Google Sign-In error codes into clear, actionable user messages.
 */
export function mapGoogleAuthError(
  err?: FirebaseAuthErrorLike | null,
  hostname?: string
): string {
  const code = err?.code;

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window was opened. Please try signing in with Google again.';
    case 'auth/unauthorized-domain':
      return hostname
        ? `Domain "${hostname}" is not authorized for Google Sign-In. Add it in Firebase Console (project luukyone-b17b7) > Authentication > Settings > Authorized domains.`
        : 'This domain is not authorized for Google Sign-In. Add it in Firebase Console (project luukyone-b17b7) > Authentication > Settings > Authorized domains.';
    case 'auth/configuration-not-found':
    case 'auth/operation-not-allowed':
      return 'Google Sign-in is not yet enabled in your Firebase Console (project luukyone-b17b7). Please open Firebase Console > Authentication > Sign-in method and enable "Google".';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with your email and password instead.';
    case 'auth/user-disabled':
      return 'This Google account has been disabled in Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Network error connecting to Google / Firebase Authentication. Check your internet connection and try again.';
    case 'auth/internal-error':
      return 'Google authentication encountered an internal error. Verify your Firebase Authorized domains and Google sign-in configuration.';
    default:
      return err?.message || 'Failed to sign in with Google.';
  }
}

/**
 * Picks the best available profile photo URL from the Firebase user or linked provider entries.
 */
export function pickFirebasePhotoUrl(
  photoURL?: string | null,
  providerData?: Array<ProviderProfileLike | null | undefined> | null
): string | undefined {
  if (photoURL && photoURL.trim()) {
    return photoURL.trim();
  }
  if (Array.isArray(providerData)) {
    for (const provider of providerData) {
      if (provider?.photoURL && provider.photoURL.trim()) {
        return provider.photoURL.trim();
      }
    }
  }
  return undefined;
}

export interface ResolveProfileParams {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  avatarUrl: string;
  createdAt: string;
  memberSince: string;
  existingData?: Record<string, any> | null;
  authProvider?: 'google' | 'password' | 'demo' | 'admin_token' | 'cargo_token';
  isGoogleVerified?: boolean;
  isAdminVerified?: boolean;
}

/**
 * Deterministically merges Firebase Auth identity with existing Firestore user data
 * without overwriting saved contacts, bio, or trip history, while strictly reserving
 * the 'admin' role exclusively for the verified primary admin email.
 */
export function buildResolvedUserProfile({
  uid,
  email,
  displayName,
  avatarUrl,
  createdAt,
  memberSince,
  existingData,
  authProvider,
  isGoogleVerified,
  isAdminVerified,
}: ResolveProfileParams): User {
  const cleanEmail = (email || existingData?.email || '').trim();
  const normalizedEmail = cleanEmail.toLowerCase();
  const fallbackName = cleanEmail ? cleanEmail.split('@')[0] : 'Traveler';
  const data = existingData || {};
  const resolvedProvider: 'google' | 'password' | 'demo' | 'admin_token' | 'cargo_token' | undefined =
    authProvider ||
    data.authProvider ||
    (isGoogleVerified || data.isGoogleVerified ? 'google' : undefined);
  const resolvedGoogleVerified = Boolean(
    isGoogleVerified || data.isGoogleVerified || resolvedProvider === 'google'
  );
  const resolvedRole: 'user' | 'admin' =
    normalizedEmail === EXCLUSIVE_ADMIN_EMAIL && isAdminVerified ? 'admin' : 'user';

  return {
    id: uid,
    name: data.name || displayName || fallbackName,
    email: cleanEmail,
    avatarUrl,
    bio:
      data.bio ||
      (existingData
        ? 'Community traveler on LuuKyone.'
        : 'Community traveler sharing extra baggage allowance.'),
    isVerified: Boolean(data.isVerified),
    isGoogleVerified: resolvedGoogleVerified,
    role: resolvedRole,
    ...(resolvedProvider ? { authProvider: resolvedProvider } : {}),
    createdAt,
    memberSince,
    contacts: {
      whatsapp: data.contacts?.whatsapp || '',
      viber: data.contacts?.viber || '',
      telegram: data.contacts?.telegram || '',
      facebook: data.contacts?.facebook || '',
      phone: data.contacts?.phone || '',
      preferred: data.contacts?.preferred || 'whatsapp',
    },
    tripsCount: data.tripsCount || 0,
    languages: data.languages || ['English', 'Myanmar'],
  };
}
