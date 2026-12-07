import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User } from '../types/user';
import { CargoPartner } from '../types/partner';
import { auth, db } from '../firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  User as FirebaseUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  deleteUser,
  updatePassword as firebaseUpdatePassword,
} from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { formatMemberSince } from '../utils/tripUtils';
import { getDicebearAvatar, normalizeAvatarUrl, isAuthenticPhotoUrl } from '../utils/userUtils';
import {
  mapGoogleAuthError,
  pickFirebasePhotoUrl,
  buildResolvedUserProfile,
  isVerifiedAdminUser,
  isVerifiedCargoUser,
  EXCLUSIVE_ADMIN_EMAIL,
  PRIMARY_ADMIN_EMAILS,
} from '../utils/authUtils';

export interface CargoRegistrationPayload {
  name: string;
  email: string;
  password: string;
  country?: string;
  city?: string;
  phone?: string;
  whatsapp?: string;
  tagline?: string;
  addressLine?: string;
}

export interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isCargo: boolean;
  cargoPartnerId: string | null;
  adminToken: string | null;
  cargoToken: string | null;
  isLoadingAuth: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  loginWithFirebase: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithAdminCredentials: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithCargoCredentials: (
    identifier: string,
    password: string
  ) => Promise<{ success: boolean; partner?: CargoPartner; error?: string }>;
  registerCargoServiceAccount: (
    payload: CargoRegistrationPayload
  ) => Promise<{ success: boolean; partner?: CargoPartner; error?: string }>;
  signUpWithFirebase: (
    email: string,
    password: string,
    profileData: {
      name: string;
      whatsapp?: string;
      viber?: string;
      telegram?: string;
      facebook?: string;
      phone?: string;
      bio?: string;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; error?: string }>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>;
  deleteAccount: () => Promise<{ success: boolean; deletedUserId?: string; error?: string }>;
  logout: () => Promise<void>;
  updateUserContacts: (contacts: { whatsapp: string; viber: string; telegram: string; facebook?: string; phone?: string }) => Promise<void>;
  updateUserAvatar: (avatarUrl: string) => Promise<void>;
  updateLocalUserIfMatching: (updatedUser: User) => void;
  resetAuth: () => void;
  instantSignIn: (email: string, name?: string) => { success: boolean };
  loginAsDemoUser: (userPreset?: 'alex' | 'elena' | 'kenji') => void;
  loginWithEmail: (email: string, name?: string) => void;
  registerUser: (data: any) => void;
}

const STORAGE_KEY = 'luukyone_auth_user_v2';
const ADMIN_SESSION_KEY = 'luukyone_admin_session_v1';
const CARGO_SESSION_KEY = 'luukyone_cargo_session_v1';
const ACCOUNT_CREATION_KEY = 'luukyone_account_creation_dates';

export const getOrSetLocalAccountCreationTime = (email: string): string => {
  try {
    const raw = localStorage.getItem(ACCOUNT_CREATION_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const key = email.trim().toLowerCase();
    if (map[key]) {
      return map[key];
    }
    const nowIso = new Date().toISOString();
    map[key] = nowIso;
    localStorage.setItem(ACCOUNT_CREATION_KEY, JSON.stringify(map));
    return nowIso;
  } catch {
    return new Date().toISOString();
  }
};

export const DEMO_USERS: Record<string, User> = {
  alex: {
    id: 'user-thant',
    name: 'Alex Thant',
    email: 'alex.thant@travelmail.com',
    avatarUrl: getDicebearAvatar('user-thant'),
    bio: 'Frequent flyer between Bangkok & Yangon. Reliable community carrier.',
    isVerified: false,
    authProvider: 'demo',
    role: 'user',
    createdAt: '2026-01-15T00:00:00.000Z',
    memberSince: 'Jan 15, 2026',
    contacts: {
      whatsapp: '+66829143821',
      viber: '+959450029311',
      telegram: 'alex_thant_travel',
      facebook: '',
      phone: '+66829143821',
      preferred: 'whatsapp',
    },
    tripsCount: 19,
    languages: ['English', 'Burmese', 'Thai'],
  },
  elena: {
    id: 'user-elena',
    name: 'Elena Rostova',
    email: 'elena.rostova@globetrot.com',
    avatarUrl: getDicebearAvatar('user-elena'),
    bio: 'Digital nomad and international event producer.',
    isVerified: false,
    authProvider: 'demo',
    role: 'user',
    createdAt: '2026-02-01T00:00:00.000Z',
    memberSince: 'Feb 1, 2026',
    contacts: {
      whatsapp: '+33682194552',
      viber: '+33682194552',
      telegram: 'elena_travels',
      facebook: '',
      phone: '+33682194552',
      preferred: 'telegram',
    },
    tripsCount: 12,
    languages: ['English', 'French', 'Russian'],
  },
  kenji: {
    id: 'user-kenji',
    name: 'Kenji Sato',
    email: 'kenji.sato@tokyo-design.jp',
    avatarUrl: getDicebearAvatar('user-kenji'),
    bio: 'Tech consultant flying Tokyo <-> Singapore weekly.',
    isVerified: false,
    authProvider: 'demo',
    role: 'user',
    createdAt: '2026-02-10T00:00:00.000Z',
    memberSince: 'Feb 10, 2026',
    contacts: {
      whatsapp: '+819012345678',
      viber: '+819012345678',
      telegram: 'kenji_tokyo',
      facebook: '',
      phone: '+819012345678',
      preferred: 'viber',
    },
    tripsCount: 15,
    languages: ['English', 'Japanese'],
  },
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function readStoredAdminSession(): { token: string; user: User } | null {
  try {
    const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const parsedEmail = String(parsed?.user?.email || '').trim().toLowerCase();
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 10 &&
      parsed.user &&
      parsed.user.role === 'admin' &&
      parsedEmail === EXCLUSIVE_ADMIN_EMAIL
    ) {
      return {
        token: parsed.token,
        user: { ...parsed.user, authProvider: 'admin_token', role: 'admin' },
      };
    }
  } catch {}
  return null;
}

function readStoredCargoSession(): { token: string; user: User } | null {
  try {
    const raw = sessionStorage.getItem(CARGO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 10 &&
      parsed.user &&
      parsed.user.role === 'cargo' &&
      typeof parsed.user.cargoPartnerId === 'string' &&
      parsed.user.cargoPartnerId.trim().length > 0
    ) {
      return {
        token: parsed.token,
        user: { ...parsed.user, authProvider: 'cargo_token', role: 'cargo' },
      };
    }
  } catch {}
  return null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(() => readStoredAdminSession()?.token || null);
  const [cargoToken, setCargoToken] = useState<string | null>(() => readStoredCargoSession()?.token || null);
  const cargoSessionRef = useRef<{ token: string; user: User } | null>(readStoredCargoSession());
  const pendingCargoAuthRef = useRef<{ uid: string; token: string; user: User } | null>(null);
  const [userSessionToken, setUserSessionToken] = useState<string | null>(null);
  const userSessionRef = useRef<{ token: string; user: User } | null>(null);
  const [user, setUser] = useState<User | null>(() => {
    const storedAdmin = readStoredAdminSession();
    if (storedAdmin) {
      return storedAdmin.user;
    }
    const storedCargo = readStoredCargoSession();
    if (storedCargo) {
      return storedCargo.user;
    }
    try {
      localStorage.removeItem('luggage_share_current_user');
      localStorage.removeItem('luggage_share_user');
      localStorage.removeItem('luukyone_current_user');
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const email = String(parsed.email || '').trim().toLowerCase();
          if (parsed.role === 'admin' && email !== EXCLUSIVE_ADMIN_EMAIL) {
            parsed.role = 'user';
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          }
        }
        return parsed;
      }
    } catch (e) {
      console.error('Failed to parse stored user', e);
    }
    return null;
  });
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);

  const syncUserToServer = useCallback(async (fbUser: FirebaseUser, profile: User) => {
    try {
      const token = await fbUser.getIdToken();
      if (!token) return;
      const res = await fetch('/api/users/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(profile),
      });
      if (res.ok) {
        const serverUser = await res.json();
        const isExclusiveAdmin =
          Boolean(fbUser.emailVerified) &&
          (fbUser.email || '').trim().toLowerCase() === EXCLUSIVE_ADMIN_EMAIL;
        if (serverUser && serverUser.role === 'admin' && isExclusiveAdmin && profile.role !== 'admin') {
          const elevated: User = { ...profile, role: 'admin' };
          setUser(elevated);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(elevated));
        }
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  // Verify any restored admin session against the server on mount so stale tokens after server restarts are cleared
  useEffect(() => {
    const storedAdmin = readStoredAdminSession();
    if (!storedAdmin?.token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/session', {
          headers: { Authorization: `Bearer ${storedAdmin.token}` },
        });
        if (!cancelled && res.status === 401) {
          try {
            sessionStorage.removeItem(ADMIN_SESSION_KEY);
          } catch {}
          setAdminToken(null);
          setUser((prev) => (prev?.authProvider === 'admin_token' ? null : prev));
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync state with Firebase Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        // Clear any separate server admin or server-user session when signing into Firebase
        setAdminToken(null);
        setUserSessionToken(null);
        userSessionRef.current = null;
        try {
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
        } catch {}

        const fbPhotoUrl = pickFirebasePhotoUrl(fbUser.photoURL, fbUser.providerData);
        const hasGoogleProvider =
          Array.isArray(fbUser.providerData) &&
          fbUser.providerData.some((p) => p?.providerId === 'google.com');
        const cleanEmail = (fbUser.email || '').trim().toLowerCase();
        const isPrimaryAdminEmail = Boolean(fbUser.emailVerified && PRIMARY_ADMIN_EMAILS.includes(cleanEmail));

        const savedStr = localStorage.getItem(STORAGE_KEY);
        let parsedLocalUser: User | null = null;
        if (savedStr) {
          try {
            const parsed = JSON.parse(savedStr);
            if (parsed && parsed.id === fbUser.uid) {
              parsedLocalUser = parsed as User;
            }
          } catch {}
        }

        const applyResolvedCargoSession = (token: string, cargoUser: User) => {
          const normalizedCargo: User = {
            ...cargoUser,
            id: fbUser.uid,
            authProvider: 'cargo_token',
            role: 'cargo',
          };
          cargoSessionRef.current = { token, user: normalizedCargo };
          setCargoToken(token);
          setUser(normalizedCargo);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedCargo));
          try {
            sessionStorage.setItem(CARGO_SESSION_KEY, JSON.stringify({ token, user: normalizedCargo }));
          } catch {}
          setIsLoadingAuth(false);
        };

        if (pendingCargoAuthRef.current && pendingCargoAuthRef.current.uid === fbUser.uid) {
          let activeToken = pendingCargoAuthRef.current.token;
          try {
            const freshFbToken = await fbUser.getIdToken();
            if (freshFbToken) activeToken = freshFbToken;
          } catch {}
          applyResolvedCargoSession(activeToken, pendingCargoAuthRef.current.user);
          return;
        }

        const resolveCargoFromServerOrFirestore = async (): Promise<boolean> => {
          try {
            const idToken = await fbUser.getIdToken();
            if (!idToken) return false;
            const res = await fetch('/api/cargo/me', {
              headers: { Authorization: `Bearer ${idToken}` },
            });
            if (res.ok) {
              const data = await res.json().catch(() => null);
              if (data?.user && (data.user.cargoPartnerId || data.partner?.id)) {
                applyResolvedCargoSession(idToken, {
                  ...data.user,
                  cargoPartnerId: data.user.cargoPartnerId || data.partner?.id,
                });
                return true;
              }
            }
          } catch {}
          return false;
        };

        if (!hasGoogleProvider && !isPrimaryAdminEmail) {
          const isSavedCargoHint = Boolean(
            parsedLocalUser &&
              (parsedLocalUser.role === 'cargo' || parsedLocalUser.authProvider === 'cargo_token') &&
              parsedLocalUser.cargoPartnerId
          );
          const isSyntheticCargoEmail = cleanEmail.endsWith('@cargo.luukyone.app');

          if (isSavedCargoHint || isSyntheticCargoEmail) {
            if (await resolveCargoFromServerOrFirestore()) {
              return;
            }
            if (isSavedCargoHint && parsedLocalUser) {
              try {
                const fallbackToken = await fbUser.getIdToken();
                if (fallbackToken) {
                  applyResolvedCargoSession(fallbackToken, parsedLocalUser);
                  return;
                }
              } catch {}
            }
          } else {
            // Check Firestore /cargo_accounts/{uid} in case localStorage was cleared for a direct-email vendor
            try {
              const cargoAccSnap: any = await Promise.race([
                getDoc(doc(db, 'cargo_accounts', fbUser.uid)),
                new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500)),
              ]);
              if (cargoAccSnap && cargoAccSnap.exists()) {
                if (await resolveCargoFromServerOrFirestore()) {
                  return;
                }
              }
            } catch {}
          }
        }

        // Clear any leftover cargo token when authenticated as a Traveler or Admin user
        setCargoToken(null);
        cargoSessionRef.current = null;
        try {
          sessionStorage.removeItem(CARGO_SESSION_KEY);
        } catch {}

        const userMeta = {
          id: fbUser.uid,
          email: fbUser.email || '',
          name: fbUser.displayName || '',
          ...(hasGoogleProvider ? { authProvider: 'google' as const, isGoogleVerified: true } : {}),
        };
        const defaultAvatar = normalizeAvatarUrl(fbPhotoUrl, fbUser.uid, userMeta);
        let existingLocalProfile: User | null = null;
        if (parsedLocalUser && parsedLocalUser.role !== 'cargo' && parsedLocalUser.authProvider !== 'cargo_token') {
          const preferredRaw = isAuthenticPhotoUrl(parsedLocalUser.avatarUrl)
            ? parsedLocalUser.avatarUrl
            : fbPhotoUrl || parsedLocalUser.avatarUrl;
          existingLocalProfile = {
            ...parsedLocalUser,
            role: isPrimaryAdminEmail ? 'admin' : 'user',
            ...(hasGoogleProvider ? { authProvider: 'google' as const, isGoogleVerified: true } : {}),
            avatarUrl: normalizeAvatarUrl(preferredRaw, fbUser.uid, { ...userMeta, ...parsedLocalUser }),
          };
          setUser(existingLocalProfile);
        }

        try {
          const userDocRef = doc(db, 'users', fbUser.uid);
          let snap: any = null;
          try {
            const timeoutPromise = new Promise((_, reject) =>
              setTimeout(() => reject(new Error('timeout')), 3000)
            );
            snap = await Promise.race([getDoc(userDocRef), timeoutPromise]);
          } catch (docErr: any) {
            console.debug('[Firestore] Using offline cache for user profile:', docErr?.message);
          }

          // Final guard before creating a new /users/{uid}: verify server doesn't recognize fbUser as a Cargo vendor
          if (snap && !snap.exists() && !hasGoogleProvider && !isPrimaryAdminEmail) {
            if (await resolveCargoFromServerOrFirestore()) {
              return;
            }
          }

          const accountCreatedAt =
            (fbUser.metadata?.creationTime ? new Date(fbUser.metadata.creationTime).toISOString() : null) ||
            (snap && snap.exists() && snap.data().createdAt) ||
            existingLocalProfile?.createdAt ||
            new Date().toISOString();
          const accountMemberSince = formatMemberSince(accountCreatedAt);

          if (snap && snap.exists()) {
            const data = snap.data();
            const hasStaleAdminRole = data.role === 'admin' && !isPrimaryAdminEmail;
            const effectiveData = hasStaleAdminRole ? { ...data, role: 'user' } : data;
            const isAdminVerified = isPrimaryAdminEmail;
            const preferredRaw = isAuthenticPhotoUrl(effectiveData.avatarUrl)
              ? effectiveData.avatarUrl
              : fbPhotoUrl || effectiveData.avatarUrl;
            const avatar = normalizeAvatarUrl(preferredRaw, fbUser.uid, { ...userMeta, ...effectiveData });
            const shouldMarkGoogle =
              hasGoogleProvider && (!effectiveData.isGoogleVerified || effectiveData.authProvider !== 'google');

            if (
              hasStaleAdminRole ||
              (accountCreatedAt && effectiveData.createdAt !== accountCreatedAt) ||
              effectiveData.avatarUrl !== avatar ||
              shouldMarkGoogle
            ) {
              setDoc(
                userDocRef,
                {
                  createdAt: accountCreatedAt,
                  memberSince: accountMemberSince,
                  avatarUrl: avatar,
                  ...(hasStaleAdminRole ? { role: 'user' } : {}),
                  ...(hasGoogleProvider ? { isGoogleVerified: true, authProvider: 'google' } : {}),
                },
                { merge: true }
              ).catch(() => {});
            }
            const profile = buildResolvedUserProfile({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              avatarUrl: avatar,
              createdAt: accountCreatedAt,
              memberSince: accountMemberSince,
              existingData: effectiveData,
              isAdminVerified,
              ...(hasGoogleProvider ? { authProvider: 'google' as const, isGoogleVerified: true } : {}),
            });
            setUser(profile);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
            syncUserToServer(fbUser, profile);
          } else if (snap && !snap.exists()) {
            const initialProfile = buildResolvedUserProfile({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              avatarUrl: defaultAvatar,
              createdAt: accountCreatedAt,
              memberSince: accountMemberSince,
              existingData: null,
              isAdminVerified: isPrimaryAdminEmail,
              authProvider: hasGoogleProvider ? 'google' : 'password',
              isGoogleVerified: hasGoogleProvider,
            });
            setDoc(userDocRef, initialProfile, { merge: true }).catch(() => {});
            setUser(initialProfile);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(initialProfile));
            syncUserToServer(fbUser, initialProfile);
          } else {
            const fallbackProfile: User =
              existingLocalProfile ||
              buildResolvedUserProfile({
                uid: fbUser.uid,
                email: fbUser.email,
                displayName: fbUser.displayName,
                avatarUrl: defaultAvatar,
                createdAt: accountCreatedAt,
                memberSince: accountMemberSince,
                existingData: { bio: 'Community traveler on LuuKyone.' },
                isAdminVerified: isPrimaryAdminEmail,
                ...(hasGoogleProvider ? { authProvider: 'google' as const, isGoogleVerified: true } : {}),
              });
            setUser(fallbackProfile);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(fallbackProfile));
            syncUserToServer(fbUser, fallbackProfile);
          }
        } catch (err) {
          console.debug('[Firestore] Offline fallback applied:', err);
          const fallbackCreatedAt = fbUser.metadata.creationTime || new Date().toISOString();
          const fallbackProfile: User =
            existingLocalProfile ||
            buildResolvedUserProfile({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              avatarUrl: defaultAvatar,
              createdAt: fallbackCreatedAt,
              memberSince: formatMemberSince(fallbackCreatedAt),
              existingData: { bio: 'Traveler on LuuKyone.', languages: ['English'] },
              isAdminVerified: isPrimaryAdminEmail,
              ...(hasGoogleProvider ? { authProvider: 'google' as const, isGoogleVerified: true } : {}),
            });
          setUser(fallbackProfile);
        }
      } else {
        // Preserve active server-verified admin, cargo session (in-memory or sessionStorage), or server-user session if present
        const storedAdmin = readStoredAdminSession();
        const activeCargo = cargoSessionRef.current || readStoredCargoSession();
        if (storedAdmin) {
          setAdminToken(storedAdmin.token);
          setUser(storedAdmin.user);
        } else if (activeCargo) {
          cargoSessionRef.current = activeCargo;
          setCargoToken(activeCargo.token);
          setUser(activeCargo.user);
        } else if (userSessionRef.current) {
          setUserSessionToken(userSessionRef.current.token);
          setUser(userSessionRef.current.user);
        } else {
          localStorage.removeItem(STORAGE_KEY);
          setUser(null);
        }
      }
      setIsLoadingAuth(false);
    });

    return () => unsubscribe();
  }, [syncUserToServer]);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const fbToken = await auth.currentUser?.getIdToken();
      if (fbToken) {
        headers.Authorization = `Bearer ${fbToken}`;
        return headers;
      }
    } catch {}
    if (adminToken) {
      headers.Authorization = `Bearer ${adminToken}`;
      return headers;
    }
    const activeCargoToken = cargoToken || cargoSessionRef.current?.token;
    if (activeCargoToken) {
      headers.Authorization = `Bearer ${activeCargoToken}`;
      return headers;
    }
    const activeUserToken = userSessionToken || userSessionRef.current?.token;
    if (activeUserToken) {
      headers.Authorization = `Bearer ${activeUserToken}`;
    }
    return headers;
  }, [adminToken, cargoToken, userSessionToken]);

  const loginWithAdminCredentials = useCallback(async (email: string, password: string) => {
    setIsLoadingAuth(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.user) {
        return { success: false, error: data?.error || 'Invalid administrator credentials.' };
      }

      const adminUser: User = {
        ...data.user,
        avatarUrl: normalizeAvatarUrl(data.user.avatarUrl, data.user.id, data.user),
        authProvider: 'admin_token',
        role: 'admin',
      };

      cargoSessionRef.current = null;
      setCargoToken(null);
      userSessionRef.current = null;
      setUserSessionToken(null);
      setAdminToken(data.token);
      setUser(adminUser);
      try {
        sessionStorage.removeItem(CARGO_SESSION_KEY);
        sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ token: data.token, user: adminUser }));
      } catch {}
      return { success: true };
    } catch {
      return { success: false, error: 'Unable to reach authentication server.' };
    } finally {
      setIsLoadingAuth(false);
    }
  }, []);

  const activateCargoSession = useCallback(
    async (
      data: { token: string; authEmail?: string; firebaseIdToken?: string; user: User; partner?: CargoPartner },
      password: string
    ) => {
      setAdminToken(null);
      userSessionRef.current = null;
      setUserSessionToken(null);
      try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      } catch {}

      const baseCargoUser: User = {
        ...data.user,
        authProvider: 'cargo_token',
        role: 'cargo',
        cargoPartnerId: data.user.cargoPartnerId || data.partner?.id,
      };
      let resolvedToken = data.firebaseIdToken || data.token;
      let resolvedUser = baseCargoUser;

      if (data.authEmail) {
        pendingCargoAuthRef.current = {
          uid: baseCargoUser.id,
          token: resolvedToken,
          user: baseCargoUser,
        };
        cargoSessionRef.current = { token: resolvedToken, user: baseCargoUser };
        setCargoToken(resolvedToken);
        setUser(baseCargoUser);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(baseCargoUser));
        try {
          const cred = await signInWithEmailAndPassword(auth, data.authEmail, password);
          const freshIdToken = await cred.user.getIdToken();
          resolvedUser = { ...baseCargoUser, id: cred.user.uid };
          if (freshIdToken) {
            resolvedToken = freshIdToken;
          }
        } catch {
          // Non-fatal fallback: keep server-issued token in sessionStorage
        } finally {
          pendingCargoAuthRef.current = null;
        }
      } else {
        try {
          if (auth.currentUser) {
            await signOut(auth);
          }
        } catch {}
      }

      cargoSessionRef.current = { token: resolvedToken, user: resolvedUser };
      setCargoToken(resolvedToken);
      setUser(resolvedUser);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(resolvedUser));
      try {
        sessionStorage.setItem(CARGO_SESSION_KEY, JSON.stringify({ token: resolvedToken, user: resolvedUser }));
      } catch {}
      return { user: resolvedUser, token: resolvedToken };
    },
    []
  );

  const loginWithCargoCredentials = useCallback(
    async (identifier: string, password: string) => {
      setIsLoadingAuth(true);
      try {
        const cleanIdentifier = identifier.trim();
        const res = await fetch('/api/cargo/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: cleanIdentifier, email: cleanIdentifier, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.token || !data?.user) {
          return {
            success: false,
            error: data?.error || 'Invalid cargo service login email/username or password.',
          };
        }

        await activateCargoSession(data, password);
        return { success: true, partner: data.partner as CargoPartner | undefined };
      } catch {
        return { success: false, error: 'Unable to reach authentication server.' };
      } finally {
        setIsLoadingAuth(false);
      }
    },
    [activateCargoSession]
  );

  const registerCargoServiceAccount = useCallback(
    async (payload: CargoRegistrationPayload) => {
      setIsLoadingAuth(true);
      try {
        const res = await fetch('/api/cargo/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.token || !data?.user) {
          return { success: false, error: data?.error || 'Failed to create cargo service account.' };
        }

        await activateCargoSession(data, payload.password);
        return { success: true, partner: data.partner as CargoPartner | undefined };
      } catch {
        return { success: false, error: 'Unable to reach authentication server.' };
      } finally {
        setIsLoadingAuth(false);
      }
    },
    [activateCargoSession]
  );

  const loginWithGoogle = async () => {
    setIsLoadingAuth(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('profile');
      provider.addScope('email');
      provider.setCustomParameters({ prompt: 'select_account' });

      const cred = await signInWithPopup(auth, provider);
      const fbUser = cred.user;
      const fbPhotoUrl = pickFirebasePhotoUrl(fbUser.photoURL, fbUser.providerData);
      const cleanEmail = (fbUser.email || '').trim().toLowerCase();
      const isPrimaryAdminEmail = Boolean(fbUser.emailVerified && PRIMARY_ADMIN_EMAILS.includes(cleanEmail));

      const userMeta = { id: fbUser.uid, email: fbUser.email || '', name: fbUser.displayName || '' };
      const googleAvatar = normalizeAvatarUrl(fbPhotoUrl, fbUser.uid, userMeta);

      let existingLocalProfile: User | null = null;
      try {
        const savedStr = localStorage.getItem(STORAGE_KEY);
        if (savedStr) {
          const parsed = JSON.parse(savedStr);
          if (parsed && parsed.id === fbUser.uid) {
            const preferredRaw = isAuthenticPhotoUrl(parsed.avatarUrl)
              ? parsed.avatarUrl
              : fbPhotoUrl || parsed.avatarUrl;
            existingLocalProfile = {
              ...parsed,
              role: isPrimaryAdminEmail ? 'admin' : 'user',
              avatarUrl: normalizeAvatarUrl(preferredRaw, fbUser.uid, { ...userMeta, ...parsed }),
            };
          }
        }
      } catch {}

      const userDocRef = doc(db, 'users', fbUser.uid);
      let snap: any = null;
      try {
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000));
        snap = await Promise.race([getDoc(userDocRef), timeoutPromise]);
      } catch (e) {
        console.debug('[Firestore] Using offline fallback for Google user:', e);
      }

      const accountCreatedAt =
        (fbUser.metadata?.creationTime ? new Date(fbUser.metadata.creationTime).toISOString() : null) ||
        (snap && snap.exists() && snap.data().createdAt) ||
        existingLocalProfile?.createdAt ||
        new Date().toISOString();
      const accountMemberSince = formatMemberSince(accountCreatedAt);

      let profile: User;
      if (snap && snap.exists()) {
        const data = snap.data();
        const hasStaleAdminRole = data.role === 'admin' && !isPrimaryAdminEmail;
        const effectiveData = hasStaleAdminRole ? { ...data, role: 'user' } : data;
        const preferredRaw = isAuthenticPhotoUrl(effectiveData.avatarUrl)
          ? effectiveData.avatarUrl
          : fbPhotoUrl || effectiveData.avatarUrl;
        const resolvedAvatar = normalizeAvatarUrl(preferredRaw, fbUser.uid, { ...userMeta, ...effectiveData });
        if (
          hasStaleAdminRole ||
          (accountCreatedAt && effectiveData.createdAt !== accountCreatedAt) ||
          effectiveData.avatarUrl !== resolvedAvatar ||
          !effectiveData.isGoogleVerified ||
          effectiveData.authProvider !== 'google'
        ) {
          setDoc(
            userDocRef,
            {
              createdAt: accountCreatedAt,
              memberSince: accountMemberSince,
              avatarUrl: resolvedAvatar,
              ...(hasStaleAdminRole ? { role: 'user' } : {}),
              isGoogleVerified: true,
              authProvider: 'google',
            },
            { merge: true }
          ).catch(() => {});
        }
        profile = buildResolvedUserProfile({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          avatarUrl: resolvedAvatar,
          createdAt: accountCreatedAt,
          memberSince: accountMemberSince,
          existingData: effectiveData,
          isAdminVerified: isPrimaryAdminEmail,
          authProvider: 'google',
          isGoogleVerified: true,
        });
      } else if (snap && !snap.exists()) {
        profile = buildResolvedUserProfile({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          avatarUrl: googleAvatar,
          createdAt: accountCreatedAt,
          memberSince: accountMemberSince,
          existingData: null,
          isAdminVerified: isPrimaryAdminEmail,
          authProvider: 'google',
          isGoogleVerified: true,
        });
        setDoc(userDocRef, profile, { merge: true }).catch(() => {});
      } else {
        profile =
          (existingLocalProfile
            ? {
                ...existingLocalProfile,
                role: isPrimaryAdminEmail ? 'admin' : 'user',
                authProvider: 'google',
                isGoogleVerified: true,
              }
            : null) ||
          buildResolvedUserProfile({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
            avatarUrl: googleAvatar,
            createdAt: accountCreatedAt,
            memberSince: accountMemberSince,
            existingData: { bio: 'Community traveler on LuuKyone.' },
            isAdminVerified: isPrimaryAdminEmail,
            authProvider: 'google',
            isGoogleVerified: true,
          });
      }

      setUser(profile);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      syncUserToServer(fbUser, profile);
      return { success: true };
    } catch (err: any) {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : undefined;
      return { success: false, error: mapGoogleAuthError(err, hostname) };
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const loginWithFirebase = async (email: string, password: string) => {
    setIsLoadingAuth(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return { success: true };
    } catch (err: any) {
      // Fall back to server-verified scrypt password credentials (exclusive admin or admin-created traveler account)
      if (
        err.code === 'auth/configuration-not-found' ||
        err.code === 'auth/operation-not-allowed' ||
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/user-not-found'
      ) {
        try {
          const res = await fetch('/api/users/password-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim(), password }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.token && data?.user) {
            if (data.sessionType === 'admin') {
              const adminUser: User = {
                ...data.user,
                avatarUrl: normalizeAvatarUrl(data.user.avatarUrl, data.user.id, data.user),
                authProvider: 'admin_token',
                role: 'admin',
              };
              cargoSessionRef.current = null;
              setCargoToken(null);
              userSessionRef.current = null;
              setUserSessionToken(null);
              setAdminToken(data.token);
              setUser(adminUser);
              try {
                sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ token: data.token, user: adminUser }));
              } catch {}
            } else {
              const serverUser: User = {
                ...data.user,
                avatarUrl: normalizeAvatarUrl(data.user.avatarUrl, data.user.id, data.user),
                authProvider: 'password',
                role: 'user',
              };
              cargoSessionRef.current = null;
              setCargoToken(null);
              setAdminToken(null);
              try {
                sessionStorage.removeItem(ADMIN_SESSION_KEY);
              } catch {}
              userSessionRef.current = { token: data.token, user: serverUser };
              setUserSessionToken(data.token);
              setUser(serverUser);
            }
            return { success: true };
          }
        } catch {}
      }

      let message = 'Failed to sign in. Please check your credentials.';
      if (
        err.code === 'auth/configuration-not-found' ||
        err.code === 'auth/operation-not-allowed'
      ) {
        message = 'Firebase Email/Password provider is not yet enabled in your Firebase Console (project luukyone-b17b7). Please open Firebase Console > Authentication > Sign-in method and enable "Email/Password". You can also click "Instant Sign-In" below to proceed immediately.';
      } else if (
        err.code === 'auth/invalid-credential' ||
        err.code === 'auth/wrong-password' ||
        err.code === 'auth/user-not-found'
      ) {
        message = 'Invalid email or password. Please try again.';
      } else if (err.code === 'auth/invalid-email') {
        message = 'Please provide a valid email address.';
      } else if (err.code === 'auth/too-many-requests') {
        message = 'Access temporarily disabled due to many failed attempts. Try again later or reset password.';
      } else if (err.code === 'auth/network-request-failed') {
        message = 'Network error connecting to Firebase Authentication. Check your internet connection.';
      } else if (err.message) {
        message = err.message;
      }
      return { success: false, error: message };
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const signUpWithFirebase = async (
    email: string,
    password: string,
    profileData: {
      name: string;
      whatsapp?: string;
      viber?: string;
      telegram?: string;
      facebook?: string;
      phone?: string;
      bio?: string;
    }
  ) => {
    setIsLoadingAuth(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const uid = cred.user.uid;
      const cleanName = profileData.name.trim() || email.split('@')[0];

      try {
        await updateProfile(cred.user, { displayName: cleanName });
      } catch {}

      const creationTime = cred.user.metadata.creationTime || new Date().toISOString();
      const memberSince = formatMemberSince(creationTime);

      const cleanEmail = email.trim().toLowerCase();
      const newProfile: User = {
        id: uid,
        name: cleanName,
        email: cleanEmail,
        avatarUrl: normalizeAvatarUrl(undefined, uid, { id: uid, email: cleanEmail, name: cleanName }),
        bio: profileData.bio?.trim() || 'Community traveler sharing extra baggage allowance.',
        isVerified: false,
        isGoogleVerified: false,
        authProvider: 'password',
        role: 'user',
        createdAt: creationTime,
        memberSince: memberSince,
        contacts: {
          whatsapp: profileData.whatsapp?.trim() || '',
          viber: profileData.viber?.trim() || '',
          telegram: profileData.telegram?.trim().replace(/^@/, '') || '',
          facebook: profileData.facebook?.trim() || '',
          phone: profileData.phone?.trim() || '',
          preferred: 'whatsapp',
        },
        tripsCount: 0,
        languages: ['English', 'Myanmar'],
      };

      try {
        await setDoc(doc(db, 'users', uid), newProfile);
      } catch (dbErr) {
        console.warn('[Firestore] Failed to store user profile:', dbErr);
      }

      setUser(newProfile);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newProfile));
      syncUserToServer(cred.user, newProfile);
      return { success: true };
    } catch (err: any) {
      let message = 'Failed to create account. Please try again.';
      if (
        err.code === 'auth/configuration-not-found' ||
        err.code === 'auth/operation-not-allowed'
      ) {
        message = 'Firebase Email/Password provider is not yet enabled in your Firebase Console (project luukyone-b17b7). Please open Firebase Console > Authentication > Sign-in method and enable "Email/Password". You can also click "Instant Sign-In" below to proceed immediately.';
      } else if (err.code === 'auth/email-already-in-use') {
        message = 'An account with this email address already exists. Try signing in.';
      } else if (err.code === 'auth/weak-password') {
        message = 'Password must be at least 6 characters long.';
      } else if (err.code === 'auth/invalid-email') {
        message = 'Please provide a valid email address.';
      } else if (err.code === 'auth/network-request-failed') {
        message = 'Network error connecting to Firebase Authentication. Check your connection.';
      } else if (err.message) {
        message = err.message;
      }
      return { success: false, error: message };
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const instantSignIn = (email: string, name?: string) => {
    const cleanEmail = email.trim().toLowerCase() || 'traveler@luukyone.com';
    const cleanName = name?.trim() || cleanEmail.split('@')[0];
    const creationTime = getOrSetLocalAccountCreationTime(cleanEmail);
    const localUser: User = {
      id: `user-${Date.now()}`,
      name: cleanName,
      email: cleanEmail,
      avatarUrl: getDicebearAvatar(cleanEmail),
      bio: 'Community traveler sharing extra baggage allowance.',
      isVerified: false,
      authProvider: 'demo',
      role: 'user',
      createdAt: creationTime,
      memberSince: formatMemberSince(creationTime),
      contacts: {
        whatsapp: '',
        viber: '',
        telegram: cleanName.toLowerCase().replace(/\s+/g, '_'),
        facebook: '',
        phone: '',
        preferred: 'whatsapp',
      },
      tripsCount: 0,
      languages: ['English', 'Myanmar'],
    };
    setAdminToken(null);
    userSessionRef.current = null;
    setUserSessionToken(null);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {}
    setUser(localUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localUser));
    return { success: true };
  };

  const sendPasswordReset = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { success: true };
    } catch (err: any) {
      let message = 'Could not send password reset email.';
      if (err.code === 'auth/user-not-found') {
        message = 'No account found with this email address.';
      } else if (err.code === 'auth/invalid-email') {
        message = 'Please enter a valid email address.';
      } else if (err.message) {
        message = err.message;
      }
      return { success: false, error: message };
    }
  };

  const updatePassword = async (currentPassword: string, newPassword: string) => {
    if (user?.authProvider === 'cargo_token' && (cargoToken || cargoSessionRef.current?.token)) {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/cargo/change-password', {
          method: 'POST',
          headers,
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { success: false, error: data?.error || 'Failed to update password.' };
        }
        let refreshedToken: string | null = typeof data?.token === 'string' && data.token ? data.token : null;
        if (auth.currentUser?.email) {
          try {
            pendingCargoAuthRef.current = {
              uid: auth.currentUser.uid,
              token: refreshedToken || cargoToken || '',
              user,
            };
            const reCred = await signInWithEmailAndPassword(auth, auth.currentUser.email, newPassword);
            const idTok = await reCred.user.getIdToken();
            if (idTok) refreshedToken = idTok;
          } catch {
          } finally {
            pendingCargoAuthRef.current = null;
          }
        }
        if (refreshedToken) {
          cargoSessionRef.current = { token: refreshedToken, user };
          setCargoToken(refreshedToken);
          try {
            sessionStorage.setItem(CARGO_SESSION_KEY, JSON.stringify({ token: refreshedToken, user }));
          } catch {}
        }
        return { success: true };
      } catch {
        return { success: false, error: 'Unable to reach authentication server.' };
      }
    }

    if ((userSessionToken || userSessionRef.current?.token) && !auth.currentUser) {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/users/change-password', {
          method: 'POST',
          headers,
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { success: false, error: data?.error || 'Failed to update password.' };
        }
        return { success: true };
      } catch {
        return { success: false, error: 'Unable to reach authentication server.' };
      }
    }

    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      return { success: false, error: 'You must be signed in with email and password to change your password.' };
    }
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await firebaseUpdatePassword(currentUser, newPassword);
      return { success: true };
    } catch (err: any) {
      let message = 'Failed to update password. Please verify your current password.';
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        message = 'Incorrect current password.';
      } else if (err.code === 'auth/weak-password') {
        message = 'New password must be at least 6 characters long.';
      } else if (err.message) {
        message = err.message;
      }
      return { success: false, error: message };
    }
  };

  const logout = async () => {
    pendingCargoAuthRef.current = null;
    try {
      await signOut(auth);
    } catch {}
    setAdminToken(null);
    setCargoToken(null);
    cargoSessionRef.current = null;
    setUserSessionToken(null);
    userSessionRef.current = null;
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
      sessionStorage.removeItem(CARGO_SESSION_KEY);
    } catch {}
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  };

  const deleteAccount = async (): Promise<{ success: boolean; deletedUserId?: string; error?: string }> => {
    if (!user) {
      return { success: false, error: 'No signed-in account found.' };
    }

    const currentFbUser = auth.currentUser;
    const deletedUserId = currentFbUser?.uid || user.id;

    try {
      // Check recent-login requirement before wiping Firestore / server records
      if (currentFbUser) {
        const lastSignInMs = currentFbUser.metadata?.lastSignInTime
          ? new Date(currentFbUser.metadata.lastSignInTime).getTime()
          : Date.now();
        const needsRecentLogin = Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs > 4.5 * 60 * 1000;
        const hasGoogle = Array.isArray(currentFbUser.providerData) &&
          currentFbUser.providerData.some((p) => p?.providerId === 'google.com');

        if (needsRecentLogin) {
          if (hasGoogle) {
            try {
              const provider = new GoogleAuthProvider();
              await reauthenticateWithPopup(currentFbUser, provider);
            } catch {
              return {
                success: false,
                error: 'For your security, please re-confirm your Google sign-in to delete your account.',
              };
            }
          } else {
            return {
              success: false,
              error: 'For your security, please sign out and sign back in, then try deleting your account again.',
            };
          }
        }
      }

      const headers = await getAuthHeaders();

      // 1. Delete user trips and profile from Firestore while auth token is active
      if (currentFbUser) {
        try {
          const tripsQuery = query(
            collection(db, 'trips'),
            where('userId', '==', currentFbUser.uid)
          );
          const tripsSnap = await getDocs(tripsQuery);
          await Promise.all(
            tripsSnap.docs.map((tripDoc) => deleteDoc(tripDoc.ref).catch(() => {}))
          );
        } catch (err) {
          console.warn('[Firestore] Failed to remove user trips during account deletion:', err);
        }

        try {
          await deleteDoc(doc(db, 'users', currentFbUser.uid));
        } catch (err) {
          console.warn('[Firestore] Failed to remove user profile during account deletion:', err);
        }
      }

      // 2. Delete user profile and trips from server database
      if (headers.Authorization) {
        const res = await fetch('/api/users/me', {
          method: 'DELETE',
          headers,
        });
        if (!res.ok && res.status !== 404) {
          const data = await res.json().catch(() => ({}));
          return {
            success: false,
            error: data?.error || 'Failed to delete your account from the database.',
          };
        }
      }

      // 3. Delete Firebase Authentication user
      if (currentFbUser) {
        try {
          await deleteUser(currentFbUser);
        } catch (err: any) {
          if (err?.code === 'auth/requires-recent-login') {
            return {
              success: false,
              error: 'For your security, please sign out and sign back in, then try deleting your account again.',
            };
          }
          return {
            success: false,
            error: err?.message || 'Failed to remove authentication account.',
          };
        }
      }

      // 4. Clear local auth state and caches
      try {
        await signOut(auth);
      } catch {}
      setAdminToken(null);
      userSessionRef.current = null;
      setUserSessionToken(null);
      try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      } catch {}
      try {
        const rawDates = localStorage.getItem(ACCOUNT_CREATION_KEY);
        if (rawDates && user.email) {
          const parsed = JSON.parse(rawDates);
          delete parsed[user.email.trim().toLowerCase()];
          localStorage.setItem(ACCOUNT_CREATION_KEY, JSON.stringify(parsed));
        }
      } catch {}
      localStorage.removeItem(STORAGE_KEY);
      setFirebaseUser(null);
      setUser(null);

      return { success: true, deletedUserId };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to delete account. Please try again.',
      };
    }
  };

  const updateUserContacts = async (contacts: { whatsapp: string; viber: string; telegram: string; facebook?: string; phone?: string }) => {
    if (!user) return;
    const updated: User = {
      ...user,
      contacts: {
        ...user.contacts,
        ...contacts,
      },
    };
    setUser(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, 'users', auth.currentUser.uid), { contacts: updated.contacts }, { merge: true });
      } catch (err) {
        console.warn('Failed to update contacts in Firestore:', err);
      }
    }
  };

  const updateUserAvatar = async (avatarUrl: string) => {
    if (!user) return;
    const cleanUrl = avatarUrl.trim();
    const updated: User = {
      ...user,
      avatarUrl: cleanUrl,
    };
    setUser(updated);
    if (user.authProvider === 'admin_token' && adminToken) {
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ token: adminToken, user: updated }));
      } catch {}
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, 'users', auth.currentUser.uid), { avatarUrl: cleanUrl }, { merge: true });
      } catch (err) {
        console.warn('Failed to update avatar in Firestore:', err);
      }
    }
  };

  const updateLocalUserIfMatching = useCallback((updatedUser: User) => {
    setUser((prev) => {
      if (!prev || prev.id !== updatedUser.id) return prev;
      const merged: User = { ...prev, ...updatedUser };
      try {
        if (merged.authProvider === 'admin_token' && adminToken) {
          sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ token: adminToken, user: merged }));
        } else if (merged.authProvider === 'cargo_token' && (cargoSessionRef.current || cargoToken)) {
          const activeToken = cargoSessionRef.current?.token || cargoToken || '';
          cargoSessionRef.current = { token: activeToken, user: merged };
          if (activeToken) {
            sessionStorage.setItem(CARGO_SESSION_KEY, JSON.stringify({ token: activeToken, user: merged }));
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        }
      } catch {}
      return merged;
    });
  }, [adminToken, cargoToken]);

  const loginAsDemoUser = (preset: 'alex' | 'elena' | 'kenji' = 'alex') => {
    const demo = DEMO_USERS[preset] || DEMO_USERS.alex;
    setAdminToken(null);
    setCargoToken(null);
    cargoSessionRef.current = null;
    setUserSessionToken(null);
    userSessionRef.current = null;
    setUser(demo);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
  };

  const loginWithEmail = (email: string, name?: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name?.trim() || cleanEmail.split('@')[0];
    const creationTime = getOrSetLocalAccountCreationTime(cleanEmail);
    const localUser: User = {
      id: `user-${Date.now()}`,
      name: cleanName,
      email: cleanEmail,
      avatarUrl: getDicebearAvatar(cleanEmail),
      bio: 'Traveler on LuuKyone classified community.',
      isVerified: false,
      authProvider: 'demo',
      role: 'user',
      createdAt: creationTime,
      memberSince: formatMemberSince(creationTime),
      contacts: {
        whatsapp: '+15551234567',
        viber: '+15551234567',
        telegram: cleanName.toLowerCase().replace(/\s+/g, '_'),
        facebook: '',
        phone: '+15551234567',
        preferred: 'whatsapp',
      },
      tripsCount: 0,
      languages: ['English'],
    };
    setAdminToken(null);
    setUserSessionToken(null);
    userSessionRef.current = null;
    setUser(localUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(localUser));
  };

  const registerUser = (data: any) => {
    const cleanEmail = data.email?.trim().toLowerCase() || 'traveler@mail.com';
    const creationTime = getOrSetLocalAccountCreationTime(cleanEmail);
    const newUser: User = {
      id: `user-${Date.now()}`,
      name: data.name?.trim() || 'Traveler',
      email: cleanEmail,
      avatarUrl: getDicebearAvatar(cleanEmail),
      bio: data.bio?.trim() || 'Traveler providing extra luggage space.',
      isVerified: false,
      authProvider: 'demo',
      role: 'user',
      createdAt: creationTime,
      memberSince: formatMemberSince(creationTime),
      contacts: {
        whatsapp: data.whatsapp?.trim() || '',
        viber: data.viber?.trim() || '',
        telegram: data.telegram?.trim().replace(/^@/, '') || '',
        facebook: data.facebook?.trim() || '',
        phone: data.phone?.trim() || '',
        preferred: 'whatsapp',
      },
      tripsCount: 0,
      languages: ['English', 'Myanmar'],
    };
    setAdminToken(null);
    setUserSessionToken(null);
    userSessionRef.current = null;
    setUser(newUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newUser));
  };

  const resetAuth = () => {
    logout();
  };

  const isAdmin = useMemo(
    () => isVerifiedAdminUser(user, firebaseUser, adminToken),
    [user, firebaseUser, adminToken]
  );

  const isCargo = useMemo(
    () => isVerifiedCargoUser(user, cargoToken),
    [user, cargoToken]
  );

  const cargoPartnerId = useMemo(
    () => (isCargo && user?.cargoPartnerId ? user.cargoPartnerId.trim().toLowerCase() : null),
    [isCargo, user?.cargoPartnerId]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        isAuthenticated: !!user,
        isAdmin,
        isCargo,
        cargoPartnerId,
        adminToken,
        cargoToken,
        isLoadingAuth,
        getAuthHeaders,
        loginWithGoogle,
        loginWithFirebase,
        loginWithAdminCredentials,
        loginWithCargoCredentials,
        registerCargoServiceAccount,
        signUpWithFirebase,
        sendPasswordReset,
        updatePassword,
        deleteAccount,
        logout,
        updateUserContacts,
        updateUserAvatar,
        updateLocalUserIfMatching,
        resetAuth,
        instantSignIn,
        loginAsDemoUser,
        loginWithEmail,
        registerUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
