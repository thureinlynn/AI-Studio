import React, { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { TripPost, TripFilters } from '../types/trip';
import { User } from '../types/user';
import { CargoPartner } from '../types/partner';
import { CARGO_PARTNERS, getCargoPartnerById } from '../data/cargoPartners';
import { INITIAL_TRIPS } from '../data/mockTrips';
import { auth, db, trackPageView, trackConversion, trackEvent } from '../firebase';
import { collection, onSnapshot, doc, getDoc, setDoc, deleteDoc, updateDoc, query, where } from 'firebase/firestore';
import {
  formatMemberSince,
  buildCompletedTripsCountMap,
  getCompletedTripsCount,
  areTripListsEquivalent,
  findDuplicateActiveTrip,
  mergeTripLists,
} from '../utils/tripUtils';
import { getCachedAccountDate, normalizeAvatarUrl } from '../utils/userUtils';
import { isTransientFirestoreError } from '../utils/firebaseUtils';
import {
  DEFAULT_LUUKYONE_LOGO_URL,
  KHINT_POWER_LOGO_URL,
  KHINT_POWER_PARTNER_ID,
  arePartnerListsEquivalent,
  ensureUniquePartnerId,
  mergeCargoPartnerLists,
} from '../utils/partnerUtils';
import { useAuth } from './AuthContext';
import { consumeRecoveryTab } from '../utils/lazyWithRetry';
import { buildAppUrlPath, parseAppLocation } from '../utils/seoUtils';

export interface PublicTravelerInfo {
  name: string;
  userId?: string;
  avatarUrl?: string;
  bio?: string;
  isVerified?: boolean;
  contacts?: any;
  memberSince?: string;
  createdAt?: string;
  tripsCompleted?: number;
  languages?: string[];
}

export type AppTab = 'browse' | 'cargo' | 'how_it_works' | 'safety' | 'my_trips' | 'settings' | 'admin';

export interface ConfirmDialogConfig {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => void | Promise<void>;
}

interface TripContextType {
  trips: TripPost[];
  cargoPartners: CargoPartner[];
  isLoadingTrips: boolean;
  isLoadingPartners: boolean;
  isSearching: boolean;
  setIsSearching: React.Dispatch<React.SetStateAction<boolean>>;
  selectedTripId: string | null;
  selectedTrip: TripPost | null;
  selectedPartnerId: string | null;
  selectedPartner: CargoPartner | null;
  editingTrip: TripPost | null;
  editingOwnerPartner: CargoPartner | null;
  filters: TripFilters;
  isPostModalOpen: boolean;
  isAuthModalOpen: boolean;
  isSafetyModalOpen: boolean;
  isMyTripsModalOpen: boolean;
  isCalculatorModalOpen: boolean;
  activeTab: AppTab;
  publicProfileTraveler: PublicTravelerInfo | null;
  weightUnit: 'kg' | 'lb';
  currency: 'USD' | 'MMK' | 'THB';
  setFilters: React.Dispatch<React.SetStateAction<TripFilters>>;
  updateFilterField: <K extends keyof TripFilters>(field: K, value: TripFilters[K]) => void;
  resetFilters: () => void;
  openTripDetail: (id: string) => void;
  closeTripDetail: () => void;
  openPartnerDetail: (id: string) => void;
  closePartnerDetail: () => void;
  openPostModal: () => void;
  closePostModal: () => void;
  openEditTripModal: (trip: TripPost) => void;
  closeEditTripModal: () => void;
  openCargoOwnerEditor: (partner?: CargoPartner | null) => Promise<void>;
  closeCargoOwnerEditor: () => void;
  upsertPartnerLocally: (partner: CargoPartner, options?: { syncFirestore?: boolean }) => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  openSafetyModal: () => void;
  closeSafetyModal: () => void;
  openMyTripsModal: () => void;
  closeMyTripsModal: () => void;
  openCalculatorModal: () => void;
  closeCalculatorModal: () => void;
  openPublicProfile: (traveler: any, userId?: string, contacts?: any, createdAt?: string) => void;
  closePublicProfile: () => void;
  setActiveTab: (tab: AppTab) => void;
  setWeightUnit: (unit: 'kg' | 'lb') => void;
  setCurrency: (currency: 'USD' | 'MMK' | 'THB') => void;
  addNewTrip: (tripData: Omit<TripPost, 'id' | 'createdAt' | 'status'>) => TripPost;
  registerTripLocallyAndSync: (newTrip: TripPost) => void;
  updateTrip: (id: string, updates: Partial<TripPost>) => Promise<TripPost | null>;
  syncUserFieldsToTrips: (targetUser: User) => Promise<void>;
  deleteTrip: (id: string) => void;
  removeUserTripsLocally: (userId: string) => void;
  toggleTripStatus: (id: string) => void;
  saveCargoPartner: (
    partnerData: Partial<CargoPartner> & {
      accountPassword?: string;
      accountUsername?: string;
      accountIdentifier?: string;
    },
    isNew?: boolean
  ) => Promise<CargoPartner>;
  deleteCargoPartner: (id: string) => Promise<boolean>;
  getTravelerCompletedCount: (traveler: { name?: string; userId?: string }) => number;
  confirmDialog: ConfirmDialogConfig | null;
  openConfirmDialog: (config: ConfirmDialogConfig) => void;
  closeConfirmDialog: () => void;
  resetAllDataToDemoBeginning: () => void;
}

const STORAGE_KEY = 'luukyone_trips_v2';
const PARTNERS_STORAGE_KEY = 'luukyone_partners_v1';
const DELETED_PARTNERS_STORAGE_KEY = 'luukyone_deleted_partners_v1';
const FALLBACK_POLL_INTERVAL_MS = 60_000;

function loadDeletedPartnerIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_PARTNERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((id) => String(id).trim().toLowerCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function saveDeletedPartnerIds(ids: readonly string[]) {
  try {
    localStorage.setItem(
      DELETED_PARTNERS_STORAGE_KEY,
      JSON.stringify(Array.from(new Set(ids.map((id) => id.trim().toLowerCase()).filter(Boolean))))
    );
  } catch {}
}

const defaultFilters: TripFilters = {
  query: '',
  departureCity: '',
  arrivalCity: '',
  sortBy: 'date_asc',
};

const TripContext = createContext<TripContextType | undefined>(undefined);

export const TripProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, firebaseUser, isAdmin, isCargo, cargoPartnerId, getAuthHeaders, updateLocalUserIfMatching } = useAuth();
  const firebaseAuthUid = firebaseUser?.uid || null;
  const initialHydrationRef = useRef(true);
  const lastPersistedRef = useRef<TripPost[] | null>(null);

  const [trips, setTrips] = useState<TripPost[]>(() => {
    try {
      localStorage.removeItem('luukyone_trips_v1');
      localStorage.removeItem('luggage_share_trips_v1');
      localStorage.removeItem('luggage_share_trips');
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          lastPersistedRef.current = parsed;
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load trips from storage', e);
    }
    return INITIAL_TRIPS;
  });
  const tripsRef = useRef<TripPost[]>(trips);
  tripsRef.current = trips;
  const serverTripsRef = useRef<TripPost[]>([]);

  const serverPartnersRef = useRef<CargoPartner[]>([]);
  const firestorePartnersRef = useRef<CargoPartner[]>([]);
  const deletedPartnerIdsRef = useRef<string[]>(loadDeletedPartnerIds());
  const sessionServerOnlyPartnerIdsRef = useRef<Set<string>>(new Set());
  const hasFirestorePartnerSnapshotRef = useRef<boolean>(false);
  const backfilledFirestoreIdsRef = useRef<Set<string>>(new Set());

  const [cargoPartners, setCargoPartners] = useState<CargoPartner[]>(() => {
    let localParsed: CargoPartner[] = [];
    try {
      const saved = localStorage.getItem(PARTNERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          localParsed = parsed;
        }
      }
    } catch {}
    return mergeCargoPartnerLists({
      defaults: CARGO_PARTNERS,
      localPartners: localParsed,
      deletedIds: loadDeletedPartnerIds(),
    });
  });

  const cargoPartnersRef = useRef<CargoPartner[]>(cargoPartners);
  cargoPartnersRef.current = cargoPartners;

  const initialLocation = useMemo(() => {
    try {
      if (typeof window === 'undefined') {
        return { tripId: null, partnerId: null, tab: null };
      }
      return parseAppLocation(window.location.pathname, window.location.search);
    } catch {
      return { tripId: null, partnerId: null, tab: null };
    }
  }, []);

  const [selectedTripId, setSelectedTripId] = useState<string | null>(() => initialLocation.tripId);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(() => initialLocation.partnerId);
  const selectedTripIdRef = useRef<string | null>(selectedTripId);
  selectedTripIdRef.current = selectedTripId;
  const selectedPartnerIdRef = useRef<string | null>(selectedPartnerId);
  selectedPartnerIdRef.current = selectedPartnerId;

  const [isLoadingTrips, setIsLoadingTrips] = useState<boolean>(true);
  const [isLoadingPartners, setIsLoadingPartners] = useState<boolean>(true);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [editingTrip, setEditingTrip] = useState<TripPost | null>(null);
  const [editingOwnerPartner, setEditingOwnerPartner] = useState<CargoPartner | null>(null);

  const [filters, setFilters] = useState<TripFilters>(defaultFilters);
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSafetyModalOpen, setIsSafetyModalOpen] = useState(false);
  const [isMyTripsModalOpen, setIsMyTripsModalOpen] = useState(false);
  const [isCalculatorModalOpen, setIsCalculatorModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogConfig | null>(null);

  const openConfirmDialog = useCallback((config: ConfirmDialogConfig) => {
    setConfirmDialog(config);
  }, []);

  const closeConfirmDialog = useCallback(() => setConfirmDialog(null), []);

  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    const recovered = consumeRecoveryTab();
    const allowed: readonly AppTab[] = [
      'browse',
      'cargo',
      'how_it_works',
      'safety',
      'my_trips',
      'settings',
      'admin',
    ];
    if (recovered && (allowed as readonly string[]).includes(recovered)) {
      return recovered as AppTab;
    }
    if (initialLocation.tab && (allowed as readonly string[]).includes(initialLocation.tab)) {
      return initialLocation.tab as AppTab;
    }
    return 'browse';
  });
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;

  const pushBrowserUrl = useCallback((nextPath: string) => {
    try {
      if (typeof window === 'undefined') return;
      const currentPath = `${window.location.pathname}${window.location.search}`;
      if (currentPath !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
    } catch {}
  }, []);

  const setActiveTab = useCallback(
    (tab: AppTab) => {
      selectedTripIdRef.current = null;
      selectedPartnerIdRef.current = null;
      setSelectedTripId(null);
      setSelectedPartnerId(null);
      activeTabRef.current = tab;
      setActiveTabState(tab);
      pushBrowserUrl(buildAppUrlPath({ tab }));
      trackPageView(`LuuKyone - ${tab.replace(/_/g, ' ')}`, `/${tab}`);
    },
    [pushBrowserUrl]
  );

  useEffect(() => {
    trackPageView('LuuKyone - Peer Baggage Sharing', '/browse');
  }, []);

  const [publicProfileTraveler, setPublicProfileTraveler] = useState<PublicTravelerInfo | null>(null);

  const [weightUnit, setWeightUnitState] = useState<'kg' | 'lb'>(() => {
    try {
      return (localStorage.getItem('luukyone_weight_unit') as 'kg' | 'lb') || 'kg';
    } catch {
      return 'kg';
    }
  });

  const [currency, setCurrencyState] = useState<'USD' | 'MMK' | 'THB'>(() => {
    try {
      return (localStorage.getItem('luukyone_currency') as 'USD' | 'MMK' | 'THB') || 'USD';
    } catch {
      return 'USD';
    }
  });

  const setWeightUnit = useCallback((unit: 'kg' | 'lb') => {
    setWeightUnitState(unit);
    try {
      localStorage.setItem('luukyone_weight_unit', unit);
    } catch {}
  }, []);

  const setCurrency = useCallback((curr: 'USD' | 'MMK' | 'THB') => {
    setCurrencyState(curr);
    try {
      localStorage.setItem('luukyone_currency', curr);
    } catch {}
  }, []);

  const openPublicProfile = useCallback((traveler: any, userId?: string, contacts?: any, createdAt?: string) => {
    const targetUserId = userId || traveler?.userId || '';
    const resolvedAccountDate = getCachedAccountDate(targetUserId, traveler?.name) || createdAt || traveler?.createdAt;
    setPublicProfileTraveler({
      ...traveler,
      name: traveler?.name || 'Traveler',
      userId: targetUserId,
      avatarUrl: normalizeAvatarUrl(traveler?.avatarUrl, targetUserId || traveler?.name, traveler),
      bio: traveler?.bio || 'Community traveler on LuuKyone',
      isVerified: Boolean(traveler?.isVerified),
      contacts: contacts || traveler?.contacts || {},
      memberSince: formatMemberSince(resolvedAccountDate || traveler?.memberSince),
      createdAt: resolvedAccountDate,
      tripsCompleted: traveler?.tripsCompleted || 0,
      languages: traveler?.languages || ['English', 'Myanmar'],
    });
  }, []);

  const closePublicProfile = useCallback(() => {
    setPublicProfileTraveler(null);
  }, []);

  useEffect(() => {
    if (initialHydrationRef.current) {
      initialHydrationRef.current = false;
      if (lastPersistedRef.current && areTripListsEquivalent(lastPersistedRef.current, trips)) {
        return;
      }
    }
    if (lastPersistedRef.current && areTripListsEquivalent(lastPersistedRef.current, trips)) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
      lastPersistedRef.current = trips;
    } catch (e) {
      console.error('Failed to persist trips', e);
    }
  }, [trips]);

  useEffect(() => {
    try {
      localStorage.setItem(PARTNERS_STORAGE_KEY, JSON.stringify(cargoPartners));
    } catch {
      try {
        const compactPartners = cargoPartners.map((p) => {
          const compactDefault =
            p.id === KHINT_POWER_PARTNER_ID ? KHINT_POWER_LOGO_URL : DEFAULT_LUUKYONE_LOGO_URL;
          return {
            ...p,
            ...(p.logoUrl?.startsWith('data:') && p.logoUrl.length > 65_000
              ? { logoUrl: compactDefault }
              : {}),
            ...(p.fallbackLogoUrl?.startsWith('data:')
              ? { fallbackLogoUrl: compactDefault }
              : {}),
          };
        });
        localStorage.setItem(PARTNERS_STORAGE_KEY, JSON.stringify(compactPartners));
      } catch {}
    }
  }, [cargoPartners]);

  const recomputeCargoPartners = useCallback((localOverride?: CargoPartner[]) => {
    const protectedIds = new Set<string>(sessionServerOnlyPartnerIdsRef.current);
    for (const srvPartner of serverPartnersRef.current) {
      if (srvPartner?.id && srvPartner.hasAccount && !srvPartner.isDeleted) {
        protectedIds.add(srvPartner.id.trim().toLowerCase());
      }
    }
    if (isCargo && cargoPartnerId) {
      protectedIds.add(cargoPartnerId.trim().toLowerCase());
    }
    setCargoPartners((prev) => {
      const next = mergeCargoPartnerLists({
        defaults: CARGO_PARTNERS,
        localPartners: localOverride ?? prev,
        serverPartners: serverPartnersRef.current,
        firestorePartners: firestorePartnersRef.current,
        deletedIds: deletedPartnerIdsRef.current,
        hasAuthoritativeFirestore:
          hasFirestorePartnerSnapshotRef.current && firestorePartnersRef.current.length > 0,
        protectedServerIds: Array.from(protectedIds),
      });
      return arePartnerListsEquivalent(prev, next) ? prev : next;
    });
  }, [isCargo, cargoPartnerId]);

  // Real-time Firestore + Server sync for Cargo Partners (always merged, never overwriting defaults)
  useEffect(() => {
    let isMounted = true;
    let unsubscribePartners: (() => void) | null = null;

    const fetchServerPartners = async () => {
      try {
        const res = await fetch('/api/partners');
        if (!res.ok) return;
        const data = (await res.json()) as CargoPartner[];
        if (Array.isArray(data) && isMounted) {
          serverPartnersRef.current = data;
          recomputeCargoPartners();
        }
      } catch {
      } finally {
        if (isMounted) setIsLoadingPartners(false);
      }
    };

    const startPartnersListener = async () => {
      try {
        if (typeof (auth as any).authStateReady === 'function') {
          await Promise.race([
            (auth as any).authStateReady(),
            new Promise((resolve) => setTimeout(resolve, 1200)),
          ]);
        }
      } catch {}
      if (!isMounted) return;

      try {
        unsubscribePartners = onSnapshot(
          collection(db, 'partners'),
          (snapshot) => {
            if (!isMounted) return;
            hasFirestorePartnerSnapshotRef.current = true;
            const list: CargoPartner[] = [];
            snapshot.forEach((docSnap) => {
              list.push({ ...(docSnap.data() as CargoPartner), id: docSnap.id });
            });
            firestorePartnersRef.current = list;
            recomputeCargoPartners();
            setIsLoadingPartners(false);
          },
          () => {
            fetchServerPartners();
          }
        );
      } catch {
        fetchServerPartners();
      }
    };

    startPartnersListener();
    fetchServerPartners();

    return () => {
      isMounted = false;
      if (unsubscribePartners) unsubscribePartners();
    };
  }, [recomputeCargoPartners, firebaseAuthUid]);

  // Ensure built-in default partners (like Khint Power) are present in Firestore when admin is connected,
  // without ever auto-uploading stale server/local partners back into Firestore.
  useEffect(() => {
    if (!isAdmin || !auth.currentUser || !hasFirestorePartnerSnapshotRef.current) {
      return;
    }

    const firestoreIds = new Set(
      firestorePartnersRef.current.map((p) => p.id.trim().toLowerCase())
    );
    const deletedSet = new Set(deletedPartnerIdsRef.current);

    for (const partner of CARGO_PARTNERS) {
      const cleanId = partner.id.trim().toLowerCase();
      if (
        !cleanId ||
        partner.isDeleted ||
        deletedSet.has(cleanId) ||
        firestoreIds.has(cleanId) ||
        backfilledFirestoreIdsRef.current.has(cleanId)
      ) {
        continue;
      }
      backfilledFirestoreIdsRef.current.add(cleanId);
      setDoc(doc(db, 'partners', partner.id), partner, { merge: true }).catch(() => {
        backfilledFirestoreIdsRef.current.delete(cleanId);
      });
    }
  }, [isAdmin, cargoPartners]);

  // Real-time Firestore listener (auth-aware + owner-scoped fallback) with server API sync/fallback
  useEffect(() => {
    let isMounted = true;
    let hasFirestoreSnapshot = false;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;
    let unsubscribeFirestore: (() => void) | null = null;
    let unsubscribeOwnerTrips: (() => void) | null = null;
    const abortController = new AbortController();

    const fetchServerTrips = async () => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      try {
        const res = await fetch('/api/trips', { signal: abortController.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data) && isMounted) {
          serverTripsRef.current = data as TripPost[];
          if (data.length > 0) {
            setTrips((prev) => {
              if (!hasFirestoreSnapshot) {
                const existingIds = new Set(data.map((d: TripPost) => d.id));
                const localUnsynced = prev.filter((p) => !existingIds.has(p.id));
                const merged = [...localUnsynced, ...data];
                return areTripListsEquivalent(prev, merged) ? prev : merged;
              }
              const merged = mergeTripLists({
                existingTrips: prev,
                serverTrips: data as TripPost[],
                firestoreTrips: prev,
                ownerOnlyFirestore: false,
              });
              return areTripListsEquivalent(prev, merged) ? prev : merged;
            });
          }
        }
      } catch {
        // Ignore abort / offline
      } finally {
        if (isMounted) setIsLoadingTrips(false);
      }
    };

    const startTripsListeners = async () => {
      try {
        if (typeof (auth as any).authStateReady === 'function') {
          await Promise.race([
            (auth as any).authStateReady(),
            new Promise((resolve) => setTimeout(resolve, 1200)),
          ]);
        }
      } catch {}
      if (!isMounted) return;

      const subscribeOwnerTripsFallback = () => {
        const activeUid = auth.currentUser?.uid || firebaseAuthUid;
        if (!activeUid || unsubscribeOwnerTrips || !isMounted) return;
        try {
          unsubscribeOwnerTrips = onSnapshot(
            query(collection(db, 'trips'), where('userId', '==', activeUid)),
            (ownerSnapshot) => {
              if (!isMounted || ownerSnapshot.empty) return;
              const ownerTrips: TripPost[] = [];
              ownerSnapshot.forEach((docSnap) => {
                ownerTrips.push({ ...(docSnap.data() as TripPost), id: docSnap.id });
              });
              setTrips((prev) => {
                const merged = mergeTripLists({
                  existingTrips: prev,
                  serverTrips: serverTripsRef.current,
                  firestoreTrips: ownerTrips,
                  ownerOnlyFirestore: true,
                });
                return areTripListsEquivalent(prev, merged) ? prev : merged;
              });
              setIsLoadingTrips(false);
            },
            () => {}
          );
        } catch {}
      };

      try {
        unsubscribeFirestore = onSnapshot(
          collection(db, 'trips'),
          (snapshot) => {
            if (!isMounted) return;
            hasFirestoreSnapshot = true;
            if (fallbackInterval) {
              clearInterval(fallbackInterval);
              fallbackInterval = null;
            }
            if (!snapshot.empty) {
              const firestoreTrips: TripPost[] = [];
              snapshot.forEach((docSnap) => {
                const data = docSnap.data() as TripPost;
                firestoreTrips.push({ ...data, id: docSnap.id });
              });
              setTrips((prev) => {
                const merged = mergeTripLists({
                  existingTrips: prev,
                  serverTrips: serverTripsRef.current,
                  firestoreTrips,
                  ownerOnlyFirestore: false,
                });
                return areTripListsEquivalent(prev, merged) ? prev : merged;
              });
            }
            setIsLoadingTrips(false);
          },
          (error) => {
            if (!isTransientFirestoreError(error)) {
              console.warn('[Firestore] Sync warning (using server API fallback):', error.message);
            }
            if (isMounted) {
              setIsLoadingTrips(false);
              fetchServerTrips();
              subscribeOwnerTripsFallback();
            }
          }
        );
      } catch (e) {
        if (!isTransientFirestoreError(e)) {
          console.warn('[Firestore] Initialization error:', e);
        }
        setIsLoadingTrips(false);
        subscribeOwnerTripsFallback();
      }
    };

    startTripsListeners();

    const initialFallbackTimer = setTimeout(() => {
      fetchServerTrips();
      if (!hasFirestoreSnapshot) {
        fallbackInterval = setInterval(fetchServerTrips, FALLBACK_POLL_INTERVAL_MS);
      }
    }, 1500);

    return () => {
      isMounted = false;
      abortController.abort();
      clearTimeout(initialFallbackTimer);
      if (fallbackInterval) clearInterval(fallbackInterval);
      if (unsubscribeFirestore) unsubscribeFirestore();
      if (unsubscribeOwnerTrips) unsubscribeOwnerTrips();
    };
  }, [firebaseAuthUid]);

  useEffect(() => {
    if (!selectedTripId) return;
    if (trips.some((t) => t.id === selectedTripId)) return;

    let isMounted = true;
    getDoc(doc(db, 'trips', selectedTripId))
      .then((snap) => {
        if (!isMounted || !snap.exists()) return;
        const fetched = { ...(snap.data() as TripPost), id: snap.id };
        setTrips((prev) => (prev.some((t) => t.id === fetched.id) ? prev : [fetched, ...prev]));
      })
      .catch(() => {});

    fetch('/api/trips')
      .then((res) => (res.ok ? res.json() : null))
      .then((list) => {
        if (!isMounted || !Array.isArray(list)) return;
        const matched = (list as TripPost[]).find((t) => t.id === selectedTripId);
        if (matched) {
          setTrips((prev) => (prev.some((t) => t.id === matched.id) ? prev : [matched, ...prev]));
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [selectedTripId, trips]);

  useEffect(() => {
    const handlePopState = () => {
      try {
        const parsed = parseAppLocation(window.location.pathname, window.location.search);
        selectedTripIdRef.current = parsed.tripId;
        selectedPartnerIdRef.current = parsed.partnerId;
        setSelectedTripId(parsed.tripId);
        setSelectedPartnerId(parsed.partnerId);
        if (parsed.tab) {
          activeTabRef.current = parsed.tab as AppTab;
          setActiveTabState(parsed.tab as AppTab);
        } else if (!parsed.tripId && !parsed.partnerId) {
          activeTabRef.current = 'browse';
          setActiveTabState('browse');
        }
      } catch {
        selectedTripIdRef.current = null;
        selectedPartnerIdRef.current = null;
        setSelectedTripId(null);
        setSelectedPartnerId(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openTripDetail = useCallback(
    (id: string) => {
      selectedPartnerIdRef.current = null;
      selectedTripIdRef.current = id;
      setSelectedPartnerId(null);
      setSelectedTripId(id);
      trackEvent('view_trip', { tripId: id });
      pushBrowserUrl(buildAppUrlPath({ tripId: id }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushBrowserUrl]
  );

  const closeTripDetail = useCallback(() => {
    if (!selectedTripIdRef.current) return;
    selectedTripIdRef.current = null;
    setSelectedTripId(null);
    pushBrowserUrl(buildAppUrlPath({ tab: activeTabRef.current }));
  }, [pushBrowserUrl]);

  const openPartnerDetail = useCallback(
    (id: string) => {
      selectedTripIdRef.current = null;
      selectedPartnerIdRef.current = id;
      setSelectedTripId(null);
      setSelectedPartnerId(id);
      trackEvent('view_cargo_partner', { partnerId: id });
      pushBrowserUrl(buildAppUrlPath({ partnerId: id }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushBrowserUrl]
  );

  const closePartnerDetail = useCallback(() => {
    if (!selectedPartnerIdRef.current) return;
    selectedPartnerIdRef.current = null;
    setSelectedPartnerId(null);
    pushBrowserUrl(buildAppUrlPath({ tab: activeTabRef.current }));
  }, [pushBrowserUrl]);

  const updateFilterField = useCallback(<K extends keyof TripFilters>(field: K, value: TripFilters[K]) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }, []);

  const resetFilters = useCallback(() => {
    setIsSearching(false);
    setFilters(defaultFilters);
  }, []);

  const openPostModal = useCallback(() => setIsPostModalOpen(true), []);
  const closePostModal = useCallback(() => setIsPostModalOpen(false), []);

  const openEditTripModal = useCallback((trip: TripPost) => setEditingTrip(trip), []);
  const closeEditTripModal = useCallback(() => setEditingTrip(null), []);

  const upsertPartnerLocally = useCallback(
    (partner: CargoPartner, options?: { syncFirestore?: boolean }) => {
      if (!partner?.id) return;
      const cleanId = partner.id.trim().toLowerCase();
      deletedPartnerIdsRef.current = deletedPartnerIdsRef.current.filter((d) => d !== cleanId);
      saveDeletedPartnerIds(deletedPartnerIdsRef.current);
      serverPartnersRef.current = [
        ...serverPartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
        partner,
      ];
      sessionServerOnlyPartnerIdsRef.current.add(cleanId);

      if (options?.syncFirestore && isAdmin && auth.currentUser) {
        const {
          accountEmail: _omittedEmail,
          accountUsername: _omittedUsername,
          accountIdentifier: _omittedIdentifier,
          hasAccount: _omittedHasAccount,
          accountPassword: _omittedPassword,
          ...publicSafe
        } = JSON.parse(JSON.stringify(partner));
        sessionServerOnlyPartnerIdsRef.current.delete(cleanId);
        firestorePartnersRef.current = [
          ...firestorePartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
          publicSafe as CargoPartner,
        ];
        setDoc(doc(db, 'partners', cleanId), publicSafe, { merge: true }).catch(() => {});
      }

      recomputeCargoPartners([
        ...cargoPartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
        partner,
      ]);
    },
    [isAdmin, recomputeCargoPartners]
  );

  // Refresh the signed-in Cargo Service profile (including any Admin-granted Cargo Partner upgrade)
  useEffect(() => {
    if (!isCargo || !cargoPartnerId) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization || cancelled) return;
        const res = await fetch('/api/cargo/me', { headers });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data?.partner && !cancelled) {
          upsertPartnerLocally(data.partner as CargoPartner);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [isCargo, cargoPartnerId, selectedPartnerId, getAuthHeaders, upsertPartnerLocally]);

  const openCargoOwnerEditor = useCallback(
    async (explicitPartner?: CargoPartner | null) => {
      const targetId = (cargoPartnerId || explicitPartner?.id || '').trim().toLowerCase();
      if (targetId && isCargo) {
        try {
          const headers = await getAuthHeaders();
          if (headers.Authorization) {
            const res = await fetch('/api/cargo/me', { headers });
            if (res.ok) {
              const data = await res.json();
              if (data?.partner) {
                upsertPartnerLocally(data.partner as CargoPartner);
                setEditingOwnerPartner(data.partner as CargoPartner);
                return;
              }
            }
          }
        } catch {}
      }
      if (explicitPartner) {
        setEditingOwnerPartner(explicitPartner);
        return;
      }
      if (targetId) {
        const localMatch = cargoPartners.find((p) => p.id.toLowerCase() === targetId);
        if (localMatch) {
          setEditingOwnerPartner(localMatch);
        }
      }
    },
    [cargoPartnerId, isCargo, cargoPartners, getAuthHeaders, upsertPartnerLocally]
  );

  const closeCargoOwnerEditor = useCallback(() => setEditingOwnerPartner(null), []);

  const openAuthModal = useCallback(() => setIsAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setIsAuthModalOpen(false), []);

  const openSafetyModal = useCallback(() => setIsSafetyModalOpen(true), []);
  const closeSafetyModal = useCallback(() => setIsSafetyModalOpen(false), []);

  const openMyTripsModal = useCallback(() => setIsMyTripsModalOpen(true), []);
  const closeMyTripsModal = useCallback(() => setIsMyTripsModalOpen(false), []);

  const openCalculatorModal = useCallback(() => setIsCalculatorModalOpen(true), []);
  const closeCalculatorModal = useCallback(() => setIsCalculatorModalOpen(false), []);

  const addNewTrip = useCallback((tripData: Omit<TripPost, 'id' | 'createdAt' | 'status'>): TripPost => {
    const existingDuplicate = findDuplicateActiveTrip(tripsRef.current, tripData);
    if (existingDuplicate) {
      return existingDuplicate;
    }

    const newTrip: TripPost = {
      ...tripData,
      id: `trip-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      status: 'active',
    };

    tripsRef.current = [newTrip, ...tripsRef.current.filter((t) => t.id !== newTrip.id)];
    serverTripsRef.current = [newTrip, ...serverTripsRef.current.filter((t) => t.id !== newTrip.id)];
    setTrips((prev) => {
      const prevDup = findDuplicateActiveTrip(prev, newTrip);
      if (prevDup) return prev;
      return [newTrip, ...prev.filter((t) => t.id !== newTrip.id)];
    });

    trackConversion('create_trip', {
      from: newTrip.departureCity,
      to: newTrip.arrivalCity,
      weightKg: newTrip.weightAvailableKg,
      serviceFeeType: newTrip.serviceFeeType,
    });

    if (auth.currentUser) {
      try {
        setDoc(doc(db, 'trips', newTrip.id), newTrip).catch((err) => {
          console.warn('[Firestore] Failed to store trip in db:', err);
        });
      } catch (err) {
        console.warn('[Firestore] setDoc error:', err);
      }
    }

    getAuthHeaders()
      .then(async (headers) => {
        if (!headers.Authorization) return;
        const res = await fetch('/api/trips', {
          method: 'POST',
          headers,
          body: JSON.stringify(newTrip),
        });
        if (!res.ok) return;
        const saved: TripPost = await res.json();
        if (saved?.id && saved.id !== newTrip.id) {
          // Server found an existing duplicate trip and kept only one; remove our optimistic duplicate
          tripsRef.current = tripsRef.current.filter((t) => t.id !== newTrip.id);
          const serverWithoutOpt = serverTripsRef.current.filter((t) => t.id !== newTrip.id);
          serverTripsRef.current = serverWithoutOpt.some((t) => t.id === saved.id)
            ? serverWithoutOpt
            : [saved, ...serverWithoutOpt];
          setTrips((prev) => {
            const withoutOptimistic = prev.filter((t) => t.id !== newTrip.id);
            const hasSaved = withoutOptimistic.some((t) => t.id === saved.id);
            return hasSaved ? withoutOptimistic : [saved, ...withoutOptimistic];
          });
          if (auth.currentUser) {
            deleteDoc(doc(db, 'trips', newTrip.id)).catch(() => {});
          }
        }
      })
      .catch((err) => console.error('Failed to persist trip to server:', err));

    return newTrip;
  }, [getAuthHeaders]);

  const registerTripLocallyAndSync = useCallback(
    (newTrip: TripPost) => {
      tripsRef.current = [newTrip, ...tripsRef.current.filter((t) => t.id !== newTrip.id)];
      serverTripsRef.current = [newTrip, ...serverTripsRef.current.filter((t) => t.id !== newTrip.id)];
      setTrips((prev) => [newTrip, ...prev.filter((t) => t.id !== newTrip.id)]);

      trackConversion('create_trip', {
        from: newTrip.departureCity,
        to: newTrip.arrivalCity,
        weightKg: newTrip.weightAvailableKg,
        serviceFeeType: newTrip.serviceFeeType,
      });

      getAuthHeaders()
        .then(async (headers) => {
          if (!headers.Authorization) return;
          await fetch('/api/trips', {
            method: 'POST',
            headers,
            body: JSON.stringify(newTrip),
          });
        })
        .catch((err) => console.warn('Failed to sync assistant trip to server API:', err));
    },
    [getAuthHeaders]
  );

  const updateTrip = useCallback(async (id: string, updates: Partial<TripPost>): Promise<TripPost | null> => {
    const existing = trips.find((t) => t.id === id);
    if (!existing) return null;

    if (!user || (existing.userId !== user.id && !isAdmin)) {
      return null;
    }

    const updatedTrip: TripPost = {
      ...existing,
      ...updates,
      id: existing.id,
      userId: existing.userId, // Always preserve original listing owner
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
      contacts: {
        ...existing.contacts,
        ...(updates.contacts || {}),
      },
      traveler: {
        ...existing.traveler,
        ...(updates.traveler || {}),
      },
    };

    serverTripsRef.current = serverTripsRef.current.map((t) => (t.id === id ? updatedTrip : t));
    setTrips((prev) => prev.map((t) => (t.id === id ? updatedTrip : t)));

    if (auth.currentUser) {
      try {
        const firestoreSafeTrip = JSON.parse(JSON.stringify(updatedTrip));
        await setDoc(doc(db, 'trips', id), firestoreSafeTrip, { merge: true });
      } catch (err) {
        console.warn('[Firestore] Failed to update trip in db:', err);
      }
    }

    try {
      const headers = await getAuthHeaders();
      if (headers.Authorization) {
        await fetch(`/api/trips/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(updatedTrip),
        });
      }
    } catch (err) {
      console.error('Failed to persist trip update to server:', err);
    }

    return updatedTrip;
  }, [trips, user, isAdmin, getAuthHeaders]);

  const syncUserFieldsToTrips = useCallback(async (targetUser: User) => {
    if (!isAdmin) return;
    const matching = trips.filter((t) => t.userId === targetUser.id);
    if (matching.length === 0) return;

    const nowIso = new Date().toISOString();
    const updatedById = new Map<string, TripPost>();
    for (const t of matching) {
      updatedById.set(t.id, {
        ...t,
        updatedAt: nowIso,
        contacts: {
          ...t.contacts,
          whatsapp: targetUser.contacts?.whatsapp ?? t.contacts.whatsapp,
          viber: targetUser.contacts?.viber ?? t.contacts.viber,
          telegram: targetUser.contacts?.telegram ?? t.contacts.telegram,
          facebook: targetUser.contacts?.facebook ?? t.contacts.facebook,
          phone: targetUser.contacts?.phone ?? t.contacts.phone,
        },
        traveler: {
          ...t.traveler,
          name: targetUser.name || t.traveler.name,
          bio: targetUser.bio ?? t.traveler.bio,
          languages: Array.isArray(targetUser.languages) ? targetUser.languages : t.traveler.languages,
        },
      });
    }

    serverTripsRef.current = serverTripsRef.current.map((t) => updatedById.get(t.id) || t);
    setTrips((prev) => prev.map((t) => updatedById.get(t.id) || t));

    if (auth.currentUser) {
      for (const updated of updatedById.values()) {
        setDoc(doc(db, 'trips', updated.id), updated, { merge: true }).catch(() => {});
      }
    }
  }, [isAdmin, trips]);

  const deleteTrip = useCallback((id: string) => {
    const tripToDelete = trips.find((t) => t.id === id);
    const label = tripToDelete ? `${tripToDelete.departureCity} to ${tripToDelete.arrivalCity}` : 'this trip';
    setConfirmDialog({
      title: 'Delete Listing',
      message: `Are you sure you want to delete the trip from ${label}? This action cannot be undone.`,
      onConfirm: () => {
        serverTripsRef.current = serverTripsRef.current.filter((t) => t.id !== id);
        tripsRef.current = tripsRef.current.filter((t) => t.id !== id);
        setTrips((prev) => prev.filter((t) => t.id !== id));
        if (selectedTripId === id) {
          closeTripDetail();
        }

        if (auth.currentUser) {
          try {
            deleteDoc(doc(db, 'trips', id)).catch((err) => {
              console.warn('[Firestore] Failed to delete trip from db:', err);
            });
          } catch (err) {
            console.warn('[Firestore] deleteDoc error:', err);
          }
        }

        getAuthHeaders()
          .then((headers) => {
            if (!headers.Authorization) return;
            return fetch(`/api/trips?id=${encodeURIComponent(id)}`, {
              method: 'DELETE',
              headers,
              body: JSON.stringify({ id }),
            });
          })
          .catch((err) => console.error('Failed to delete trip from server:', err));
      },
    });
  }, [trips, selectedTripId, closeTripDetail, getAuthHeaders]);

  const removeUserTripsLocally = useCallback(
    (userId: string) => {
      if (!userId) return;
      const next = tripsRef.current.filter((t) => t.userId !== userId);
      tripsRef.current = next;
      serverTripsRef.current = serverTripsRef.current.filter((t) => t.userId !== userId);
      setTrips(next);
      if (selectedTripId && !next.some((t) => t.id === selectedTripId)) {
        closeTripDetail();
      }
    },
    [selectedTripId, closeTripDetail]
  );

  const toggleTripStatus = useCallback((id: string) => {
    const tripToToggle = trips.find((t) => t.id === id);
    const currentStatus = tripToToggle ? tripToToggle.status : 'active';
    const actionLabel = currentStatus === 'active' ? 'mark this listing as Fully Booked' : 'reactivate this listing';
    setConfirmDialog({
      title: 'Update Listing Status',
      message: `Are you sure you want to ${actionLabel}?`,
      onConfirm: () => {
        let nextStatus: 'active' | 'fully_booked' = currentStatus === 'active' ? 'fully_booked' : 'active';
        const nowIso = new Date().toISOString();
        serverTripsRef.current = serverTripsRef.current.map((t) =>
          t.id === id ? { ...t, status: nextStatus, updatedAt: nowIso } : t
        );
        setTrips((prev) =>
          prev.map((t) => {
            if (t.id === id) {
              nextStatus = t.status === 'active' ? 'fully_booked' : 'active';
              return { ...t, status: nextStatus, updatedAt: nowIso };
            }
            return t;
          })
        );

        if (auth.currentUser) {
          try {
            updateDoc(doc(db, 'trips', id), { status: nextStatus }).catch((err) => {
              console.warn('[Firestore] Failed to update trip status in db:', err);
            });
          } catch (err) {
            console.warn('[Firestore] updateDoc error:', err);
          }
        }

        getAuthHeaders()
          .then((headers) => {
            if (!headers.Authorization) return;
            return fetch(`/api/trips?id=${encodeURIComponent(id)}`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ id, status: nextStatus }),
            });
          })
          .catch((err) => console.error('Failed to update trip status on server:', err));
      },
    });
  }, [trips, getAuthHeaders]);

  const resetAllDataToDemoBeginning = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('luggage_share_current_user');
      localStorage.removeItem('luggage_share_user');
      pushBrowserUrl('/');
    } catch (e) {
      console.error('Error clearing storage on reset', e);
    }
    setTrips(INITIAL_TRIPS);
    selectedTripIdRef.current = null;
    selectedPartnerIdRef.current = null;
    activeTabRef.current = 'browse';
    setSelectedTripId(null);
    setSelectedPartnerId(null);
    setEditingTrip(null);
    setFilters(defaultFilters);
    setActiveTabState('browse');
    setIsPostModalOpen(false);
    setIsAuthModalOpen(false);
    setIsSafetyModalOpen(false);
    setIsMyTripsModalOpen(false);
    setIsCalculatorModalOpen(false);
  }, [pushBrowserUrl]);

  const completedTripsIndex = useMemo(() => buildCompletedTripsCountMap(trips), [trips]);

  const getTravelerCompletedCount = useCallback(
    (traveler: { name?: string; userId?: string }) => getCompletedTripsCount(completedTripsIndex, traveler),
    [completedTripsIndex]
  );

  const saveCargoPartner = useCallback(
    async (
      partnerData: Partial<CargoPartner> & {
        accountPassword?: string;
        accountUsername?: string;
        accountIdentifier?: string;
      },
      isNew: boolean = false
    ): Promise<CargoPartner> => {
      const explicitTargetId = (partnerData.id || '').trim().toLowerCase();
      const isAuthorizedOwner =
        Boolean(isCargo && !isNew && cargoPartnerId) &&
        (!explicitTargetId || explicitTargetId === cargoPartnerId);

      if (!isAdmin && !isAuthorizedOwner) {
        throw new Error('Administrator or Cargo Service account permissions required.');
      }

      const headers = await getAuthHeaders();
      const targetId = isAuthorizedOwner && !isAdmin
        ? cargoPartnerId!
        : isNew
        ? explicitTargetId || ensureUniquePartnerId(partnerData.name || 'partner', cargoPartners)
        : explicitTargetId;

      const requestBody: Partial<CargoPartner> & {
        accountPassword?: string;
        accountUsername?: string;
        accountIdentifier?: string;
      } = {
        ...partnerData,
        ...(targetId ? { id: targetId } : {}),
        isDeleted: false,
      };

      let savedPartner: CargoPartner | null = null;
      if (headers.Authorization) {
        const endpoint =
          isAuthorizedOwner && !isAdmin
            ? '/api/cargo/me'
            : isNew
            ? '/api/partners'
            : `/api/partners/${encodeURIComponent(targetId)}`;
        const method = isNew && isAdmin ? 'POST' : 'PATCH';
        const res = await fetch(endpoint, {
          method,
          headers,
          body: JSON.stringify(requestBody),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to save cargo service');
        }
        savedPartner = (data?.partner ? data.partner : data) as CargoPartner;
        if (data?.user) {
          updateLocalUserIfMatching(data.user as User);
        }
      }

      if (!savedPartner) {
        if (!isAdmin) {
          throw new Error('Authentication session expired. Please sign in again.');
        }
        const nowIso = new Date().toISOString();
        const fallbackId =
          targetId || ensureUniquePartnerId(partnerData.name || 'partner', cargoPartners);
        const {
          accountPassword: _omittedPwd,
          accountEmail: _omittedEmail,
          accountUsername: _omittedUsername,
          accountIdentifier: _omittedIdentifier,
          hasAccount: _omittedHasAcc,
          ...cleanFallbackData
        } = partnerData;
        savedPartner = {
          ...(cleanFallbackData as CargoPartner),
          id: fallbackId,
          isDeleted: false,
          createdAt: partnerData.createdAt || nowIso,
          updatedAt: nowIso,
        };
      }

      const cleanId = savedPartner.id.trim().toLowerCase();
      deletedPartnerIdsRef.current = deletedPartnerIdsRef.current.filter((d) => d !== cleanId);
      saveDeletedPartnerIds(deletedPartnerIdsRef.current);

      serverPartnersRef.current = [
        ...serverPartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
        savedPartner,
      ];

      const canSyncFirestore =
        Boolean(auth.currentUser) &&
        (isAdmin ||
          (isAuthorizedOwner &&
            Boolean(savedPartner.ownerUid) &&
            savedPartner.ownerUid === auth.currentUser?.uid));

      if (canSyncFirestore) {
        const {
          accountEmail: _omittedEmail,
          accountUsername: _omittedUsername,
          accountIdentifier: _omittedIdentifier,
          hasAccount: _omittedHasAccount,
          accountPassword: _omittedPassword,
          ...firestoreSafePartner
        } = JSON.parse(JSON.stringify(savedPartner));
        sessionServerOnlyPartnerIdsRef.current.add(cleanId);
        try {
          await setDoc(doc(db, 'partners', cleanId), firestoreSafePartner, { merge: true });
          sessionServerOnlyPartnerIdsRef.current.delete(cleanId);
          firestorePartnersRef.current = [
            ...firestorePartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
            firestoreSafePartner as CargoPartner,
          ];
        } catch (fsErr: any) {
          console.warn('[Firestore] Failed to sync cargo service update:', fsErr);
          if (!headers.Authorization) {
            throw new Error(
              fsErr?.message || 'Failed to save Cargo Service profile to Firestore.'
            );
          }
        }
      } else {
        sessionServerOnlyPartnerIdsRef.current.add(cleanId);
      }

      recomputeCargoPartners([
        ...cargoPartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
        savedPartner,
      ]);

      setEditingOwnerPartner((prev) =>
        prev && prev.id.toLowerCase() === cleanId ? savedPartner : prev
      );

      return savedPartner;
    },
    [isAdmin, isCargo, cargoPartnerId, getAuthHeaders, recomputeCargoPartners, updateLocalUserIfMatching]
  );

  const deleteCargoPartner = useCallback(
    async (id: string): Promise<boolean> => {
      if (!isAdmin) return false;
      const cleanId = id.trim().toLowerCase();
      const existingPartner =
        cargoPartners.find((p) => p.id.toLowerCase() === cleanId) || getCargoPartnerById(cleanId);

      const headers = await getAuthHeaders();
      if (headers.Authorization) {
        const res = await fetch(`/api/partners/${encodeURIComponent(cleanId)}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok && res.status !== 404) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error || 'Failed to delete cargo partner');
        }
      }

      deletedPartnerIdsRef.current = Array.from(new Set([...deletedPartnerIdsRef.current, cleanId]));
      saveDeletedPartnerIds(deletedPartnerIdsRef.current);
      sessionServerOnlyPartnerIdsRef.current.delete(cleanId);
      serverPartnersRef.current = serverPartnersRef.current.filter(
        (p) => p.id.toLowerCase() !== cleanId
      );

      if (auth.currentUser && isAdmin) {
        const tombstone: CargoPartner = {
          ...(existingPartner || ({} as CargoPartner)),
          id: cleanId,
          name: (existingPartner?.name || cleanId).slice(0, 120),
          description: (existingPartner?.description || 'Deleted cargo partner').slice(0, 2000),
          isActive: false,
          isDeleted: true,
          updatedAt: new Date().toISOString(),
        };
        firestorePartnersRef.current = [
          ...firestorePartnersRef.current.filter((p) => p.id.toLowerCase() !== cleanId),
          tombstone,
        ];
        await setDoc(doc(db, 'partners', cleanId), tombstone, { merge: true }).catch(() =>
          deleteDoc(doc(db, 'partners', cleanId)).catch(() => {})
        );
      }

      recomputeCargoPartners(cargoPartners.filter((p) => p.id.toLowerCase() !== cleanId));
      if (selectedPartnerId?.toLowerCase() === cleanId) {
        setSelectedPartnerId(null);
      }
      return true;
    },
    [isAdmin, getAuthHeaders, selectedPartnerId, cargoPartners, recomputeCargoPartners]
  );

  const selectedTrip = useMemo(() => trips.find((t) => t.id === selectedTripId) || null, [trips, selectedTripId]);
  const selectedPartner = useMemo(() => {
    if (!selectedPartnerId) return null;
    const cleanId = selectedPartnerId.trim().toLowerCase();
    const slugify = (val: string) =>
      val
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    const normalizedSlug = slugify(selectedPartnerId);

    return (
      cargoPartners.find((p) => p.id.toLowerCase() === cleanId) ||
      getCargoPartnerById(selectedPartnerId) ||
      cargoPartners.find(
        (p) =>
          p.name.trim().toLowerCase() === cleanId ||
          (p.shortName && p.shortName.trim().toLowerCase() === cleanId) ||
          (normalizedSlug &&
            (slugify(p.name) === normalizedSlug ||
              (p.shortName && slugify(p.shortName) === normalizedSlug)))
      ) ||
      null
    );
  }, [cargoPartners, selectedPartnerId]);

  const contextValue = useMemo<TripContextType>(
    () => ({
      trips,
      cargoPartners,
      isLoadingTrips,
      isLoadingPartners,
      isSearching,
      setIsSearching,
      selectedTripId,
      selectedTrip,
      selectedPartnerId,
      selectedPartner,
      editingTrip,
      editingOwnerPartner,
      filters,
      isPostModalOpen,
      isAuthModalOpen,
      isSafetyModalOpen,
      isMyTripsModalOpen,
      isCalculatorModalOpen,
      activeTab,
      publicProfileTraveler,
      weightUnit,
      currency,
      setFilters,
      updateFilterField,
      resetFilters,
      openTripDetail,
      closeTripDetail,
      openPartnerDetail,
      closePartnerDetail,
      openPostModal,
      closePostModal,
      openEditTripModal,
      closeEditTripModal,
      openCargoOwnerEditor,
      closeCargoOwnerEditor,
      upsertPartnerLocally,
      openAuthModal,
      closeAuthModal,
      openSafetyModal,
      closeSafetyModal,
      openMyTripsModal,
      closeMyTripsModal,
      openCalculatorModal,
      closeCalculatorModal,
      openPublicProfile,
      closePublicProfile,
      setActiveTab,
      setWeightUnit,
      setCurrency,
      addNewTrip,
      registerTripLocallyAndSync,
      updateTrip,
      syncUserFieldsToTrips,
      deleteTrip,
      removeUserTripsLocally,
      toggleTripStatus,
      saveCargoPartner,
      deleteCargoPartner,
      getTravelerCompletedCount,
      confirmDialog,
      openConfirmDialog,
      closeConfirmDialog,
      resetAllDataToDemoBeginning,
    }),
    [
      trips,
      cargoPartners,
      isLoadingTrips,
      isLoadingPartners,
      isSearching,
      selectedTripId,
      selectedTrip,
      selectedPartnerId,
      selectedPartner,
      editingTrip,
      editingOwnerPartner,
      filters,
      isPostModalOpen,
      isAuthModalOpen,
      isSafetyModalOpen,
      isMyTripsModalOpen,
      isCalculatorModalOpen,
      activeTab,
      publicProfileTraveler,
      weightUnit,
      currency,
      updateFilterField,
      resetFilters,
      openTripDetail,
      closeTripDetail,
      openPartnerDetail,
      closePartnerDetail,
      openPostModal,
      closePostModal,
      openEditTripModal,
      closeEditTripModal,
      openCargoOwnerEditor,
      closeCargoOwnerEditor,
      upsertPartnerLocally,
      openAuthModal,
      closeAuthModal,
      openSafetyModal,
      closeSafetyModal,
      openMyTripsModal,
      closeMyTripsModal,
      openCalculatorModal,
      closeCalculatorModal,
      openPublicProfile,
      closePublicProfile,
      setActiveTab,
      setWeightUnit,
      setCurrency,
      addNewTrip,
      registerTripLocallyAndSync,
      updateTrip,
      syncUserFieldsToTrips,
      deleteTrip,
      removeUserTripsLocally,
      toggleTripStatus,
      saveCargoPartner,
      deleteCargoPartner,
      getTravelerCompletedCount,
      confirmDialog,
      openConfirmDialog,
      closeConfirmDialog,
      resetAllDataToDemoBeginning,
    ]
  );

  return (
    <TripContext.Provider value={contextValue}>
      {children}
    </TripContext.Provider>
  );
};

export const useTrips = () => {
  const context = useContext(TripContext);
  if (!context) {
    throw new Error('useTrips must be used within a TripProvider');
  }
  return context;
};
