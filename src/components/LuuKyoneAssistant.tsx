import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plane,
  RotateCcw,
  Scale,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useTrips } from '../context/TripContext';
import type { TripPost } from '../types/trip';
import { formatFacebookUrl, getFacebookDisplay } from '../utils/tripUtils';
import {
  addIsoDays,
  buildTripPostFromDraft,
  containsBurmese,
  findSimilarAndIdenticalTrips,
  parseLocationPair,
  type ChatApiResponse,
  type ChatMessage,
  type PendingTripDraft,
  type PendingTripUpdateDraft,
  type TripStatusUpdateDraft,
  type TripSearchQuery,
} from '../utils/chatAssistantUtils';

const MASCOT_IMAGE_URL = '/assets/aistudio/1798062783028_559660a5.png';

const STARTER_PROMPTS = [
  'Find trips from Bangkok to Yangon',
  'Calculate parcel 40x30x20 cm',
  'Are powerbanks allowed?',
  'Show my posted trips',
];

const INITIAL_GREETING: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Mingalabar! I am the LuuKyone Assistant. Ask me about sending parcels, cargo partners, or safety rules in English or Burmese — or tell me your route to post a trip.\n\nမင်္ဂလာပါ! ခရီးစဉ်တင်ခြင်း၊ ပစ္စည်းပို့ခြင်း၊ ကာဂိုဝန်ဆောင်မှုများအကြောင်း မြန်မာ/အင်္ဂလိပ် နှစ်ဘာသာဖြင့် မေးမြန်းနိုင်ပါတယ်။',
  createdAt: new Date().toISOString(),
};

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Safely renders **bold** segments as <strong> elements without raw HTML injection.
 */
function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Custom LuuKyone Assistant emblem combining a speech bubble contour
 * with a clean ascending paper-plane silhouette.
 */
const AssistantMark: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M5.5 7.75C5.5 5.95507 6.95507 4.5 8.75 4.5H19.25C21.0449 4.5 22.5 5.95507 22.5 7.75V16.25C22.5 18.0449 21.0449 19.5 19.25 19.5H12.2L8.05 22.95C7.48 23.42 6.6 23.02 6.6 22.28V19.44C5.93 18.88 5.5 17.64 5.5 16.25V7.75Z"
      fill="currentColor"
      fillOpacity="0.2"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M10.1 12.1L18.1 8.85L15.15 15.65L13.45 12.95L10.1 12.1Z"
      fill="currentColor"
    />
  </svg>
);

const LEFT_WING_CLIP = 'polygon(0% 24%, 38% 24%, 38% 56.2%, 0% 56.2%)';
const RIGHT_WING_CLIP = 'polygon(62% 24%, 100% 24%, 100% 56.2%, 62% 56.2%)';
const STATIONARY_BODY_CLIP =
  'polygon(36.8% 0%, 63.1% 0%, 63.1% 56.2%, 100% 56.2%, 100% 100%, 0% 100%, 0% 56.2%, 36.8% 56.2%)';

/**
 * Splits the transparent mascot PNG into 3 composited layers so the left and
 * right wings flap around their attachment joints while the entire body hovers
 * and tilts in sync with each downstroke.
 */
const FlappingMascot: React.FC<{
  alt?: string;
  className?: string;
  motionClassName?: string;
  onError: () => void;
}> = ({ alt = '', className = '', motionClassName = 'animate-mascotHover', onError }) => (
  <span className={`relative block ${className}`} aria-hidden={!alt || undefined}>
    <span className={`relative block w-full h-full ${motionClassName}`}>
      {/* Left wing (behind body edge to hide seam during flap) */}
      <img
        src={MASCOT_IMAGE_URL}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ clipPath: LEFT_WING_CLIP }}
        className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none animate-wingFlapLeft"
      />
      {/* Right wing (behind body edge to hide seam during flap) */}
      <img
        src={MASCOT_IMAGE_URL}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ clipPath: RIGHT_WING_CLIP }}
        className="absolute inset-0 w-full h-full object-contain select-none pointer-events-none animate-wingFlapRight"
      />
      {/* Suitcase body rendered above wing roots */}
      <img
        src={MASCOT_IMAGE_URL}
        alt={alt}
        draggable={false}
        onError={onError}
        style={{ clipPath: STATIONARY_BODY_CLIP }}
        className="relative z-10 w-full h-full object-contain select-none pointer-events-none"
      />
    </span>
  </span>
);

export const LuuKyoneAssistant: React.FC = () => {
  const { user, isAuthenticated, isCargo, getAuthHeaders } = useAuth();
  const { trips, registerTripLocallyAndSync, openTripDetail, openAuthModal } = useTrips();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [confirmErrorMsg, setConfirmErrorMsg] = useState<string | null>(null);
  const [mobileViewportStyle, setMobileViewportStyle] = useState<React.CSSProperties | undefined>(
    undefined
  );
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [mascotFailed, setMascotFailed] = useState(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsInputFocused(false);
      setMobileViewportStyle(undefined);
      return;
    }
    // Only auto-focus on desktop so mobile users can view the chat before raising the keyboard
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 140);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  // Lock background page scroll on mobile while chat sheet is open so keyboard scrolling stays smooth
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || window.innerWidth >= 768) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Dynamically fit the chat drawer inside the visualViewport when the mobile soft keyboard opens
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const updateViewport = () => {
      if (window.innerWidth >= 768) {
        setMobileViewportStyle(undefined);
        return;
      }

      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const offsetTop = vv ? vv.offsetTop : 0;
      const keyboardHeight = Math.max(0, window.innerHeight - visibleHeight);
      const keyboardActive = keyboardHeight > 80 || isInputFocused;

      if (keyboardActive) {
        const topPx = Math.max(8, Math.round(offsetTop + 8));
        const heightPx = Math.max(220, Math.round(visibleHeight - 16));
        setMobileViewportStyle({
          top: `${topPx}px`,
          bottom: 'auto',
          height: `${heightPx}px`,
          maxHeight: `${heightPx}px`,
        });
      } else {
        setMobileViewportStyle(undefined);
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    const settleTimer = isInputFocused ? window.setTimeout(updateViewport, 250) : undefined;

    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      if (settleTimer) window.clearTimeout(settleTimer);
    };
  }, [isOpen, isInputFocused]);

  if (!isAuthenticated || !user) {
    return null;
  }

  const handleClearChat = () => {
    setMessages([
      {
        ...INITIAL_GREETING,
        id: createId('welcome'),
        createdAt: new Date().toISOString(),
      },
    ]);
    setErrorMsg(null);
    setConfirmErrorMsg(null);
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    setErrorMsg(null);
    setConfirmErrorMsg(null);

    const userMsg: ChatMessage = {
      id: createId('usr'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInputValue('');
    setIsSending(true);

    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setErrorMsg('Your sign-in session has expired. Please sign in again.');
        openAuthModal();
        return;
      }

      const payloadMessages = nextMessages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-20)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({ messages: payloadMessages }),
      });

      const data: ChatApiResponse = await res.json().catch(() => ({
        reply: '',
        error: 'Unable to read response from the assistant server.',
      }));

      if (!res.ok) {
        setErrorMsg(data.error || 'Assistant request failed. Please try again.');
        return;
      }

      const assistantMsgId = createId('ast');
      const incomingSearch = data.searchQuery ?? undefined;
      const incomingUpdate = data.pendingTripUpdate ?? undefined;
      const incomingStatusUpdate = data.tripStatusUpdate ?? undefined;
      const incomingList = Boolean(data.isListingMyTrips);

      const hasServerSearchResults = Boolean(incomingSearch && Array.isArray(data.searchResults));
      let mergedSearchResults: TripPost[] | undefined;
      if (incomingSearch && hasServerSearchResults) {
        const localComparison = findSimilarAndIdenticalTrips(trips, incomingSearch);
        const localMatches =
          localComparison.exactMatches.length > 0
            ? localComparison.exactMatches
            : localComparison.sameRouteOtherInfo;
        const byId = new Map<string, TripPost>();
        for (const t of data.searchResults || []) {
          if (t && t.id) byId.set(t.id, t);
        }
        for (const t of localMatches) {
          if (t && t.id && !byId.has(t.id)) byId.set(t.id, t);
        }
        mergedSearchResults = Array.from(byId.values()).slice(0, 6);
      }

      const hasServerMyTrips = Boolean(incomingList && Array.isArray(data.myTripsResults));
      let mergedMyTrips: TripPost[] | undefined;
      if (incomingList && hasServerMyTrips) {
        const activeUid = auth.currentUser?.uid || user.id;
        const byId = new Map<string, TripPost>();
        for (const t of data.myTripsResults || []) {
          if (t && t.id) byId.set(t.id, t);
        }
        for (const t of trips) {
          if (t && t.id && t.userId === activeUid && !byId.has(t.id)) {
            byId.set(t.id, t);
          }
        }
        mergedMyTrips = Array.from(byId.values());
      }

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: data.reply || 'Sorry, I could not generate a reply. Please try again.',
        createdAt: new Date().toISOString(),
        pendingTrip: data.pendingTrip ?? undefined,
        pendingTripUpdate: incomingUpdate,
        tripStatusUpdate: incomingStatusUpdate,
        searchQuery: incomingSearch,
        searchResults: mergedSearchResults,
        isSearchingTrips: Boolean(incomingSearch && !hasServerSearchResults),
        isListingMyTrips: Boolean(incomingList && !hasServerMyTrips),
        myTripsResults: mergedMyTrips,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (incomingSearch && !hasServerSearchResults) {
        void runTripSearch(assistantMsgId, incomingSearch, containsBurmese(trimmed));
      } else if (incomingList && !hasServerMyTrips) {
        void runListMyTrips(assistantMsgId);
      }
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setIsSending(false);
    }
  };

  const runTripSearch = async (
    messageId: string,
    searchQuery: TripSearchQuery,
    preferBurmese: boolean
  ) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'trips'), where('status', '==', 'active'))
      );
      const byId = new Map<string, TripPost>();
      for (const localTrip of trips) {
        if (localTrip && localTrip.id) byId.set(localTrip.id, localTrip);
      }
      snap.forEach((docSnap) => {
        const d = docSnap.data() as TripPost;
        const tid = d.id || docSnap.id;
        byId.set(tid, { ...d, id: tid });
      });

      const comparison = findSimilarAndIdenticalTrips(Array.from(byId.values()), searchQuery);
      const matched =
        comparison.exactMatches.length > 0 ? comparison.exactMatches : comparison.sameRouteOtherInfo;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, searchResults: matched, isSearchingTrips: false, searchError: undefined }
            : m
        )
      );
    } catch (err) {
      console.warn('[LuuKyone Assistant] Firestore trip search error:', err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                searchResults: undefined,
                isSearchingTrips: false,
                searchError: preferBurmese
                  ? 'ခရီးစဉ်များကို ရှာဖွေရာတွင် အဆင်မပြေပါ။ ခဏနေမှ ထပ်မံကြိုးစားပေးပါ။'
                  : 'Unable to search Firestore trips right now. Please try again shortly.',
              }
            : m
        )
      );
    }
  };

  const runListMyTrips = async (messageId: string) => {
    try {
      const activeUid = auth.currentUser?.uid;
      if (!activeUid) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, isListingMyTrips: false, searchError: 'Please sign in to view your trips.' }
              : m
          )
        );
        return;
      }
      const snap = await getDocs(
        query(collection(db, 'trips'), where('userId', '==', activeUid))
      );
      const userTrips: TripPost[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as TripPost;
        userTrips.push({ ...d, id: d.id || docSnap.id });
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, myTripsResults: userTrips, isListingMyTrips: false, searchError: undefined }
            : m
        )
      );
    } catch (err) {
      console.warn('[LuuKyone Assistant] List my trips error:', err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                myTripsResults: undefined,
                isListingMyTrips: false,
                searchError: 'Could not load your trips right now. Please try again shortly.',
              }
            : m
        )
      );
    }
  };

  const handleConfirmTripUpdate = async (messageId: string, updateDraft: PendingTripUpdateDraft) => {
    if (confirmingMsgId) return;
    setConfirmErrorMsg(null);

    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      setConfirmErrorMsg('A verified Firebase session is required to update this trip.');
      return;
    }

    setConfirmingMsgId(messageId);
    try {
      let targetTripId = updateDraft.tripId;
      if (!targetTripId) {
        const snap = await getDocs(
          query(collection(db, 'trips'), where('userId', '==', activeUid))
        );
        let latest: { id: string; createdAt: string } | null = null;
        snap.forEach((docSnap) => {
          const d = docSnap.data() as TripPost;
          const tid = d.id || docSnap.id;
          if (!latest || (d.createdAt || '') > (latest.createdAt || '')) {
            latest = { id: tid, createdAt: d.createdAt || '' };
          }
        });
        if (latest) {
          targetTripId = (latest as { id: string }).id;
        }
      }

      if (!targetTripId) {
        setConfirmErrorMsg('No existing trip found to update. Please post a trip first.');
        return;
      }

      const tripRef = doc(db, 'trips', targetTripId);
      const existingSnap = await getDoc(tripRef);
      const existingTrip = existingSnap.exists() ? (existingSnap.data() as TripPost) : null;

      const updates: Record<string, unknown> = {
        updatedAt: new Date().toISOString(),
      };
      if (updateDraft.travelDate) {
        updates.departureDate = updateDraft.travelDate;
        updates.lastDropOffDate =
          updateDraft.dropOffLastDay || addIsoDays(updateDraft.travelDate, -1) || updateDraft.travelDate;
        const resolvedArrival =
          updateDraft.arrivalDate || addIsoDays(updateDraft.travelDate, 2) || updateDraft.travelDate;
        updates.arrivalDate = resolvedArrival;
        updates.checkOutDate = resolvedArrival;
      } else {
        if (updateDraft.dropOffLastDay) {
          updates.lastDropOffDate = updateDraft.dropOffLastDay;
        }
        if (updateDraft.arrivalDate) {
          updates.arrivalDate = updateDraft.arrivalDate;
          updates.checkOutDate = updateDraft.arrivalDate;
        }
      }
      if (typeof updateDraft.availableWeight === 'number' && Number.isFinite(updateDraft.availableWeight)) {
        const clampedWeight = Math.min(200, Math.max(0.5, Math.round(updateDraft.availableWeight * 10) / 10));
        updates.weightAvailableKg = clampedWeight;
        updates.weightCapacityKg = clampedWeight;
      }
      if (updateDraft.notes !== undefined) {
        updates.announcement = updateDraft.notes.trim().slice(0, 2000);
      }
      if (updateDraft.origin) {
        const parsedOrigin = parseLocationPair(updateDraft.origin);
        updates.departureCity = (parsedOrigin.city || updateDraft.origin).trim().slice(0, 100);
        if (parsedOrigin.country && parsedOrigin.country !== 'International') {
          updates.departureCountry = parsedOrigin.country.slice(0, 100);
        }
      }
      if (updateDraft.destination) {
        const parsedDest = parseLocationPair(updateDraft.destination);
        updates.arrivalCity = (parsedDest.city || updateDraft.destination).trim().slice(0, 100);
        if (parsedDest.country && parsedDest.country !== 'International') {
          updates.arrivalCountry = parsedDest.country.slice(0, 100);
        }
      }
      if (
        updateDraft.phone ||
        updateDraft.whatsapp ||
        updateDraft.viber ||
        updateDraft.telegram ||
        updateDraft.facebook
      ) {
        const prevContacts = existingTrip?.contacts;
        const mergedPhone = updateDraft.phone ?? prevContacts?.phone ?? '';
        const mergedWhatsapp = updateDraft.whatsapp ?? prevContacts?.whatsapp ?? '';
        const mergedViber = updateDraft.viber ?? prevContacts?.viber ?? '';
        const mergedTelegram = updateDraft.telegram ?? prevContacts?.telegram ?? '';
        const mergedFacebook = updateDraft.facebook ?? prevContacts?.facebook ?? '';

        updates.contacts = {
          phone: mergedPhone,
          whatsapp: mergedWhatsapp,
          viber: mergedViber,
          telegram: mergedTelegram,
          facebook: mergedFacebook,
          preferred: mergedWhatsapp
            ? 'whatsapp'
            : mergedViber
              ? 'viber'
              : mergedFacebook
                ? 'facebook'
                : mergedTelegram
                  ? 'telegram'
                  : mergedPhone
                    ? 'phone'
                    : (prevContacts?.preferred || 'any'),
        };
      }

      await setDoc(tripRef, updates, { merge: true });

      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, updatedTripId: targetTripId } : m))
      );
      setMessages((prev) => [
        ...prev,
        {
          id: createId('updated'),
          role: 'assistant',
          content: `Your LuuKyone trip has been successfully updated!`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err: any) {
      console.error('[LuuKyone Assistant] Update trip error:', err);
      setConfirmErrorMsg('Could not update your trip in Firestore. Please try again.');
    } finally {
      setConfirmingMsgId(null);
    }
  };

  const handleConfirmTripStatusUpdate = async (
    messageId: string,
    statusDraft: TripStatusUpdateDraft
  ) => {
    if (confirmingMsgId) return;
    setConfirmErrorMsg(null);

    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      setConfirmErrorMsg('A verified Firebase session is required to update trip status.');
      return;
    }

    setConfirmingMsgId(messageId);
    try {
      let targetTripId = statusDraft.tripId;
      if (!targetTripId) {
        const snap = await getDocs(
          query(collection(db, 'trips'), where('userId', '==', activeUid))
        );
        let latest: { id: string; createdAt: string } | null = null;
        snap.forEach((docSnap) => {
          const d = docSnap.data() as TripPost;
          const tid = d.id || docSnap.id;
          if (!latest || (d.createdAt || '') > (latest.createdAt || '')) {
            latest = { id: tid, createdAt: d.createdAt || '' };
          }
        });
        if (latest) {
          targetTripId = (latest as { id: string }).id;
        }
      }

      if (!targetTripId) {
        setConfirmErrorMsg('No existing trip found to update status.');
        return;
      }

      const tripRef = doc(db, 'trips', targetTripId);
      await setDoc(
        tripRef,
        {
          status: statusDraft.status,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, statusUpdatedTripId: targetTripId } : m))
      );
      setMessages((prev) => [
        ...prev,
        {
          id: createId('status-updated'),
          role: 'assistant',
          content: `Trip status successfully updated to "${statusDraft.status}"!`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err: any) {
      console.error('[LuuKyone Assistant] Update trip status error:', err);
      setConfirmErrorMsg('Could not update trip status in Firestore. Please try again.');
    } finally {
      setConfirmingMsgId(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(inputValue);
  };

  const handleConfirmTrip = async (messageId: string, draft: PendingTripDraft) => {
    if (confirmingMsgId) return;
    setConfirmErrorMsg(null);

    if (isCargo) {
      setConfirmErrorMsg(
        'Cargo Business accounts cannot post personal traveler trips. Please sign in with a Traveler account.'
      );
      return;
    }

    const activeUid = auth.currentUser?.uid;
    if (!activeUid) {
      setConfirmErrorMsg(
        'A verified Firebase session is required to save this trip directly to Firestore. Please sign out and sign back in.'
      );
      return;
    }

    setConfirmingMsgId(messageId);
    try {
      const tripDoc = buildTripPostFromDraft(draft, user, activeUid);
      await setDoc(doc(db, 'trips', tripDoc.id), tripDoc);
      registerTripLocallyAndSync(tripDoc);

      const useBurmese = containsBurmese(draft.notes);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, postedTripId: tripDoc.id } : m))
      );
      setMessages((prev) => [
        ...prev,
        {
          id: createId('posted'),
          role: 'assistant',
          content: useBurmese
            ? `အောင်မြင်ပါပြီ! ${tripDoc.departureCity} မှ ${tripDoc.arrivalCity} (${tripDoc.lastDropOffDate}) ခရီးစဉ်ကို LuuKyone တွင် တင်ပြီးပါပြီ။`
            : `Your trip from ${tripDoc.departureCity} to ${tripDoc.arrivalCity} on ${tripDoc.lastDropOffDate} has been posted to LuuKyone!`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'permission-denied') {
        setConfirmErrorMsg('Permission denied while saving to Firestore. Please sign in again and retry.');
      } else {
        setConfirmErrorMsg('Could not save your trip to Firestore. Please try again.');
      }
    } finally {
      setConfirmingMsgId(null);
    }
  };

  return (
    <>
      {/* Animated Winged Suitcase Mascot Floating Launcher */}
      {!isOpen && (
        <button
          type="button"
          data-testid="assistant-launcher-btn"
          onClick={() => setIsOpen(true)}
          aria-label="Open LuuKyone Assistant chat"
          className="fixed z-40 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 right-2.5 md:right-5 group flex items-center justify-center w-[76px] h-[76px] md:w-[88px] md:h-[88px] rounded-full bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 animate-scaleIn motion-reduce:animate-none cursor-pointer"
        >
          {/* Desktop hover greeting label (keeps the mascot completely unobstructed) */}
          <span
            aria-hidden="true"
            className="hidden md:flex items-center pointer-events-none absolute right-[calc(100%+6px)] top-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-full bg-slate-900/95 dark:bg-white text-white dark:text-slate-900 text-[12.5px] font-semibold tracking-tight whitespace-nowrap shadow-lg opacity-0 translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-200 ease-out"
          >
            Ask LuuKyone
          </span>

          {/* Breathing ground shadow synced with the mascot's hover height */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1.5 left-1/2 w-10 md:w-12 h-2.5 rounded-full bg-slate-900/28 dark:bg-blue-500/35 blur-[4px] animate-mascotShadow"
          />

          {/* Hovering body with flapping wings (outer wrapper handles hover/tap feedback) */}
          <span className="relative flex items-center justify-center w-full h-full transition-transform duration-200 ease-out group-hover:scale-105 group-active:scale-95">
            {mascotFailed ? (
              <span className="w-14 h-14 rounded-full bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 text-white shadow-xl flex items-center justify-center ring-1 ring-white/30">
                <AssistantMark className="w-7 h-7 text-white" />
              </span>
            ) : (
              <FlappingMascot
                alt="LuuKyone Assistant"
                onError={() => setMascotFailed(true)}
                motionClassName="animate-mascotHover"
                className="w-full h-full scale-[1.32] drop-shadow-[0_10px_18px_rgba(37,99,235,0.3)] dark:drop-shadow-[0_10px_22px_rgba(56,189,248,0.38)]"
              />
            )}
          </span>
        </button>
      )}

      {/* Modernized Floating Chat Drawer */}
      {isOpen && (
        <>
          {/* Mobile backdrop scrim */}
          <div
            aria-hidden="true"
            onClick={() => setIsOpen(false)}
            className="md:hidden fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-label="LuuKyone Assistant"
            data-testid="assistant-drawer"
            style={mobileViewportStyle}
            className="fixed z-50 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6 right-3 left-3 md:left-auto md:right-6 md:w-[404px] h-[min(580px,74dvh)] max-h-[calc(100dvh-6.5rem)] md:h-[min(620px,82dvh)] flex flex-col bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/70 rounded-3xl shadow-[0_28px_72px_-16px_rgba(15,23,42,0.34),0_8px_24px_-8px_rgba(37,99,235,0.12)] overflow-hidden animate-assistantSlideUp motion-reduce:animate-none"
          >
          {/* Header */}
          <div className="relative bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600 text-white shrink-0">
            {/* Subtle mobile drag handle */}
            <div className="md:hidden pt-2 pb-0.5 flex justify-center" aria-hidden="true">
              <span className="w-9 h-1 rounded-full bg-white/25" />
            </div>
            <div className="px-4 py-3 md:py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 flex items-center justify-center shrink-0">
                  {mascotFailed ? (
                    <span className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 text-white shadow-md flex items-center justify-center ring-1 ring-white/30">
                      <AssistantMark className="w-5 h-5 text-white" />
                    </span>
                  ) : (
                    <FlappingMascot
                      onError={() => setMascotFailed(true)}
                      motionClassName="animate-mascotHeaderHover"
                      className="w-11 h-11 scale-[1.42]"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-[14.5px] font-semibold leading-tight tracking-tight truncate">
                    LuuKyone Assistant
                  </h2>
                  <p className="text-[12px] text-slate-300 leading-tight mt-0.5 truncate">
                    English · မြန်မာဘာသာ
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="New conversation"
                  aria-label="New conversation"
                  className="min-w-[40px] min-h-[40px] md:min-w-[36px] md:min-h-[36px] rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-testid="assistant-close-btn"
                  onClick={() => setIsOpen(false)}
                  title="Close chat"
                  aria-label="Close chat"
                  className="min-w-[40px] min-h-[40px] md:min-w-[36px] md:min-h-[36px] rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5 bg-slate-50/70 dark:bg-slate-950/50">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white rounded-br-sm shadow-sm'
                        : 'bg-white dark:bg-slate-800/95 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/70 rounded-bl-sm shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                    }`}
                  >
                    {renderFormattedText(msg.content)}
                  </div>

                  {/* Firestore Trip Search Results */}
                  {msg.searchQuery && (
                    <div
                      data-testid="assistant-search-results"
                      className="mt-2.5 w-full max-w-[96%] space-y-2"
                    >
                      {msg.isSearchingTrips ? (
                        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-3 flex items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-300 shadow-sm">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>Searching active trips...</span>
                        </div>
                      ) : msg.searchError ? (
                        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3.5 py-2.5 text-[12.5px] text-rose-700 dark:text-rose-200 flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{msg.searchError}</span>
                        </div>
                      ) : msg.searchResults && msg.searchResults.length > 0 ? (
                        msg.searchResults.map((trip) => (
                          <button
                            key={trip.id}
                            type="button"
                            data-testid="assistant-search-trip-card"
                            onClick={() => {
                              openTripDetail(trip.id);
                              setIsOpen(false);
                            }}
                            className="w-full text-left rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-md transition-all cursor-pointer group"
                          >
                            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-slate-900 dark:text-white">
                              <span className="truncate">{trip.departureCity}</span>
                              <span
                                className="flex-1 flex items-center gap-1 min-w-[20px] text-blue-500 dark:text-blue-400"
                                aria-hidden="true"
                              >
                                <span className="flex-1 border-t border-dashed border-blue-300 dark:border-blue-700" />
                                <Plane className="w-3 h-3 shrink-0" />
                                <span className="flex-1 border-t border-dashed border-blue-300 dark:border-blue-700" />
                              </span>
                              <span className="truncate text-right">{trip.arrivalCity}</span>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-600 dark:text-slate-300 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                {trip.lastDropOffDate}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <Scale className="w-3 h-3 shrink-0" />
                                {trip.weightAvailableKg} kg
                              </span>
                            </div>

                            <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-between gap-2 text-[12px]">
                              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 min-w-0 truncate">
                                <UserIcon className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate font-medium">
                                  {trip.traveler?.name || 'LuuKyone Traveler'}
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 group-hover:underline whitespace-nowrap shrink-0">
                                Details
                                <ExternalLink className="w-3 h-3" />
                              </span>
                            </div>
                          </button>
                        ))
                      ) : (
                        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-slate-600 dark:text-slate-300 shadow-sm">
                          <Search className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          <span>No matching active trips found right now.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* My Trips Listing Results */}
                  {(msg.isListingMyTrips || (msg.myTripsResults && msg.myTripsResults.length > 0)) && (
                    <div className="mt-2.5 w-full max-w-[96%] space-y-2">
                      {msg.isListingMyTrips ? (
                        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-3 flex items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-300 shadow-sm">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>Loading your posted trips...</span>
                        </div>
                      ) : msg.myTripsResults && msg.myTripsResults.length > 0 ? (
                        msg.myTripsResults.map((trip) => (
                          <button
                            key={trip.id}
                            type="button"
                            onClick={() => {
                              openTripDetail(trip.id);
                              setIsOpen(false);
                            }}
                            className="w-full text-left rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all cursor-pointer group"
                          >
                            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-slate-900 dark:text-white">
                              <span className="truncate">{trip.departureCity}</span>
                              <span className="text-blue-500">→</span>
                              <span className="truncate text-right">{trip.arrivalCity}</span>
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[12px] text-slate-600 dark:text-slate-300">
                              <span>Date: {trip.lastDropOffDate}</span>
                              <span className="font-semibold text-emerald-600">{trip.weightAvailableKg} kg</span>
                            </div>
                          </button>
                        ))
                      ) : null}
                    </div>
                  )}

                  {/* Structured Trip Update Confirmation Card */}
                  {msg.pendingTripUpdate && (
                    <div
                      data-testid="assistant-update-card"
                      className="mt-2.5 w-full max-w-[94%] rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-gradient-to-r from-blue-50/90 via-slate-50 to-indigo-50/70 dark:from-blue-950/50 dark:via-slate-800/80 dark:to-indigo-950/40 border-b border-slate-100 dark:border-slate-700/70">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                          <span>Trip Update Summary</span>
                          {msg.pendingTripUpdate.tripId && (
                            <span className="truncate text-slate-500">ID: {msg.pendingTripUpdate.tripId}</span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                        <p className="font-medium text-slate-900 dark:text-white whitespace-pre-wrap">
                          {msg.pendingTripUpdate.summaryText}
                        </p>

                        {(msg.pendingTripUpdate.phone ||
                          msg.pendingTripUpdate.whatsapp ||
                          msg.pendingTripUpdate.viber ||
                          msg.pendingTripUpdate.telegram ||
                          msg.pendingTripUpdate.facebook) && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                            {msg.pendingTripUpdate.phone && (
                              <span className="bg-slate-100 dark:bg-slate-700/80 px-2 py-0.5 rounded font-medium">
                                Phone: {msg.pendingTripUpdate.phone}
                              </span>
                            )}
                            {msg.pendingTripUpdate.whatsapp && (
                              <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded font-medium">
                                WhatsApp: {msg.pendingTripUpdate.whatsapp}
                              </span>
                            )}
                            {msg.pendingTripUpdate.viber && (
                              <span className="bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded font-medium">
                                Viber: {msg.pendingTripUpdate.viber}
                              </span>
                            )}
                            {msg.pendingTripUpdate.telegram && (
                              <span className="bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded font-medium">
                                Telegram: {msg.pendingTripUpdate.telegram}
                              </span>
                            )}
                            {msg.pendingTripUpdate.facebook && (() => {
                              const fbUrl = formatFacebookUrl(msg.pendingTripUpdate.facebook);
                              const fbLabel = getFacebookDisplay(msg.pendingTripUpdate.facebook);
                              return fbUrl ? (
                                <a
                                  href={fbUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded font-medium hover:underline"
                                >
                                  Facebook: {fbLabel}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              ) : null;
                            })()}
                          </div>
                        )}

                        {msg.updatedTripId ? (
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Updated successfully
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                openTripDetail(msg.updatedTripId!);
                                setIsOpen(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              View Trip
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid="assistant-confirm-update-btn"
                            disabled={confirmingMsgId === msg.id}
                            onClick={() => void handleConfirmTripUpdate(msg.id, msg.pendingTripUpdate!)}
                            className="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer disabled:cursor-not-allowed"
                          >
                            {confirmingMsgId === msg.id ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Updating Trip...
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                Confirm &amp; Update Trip
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Structured Trip Status Update Confirmation Card */}
                  {msg.tripStatusUpdate && (
                    <div
                      data-testid="assistant-status-card"
                      className="mt-2.5 w-full max-w-[94%] rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-gradient-to-r from-blue-50/90 via-slate-50 to-indigo-50/70 dark:from-blue-950/50 dark:via-slate-800/80 dark:to-indigo-950/40 border-b border-slate-100 dark:border-slate-700/70">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                          <span>Trip Status Update</span>
                          <span className="uppercase font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                            {msg.tripStatusUpdate.status}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                        <p className="font-medium text-slate-900 dark:text-white">
                          Change trip status to &quot;{msg.tripStatusUpdate.status}&quot;?
                        </p>

                        {msg.statusUpdatedTripId ? (
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Status updated to {msg.tripStatusUpdate.status}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                openTripDetail(msg.statusUpdatedTripId!);
                                setIsOpen(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              View Trip
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid="assistant-confirm-status-btn"
                            disabled={confirmingMsgId === msg.id}
                            onClick={() => void handleConfirmTripStatusUpdate(msg.id, msg.tripStatusUpdate!)}
                            className="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer disabled:cursor-not-allowed"
                          >
                            {confirmingMsgId === msg.id ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Updating Status...
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                Confirm &amp; Update Status
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Structured Trip Draft Confirmation Card */}
                  {msg.pendingTrip && (
                    <div
                      data-testid="assistant-trip-card"
                      className="mt-2.5 w-full max-w-[94%] rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden"
                    >
                      {/* Aviation Route Header */}
                      <div className="px-4 py-3 bg-gradient-to-r from-blue-50/90 via-slate-50 to-indigo-50/70 dark:from-blue-950/50 dark:via-slate-800/80 dark:to-indigo-950/40 border-b border-slate-100 dark:border-slate-700/70">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-blue-700 dark:text-blue-300 mb-1.5">
                          <span>Trip Draft Ready</span>
                          <span className="tabular-nums">{msg.pendingTrip.availableWeight} kg available</span>
                        </div>
                        <div className="flex items-center gap-2 text-[14px] font-semibold text-slate-900 dark:text-white">
                          <span className="truncate">{msg.pendingTrip.departureCity}</span>
                          <span className="flex-1 flex items-center gap-1 min-w-[28px] text-blue-500 dark:text-blue-400" aria-hidden="true">
                            <span className="flex-1 border-t border-dashed border-blue-300 dark:border-blue-700" />
                            <Plane className="w-3.5 h-3.5 shrink-0" />
                            <span className="flex-1 border-t border-dashed border-blue-300 dark:border-blue-700" />
                          </span>
                          <span className="truncate text-right">{msg.pendingTrip.arrivalCity}</span>
                        </div>
                      </div>

                      <div className="p-4 space-y-3 text-[12.5px] text-slate-700 dark:text-slate-200">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Dep: {msg.pendingTrip.travelDate}</span>
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span>Drop-off: {msg.pendingTrip.dropOffLastDay}</span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span>Arr: {msg.pendingTrip.arrivalDate}</span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {msg.pendingTrip.availableWeight} kg
                          </span>
                        </div>

                        <p className="text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-700/70 pt-2.5 whitespace-pre-wrap">
                          {msg.pendingTrip.notes}
                        </p>

                        {(msg.pendingTrip.phone ||
                          msg.pendingTrip.whatsapp ||
                          msg.pendingTrip.viber ||
                          msg.pendingTrip.telegram ||
                          msg.pendingTrip.facebook) && (
                          <div className="flex flex-wrap gap-1.5 pt-2 text-[11.5px] text-slate-600 dark:text-slate-300">
                            {msg.pendingTrip.phone && (
                              <span className="bg-slate-100 dark:bg-slate-700/80 px-2 py-0.5 rounded font-medium">
                                Phone: {msg.pendingTrip.phone}
                              </span>
                            )}
                            {msg.pendingTrip.whatsapp && (
                              <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded font-medium">
                                WhatsApp: {msg.pendingTrip.whatsapp}
                              </span>
                            )}
                            {msg.pendingTrip.viber && (
                              <span className="bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded font-medium">
                                Viber: {msg.pendingTrip.viber}
                              </span>
                            )}
                            {msg.pendingTrip.telegram && (
                              <span className="bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded font-medium">
                                Telegram: {msg.pendingTrip.telegram}
                              </span>
                            )}
                            {msg.pendingTrip.facebook && (() => {
                              const fbUrl = formatFacebookUrl(msg.pendingTrip.facebook);
                              const fbLabel = getFacebookDisplay(msg.pendingTrip.facebook);
                              return fbUrl ? (
                                <a
                                  href={fbUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded font-medium hover:underline"
                                >
                                  Facebook: {fbLabel}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              ) : null;
                            })()}
                          </div>
                        )}

                        {msg.postedTripId ? (
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Posted to LuuKyone
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                openTripDetail(msg.postedTripId!);
                                setIsOpen(false);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
                            >
                              View Trip
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid="assistant-confirm-trip-btn"
                            disabled={confirmingMsgId === msg.id}
                            onClick={() => void handleConfirmTrip(msg.id, msg.pendingTrip!)}
                            className="w-full h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer disabled:cursor-not-allowed"
                          >
                            {confirmingMsgId === msg.id ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Posting Trip...
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                Confirm &amp; Post Trip
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick starter actions on fresh conversation */}
            {messages.length === 1 && !isSending && (
              <div className="pt-1 flex flex-col gap-1.5 items-start">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="text-left text-[12.5px] font-medium px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] active:scale-[0.99] transition-all cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {isSending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 text-[12.5px] text-slate-500 dark:text-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {(errorMsg || confirmErrorMsg) && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl px-3.5 py-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[12.5px] text-rose-700 dark:text-rose-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{confirmErrorMsg || errorMsg}</span>
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* Rounded Composer Bar */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 shrink-0"
          >
            <div className="flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 focus-within:border-blue-500 dark:focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all">
              <input
                ref={inputRef}
                type="text"
                data-testid="assistant-input"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onFocus={() => {
                  setIsInputFocused(true);
                  window.setTimeout(() => {
                    inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  }, 220);
                }}
                onBlur={() => {
                  window.setTimeout(() => setIsInputFocused(false), 120);
                }}
                enterKeyHint="send"
                maxLength={2000}
                placeholder="Ask in English or မြန်မာ..."
                disabled={isSending}
                className="flex-1 min-w-0 bg-transparent border-0 text-[16px] md:text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:!transform-none focus:!shadow-none"
              />
              <button
                type="submit"
                data-testid="assistant-send-btn"
                disabled={isSending || !inputValue.trim()}
                aria-label="Send message"
                className="w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.25]" />
              </button>
            </div>
          </form>
          </div>
        </>
      )}
    </>
  );
};
