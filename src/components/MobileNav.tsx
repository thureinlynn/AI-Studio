import React from 'react';
import { useTrips, type AppTab } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Home, Plane, User, Settings, Truck, Pencil } from 'lucide-react';

export const MobileNav: React.FC = () => {
  const { activeTab, setActiveTab, openAuthModal, openCargoOwnerEditor, closeTripDetail, closePartnerDetail } = useTrips();
  const { isAuthenticated, isCargo } = useAuth();
  const { t } = useLanguage();

  const handleTab = (tab: AppTab) => {
    closeTripDetail();
    closePartnerDetail();
    setActiveTab(tab);
  };

  return (
    <div className="md:hidden fixed bottom-4 left-4 right-4 z-40 pb-[env(safe-area-inset-bottom)] flex justify-center pointer-events-none">
      <nav
        aria-label="Mobile Navigation"
        className="pointer-events-auto w-full max-w-md bg-sky-100/35 dark:bg-sky-950/35 backdrop-blur-2xl backdrop-saturate-150 border border-sky-200/60 dark:border-sky-800/40 shadow-[0_8px_32px_rgba(15,23,42,0.12)] dark:shadow-[0_8px_32px_rgba(0,0,0,0.45)] rounded-full px-4 py-1.5 transition-all"
      >
        <div className="grid grid-cols-5 items-center h-14">
          {/* Home */}
          <button
            onClick={() => handleTab('browse')}
            className={`flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer transition-all ${
              activeTab === 'browse'
                ? 'text-blue-600 dark:text-sky-300 font-bold scale-105'
                : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight">{t('mobileHome')}</span>
          </button>

          {/* My Trips or My Cargo */}
          {isCargo ? (
            <button
              onClick={() => openCargoOwnerEditor()}
              className="flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer text-sky-600 dark:text-sky-300 font-bold transition-all"
            >
              <Pencil className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 tracking-tight">My Cargo</span>
            </button>
          ) : (
            <button
              onClick={() => handleTab('my_trips')}
              className={`flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer transition-all ${
                activeTab === 'my_trips'
                  ? 'text-blue-600 dark:text-sky-300 font-bold scale-105'
                  : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Plane className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 tracking-tight">{t('mobileMyTrips')}</span>
            </button>
          )}

          {/* Cargo Partners Directory */}
          <button
            onClick={() => handleTab('cargo')}
            className={`flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer transition-all ${
              activeTab === 'cargo'
                ? 'text-blue-600 dark:text-sky-300 font-bold scale-105'
                : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Truck className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight">{t('navCargo')}</span>
          </button>

          {/* Profile / Account */}
          <button
            onClick={openAuthModal}
            className="flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-all"
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">
              {isAuthenticated ? t('mobileAccount') : t('navLogin')}
            </span>
          </button>

          {/* Settings Tab */}
          <button
            onClick={() => handleTab('settings')}
            className={`flex flex-col items-center justify-center h-full min-h-[44px] cursor-pointer transition-all ${
              activeTab === 'settings'
                ? 'text-blue-600 dark:text-sky-300 font-bold scale-105'
                : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            <Settings className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 tracking-tight">{t('mobileSettings')}</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
