import React, { useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useTrips } from '../context/TripContext';
import {
  Settings,
  Sun,
  Moon,
  Monitor,
  Globe,
  Scale,
  DollarSign,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  ExternalLink,
  Info,
  Sliders,
  Sparkles,
  Smartphone,
  User,
  KeyRound,
  Trash2,
  RefreshCw,
  BookOpen,
  Loader2,
  WifiOff,
  ArrowUpCircle,
} from 'lucide-react';
import { getProxiedImageUrl } from '../utils/adUtils';
import { compressImageToDataUrl } from '../utils/supabaseStorage';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';
import { useAuth } from '../context/AuthContext';
import { openOnboardingTour } from '../utils/onboardingUtils';
import {
  APP_VERSION,
  applyAppUpdateAndReload,
  checkForAppUpdate,
  clearAppCache,
  type VersionCheckResult,
} from '../utils/appMaintenance';

export const SettingsView: React.FC = () => {
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const {
    weightUnit,
    setWeightUnit,
    currency,
    setCurrency,
    resetFilters,
    openSafetyModal,
    openConfirmDialog,
    removeUserTripsLocally,
    setActiveTab,
    closeTripDetail,
    closePartnerDetail,
  } = useTrips();
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const { user, isAuthenticated, firebaseUser, updatePassword, updateUserAvatar, deleteAccount, isAdmin, isCargo } = useAuth();
  const isGoogleUser =
    user?.authProvider === 'google' ||
    user?.isGoogleVerified ||
    (firebaseUser?.providerData &&
      firebaseUser.providerData.some((p) => p?.providerId === 'google.com'));

  const [clearMessage, setClearMessage] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [avatarInput, setAvatarInput] = useState(user?.avatarUrl || '');
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [isCheckingVersion, setIsCheckingVersion] = useState(false);
  const [versionResult, setVersionResult] = useState<VersionCheckResult | null>(null);
  const [isClearingAppCache, setIsClearingAppCache] = useState(false);
  const [appCacheNotice, setAppCacheNotice] = useState<string | null>(null);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) {
      inputEl.value = '';
      return;
    }
    if (file.size >= 15 * 1024 * 1024) {
      setAvatarError('Image file size must be less than 15 MB.');
      inputEl.value = '';
      return;
    }
    setAvatarError(null);
    setAvatarSuccess(null);
    try {
      const compressed = await compressImageToDataUrl(file, 320, 120_000);
      setAvatarInput(compressed);
    } catch (err: any) {
      setAvatarError(err?.message || 'Unable to attach selected image file.');
    } finally {
      inputEl.value = '';
    }
  };

  const handleClearFilters = () => {
    resetFilters();
    setClearMessage(t('settingsClearSuccess'));
    setTimeout(() => {
      setClearMessage(null);
    }, 3000);
  };

  const handleCheckVersion = async () => {
    if (isCheckingVersion) return;
    setIsCheckingVersion(true);
    setAppCacheNotice(null);
    try {
      const result = await checkForAppUpdate();
      setVersionResult(result);
    } finally {
      setIsCheckingVersion(false);
    }
  };

  const handleClearAppCache = async () => {
    if (isClearingAppCache) return;
    setIsClearingAppCache(true);
    setVersionResult(null);
    try {
      const { clearedBrowserCaches } = await clearAppCache();
      resetFilters();
      setAppCacheNotice(
        clearedBrowserCaches > 0
          ? `Cache cleared (${clearedBrowserCaches} offline cache bucket${clearedBrowserCaches === 1 ? '' : 's'} & temporary search data). Your login and preferences were kept.`
          : 'Temporary cache and saved search data cleared. Your login and preferences were kept.'
      );
    } finally {
      setIsClearingAppCache(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!isAuthenticated) {
      setPasswordError(t('passwordLoginRequired'));
      return;
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill in all password fields.');
      return;
    }

    const minPasswordLen = isCargo ? 8 : 6;
    if (newPassword.length < minPasswordLen) {
      setPasswordError(
        isCargo
          ? 'New password must be at least 8 characters long for Cargo Service accounts.'
          : 'New password must be at least 6 characters long.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    const res = await updatePassword(currentPassword, newPassword);
    setIsUpdatingPassword(false);

    if (res.success) {
      setPasswordSuccess(t('passwordSuccessMsg'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordSuccess(null), 4000);
    } else {
      setPasswordError(res.error || 'Failed to update password.');
    }
  };

  const handleRequestDeleteAccount = () => {
    if (!isAuthenticated || !user) return;
    setDeleteAccountError(null);
    openConfirmDialog({
      title: 'Delete Account Permanently',
      message: `Are you sure you want to delete your account (${user.email || user.name})? This will permanently erase your profile and all your posted trips from our database. This action cannot be undone.`,
      confirmLabel: 'Delete Account',
      variant: 'danger',
      onConfirm: async () => {
        setIsDeletingAccount(true);
        setDeleteAccountError(null);
        const res = await deleteAccount();
        setIsDeletingAccount(false);
        if (res.success) {
          if (res.deletedUserId) {
            removeUserTripsLocally(res.deletedUserId);
          }
          setActiveTab('browse');
        } else {
          setDeleteAccountError(res.error || 'Failed to delete your account.');
        }
      },
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex items-center gap-3.5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 shadow-xs border border-blue-100 dark:border-blue-900/50">
          <Settings className="w-6 h-6 stroke-[2]" />
        </div>
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('settingsTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {t('settingsSubtitle')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card: Profile Photo / Avatar (Admin Only) */}
        {isAdmin && isAuthenticated && user && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5 md:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Profile Photo &amp; Avatar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload an image file (&lt; 5MB) or paste an image address URL for your traveler profile.
                  </p>
                </div>
              </div>
            </div>

            {avatarError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium text-xs">
                {avatarError}
              </div>
            )}

            {avatarSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 font-medium text-xs">
                {avatarSuccess}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
              <label
                htmlFor="settings-avatar-file-input"
                className="w-20 h-20 rounded-2xl bg-slate-100 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center relative cursor-pointer group shadow-xs"
                title="Click to upload profile photo"
              >
                {avatarInput.trim() ? (
                  <img
                    key={avatarInput.slice(0, 128)}
                    src={getProxiedImageUrl(avatarInput)}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-slate-400" />
                )}
                <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                  Upload
                </div>
              </label>

              <div className="flex-1 w-full space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="settings-avatar-file-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Image Address URL or Upload Image
                    </label>
                    <div className="relative overflow-hidden inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 cursor-pointer select-none">
                      <span className="pointer-events-none">Browse File</span>
                      <input
                        id="settings-avatar-file-input"
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/*"
                        aria-label="Upload profile photo image"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        onChange={handleAvatarFileSelected}
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    maxLength={500000}
                    value={avatarInput}
                    onChange={(e) => setAvatarInput(e.target.value)}
                    placeholder="https://... or attach image file"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSavingAvatar}
                    onClick={async () => {
                      setAvatarError(null);
                      setAvatarSuccess(null);
                      setIsSavingAvatar(true);
                      try {
                        await updateUserAvatar(avatarInput);
                        setAvatarSuccess('Profile photo updated successfully!');
                        setTimeout(() => setAvatarSuccess(null), 3000);
                      } catch (err: any) {
                        setAvatarError(err?.message || 'Failed to update profile photo.');
                      } finally {
                        setIsSavingAvatar(false);
                      }
                    }}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSavingAvatar ? 'Saving...' : 'Save Profile Photo'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Card: Admin Console Button (Admin Only, directly after profile picture upload) */}
        {isAdmin && isAuthenticated && user && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-indigo-200/80 dark:border-indigo-900/60 shadow-xs md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-900/50">
                <ShieldCheck className="w-4.5 h-4.5" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('adminConsoleTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
                  {t('adminConsoleSubtitle')}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="settings-admin-console-btn"
              onClick={() => {
                closeTripDetail();
                closePartnerDetail();
                setActiveTab('admin');
              }}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t('navAdmin')}</span>
            </button>
          </section>
        )}

        {/* Card 1: Appearance & Theme (Dark Mode) */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Sun className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('settingsAppearance')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('settingsThemeDesc')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-1">
            {/* Light Mode */}
            <button
              onClick={() => setTheme('light')}
              className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all cursor-pointer ${
                theme === 'light'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 font-bold ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Sun className="w-5 h-5 mb-1 text-amber-500" />
              <span className="text-xs">{t('themeLight')}</span>
            </button>

            {/* Dark Mode */}
            <button
              onClick={() => setTheme('dark')}
              className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all cursor-pointer ${
                theme === 'dark'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 font-bold ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Moon className="w-5 h-5 mb-1 text-indigo-400" />
              <span className="text-xs">{t('themeDark')}</span>
            </button>

            {/* System Default */}
            <button
              onClick={() => setTheme('system')}
              className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all cursor-pointer ${
                theme === 'system'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 font-bold ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              <Monitor className="w-5 h-5 mb-1 text-slate-400" />
              <span className="text-xs">{t('themeSystem')}</span>
            </button>
          </div>
        </section>

        {/* Card 2: Language & Region Switcher */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('settingsLanguage')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('settingsLangDesc')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
            {[
              { code: 'en', label: 'English', sub: 'United States' },
              { code: 'my', label: 'မြန်မာ', sub: 'Burmese' },
              { code: 'zh', label: '中文', sub: 'Mandarin' },
              { code: 'ar', label: 'العربية', sub: 'Arabic' },
              { code: 'es', label: 'Español', sub: 'Spanish' },
              { code: 'de', label: 'Deutsch', sub: 'German' },
              { code: 'fr', label: 'Français', sub: 'French' },
              { code: 'it', label: 'Italiano', sub: 'Italian' },
              { code: 'ja', label: '日本語', sub: 'Japanese' },
              { code: 'ko', label: '한국어', sub: 'Korean' },
              { code: 'hi', label: 'हिन्दी', sub: 'Hindi' },
              { code: 'th', label: 'ไทย', sub: 'Thai' },
            ].map((lang) => {
              const isSelected = language === lang.code;
              return (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.code as any)}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-blue-950 dark:text-blue-200 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-bold text-xs block truncate">{lang.label}</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">{lang.sub}</span>
                  </div>
                  {isSelected && (
                    <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 ml-1" />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Card 3: Units & Display Preferences */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('settingsUnits')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('settingsWeightDesc')}
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            {/* Weight unit toggle */}
            <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700/60">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('settingsWeightUnit')}
              </span>
              <div className="flex items-center bg-white dark:bg-slate-700 p-0.5 rounded-xl border border-slate-200 dark:border-slate-600 text-xs">
                <button
                  onClick={() => setWeightUnit('kg')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer font-bold ${
                    weightUnit === 'kg'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  kg
                </button>
                <button
                  onClick={() => setWeightUnit('lb')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer font-bold ${
                    weightUnit === 'lb'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  lbs
                </button>
              </div>
            </div>

            {/* Currency reference */}
            <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-700/60">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {t('settingsCurrency')}
              </span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as any)}
                className="px-2.5 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <option value="USD">USD ($)</option>
                <option value="MMK">MMK (Ks)</option>
                <option value="THB">THB (฿)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Card 4: Data, Safety & Clear Cache */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('settingsDataPrivacy')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('settingsClearCacheDesc')}
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <button
              onClick={handleClearFilters}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 transition-colors text-xs text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-slate-500" />
                <span>{t('settingsClearCache')}</span>
              </span>
              <span className="text-[11px] text-blue-600 dark:text-blue-400 font-bold">Reset</span>
            </button>

            {clearMessage && (
              <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{clearMessage}</span>
              </div>
            )}

            <button
              onClick={openSafetyModal}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 transition-colors text-xs text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{t('navSafety')}</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </button>
          </div>
        </section>

        {/* Card 5: Password & Account Security (Only if logged in with password) */}
        {isAuthenticated && !isGoogleUser && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('settingsSecurity')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('settingsSecurityDesc')}
                </p>
              </div>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4 pt-1">
              {passwordError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-rose-700 dark:text-rose-300 text-xs">
                  {passwordError}
                </div>
              )}
              {passwordSuccess && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('currentPasswordLabel')}
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('newPasswordLabel')}
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('confirmNewPasswordLabel')}
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition-all shadow-md shadow-blue-600/25 cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingPassword ? 'Updating...' : t('updatePasswordBtn')}
                </button>
              </div>
            </form>
          </section>
        )}
      </div>

      {/* Install App (Full-Screen Native Mode) */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-100 dark:border-blue-900/50">
            <Smartphone className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('settingsAppInstallationTitle')}
              </h3>
              {isInstalled && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3 h-3" />
                  {t('settingsStandaloneActive')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
              {isInstalled
                ? t('settingsStandaloneRunningDesc')
                : t('settingsStandaloneInstallDesc')}
            </p>
            {!isInstalled && !isInstallable && !isIOS && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                {t('settingsBrowserHint')}
              </p>
            )}
          </div>
        </div>

        {(isInstallable || isIOS) && !isInstalled && (
          <div className="shrink-0">
            <PWAInstallButton variant="card" />
          </div>
        )}
      </section>

      {/* Delete Account Section (Traveler Authenticated Users Only) */}
      {isAuthenticated && user && !isCargo && !isAdmin && (
        <section className="bg-rose-50/60 dark:bg-rose-950/20 rounded-3xl p-6 border border-rose-200/80 dark:border-rose-900/50 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200 dark:border-rose-900/60">
                <Trash2 className="w-4.5 h-4.5" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Delete Account
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                  Permanently remove your account, profile details, and all your posted trip listings from the database.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isDeletingAccount}
              onClick={handleRequestDeleteAccount}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-sm shadow-rose-600/20 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isDeletingAccount ? 'Deleting...' : 'Delete Account'}</span>
            </button>
          </div>

          {deleteAccountError && (
            <div className="p-3 bg-rose-100/80 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-800 dark:text-rose-300 text-xs font-medium">
              {deleteAccountError}
            </div>
          )}
        </section>
      )}

      {/* App Guide, Version Check & Cache Clear */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/50">
            <RefreshCw className="w-4.5 h-4.5" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              App Guide &amp; Maintenance
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Check for the latest version, clear temporary app cache without signing out, or replay the quick intro guide.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            data-testid="settings-version-check-btn"
            disabled={isCheckingVersion}
            onClick={() => void handleCheckVersion()}
            className="flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {isCheckingVersion ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                  {isCheckingVersion ? 'Checking...' : 'Check Version'}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Current v{APP_VERSION}
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            data-testid="settings-clear-cache-btn"
            disabled={isClearingAppCache}
            onClick={() => void handleClearAppCache()}
            className="flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {isClearingAppCache ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-600 dark:text-amber-400 shrink-0" />
              ) : (
                <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                  {isClearingAppCache ? 'Clearing...' : 'Clear Cache'}
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Keeps login &amp; theme
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            data-testid="settings-intro-guide-btn"
            onClick={openOnboardingTour}
            className="flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                  Intro Guide
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Replay app walkthrough
                </span>
              </span>
            </span>
          </button>
        </div>

        {versionResult && (
          <div
            data-testid="settings-version-result"
            className={`p-3 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              versionResult.status === 'update_available'
                ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                : versionResult.status === 'offline'
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {versionResult.status === 'update_available' ? (
                <ArrowUpCircle className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : versionResult.status === 'offline' ? (
                <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {versionResult.status === 'update_available'
                  ? 'A newer version of LuuKyone is ready to load.'
                  : versionResult.status === 'offline'
                    ? `Offline — could not check for updates right now (v${versionResult.currentVersion}).`
                    : `You are on the latest version (v${versionResult.currentVersion}) · Checked at ${versionResult.checkedAt}.`}
              </span>
            </span>

            {versionResult.status === 'update_available' && (
              <button
                type="button"
                onClick={() => void applyAppUpdateAndReload()}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
              >
                Update &amp; Reload
              </button>
            )}
          </div>
        )}

        {appCacheNotice && (
          <div
            data-testid="settings-cache-result"
            className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{appCacheNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
            >
              Reload App
            </button>
          </div>
        )}
      </section>

      {/* About Box */}
      <div className="bg-slate-100/80 dark:bg-slate-900/50 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-900 dark:text-white">
              {t('settingsAbout')}
            </span>
            <span className="text-[10px] font-bold text-blue-700 bg-blue-100 dark:bg-blue-900/50 dark:text-blue-300 px-2 py-0.5 rounded-full">
              {t('settingsVersion')}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl leading-relaxed">
            {t('settingsAboutDesc')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Online Server Sync
          </span>
        </div>
      </div>
    </div>
  );
};
