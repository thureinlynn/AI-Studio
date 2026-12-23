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
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useTrips } from '../context/TripContext';
import type { TripPost } from '../types/trip';
import {
  buildTripPostFromDraft,
  containsBurmese,
  filterTripsForAssistant,
  type ChatApiResponse,
  type ChatMessage,
  type PendingTripDraft,
  type TripSearchQuery,
} from '../utils/chatAssistantUtils';

const STARTER_PROMPTS = [
  'Find trips from Singapore to Yangon',
  'Post a trip from Bangkok to Yangon',
  'ခရီးစဉ်တင်ချင်ပါတယ်',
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

export const LuuKyoneAssistant: React.FC = () => {
  const { user, isAuthenticated, isCargo, getAuthHeaders } = useAuth();
  const { registerTripLocallyAndSync, openTripDetail, openAuthModal } = useTrips();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [confirmErrorMsg, setConfirmErrorMsg] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 140);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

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
      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: data.reply || 'Sorry, I could not generate a reply. Please try again.',
        createdAt: new Date().toISOString(),
        pendingTrip: data.pendingTrip ?? undefined,
        searchQuery: incomingSearch,
        isSearchingTrips: Boolean(incomingSearch),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (incomingSearch) {
        void runTripSearch(assistantMsgId, incomingSearch, containsBurmese(trimmed));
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
      const firestoreTrips: TripPost[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as TripPost;
        firestoreTrips.push({ ...d, id: d.id || docSnap.id });
      });

      const matched = filterTripsForAssistant(firestoreTrips, searchQuery);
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
      {/* Modernized Floating Launcher Button */}
      {!isOpen && (
        <button
          type="button"
          data-testid="assistant-launcher-btn"
          onClick={() => setIsOpen(true)}
          aria-label="Open LuuKyone Assistant chat"
          className="fixed z-40 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 md:right-6 group overflow-hidden flex items-center justify-center w-14 h-14 md:w-auto md:h-14 md:pl-2 md:pr-5 md:gap-2.5 rounded-full bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 text-white ring-1 ring-white/30 ring-inset shadow-[0_14px_34px_-6px_rgba(37,99,235,0.52),0_4px_12px_-2px_rgba(15,23,42,0.22)] hover:-translate-y-0.5 hover:shadow-[0_20px_42px_-6px_rgba(37,99,235,0.62),0_8px_18px_-4px_rgba(15,23,42,0.26)] active:scale-95 transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 animate-scaleIn motion-reduce:animate-none motion-reduce:transition-none cursor-pointer"
        >
          {/* Subtle glass light sweep on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out motion-reduce:hidden"
          />
          <span className="relative flex items-center justify-center w-10 h-10 rounded-full bg-white/15 backdrop-blur-sm ring-1 ring-white/20 shrink-0 transition-transform duration-200 group-hover:scale-105">
            <AssistantMark className="w-6 h-6 text-white" />
          </span>
          <span className="relative hidden md:inline text-[14px] font-semibold tracking-tight whitespace-nowrap pr-0.5">
            Ask LuuKyone
          </span>
        </button>
      )}

      {/* Modernized Floating Chat Drawer */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="LuuKyone Assistant"
          data-testid="assistant-drawer"
          className="fixed z-50 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6 right-3 left-3 md:left-auto md:right-6 md:w-[404px] h-[min(580px,74dvh)] max-h-[calc(100dvh-6.5rem)] md:h-[min(620px,82dvh)] flex flex-col bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/70 rounded-3xl shadow-[0_28px_72px_-16px_rgba(15,23,42,0.34),0_8px_24px_-8px_rgba(37,99,235,0.12)] overflow-hidden animate-assistantSlideUp motion-reduce:animate-none"
        >
          {/* Header */}
          <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white shrink-0">
            {/* Subtle mobile drag handle */}
            <div className="md:hidden pt-2 pb-0.5 flex justify-center" aria-hidden="true">
              <span className="w-9 h-1 rounded-full bg-white/25" />
            </div>
            <div className="px-4 py-3 md:py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 ring-1 ring-white/25 flex items-center justify-center shrink-0 shadow-md">
                  <AssistantMark className="w-5 h-5 text-white" />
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
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-slate-50/70 dark:bg-slate-950/50">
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
                                {trip.traveler?.isVerified && (
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0"
                                    aria-label="Verified traveler"
                                  />
                                )}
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
                          <span>
                            {containsBurmese(msg.content)
                              ? 'ယခုရှာဖွေမှုနှင့် ကိုက်ညီသော လက်ရှိခရီးစဉ် မတွေ့ရှိပါ။ အခြားမြို့ သို့မဟုတ် ရက်စွဲဖြင့် ထပ်မံရှာဖွေကြည့်နိုင်ပါတယ်။'
                              : 'No matching active trips found right now. Try searching with a broader city or date.'}
                          </span>
                        </div>
                      )}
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
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {msg.pendingTrip.travelDate}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {msg.pendingTrip.availableWeight} kg
                          </span>
                        </div>

                        <p className="text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-700/70 pt-2.5">
                          {msg.pendingTrip.notes}
                        </p>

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
                maxLength={2000}
                placeholder="Ask in English or မြန်မာ..."
                disabled={isSending}
                className="flex-1 min-w-0 bg-transparent border-0 text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:!transform-none focus:!shadow-none"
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
      )}
    </>
  );
};
