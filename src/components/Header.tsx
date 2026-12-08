import React from 'react';
import { useTrips, type AppTab } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { normalizeAvatarUrl, handleAvatarImageError } from '../utils/userUtils';
import { Plus, ShieldAlert, User, Calculator, Pencil } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { useTheme } from '../context/ThemeContext';

const LIGHT_LOGO_SRC = '/assets/aistudio/1793174899099_3f8af047.png';
const DARK_LOGO_SRC = '/assets/aistudio/Gemini_Generated_Image_7rcasw7rcasw7rca_f11ea2e8.png';

export const Header: React.FC = () => {
  const { openPostModal, openAuthModal, openSafetyModal, openCalculatorModal, openCargoOwnerEditor, activeTab, setActiveTab } = useTrips();
  const { user, isAuthenticated, isAdmin, isCargo } = useAuth();
  const { t } = useLanguage();
  const { isDark } = useTheme();
  const logoSrc = isDark ? DARK_LOGO_SRC : LIGHT_LOGO_SRC;

  const headerAvatar = user ? normalizeAvatarUrl(user.avatarUrl, user.id, user) : '';

  const handleNavClick = (tab: AppTab) => {
    setActiveTab(tab);
  };

  return (
    <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-sky-100/70 dark:bg-sky-950/40 backdrop-blur-xl backdrop-saturate-150 border-b border-sky-200/80 dark:border-sky-800/50 shadow-sm shadow-sky-950/5 transition-colors relative overflow-hidden">
      {/* Subtle top liquid glass reflection gloss */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/90 dark:via-sky-200/35 to-transparent pointer-events-none" />
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-18 flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          onClick={() => handleNavClick('browse')}
          className="flex items-center gap-2.5 sm:gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl shrink min-w-0 sm:shrink-0 cursor-pointer"
        >
          <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={logoSrc}
              alt="LuuKyone Logo"
              width={48}
              height={48}
              decoding="async"
              className="w-full h-full object-contain drop-shadow-sm scale-110"
            />
          </div>
          <div className="min-w-0">
            <span className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white block leading-tight truncate">
              {t('brandName')}
            </span>
            <span className="text-[9px] sm:text-[10px] font-semibold tracking-wider text-slate-500 dark:text-slate-400 block uppercase truncate">
              {t('brandSubtitle')}
            </span>
          </div>
        </button>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
          <button
            onClick={() => handleNavClick('browse')}
            className={`transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1 ${
              activeTab === 'browse' ? 'text-slate-950 dark:text-white font-semibold border-b-2 border-blue-600' : ''
            }`}
          >
            {t('navBrowse')}
          </button>
          <button
            onClick={() => handleNavClick('how_it_works')}
            className={`transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1 ${
              activeTab === 'how_it_works' ? 'text-slate-950 dark:text-white font-semibold border-b-2 border-blue-600' : ''
            }`}
          >
            {t('navHowItWorks')}
          </button>
          <button
            onClick={openSafetyModal}
            className="flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1"
          >
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-500" />
            {t('navSafety')}
          </button>
          <button
            onClick={() => handleNavClick('cargo')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900 dark:hover:text-white py-1 ${
              activeTab === 'cargo' ? 'text-slate-950 dark:text-white font-semibold border-b-2 border-blue-600' : ''
            }`}
          >
            {t('navCargo')}
          </button>
          {isAuthenticated && (
            isCargo ? (
              <button
                onClick={() => openCargoOwnerEditor()}
                className="transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1"
              >
                My Cargo
              </button>
            ) : (
              <button
                onClick={() => handleNavClick('my_trips')}
                className={`transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1 ${
                  activeTab === 'my_trips' ? 'text-slate-950 dark:text-white font-semibold border-b-2 border-blue-600' : ''
                }`}
              >
                {t('navMyPosts')}
              </button>
            )
          )}
          <button
            onClick={() => handleNavClick('settings')}
            className={`transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1 ${
              activeTab === 'settings' ? 'text-slate-950 dark:text-white font-semibold border-b-2 border-blue-600' : ''
            }`}
          >
            {t('navSettings')}
          </button>
          <button
            onClick={openAuthModal}
            className="flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer hover:text-slate-900 dark:hover:text-white py-1"
          >
            {isAuthenticated && user ? (
              <div className="relative shrink-0">
                <div className="w-5 h-5 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 ring-1 ring-blue-300 dark:ring-blue-600 flex items-center justify-center shrink-0">
                  <img
                    src={headerAvatar}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => handleAvatarImageError(e, user.id)}
                  />
                </div>
              </div>
            ) : (
              <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            )}
            <span className="flex items-center gap-1.5">
              <span>{isAuthenticated && user ? user.name.split(' ')[0] : t('navLogin')}</span>
              {isAdmin && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300">
                  Admin
                </span>
              )}
              {isCargo && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300">
                  Cargo
                </span>
              )}
            </span>
          </button>
        </nav>

        {/* Zone 3: Actions - Install App + Calculator + Prominent Post / Edit Cargo Button */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />

          {/* Volumetric Calculator Popup Button */}
          <button
            type="button"
            onClick={openCalculatorModal}
            title="Calculate Volumetric Weight & CBM"
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-sky-100/40 dark:bg-sky-950/30 backdrop-blur-xl border border-sky-200/80 dark:border-sky-800/60 shadow-xs hover:bg-sky-100/70 dark:hover:bg-sky-900/40 rounded-lg sm:rounded-xl transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="hidden sm:inline">Calculator</span>
          </button>

          {isCargo ? (
            <button
              type="button"
              data-testid="header-edit-cargo-btn"
              onClick={() => openCargoOwnerEditor()}
              className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-4.5 py-1.5 sm:py-2 text-[11px] sm:text-sm font-bold text-white bg-gradient-to-r from-sky-600 via-blue-600 to-sky-700 hover:from-sky-700 hover:to-blue-800 active:scale-95 rounded-lg sm:rounded-xl transition-all shadow-md shadow-sky-600/25 border border-sky-400/30 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Edit Cargo</span>
            </button>
          ) : (
            <button
              onClick={openPostModal}
              className="flex items-center gap-1.5 px-3.5 sm:px-4.5 py-2 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 active:scale-95 rounded-xl transition-all shadow-md shadow-blue-600/25 hover:shadow-lg hover:shadow-blue-600/35 border border-blue-400/30 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{t('navPost')}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
