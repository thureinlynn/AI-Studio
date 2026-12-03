import React, { useEffect, useId, useRef } from 'react';
import {
  ExternalLink,
  ChevronRight,
  Truck,
  MapPin,
  Plane,
  Ship,
  Package,
  ShoppingBag,
  Clock,
} from 'lucide-react';
import type { PartnerFreightMode } from '../types/partner';
import {
  ADSTERRA_BANNER_HEIGHT,
  ADSTERRA_BANNER_KEY,
  ADSTERRA_BANNER_WIDTH,
  ADSTERRA_NATIVE_CONTAINER_ID,
  ADSTERRA_NATIVE_SCRIPT_SRC,
  CustomFeedAd,
  buildAdsterraBannerSrcDoc,
} from '../utils/adUtils';
import { sanitizeExternalHttpUrl } from '../utils/tripUtils';
import { useTrips } from '../context/TripContext';
import { CountryFlagByName } from './CountrySelect';
import { PartnerLogoImg } from './PartnerLogoImg';

export interface AdsterraAdCardProps {
  /** 'feed' renders the 320x50 iframe banner (or custom ad / cargo partner card); 'detail' renders the Native Banner */
  variant?: 'feed' | 'detail';
  /** Optional unique identifier for multi-slot feeds */
  slotKey?: string;
  /** Optional custom sponsored card replacing Auto Adsterra ad */
  customAd?: CustomFeedAd | null;
  className?: string;
}

const IFRAME_DATA_ATTR = 'data-adsterra-banner-slot';
const NATIVE_CONTAINER_DATA_ATTR = 'data-adsterra-native-container';
const NATIVE_SCRIPT_DATA_ATTR = 'data-adsterra-native-script';

const FREIGHT_MODE_ICON_MAP: Record<PartnerFreightMode['mode'], React.ComponentType<{ className?: string }>> = {
  air: Plane,
  land: Truck,
  sea: Ship,
  express: Package,
  ecommerce: ShoppingBag,
};

const FREIGHT_MODE_LABEL_MAP: Record<PartnerFreightMode['mode'], string> = {
  air: 'Air Freight',
  land: 'Land Freight',
  sea: 'Sea Freight',
  express: 'Express Parcel',
  ecommerce: 'E-Commerce',
};

export const AdsterraAdCard: React.FC<AdsterraAdCardProps> = ({
  variant = 'feed',
  slotKey,
  customAd = null,
  className = '',
}) => {
  const { openPartnerDetail } = useTrips();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceId = useId();
  const resolvedSlotKey = slotKey || instanceId;

  useEffect(() => {
    if (customAd) return;
    const hostEl = hostRef.current;
    if (!hostEl) return;

    if (variant === 'detail') {
      // Trip Detail: Native Banner (<script async data-cfasync="false" src="...21/a0dcee..."> + <div id="container-a0dcee...">)
      if (hostEl.querySelector(`[${NATIVE_CONTAINER_DATA_ATTR}]`)) {
        return;
      }

      const existingPrimary = document.getElementById(ADSTERRA_NATIVE_CONTAINER_ID);
      const containerEl = document.createElement('div');
      containerEl.setAttribute(NATIVE_CONTAINER_DATA_ATTR, resolvedSlotKey);
      containerEl.className = 'w-full min-h-[120px] flex items-center justify-center';
      containerEl.id = !existingPrimary
        ? ADSTERRA_NATIVE_CONTAINER_ID
        : `${ADSTERRA_NATIVE_CONTAINER_ID}-${resolvedSlotKey.replace(/[^a-zA-Z0-9_-]/g, '')}`;

      const existingScript = document.querySelector<HTMLScriptElement>(
        `script[${NATIVE_SCRIPT_DATA_ATTR}="${ADSTERRA_NATIVE_CONTAINER_ID}"]`
      );

      let appendedScript: HTMLScriptElement | null = null;
      if (!existingScript) {
        const scriptEl = document.createElement('script');
        scriptEl.async = true;
        scriptEl.setAttribute('async', 'async');
        scriptEl.setAttribute('data-cfasync', 'false');
        scriptEl.setAttribute(NATIVE_SCRIPT_DATA_ATTR, ADSTERRA_NATIVE_CONTAINER_ID);
        scriptEl.src = ADSTERRA_NATIVE_SCRIPT_SRC;
        scriptEl.onerror = () => {};
        hostEl.appendChild(scriptEl);
        appendedScript = scriptEl;
      }

      hostEl.appendChild(containerEl);

      return () => {
        if (appendedScript && appendedScript.parentNode) {
          appendedScript.parentNode.removeChild(appendedScript);
        }
        if (containerEl.parentNode) {
          containerEl.parentNode.removeChild(containerEl);
        }
      };
    }

    // Main Feed: 320x50 iframe banner
    if (hostEl.querySelector(`iframe[${IFRAME_DATA_ATTR}]`)) {
      return;
    }

    const iframeEl = document.createElement('iframe');
    iframeEl.setAttribute(IFRAME_DATA_ATTR, resolvedSlotKey);
    iframeEl.setAttribute('data-adsterra-key', ADSTERRA_BANNER_KEY);
    // Isolate third-party ad script from parent origin DOM, cookies, and localStorage
    iframeEl.setAttribute(
      'sandbox',
      'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation'
    );
    iframeEl.referrerPolicy = 'no-referrer';
    iframeEl.title = 'Sponsored advertisement';
    iframeEl.width = String(ADSTERRA_BANNER_WIDTH);
    iframeEl.height = String(ADSTERRA_BANNER_HEIGHT);
    iframeEl.scrolling = 'no';
    iframeEl.style.border = '0';
    iframeEl.style.width = `${ADSTERRA_BANNER_WIDTH}px`;
    iframeEl.style.height = `${ADSTERRA_BANNER_HEIGHT}px`;
    iframeEl.style.maxWidth = '100%';
    iframeEl.style.overflow = 'hidden';
    iframeEl.style.display = 'block';
    iframeEl.srcdoc = buildAdsterraBannerSrcDoc();

    hostEl.appendChild(iframeEl);

    return () => {
      if (iframeEl.parentNode) {
        iframeEl.parentNode.removeChild(iframeEl);
      }
    };
  }, [variant, resolvedSlotKey, customAd]);

  const cardSurfaceClasses =
    variant === 'detail'
      ? 'bg-white dark:bg-slate-900 rounded-3xl shadow-xs p-5 border border-slate-200 dark:border-slate-800'
      : 'bg-white dark:bg-slate-900/90 rounded-2xl shadow-xs p-5 border border-sky-200/80 dark:border-slate-800 h-full min-h-[212px]';

  const hostWrapperClasses =
    variant === 'detail'
      ? 'w-full flex items-center justify-center rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-2 min-h-[132px] overflow-hidden'
      : 'w-full flex-1 flex flex-col items-center justify-center gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 py-2.5 px-2 min-h-[70px] overflow-hidden';

  if (customAd && variant === 'feed' && customAd.category === 'cargo_freight_mode' && customAd.partnerId && customAd.freightMode) {
    const mode = customAd.freightMode;
    const ModeIcon = FREIGHT_MODE_ICON_MAP[mode.mode] || Package;
    const modeLabel = FREIGHT_MODE_LABEL_MAP[mode.mode] || 'Freight Mode';
    const partnerDisplayName = customAd.partnerName || 'Cargo Partner';
    const partnerInitials = partnerDisplayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
    const previewCountries = (customAd.serviceCountries || []).slice(0, 4);
    const remainingCountriesCount = Math.max(0, (customAd.serviceCountries || []).length - previewCountries.length);
    const secondaryDetails = [
      mode.minWeight ? `Min: ${mode.minWeight}` : '',
      mode.rateNote || mode.highlights?.[0] || '',
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <aside
        aria-label={`Freight Mode & Schedule: ${mode.title} by ${partnerDisplayName}`}
        data-testid="adsterra-ad-card"
        data-ad-variant="cargo_freight_mode"
        data-partner-id={customAd.partnerId}
        data-freight-mode={mode.mode}
        className={`bg-[#f2fcf5] dark:bg-emerald-950/25 hover:bg-[#e9faef] dark:hover:bg-emerald-900/30 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 hover:border-emerald-400/90 dark:hover:border-emerald-600/70 p-5 shadow-xs hover:shadow-md transition-all duration-300 transform active:scale-[0.98] hover:-translate-y-1 relative flex flex-col justify-between min-h-[212px] ${className}`.trim()}
      >
        <button
          type="button"
          onClick={() => openPartnerDetail(customAd.partnerId!)}
          aria-label={`Open ${partnerDisplayName} schedule for ${mode.title}`}
          className="group w-full h-full flex flex-col justify-between gap-3 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-xl"
        >
          {/* Top Mode & Service Regions Header */}
          <div className="w-full flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 tracking-tight truncate">
              <ModeIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{modeLabel} · Schedule</span>
            </span>

            {previewCountries.length > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-emerald-200/70 dark:border-slate-700 shrink-0"
                title={`Service regions: ${(customAd.serviceCountries || []).join(', ')}`}
              >
                {previewCountries.map((country) => (
                  <CountryFlagByName key={country} countryName={country} className="w-3.5 h-2.5" />
                ))}
                {remainingCountriesCount > 0 && (
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 pl-0.5 tabular-nums">
                    +{remainingCountriesCount}
                  </span>
                )}
              </span>
            )}
          </div>

          {/* Freight Mode & Schedule Card Body */}
          <div className="w-full flex-1 flex flex-col justify-center gap-1.5 p-3.5 rounded-xl bg-white/85 dark:bg-slate-800/80 border border-emerald-100 dark:border-slate-700 group-hover:border-emerald-300 dark:group-hover:border-emerald-700 transition-colors">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-1 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
              {mode.title}
            </h3>

            {mode.transitTime && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 line-clamp-1">
                {mode.transitTime}
              </p>
            )}

            {mode.cutOffSchedule && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 min-w-0">
                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">{mode.cutOffSchedule}</span>
              </p>
            )}

            {secondaryDetails && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate pt-0.5">
                {secondaryDetails}
              </p>
            )}
          </div>

          {/* Footer Partner Attribution & Action */}
          <div className="w-full pt-3 border-t border-emerald-200/60 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-0.5">
                <PartnerLogoImg
                  logoUrl={customAd.logoUrl}
                  fallbackLogoUrl={customAd.fallbackLogoUrl}
                  alt={partnerDisplayName}
                  className="w-full h-full object-contain rounded-sm"
                  fallback={
                    <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                      {partnerInitials}
                    </span>
                  }
                />
              </span>
              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                {partnerDisplayName}
              </span>
            </span>

            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 shrink-0 whitespace-nowrap">
              <span>View Schedule</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </button>
      </aside>
    );
  }

  if (customAd && variant === 'feed' && customAd.category === 'cargo_partner' && customAd.partnerId) {
    const initials = customAd.title
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
    const previewCountries = (customAd.serviceCountries || []).slice(0, 4);
    const remainingCountriesCount = Math.max(0, (customAd.serviceCountries || []).length - previewCountries.length);

    return (
      <aside
        aria-label={`Cargo Partner: ${customAd.title}`}
        data-testid="adsterra-ad-card"
        data-ad-variant="cargo_partner"
        data-partner-id={customAd.partnerId}
        className={`bg-[#f0f7ff] dark:bg-slate-900/90 hover:bg-[#e4f1ff] dark:hover:bg-slate-800/90 rounded-2xl border border-sky-200/80 dark:border-slate-800 hover:border-sky-400/90 dark:hover:border-sky-500/50 p-5 shadow-xs hover:shadow-md transition-all duration-300 transform active:scale-[0.98] hover:-translate-y-1 relative flex flex-col justify-between min-h-[212px] ${className}`.trim()}
      >
        <button
          type="button"
          onClick={() => openPartnerDetail(customAd.partnerId!)}
          aria-label={`Open Cargo Partner business page for ${customAd.title}`}
          className="group w-full h-full flex flex-col justify-between gap-3 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          {/* Top Category Header & Served Country Flags */}
          <div className="w-full flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300 tracking-tight">
              <Truck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Cargo Partner</span>
            </span>

            {previewCountries.length > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-sky-200/70 dark:border-slate-700 shrink-0"
                title={`Service regions: ${(customAd.serviceCountries || []).join(', ')}`}
              >
                {previewCountries.map((country) => (
                  <CountryFlagByName key={country} countryName={country} className="w-3.5 h-2.5" />
                ))}
                {remainingCountriesCount > 0 && (
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 pl-0.5 tabular-nums">
                    +{remainingCountriesCount}
                  </span>
                )}
              </span>
            )}
          </div>

          {/* Partner Business Identity */}
          <div className="w-full flex-1 flex items-center gap-3.5 p-3.5 rounded-xl bg-white/85 dark:bg-slate-800/80 border border-sky-100 dark:border-slate-700 group-hover:border-blue-300 dark:group-hover:border-blue-700 transition-colors">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
              <PartnerLogoImg
                logoUrl={customAd.logoUrl}
                fallbackLogoUrl={customAd.fallbackLogoUrl}
                alt={customAd.title}
                className="w-full h-full object-contain rounded-lg"
                fallback={
                  <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                    {initials}
                  </span>
                }
              />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {customAd.title}
              </h3>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1">
                {customAd.text}
              </p>
              {customAd.freightBadges && customAd.freightBadges.length > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                  {customAd.freightBadges.join(' · ')}
                </p>
              )}
            </div>
          </div>

          {/* Footer Action Row */}
          <div className="w-full pt-3 border-t border-sky-200/60 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 truncate">
              <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="truncate">Branches · Phone · WhatsApp · Viber</span>
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 group-hover:text-sky-700 dark:group-hover:text-sky-300 shrink-0 whitespace-nowrap">
              <span>Business Page</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </button>
      </aside>
    );
  }

  if (customAd && variant === 'feed') {
    let hostname = '';
    try {
      hostname = new URL(customAd.href).hostname.replace(/^www\./, '');
    } catch {
      hostname = customAd.href;
    }
    const initials = customAd.title
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');

    return (
      <aside
        aria-label={`Sponsored: ${customAd.title}`}
        data-testid="adsterra-ad-card"
        data-ad-variant="custom"
        className={`${cardSurfaceClasses} relative flex flex-col justify-between gap-3 transition-all hover:border-sky-400/90 dark:hover:border-sky-500/50 hover:shadow-md ${className}`.trim()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Partner Recommendation
          </span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700/80">
            Sponsored
          </span>
        </div>

        <a
          href={sanitizeExternalHttpUrl(customAd.href) || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex-1 flex flex-col justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
        >
          <div className="flex-1 flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 group-hover:border-blue-300 dark:group-hover:border-blue-700 transition-colors">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
              <PartnerLogoImg
                logoUrl={customAd.logoUrl}
                fallbackLogoUrl={customAd.fallbackLogoUrl}
                alt={customAd.title}
                className="w-full h-full object-contain rounded-lg"
                fallback={
                  <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                    {initials}
                  </span>
                }
              />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {customAd.title}
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                {customAd.text}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 dark:text-slate-500 truncate">
              {hostname}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-sky-600 dark:text-sky-400 group-hover:text-sky-700 dark:group-hover:text-sky-300 shrink-0">
              <span>Visit</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </span>
          </div>
        </a>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Sponsored advertisement"
      data-testid="adsterra-ad-card"
      data-ad-variant={variant}
      className={`${cardSurfaceClasses} relative flex flex-col justify-between gap-3 transition-colors ${className}`.trim()}
    >
      {/* Subtle Top Sponsored Label */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
          Partner Recommendation
        </span>
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700/80">
          Sponsored
        </span>
      </div>

      {/* Dynamic Adsterra Container / Iframe Host */}
      <div className={hostWrapperClasses}>
        {variant === 'feed' && (
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tracking-wide text-center">
            Advertise here
          </p>
        )}
        <div
          ref={hostRef}
          className="w-full flex items-center justify-center overflow-hidden"
        />
      </div>
    </aside>
  );
};
