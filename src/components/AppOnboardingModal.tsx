import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  Package,
  Plane,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useTrips } from '../context/TripContext';
import {
  OPEN_ONBOARDING_EVENT,
  hasCompletedOnboarding,
  markOnboardingCompleted,
  shouldAutoOpenOnboarding,
} from '../utils/onboardingUtils';

const MASCOT_IMAGE_URL = '/assets/aistudio/1798062783028_559660a5.png';
const APP_ICON_URL = '/pwa-192x192.png';

interface StepHighlight {
  en: string;
  my: string;
}

interface OnboardingStep {
  id: string;
  eyebrowEn: string;
  eyebrowMy: string;
  titleEn: string;
  titleMy: string;
  descEn: string;
  descMy: string;
  highlights: StepHighlight[];
  accentGradient: string;
  visual: 'brand' | 'routes' | 'safety' | 'assistant';
  noteEn?: string;
  noteMy?: string;
}

const STEPS: OnboardingStep[] = [
  {
    id: 'welcome',
    eyebrowEn: 'Quick Guide',
    eyebrowMy: 'အမြန်လမ်းညွှန်',
    titleEn: 'Welcome to LuuKyone',
    titleMy: 'လူကြုံ (LuuKyone) မှ ကြိုဆိုပါတယ်',
    descEn:
      'Connect with travelers who have spare luggage space—or browse verified cargo services—to send parcels safely across borders.',
    descMy:
      'ပိုလျှံအိတ်နေရာပါသော ခရီးသည်များ (သို့မဟုတ်) ကာဂိုဝန်ဆောင်မှုများနှင့် တိုက်ရိုက်ချိတ်ဆက်ပြီး ပစ္စည်းများကို လုံခြုံစွာ ပို့ဆောင်နိုင်ပါသည်။',
    highlights: [
      { en: 'Free to browse traveler trips & cargo directory', my: 'ခရီးစဉ်နှင့် ကာဂိုလုပ်ငန်းများ အခမဲ့ ရှာဖွေနိုင်သည်' },
      { en: 'Direct WhatsApp, Viber, Telegram & phone contact', my: 'WhatsApp၊ Viber၊ Telegram ဖြင့် တိုက်ရိုက်ဆက်သွယ်နိုင်သည်' },
      { en: 'Supports English, Burmese & 10+ languages', my: 'မြန်မာ၊ အင်္ဂလိပ်နှင့် အခြားဘာသာစကားများ အသုံးပြုနိုင်သည်' },
    ],
    accentGradient: 'from-blue-600 via-blue-700 to-indigo-700',
    visual: 'brand',
  },
  {
    id: 'search-post',
    eyebrowEn: 'Find or Share Space',
    eyebrowMy: 'ရှာဖွေခြင်းနှင့် တင်ခြင်း',
    titleEn: 'Browse Trips, Cargo & Tools',
    titleMy: 'ခရီးစဉ်ရှာခြင်း၊ တင်ခြင်းနှင့် တွက်ချက်စက်',
    descEn:
      'Filter routes by city or airport code, check the Cargo Directory for commercial shipping, or tap "+ Post" to list your spare baggage weight.',
    descMy:
      'မြို့အမည် (သို့) လေဆိပ်ကုဒ်ဖြင့် ခရီးစဉ်များ ရှာဖွေနိုင်ပြီး "+ Post" ကို နှိပ်၍ မိမိ၏ ပိုလျှံအလေးချိန်ကိုလည်း တင်နိုင်ပါသည်။',
    highlights: [
      { en: 'Search by route, date, weight & fee type', my: 'လမ်းကြောင်း၊ ရက်စွဲ၊ အလေးချိန်နှင့် အခကြေးငွေဖြင့် စစ်ထုတ်နိုင်သည်' },
      { en: 'Compare commercial Cargo Services by branch & mode', my: 'လေကြောင်း၊ ရေကြောင်း၊ ကုန်းကြောင်း ကာဂိုများ ကြည့်နိုင်သည်' },
      { en: 'Built-in Volumetric Weight Calculator for bulky boxes', my: 'ပုံးကြီးများအတွက် Volumetric အလေးချိန် တွက်ချက်နိုင်သည်' },
    ],
    accentGradient: 'from-indigo-600 via-blue-600 to-sky-600',
    visual: 'routes',
  },
  {
    id: 'safety',
    eyebrowEn: 'Safe Shipping',
    eyebrowMy: 'လုံခြုံစိတ်ချရေး',
    titleEn: 'Inspect & Agree Directly',
    titleMy: 'စစ်ဆေးလက်ခံပြီး တိုက်ရိုက်ညှိနှိုင်းပါ',
    descEn:
      'Message travelers directly to confirm drop-off points, fees (free carry, voluntary tip, or shared cost), and pickup rules before handing over items.',
    descMy:
      'ပစ္စည်းမအပ်နှံမီ လက်ခံမည့်နေရာ၊ ကျသင့်ငွေ (အခမဲ့ / မုန့်ဖိုး / အလေးချိန်ခွဲဝေ) နှင့် စည်းကမ်းများကို တိုက်ရိုက် ညှိနှိုင်းပါ။',
    highlights: [
      { en: 'Always inspect unsealed parcels before accepting', my: 'ပစ္စည်းလက်ခံမီ ဖွင့်ဖောက်စစ်ဆေးပြီးမှ လက်ခံပါ' },
      { en: 'No powerbanks, lithium batteries, or flammables', my: 'Powerbank၊ ဘက်ထရီနှင့် မီးလောင်လွယ်ပစ္စည်းများ လုံးဝမရပါ' },
      { en: 'Follow carry-on 100ml liquid & customs rules', my: 'လေဆိပ် အရည် 100ml ကန့်သတ်ချက်နှင့် အကောက်ခွန်စည်းကမ်း လိုက်နာပါ' },
    ],
    accentGradient: 'from-emerald-600 via-teal-600 to-cyan-700',
    visual: 'safety',
  },
  {
    id: 'assistant',
    eyebrowEn: 'Smart Helper',
    eyebrowMy: 'AI လက်ထောက်',
    titleEn: 'Meet Your LuuKyone Assistant',
    titleMy: 'လူကြုံ AI လက်ထောက်နှင့် မိတ်ဆက်',
    descEn:
      'Once signed in, tap the flying suitcase bot in the bottom-right corner to chat in Burmese or English—and get tasks done faster.',
    descMy:
      'အကောင့်ဝင်ပြီးပါက ညာဘက်အောက်ထောင့်ရှိ AI လက်ထောက်ကို မြန်မာ/အင်္ဂလိပ်ဖြင့် မေးမြန်းပြီး အမြန်လုပ်ဆောင်နိုင်ပါသည်။',
    highlights: [
      { en: 'Search trips or post from pasted Burmese announcements', my: 'မြန်မာစာပိုဒ် Paste ချရုံဖြင့် ခရီးစဉ်တင်ခြင်းနှင့် ရှာဖွေခြင်း' },
      { en: 'Auto-sort phone, WhatsApp & Viber numbers', my: 'Phone၊ WhatsApp၊ Viber နံပါတ်များ အလိုအလျောက် ခွဲထည့်ပေးသည်' },
      { en: 'Edit trip dates, check item safety & calculate parcel size', my: 'ရက်စွဲပြင်ခြင်း၊ ပစ္စည်းစစ်ဆေးခြင်းနှင့် အလေးချိန်တွက်ချက်ခြင်း' },
    ],
    accentGradient: 'from-blue-600 via-sky-600 to-indigo-600',
    visual: 'assistant',
    noteEn: 'Tip: Sign in to unlock the floating AI assistant and manage your trips.',
    noteMy: 'အကြံပြုချက် - AI လက်ထောက်နှင့် ခရီးစဉ်စီမံခန့်ခွဲမှု သုံးရန် အကောင့်ဝင်ပါ။',
  },
];

export const AppOnboardingModal: React.FC = () => {
  const { language, setLanguage } = useLanguage();
  const { isAuthenticated } = useAuth();
  const { openPostModal, openAuthModal, openSafetyModal, setActiveTab } = useTrips();

  const [isOpen, setIsOpen] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [mascotFailed, setMascotFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  const isBurmese = language === 'my';

  // Auto-open once for first-time visitors (skip on shared trip/cargo/admin deep links)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shouldShow = shouldAutoOpenOnboarding({
      hasSeen: hasCompletedOnboarding(),
      pathname: window.location.pathname,
      search: window.location.search,
    });
    if (!shouldShow) return;

    const timer = window.setTimeout(() => {
      setCurrentIndex(0);
      setIsOpen(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  // Allow replay from anywhere via custom event (e.g., How It Works page)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOpenEvent = () => {
      setCurrentIndex(0);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_ONBOARDING_EVENT, handleOpenEvent);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, handleOpenEvent);
  }, []);

  const handleDismiss = useCallback(() => {
    markOnboardingCompleted();
    setIsOpen(false);
  }, []);

  const handleNext = useCallback(() => {
    if (currentIndex < STEPS.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      handleDismiss();
    }
  }, [currentIndex, handleDismiss]);

  const handleBack = useCallback(() => {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard navigation + body scroll lock while open
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, handleDismiss, handleNext, handleBack]);

  useEffect(() => {
    if (isOpen && typeof window !== 'undefined' && window.innerWidth >= 768) {
      primaryBtnRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen, currentIndex]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (delta < -50) {
      handleNext();
    } else if (delta > 50) {
      handleBack();
    }
  };

  const handleSecondaryCta = () => {
    handleDismiss();
    if (isAuthenticated) {
      openPostModal();
    } else {
      openAuthModal();
    }
  };

  const handleViewSafety = () => {
    handleDismiss();
    openSafetyModal();
  };

  const handleBrowseStart = () => {
    handleDismiss();
    setActiveTab('browse');
  };

  if (!isOpen) return null;

  const step = STEPS[currentIndex];
  const isLastStep = currentIndex === STEPS.length - 1;
  const isFirstStep = currentIndex === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-step-title"
      data-testid="onboarding-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xs animate-fadeIn motion-reduce:animate-none"
    >
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full max-w-[440px] max-h-[90dvh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-scaleIn motion-reduce:animate-none"
      >
        {/* Top Hero Banner */}
        <div
          className={`relative px-5 pt-4 pb-6 bg-gradient-to-br ${step.accentGradient} text-white shrink-0 transition-colors duration-300`}
        >
          {/* Top bar: Language Switcher & Close */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div
              className="inline-flex items-center rounded-full bg-white/15 p-0.5 ring-1 ring-white/25"
              role="group"
              aria-label="Choose language"
            >
              <button
                type="button"
                data-testid="onboarding-lang-en"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  !isBurmese
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                data-testid="onboarding-lang-my"
                onClick={() => setLanguage('my')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isBurmese
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                မြန်မာ
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-white/85 tabular-nums">
                {currentIndex + 1} / {STEPS.length}
              </span>
              <button
                type="button"
                data-testid="onboarding-close-btn"
                onClick={handleDismiss}
                aria-label="Close introduction"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Step Visual */}
          <div className="flex flex-col items-center text-center">
            <div className="mb-3.5 h-20 flex items-center justify-center">
              {step.visual === 'brand' &&
                (!iconFailed ? (
                  <img
                    src={APP_ICON_URL}
                    alt="LuuKyone"
                    onError={() => setIconFailed(true)}
                    className="w-18 h-18 rounded-2xl shadow-lg ring-2 ring-white/30 object-cover bg-white"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-white/20 ring-1 ring-white/30 flex items-center justify-center shadow-lg">
                    <Plane className="w-8 h-8 text-white" />
                  </div>
                ))}

              {step.visual === 'routes' && (
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/18 ring-1 ring-white/25 flex items-center justify-center shadow-md">
                    <Search className="w-5 h-5 text-white" />
                  </div>
                  <div className="w-16 h-16 rounded-2xl bg-white/25 ring-1 ring-white/35 flex items-center justify-center shadow-lg">
                    <Plane className="w-7 h-7 text-white" />
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-white/18 ring-1 ring-white/25 flex items-center justify-center shadow-md">
                    <Calculator className="w-5 h-5 text-white" />
                  </div>
                </div>
              )}

              {step.visual === 'safety' && (
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/18 ring-1 ring-white/25 flex items-center justify-center shadow-md">
                    <Package className="w-5 h-5 text-white" />
                  </div>
                  <div className="w-16 h-16 rounded-2xl bg-white/25 ring-1 ring-white/35 flex items-center justify-center shadow-lg">
                    <ShieldCheck className="w-8 h-8 text-white" />
                  </div>
                </div>
              )}

              {step.visual === 'assistant' &&
                (!mascotFailed ? (
                  <img
                    src={MASCOT_IMAGE_URL}
                    alt="LuuKyone Assistant"
                    onError={() => setMascotFailed(true)}
                    className="w-24 h-24 object-contain drop-shadow-[0_10px_18px_rgba(15,23,42,0.35)]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-white/20 ring-1 ring-white/30 flex items-center justify-center shadow-lg">
                    <Sparkles className="w-8 h-8 text-white" />
                  </div>
                ))}
            </div>

            <p className="text-[11px] font-bold uppercase tracking-wider text-white/80 mb-1">
              {isBurmese ? step.eyebrowMy : step.eyebrowEn}
            </p>
            <h2
              id="onboarding-step-title"
              className="text-xl sm:text-[22px] font-extrabold tracking-tight leading-snug"
            >
              {isBurmese ? step.titleMy : step.titleEn}
            </h2>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 pt-5 pb-4 space-y-4">
          <p
            className={`text-slate-700 dark:text-slate-200 text-center ${
              isBurmese ? 'text-[13px] leading-[1.7]' : 'text-[13.5px] leading-relaxed'
            }`}
          >
            {isBurmese ? step.descMy : step.descEn}
          </p>

          <ul className="space-y-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 rounded-2xl p-3.5 sm:p-4">
            {step.highlights.map((item, idx) => (
              <li
                key={idx}
                className={`flex items-start gap-2.5 text-[12.5px] text-slate-700 dark:text-slate-200 ${
                  isBurmese ? 'leading-[1.6]' : 'leading-snug'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="w-3 h-3 stroke-[2.5]" />
                </span>
                <span>{isBurmese ? item.my : item.en}</span>
              </li>
            ))}
          </ul>

          {step.visual === 'safety' && (
            <div className="text-center">
              <button
                type="button"
                onClick={handleViewSafety}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {isBurmese ? 'လုံခြုံရေးစည်းကမ်း အပြည့်အစုံ ဖတ်ရန် →' : 'Read full safety guidelines →'}
              </button>
            </div>
          )}

          {step.noteEn && (
            <p className="text-[11.5px] leading-relaxed text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/50 rounded-xl px-3.5 py-2.5 text-center font-medium">
              {isBurmese ? step.noteMy : step.noteEn}
            </p>
          )}
        </div>

        {/* Fixed Footer Controls */}
        <div className="px-5 sm:px-6 pt-2 pb-5 border-t border-slate-100 dark:border-slate-800 space-y-3 shrink-0 bg-white dark:bg-slate-900">
          {/* Interactive step dots */}
          <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Tour steps">
            {STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={idx === currentIndex}
                aria-label={`Step ${idx + 1}: ${isBurmese ? s.titleMy : s.titleEn}`}
                onClick={() => setCurrentIndex(idx)}
                className={`h-2 rounded-full transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 ${
                  idx === currentIndex
                    ? 'w-7 bg-blue-600 dark:bg-blue-500'
                    : 'w-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600'
                }`}
              />
            ))}
          </div>

          {isLastStep ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleSecondaryCta}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                {isAuthenticated ? (
                  <>
                    <Plane className="w-3.5 h-3.5" />
                    <span>{isBurmese ? 'ခရီးစဉ်တင်မည်' : 'Post a Trip'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isBurmese ? 'အကောင့်ဝင်မည်' : 'Sign In for AI'}</span>
                  </>
                )}
              </button>
              <button
                ref={primaryBtnRef}
                type="button"
                data-testid="onboarding-finish-btn"
                onClick={handleBrowseStart}
                className="flex-1 min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                <span>{isBurmese ? 'စတင်အသုံးပြုမည်' : 'Browse Trips'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              {isFirstStep ? (
                <button
                  type="button"
                  data-testid="onboarding-skip-btn"
                  onClick={handleDismiss}
                  className="min-h-[44px] px-4 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  {isBurmese ? 'ကျော်မည်' : 'Skip'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleBack}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{isBurmese ? 'နောက်သို့' : 'Back'}</span>
                </button>
              )}
              <button
                ref={primaryBtnRef}
                type="button"
                data-testid="onboarding-next-btn"
                onClick={handleNext}
                className="flex-1 min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                <span>{isBurmese ? 'ရှေ့သို့' : 'Next'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
