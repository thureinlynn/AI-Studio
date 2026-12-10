import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTrips } from '../context/TripContext';
import { useLanguage } from '../context/LanguageContext';
import { formatDateDisplay, formatMemberSince, countCompletedTripsForTraveler, isDropOffDatePassed } from '../utils/tripUtils';
import { normalizeAvatarUrl, handleAvatarImageError, isGoogleVerifiedUser } from '../utils/userUtils';
import { compressImageToDataUrl } from '../utils/supabaseStorage';
import {
  DEFAULT_LUUKYONE_LOGO_URL,
  LUUKYONE_FACEBOOK_PAGE_URL,
  buildPaginationTokens,
  hasCargoPartnerSubscription,
  normalizeCargoLoginIdentifier,
  sanitizePhoneDialInput,
  applySanitizedDialPaste,
} from '../utils/partnerUtils';
import { GoogleVerifiedBadge } from './GoogleVerifiedBadge';
import {
  X,
  User,
  LogIn,
  UserPlus,
  LogOut,
  MessageCircle,
  Send,
  Phone,
  PhoneCall,
  Facebook,
  Luggage,
  Plus,
  ArrowRight,
  ExternalLink,
  Trash2,
  AlertCircle,
  Lock,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  Check,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Truck,
  Crown,
  Pencil,
} from 'lucide-react';

export const AuthModal: React.FC = () => {
  const {
    user,
    isAuthenticated,
    isAdmin,
    isCargo,
    cargoPartnerId,
    loginWithGoogle,
    loginWithFirebase,
    loginWithCargoCredentials,
    registerCargoServiceAccount,
    signUpWithFirebase,
    sendPasswordReset,
    logout,
    instantSignIn,
  } = useAuth();
  const {
    isAuthModalOpen,
    closeAuthModal,
    trips,
    cargoPartners,
    openTripDetail,
    openPartnerDetail,
    openCargoOwnerEditor,
    upsertPartnerLocally,
    openPostModal,
    deleteTrip,
    setActiveTab,
  } = useTrips();
  const { t } = useLanguage();

  const [accountType, setAccountType] = useState<'traveler' | 'cargo'>('traveler');
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Traveler sign up fields
  const [name, setName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [viber, setViber] = useState('');
  const [telegram, setTelegram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');

  // Cargo service sign up fields
  const [cargoName, setCargoName] = useState('');
  const [cargoCountry, setCargoCountry] = useState('Myanmar');
  const [cargoCity, setCargoCity] = useState('Yangon');
  const [cargoPhone, setCargoPhone] = useState('');
  const [cargoTagline, setCargoTagline] = useState('');
  const [cargoLogoUrl, setCargoLogoUrl] = useState(DEFAULT_LUUKYONE_LOGO_URL);
  const [isUploadingCargoLogo, setIsUploadingCargoLogo] = useState(false);
  const cargoLogoInputRef = useRef<HTMLInputElement>(null);

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [resetSentNotice, setResetSentNotice] = useState<string | null>(null);

  // Pagination for user profile trip history: 10 trips per page
  const ITEMS_PER_PAGE = 10;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
    if (isAuthModalOpen) {
      setAuthError(null);
      setResetSentNotice(null);
      setIsLoading(false);
      setIsGoogleLoading(false);
      setCargoLogoUrl(DEFAULT_LUUKYONE_LOGO_URL);
      setIsUploadingCargoLogo(false);
    }
  }, [user?.id, isAuthModalOpen]);

  const userTrips = useMemo(() => {
    if (!user || isCargo) return [];
    const all = trips.filter((t) => t.userId === user.id);
    const active = all.filter((t) => t.status === 'active' && !isDropOffDatePassed(t.lastDropOffDate));
    const past = all.filter((t) => t.status !== 'active' || isDropOffDatePassed(t.lastDropOffDate));
    return [...active, ...past];
  }, [user, isCargo, trips]);

  const activeCargoPartner = useMemo(() => {
    if (!isCargo || !cargoPartnerId) return null;
    return cargoPartners.find((p) => p.id.toLowerCase() === cargoPartnerId.toLowerCase()) || null;
  }, [isCargo, cargoPartnerId, cargoPartners]);

  const handleGoogleSignIn = async () => {
    if (accountType !== 'traveler') return;
    setAuthError(null);
    setResetSentNotice(null);
    setIsGoogleLoading(true);
    try {
      const result = await loginWithGoogle();
      if (result.success) {
        closeAuthModal();
      } else {
        setAuthError(result.error || 'Failed to sign in with Google.');
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to sign in with Google.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetSentNotice(null);

    if (accountType === 'cargo') {
      const norm = normalizeCargoLoginIdentifier(email);
      if (norm.kind === 'invalid') {
        setAuthError(norm.error || 'Please enter a valid Cargo Service email address or username.');
        return;
      }
      if (!password) {
        setAuthError('Please enter both login email/username and password.');
        return;
      }

      setIsLoading(true);
      const result = await loginWithCargoCredentials(norm.value, password);
      setIsLoading(false);
      if (result.success) {
        if (result.partner) {
          upsertPartnerLocally(result.partner);
          closeAuthModal();
          openPartnerDetail(result.partner.id);
        } else {
          closeAuthModal();
        }
      } else {
        setAuthError(result.error || 'Invalid cargo service email/username or password.');
      }
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setAuthError('Please enter both email and password.');
      return;
    }

    setIsLoading(true);

    const result = await loginWithFirebase(cleanEmail, password);
    setIsLoading(false);

    if (result.success) {
      closeAuthModal();
    } else {
      setAuthError(result.error || 'Failed to sign in.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetSentNotice(null);

    const cleanEmail = email.trim().toLowerCase();
    if (accountType === 'cargo') {
      if (!cargoName.trim()) {
        setAuthError('Please enter your Cargo Service business name.');
        return;
      }
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
        setAuthError('Please enter a valid Cargo Service email address.');
        return;
      }
      if (!password || password.length < 8) {
        setAuthError('Password must be at least 8 characters long.');
        return;
      }

      setIsLoading(true);
      const result = await registerCargoServiceAccount({
        name: cargoName.trim(),
        email: cleanEmail,
        password,
        country: cargoCountry.trim() || 'Myanmar',
        city: cargoCity.trim() || 'Yangon',
        phone: sanitizePhoneDialInput(cargoPhone),
        whatsapp: sanitizePhoneDialInput(cargoPhone),
        tagline: cargoTagline.trim() || 'International Cargo & Forwarding Service',
        logoUrl: cargoLogoUrl || DEFAULT_LUUKYONE_LOGO_URL,
      });
      setIsLoading(false);

      if (result.success) {
        if (result.partner) {
          upsertPartnerLocally(result.partner);
          closeAuthModal();
          openPartnerDetail(result.partner.id);
        } else {
          closeAuthModal();
        }
      } else {
        setAuthError(result.error || 'Failed to create Cargo Service account.');
      }
      return;
    }

    if (!name.trim()) {
      setAuthError('Please enter your full name.');
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }

    if (!password || password.length < 6) {
      setAuthError('Password must be at least 6 characters long.');
      return;
    }

    setIsLoading(true);
    const result = await signUpWithFirebase(cleanEmail, password, {
      name: name.trim(),
      whatsapp: whatsapp.trim(),
      viber: viber.trim(),
      telegram: telegram.trim(),
      facebook: facebook.trim(),
      phone: phone.trim(),
      bio: bio.trim(),
    });
    setIsLoading(false);

    if (result.success) {
      closeAuthModal();
    } else {
      setAuthError(result.error || 'Failed to create account.');
    }
  };

  const handlePasswordReset = async () => {
    if (accountType === 'cargo') {
      setAuthError(null);
      setResetSentNotice(
        'Cargo Service password resets are handled by LuuKyone Admin or through our official Facebook page.'
      );
      return;
    }
    if (!email.trim()) {
      setAuthError('Please enter your email above to receive a password reset link.');
      return;
    }
    setAuthError(null);
    setIsLoading(true);
    const result = await sendPasswordReset(email);
    setIsLoading(false);
    if (result.success) {
      setResetSentNotice(`Password reset link sent to ${email.trim()}. Please check your inbox.`);
    } else {
      setAuthError(result.error || 'Could not send reset email.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(userTrips.length / ITEMS_PER_PAGE));

  useEffect(() => {
    setCurrentPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedUserTrips = userTrips.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const paginationTokens = useMemo(
    () => buildPaginationTokens(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const completedUserTrips = user && !isCargo ? countCompletedTripsForTraveler(trips, { name: user.name, userId: user.id }) : 0;

  if (!isAuthModalOpen) return null;

  const modalTitle = isAuthenticated
    ? isCargo
      ? 'Cargo Service Account'
      : 'Traveler Profile'
    : accountType === 'cargo'
    ? mode === 'signin'
      ? 'Cargo Service Sign In'
      : 'Create Cargo Service Account'
    : mode === 'signin'
    ? 'Sign In to LuuKyone'
    : 'Create Traveler Account';

  const hasCargoSubscription = hasCargoPartnerSubscription(activeCargoPartner);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                isCargo || (!isAuthenticated && accountType === 'cargo')
                  ? 'bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300'
                  : 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
              }`}
            >
              {isCargo || (!isAuthenticated && accountType === 'cargo') ? (
                <Truck className="w-4 h-4 stroke-[2.2]" />
              ) : (
                <User className="w-4 h-4 stroke-[2.2]" />
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{modalTitle}</h3>
          </div>
          <button
            onClick={closeAuthModal}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-6 space-y-5 flex-1">
          {isAuthenticated && user && isCargo ? (
            /* Logged-in Cargo Service Account Portal */
            <div className="space-y-5 text-sm">
              <div className="flex items-center gap-3.5 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700">
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-800 flex items-center justify-center ring-2 ring-sky-300 dark:ring-sky-700/60 shrink-0 overflow-hidden shadow-xs p-1">
                  <img
                    src={activeCargoPartner?.logoUrl || user.avatarUrl || DEFAULT_LUUKYONE_LOGO_URL}
                    alt={activeCargoPartner?.name || user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded-xl"
                    onError={(e) => handleAvatarImageError(e, user.id)}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="font-bold text-slate-900 dark:text-white truncate text-base">
                      {activeCargoPartner?.name || user.name}
                    </h4>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                      <Truck className="w-3 h-3" />
                      <span>Cargo Service</span>
                    </span>
                    {hasCargoSubscription ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                        <Crown className="w-3 h-3" />
                        <span>Cargo Partner</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                        Free Plan
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                    {user.email}
                  </div>
                  {activeCargoPartner?.tagline && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {activeCargoPartner.tagline}
                    </div>
                  )}
                </div>
              </div>

              {/* Subscription & Permissions Summary */}
              {hasCargoSubscription ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                  <Crown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Cargo Partner Subscription Active</p>
                    <p className="text-[11px] opacity-90">
                      All Cargo Service tools—including adding and editing Freight Modes &amp; Schedules—are unlocked for your account.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">Cargo Partner Subscription Required for Freight Modes &amp; Schedule</p>
                      <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                        You can update your company details, regions, branches, contacts, and announcements anytime. To unlock Freight Modes &amp; Schedules, subscribe to Cargo Partner via our Facebook page.
                      </p>
                    </div>
                  </div>
                  <a
                    href={LUUKYONE_FACEBOOK_PAGE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3 bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2"
                  >
                    <Facebook className="w-3.5 h-3.5 fill-current" />
                    <span>Contact Facebook Page for Cargo Partner Subscription</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {/* Quick Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="cargo-portal-edit-btn"
                  onClick={() => {
                    closeAuthModal();
                    openCargoOwnerEditor(activeCargoPartner);
                  }}
                  className="py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl transition-colors shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Business Info</span>
                </button>
                {cargoPartnerId && (
                  <button
                    type="button"
                    data-testid="cargo-portal-view-btn"
                    onClick={() => {
                      closeAuthModal();
                      openPartnerDetail(cargoPartnerId);
                    }}
                    className="py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View Public Page</span>
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    closeAuthModal();
                  }}
                  className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('authSignOut')}</span>
                </button>
                <button
                  type="button"
                  onClick={closeAuthModal}
                  className="px-4 py-2 bg-slate-900 dark:bg-slate-700 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          ) : isAuthenticated && user ? (
            /* Logged-in Traveler Profile View */
            <div className="space-y-5 text-sm">
              {/* Profile Card */}
              <div className="flex items-center gap-3.5 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700">
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-800 flex items-center justify-center ring-2 ring-blue-300 dark:ring-blue-700/60 shrink-0 overflow-hidden shadow-xs">
                  <img
                    src={normalizeAvatarUrl(user.avatarUrl, user.id, user)}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => handleAvatarImageError(e, user.id)}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="font-bold text-slate-900 dark:text-white truncate text-base">{user.name}</h4>
                    {isGoogleVerifiedUser(user) && <GoogleVerifiedBadge />}
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Admin</span>
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">{user.email}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('detailMemberSince')} {formatMemberSince(user.createdAt || user.memberSince)}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 font-medium">
                    {userTrips.length} {userTrips.length === 1 ? 'trip listed' : 'trips listed'} · {completedUserTrips} {t('cardTripsCompleted')}
                  </div>
                </div>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    closeAuthModal();
                    setActiveTab('admin');
                  }}
                  className="w-full py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Open Admin Console</span>
                </button>
              )}

              {/* Saved Contact Channels */}
              <div className="space-y-2 text-xs">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block uppercase tracking-wider text-[10px]">
                  Your Saved Contact Channels:
                </span>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-1.5 text-slate-700 dark:text-slate-300 font-mono border border-slate-100 dark:border-slate-700">
                  {user.contacts?.whatsapp ? (
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>WhatsApp: {user.contacts.whatsapp}</span>
                    </div>
                  ) : null}
                  {user.contacts?.telegram ? (
                    <div className="flex items-center gap-2">
                      <Send className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
                      <span>Telegram: @{user.contacts.telegram}</span>
                    </div>
                  ) : null}
                  {(user.contacts as any)?.facebook ? (
                    <div className="flex items-center gap-2">
                      <Facebook className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>Facebook: {(user.contacts as any).facebook}</span>
                    </div>
                  ) : null}
                  {user.contacts?.viber ? (
                    <div className="flex items-center gap-2">
                      <PhoneCall className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                      <span>Viber: {user.contacts.viber}</span>
                    </div>
                  ) : null}
                  {user.contacts?.phone ? (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300 shrink-0" />
                      <span>Phone: {user.contacts.phone}</span>
                    </div>
                  ) : null}
                  {!user.contacts?.whatsapp && !user.contacts?.telegram && !user.contacts?.viber && !(user.contacts as any)?.facebook && !user.contacts?.phone && (
                    <span className="text-slate-400 dark:text-slate-500 font-sans italic">No direct channels saved</span>
                  )}
                </div>
              </div>

              {/* Trip Created History */}
              <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Luggage className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h5 className="font-bold text-slate-900 dark:text-white text-xs">
                      Active Trips
                    </h5>
                    {totalPages > 1 && (
                      <span className="text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full tabular-nums">
                        Page {currentPage} of {totalPages}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeAuthModal();
                      openPostModal();
                    }}
                    className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Post Trip</span>
                  </button>
                </div>

                {userTrips.length === 0 ? (
                  <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400 text-xs">
                    {t('authNoTripsYet')}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      {paginatedUserTrips.map((trip) => {
                        const isActive = trip.status === 'active' && !isDropOffDatePassed(trip.lastDropOffDate);

                        return (
                          <div
                            key={trip.id}
                            className={`p-3 rounded-2xl border transition-colors text-xs flex items-center justify-between gap-3 ${
                              isActive
                                ? 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 border-slate-200/90 dark:border-slate-700'
                                : 'bg-slate-50/70 dark:bg-slate-800/40 hover:bg-slate-100/80 dark:hover:bg-slate-700/50 border-slate-200/70 dark:border-slate-700/70 opacity-85'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className={`flex items-center gap-1.5 ${isActive ? 'font-bold text-slate-900 dark:text-white' : 'font-semibold text-slate-800 dark:text-slate-200'}`}>
                                <span className="truncate">{trip.departureCity}</span>
                                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">{trip.arrivalCity}</span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                                <span>Drop-off: {formatDateDisplay(trip.lastDropOffDate)}</span>
                                <span>·</span>
                                <span
                                  className={`font-semibold ${
                                    isActive
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : trip.status === 'fully_booked'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : isDropOffDatePassed(trip.lastDropOffDate)
                                      ? 'text-slate-500 dark:text-slate-400'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {isActive
                                    ? t('statusActive')
                                    : trip.status === 'fully_booked'
                                    ? t('statusBooked')
                                    : isDropOffDatePassed(trip.lastDropOffDate)
                                    ? 'Drop-off Closed'
                                    : t('statusCompleted')}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  closeAuthModal();
                                  openTripDetail(trip.id);
                                }}
                                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 transition-colors cursor-pointer"
                                title="View Trip"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTrip(trip.id)}
                                className="p-1.5 text-rose-600 dark:text-rose-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg border border-rose-200 dark:border-rose-900/60 transition-colors cursor-pointer"
                                title="Delete Trip"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {totalPages > 1 && (
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs w-full max-w-full">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums text-center sm:text-left">
                          Showing {startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, userTrips.length)} of {userTrips.length} trips
                        </span>

                        <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 w-full sm:w-auto max-w-full">
                          <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            className="px-2 sm:px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-0.5 sm:gap-1 cursor-pointer font-semibold text-xs shrink-0"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Prev</span>
                          </button>

                          <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
                            {paginationTokens.map((token, idx) =>
                              token === 'ellipsis' ? (
                                <span
                                  key={`ellipsis-${idx}`}
                                  aria-hidden="true"
                                  className="px-1 text-slate-400 dark:text-slate-500 select-none text-xs"
                                >
                                  …
                                </span>
                              ) : (
                                <button
                                  key={token}
                                  type="button"
                                  onClick={() => setCurrentPage(token)}
                                  aria-current={currentPage === token ? 'page' : undefined}
                                  className={`min-w-[1.75rem] h-7 px-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center tabular-nums shrink-0 ${
                                    currentPage === token
                                      ? 'bg-blue-600 text-white shadow-xs'
                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700'
                                  }`}
                                >
                                  {token}
                                </button>
                              )
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            disabled={currentPage === totalPages}
                            className="px-2 sm:px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-0.5 sm:gap-1 cursor-pointer font-semibold text-xs shrink-0"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    closeAuthModal();
                  }}
                  className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('authSignOut')}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      closeAuthModal();
                      openPostModal();
                    }}
                    className="px-3.5 py-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm cursor-pointer flex items-center gap-1 border border-blue-400/30"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>{t('navPost')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={closeAuthModal}
                    className="px-4 py-2 bg-slate-900 dark:bg-slate-700 text-white rounded-xl text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Sign In / Register Tabs */
            <div className="space-y-4">
              {/* Account Type Switcher: Traveler vs Cargo Service */}
              <div
                className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80"
                role="tablist"
                aria-label="Account Type"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountType === 'traveler'}
                  data-testid="auth-account-type-traveler"
                  onClick={() => {
                    setAccountType('traveler');
                    setAuthError(null);
                    setResetSentNotice(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    accountType === 'traveler'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Traveler</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={accountType === 'cargo'}
                  data-testid="auth-account-type-cargo"
                  onClick={() => {
                    setAccountType('cargo');
                    setAuthError(null);
                    setResetSentNotice(null);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    accountType === 'cargo'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Cargo Service</span>
                </button>
              </div>

              {/* Mode Tab selector (Sign In / Create Account) */}
              <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
                <button
                  type="button"
                  data-testid="auth-mode-signin"
                  onClick={() => {
                    setMode('signin');
                    setAuthError(null);
                    setResetSentNotice(null);
                  }}
                  className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  data-testid="auth-mode-register"
                  onClick={() => {
                    setMode('register');
                    setAuthError(null);
                    setResetSentNotice(null);
                  }}
                  className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{accountType === 'cargo' ? 'Register Cargo' : 'Create Account'}</span>
                </button>
              </div>

              {/* Error Banner */}
              {authError && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl text-rose-800 dark:text-rose-200 text-xs space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                    <span className="leading-relaxed">{authError}</span>
                  </div>
                  {accountType === 'traveler' && authError.includes('Firebase Email/Password provider is not yet enabled') && (
                    <div className="pt-2 border-t border-rose-200/70 dark:border-rose-900/60 flex flex-col gap-2">
                      <p className="text-[11px] text-rose-700 dark:text-rose-300">
                        Tip: You can use Instant Sign-In to test all listing and community features immediately without waiting:
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          instantSignIn(email || 'traveler@luukyone.com', name || 'Traveler');
                          closeAuthModal();
                        }}
                        className="w-full py-2 bg-gradient-to-r from-amber-600 via-amber-700 to-amber-600 hover:from-amber-700 hover:to-amber-800 text-white font-bold text-xs rounded-xl transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Instant Sign-In (Continue with local session)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Password Reset / Info Notice */}
              {resetSentNotice && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-2">
                  <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{resetSentNotice}</span>
                </div>
              )}

              {/* Google Sign-In ONLY for Traveler accounts (NEVER for Cargo Service accounts) */}
              {accountType === 'traveler' && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isLoading || isGoogleLoading}
                    className="w-full py-2.5 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 font-semibold text-xs rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                  >
                    {isGoogleLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-600 dark:text-slate-300" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.3 0 6.08-1.09 8.11-2.95l-3.88-3.05c-1.1.74-2.51 1.18-4.23 1.18-3.25 0-6.01-2.2-7-5.16H1.01v3.14C3.05 21.2 7.21 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5 14.02c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.16H1.01C.37 7.45 0 8.9 0 10.45c0 1.55.37 3 .99 4.29l4.01-3.14v2.42Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.01 6.86l3.99 3.1C5.99 6.95 8.75 4.75 12 4.75Z"
                        />
                      </svg>
                    )}
                    <span>{isGoogleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="shrink-0 mx-3 text-[11px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                      or continue with email
                    </span>
                    <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  </div>
                </>
              )}

              {accountType === 'cargo' && (
                <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/60 text-[11px] text-sky-900 dark:text-sky-200 leading-relaxed">
                  {mode === 'signin'
                    ? 'Cargo Service accounts sign in with their registered email or admin-assigned username and password to manage business profiles, branches, contacts, and updates.'
                    : 'Create a Cargo Service account using email and password only. New accounts can edit all business info except Freight Mode & Schedule (requires a Cargo Partner subscription via our Facebook page).'}
                </div>
              )}

              {mode === 'signin' ? (
                /* Sign In Form */
                <form noValidate onSubmit={handleSignIn} className="space-y-3.5 text-xs pt-1">
                  {accountType === 'traveler' && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Sign in with your account credentials to post trips and manage your community listings.
                    </p>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {accountType === 'cargo' ? 'Email or Username *' : 'Email Address *'}
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type={accountType === 'cargo' ? 'text' : 'email'}
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={
                          accountType === 'cargo'
                            ? 'dispatch@yourcargo.com or cargo_username'
                            : 'traveler@example.com'
                        }
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700 dark:text-slate-300">
                        Password *
                      </label>
                      <button
                        type="button"
                        onClick={handlePasswordReset}
                        className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-9 pr-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {accountType === 'cargo' && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                      <span>Want to unlock Freight Modes &amp; Schedules?</span>
                      <a
                        href={LUUKYONE_FACEBOOK_PAGE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#1877F2] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Facebook Page</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading || isGoogleLoading}
                    className={`w-full py-2.5 text-white font-bold text-xs rounded-xl transition-all cursor-pointer shadow-sm mt-2 flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                      accountType === 'cargo'
                        ? 'bg-sky-600 hover:bg-sky-700'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    <span>
                      {isLoading
                        ? 'Signing In...'
                        : accountType === 'cargo'
                        ? 'Sign In as Cargo Service'
                        : 'Sign in'}
                    </span>
                  </button>
                </form>
              ) : accountType === 'cargo' ? (
                /* Cargo Service Email Registration Form (No Social Login) */
                <form noValidate onSubmit={handleRegister} className="space-y-3 text-xs pt-1">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Cargo Service Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={cargoName}
                      onChange={(e) => setCargoName(e.target.value)}
                      placeholder="e.g. Golden Wing Express Cargo"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Business Login Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="dispatch@yourcargo.com"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Password * (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a secure password (8+ chars)"
                        className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Primary Country
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={cargoCountry}
                        onChange={(e) => setCargoCountry(e.target.value)}
                        placeholder="Myanmar"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Headquarters City
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={cargoCity}
                        onChange={(e) => setCargoCity(e.target.value)}
                        placeholder="Yangon"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Phone / WhatsApp
                      </label>
                      <input
                        type="text"
                        inputMode="tel"
                        value={cargoPhone}
                        onKeyDown={(e) => {
                          if ((e.key === ' ' || e.code === 'Space') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                            e.preventDefault();
                          }
                        }}
                        onPaste={(e) => {
                          const pasted =
                            e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
                          if (!pasted) return;
                          e.preventDefault();
                          const inputEl = e.currentTarget;
                          const { nextValue, nextCaretPos } = applySanitizedDialPaste(
                            cargoPhone,
                            pasted,
                            inputEl.selectionStart,
                            inputEl.selectionEnd
                          );
                          setCargoPhone(nextValue);
                          requestAnimationFrame(() => {
                            try {
                              inputEl.setSelectionRange(nextCaretPos, nextCaretPos);
                            } catch {}
                          });
                        }}
                        onChange={(e) => setCargoPhone(sanitizePhoneDialInput(e.target.value))}
                        placeholder="+959..."
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Short Tagline
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={cargoTagline}
                        onChange={(e) => setCargoTagline(e.target.value)}
                        placeholder="Door-to-door cargo forwarding"
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
                        <img
                          src={cargoLogoUrl || DEFAULT_LUUKYONE_LOGO_URL}
                          alt="Cargo service logo preview"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          Cargo Service Logo (optional)
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {cargoLogoUrl === DEFAULT_LUUKYONE_LOGO_URL
                            ? 'Defaults to LuuKyone Logo until you upload yours.'
                            : 'Custom logo ready to upload.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {cargoLogoUrl !== DEFAULT_LUUKYONE_LOGO_URL && (
                        <button
                          type="button"
                          onClick={() => setCargoLogoUrl(DEFAULT_LUUKYONE_LOGO_URL)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                      <div
                        className={`relative overflow-hidden inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors cursor-pointer select-none ${
                          isUploadingCargoLogo ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        <span className="pointer-events-none">{isUploadingCargoLogo ? 'Attaching...' : 'Attach Logo'}</span>
                        <input
                          ref={cargoLogoInputRef}
                          type="file"
                          accept="image/*"
                          disabled={isUploadingCargoLogo}
                          aria-label="Attach cargo service logo during registration"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                          onChange={async (e) => {
                            const inputEl = e.currentTarget;
                            const file = inputEl.files?.[0];
                            if (!file) {
                              inputEl.value = '';
                              return;
                            }
                            if (file.size >= 15 * 1024 * 1024) {
                              setAuthError('Logo image file size must be smaller than 15 MB.');
                              inputEl.value = '';
                              return;
                            }
                            setAuthError(null);
                            setIsUploadingCargoLogo(true);
                            try {
                              const compressed = await compressImageToDataUrl(file);
                              setCargoLogoUrl(compressed);
                            } catch (err: any) {
                              setAuthError(err?.message || 'Could not attach selected logo image.');
                            } finally {
                              setIsUploadingCargoLogo(false);
                              inputEl.value = '';
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span>
                      Freight Mode &amp; Schedule requires a <strong>Cargo Partner</strong> subscription.
                    </span>
                    <a
                      href={LUUKYONE_FACEBOOK_PAGE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-[#1877F2] hover:underline shrink-0 inline-flex items-center gap-1"
                    >
                      <span>Facebook</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || isUploadingCargoLogo}
                    className="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl transition-all cursor-pointer shadow-sm mt-2 flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Truck className="w-4 h-4" />
                    )}
                    <span>{isLoading ? 'Creating Cargo Account...' : 'Create Cargo Service Account'}</span>
                  </button>
                </form>
              ) : (
                /* Traveler Registration Form */
                <form noValidate onSubmit={handleRegister} className="space-y-3 text-xs pt-1">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Maya Lin"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. maya@example.com"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Password * (min 6 characters)</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a secure password"
                        className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Direct Contact Channels */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <span className="font-semibold text-slate-500 dark:text-slate-400 block text-[11px]">
                      Direct Contact Handles (For senders to reach you):
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="WhatsApp (+66...)"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        value={telegram}
                        onChange={(e) => setTelegram(e.target.value)}
                        placeholder="Telegram (@handle)"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        value={facebook}
                        onChange={(e) => setFacebook(e.target.value)}
                        placeholder="Facebook Link / User"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        value={viber}
                        onChange={(e) => setViber(e.target.value)}
                        placeholder="Viber (+95...)"
                        className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Phone Number (+66 / +95...)"
                        className="sm:col-span-2 w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Bio / Travel Frequency</label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="e.g. Flying Bangkok to Yangon twice a month. Happy to take documents or snacks."
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || isGoogleLoading}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition-all cursor-pointer shadow-sm mt-2 flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    <span>{isLoading ? 'Creating Account...' : 'Register Account'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
