import React, { useMemo, useState } from 'react';
import { CargoPartner, PartnerBranchAddress } from '../types/partner';
import { useTrips } from '../context/TripContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { compressImageToDataUrl } from '../utils/supabaseStorage';
import { SEO } from './SEO';
import { formatCanonicalUrl, generatePartnerJsonLd } from '../utils/seoUtils';
import { copyTextToClipboard, sharePublicPage } from '../utils/shareUtils';
import {
  formatDateDisplay,
  formatFacebookUrl,
  formatGoogleMapsSearchUrl,
  formatTelUrl,
  formatViberUrl,
  formatWhatsAppUrl,
  getFacebookDisplay,
} from '../utils/tripUtils';
import {
  DEFAULT_LUUKYONE_LOGO_URL,
  LUUKYONE_FACEBOOK_PAGE_URL,
  formatPartnerWebsiteDisplay,
  hasCargoPartnerSubscription,
  resolveCargoPartnerFallbackLogoUrl,
  resolveSafePartnerWebsiteUrl,
} from '../utils/partnerUtils';
import { CountryFlagByName } from './CountrySelect';
import { normalizeImageInputUrl } from '../utils/adUtils';
import { PartnerLogoImg } from './PartnerLogoImg';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Facebook,
  Globe,
  Globe2,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  PhoneCall,
  Pin,
  Plane,
  Share2,
  Ship,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { trackConversion } from '../firebase';

interface CargoPartnerDetailProps {
  partner: CargoPartner;
}

const MODE_ICON_MAP = {
  air: Plane,
  land: Truck,
  sea: Ship,
  express: Package,
  ecommerce: ShoppingBag,
} as const;

const ANNOUNCEMENT_CATEGORY_LABEL: Record<string, string> = {
  schedule: 'Dispatch Schedule',
  rate_update: 'Rate Update',
  promotion: 'Service Offer',
  notice: 'Customs & Packing Notice',
};

export const CargoPartnerDetail: React.FC<CargoPartnerDetailProps> = ({ partner }) => {
  const { closePartnerDetail, saveCargoPartner, openCargoOwnerEditor } = useTrips();
  const { t } = useLanguage();
  const { isAdmin, isCargo, cargoPartnerId } = useAuth();
  const isPartnerOwner = Boolean(
    isCargo && cargoPartnerId && cargoPartnerId.toLowerCase() === partner.id.toLowerCase()
  );
  const canEditLogo = isAdmin || isPartnerOwner;
  const isPartnerSubscribed = hasCargoPartnerSubscription(partner);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isEditingLogo, setIsEditingLogo] = useState(false);
  const [newLogoInput, setNewLogoInput] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSavingLogo, setIsSavingLogo] = useState(false);
  const [logoModalError, setLogoModalError] = useState<string | null>(null);
  const [logoModalNote, setLogoModalNote] = useState<string | null>(null);
  // Group multiple branch addresses by country
  const addressesByCountry = useMemo(() => {
    const groups = new Map<string, PartnerBranchAddress[]>();
    for (const addr of partner.addresses) {
      const existing = groups.get(addr.country) || [];
      existing.push(addr);
      groups.set(addr.country, existing);
    }
    return Array.from(groups.entries());
  }, [partner.addresses]);

  const initials = partner.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const [shareFeedbackUrl, setShareFeedbackUrl] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    if (!text) return;
    void copyTextToClipboard(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const prefilledInquiry = `Hello ${partner.shortName || partner.name}, I found your Cargo Service profile on LuuKyone and would like to inquire about shipping rates and warehouse drop-off.`;
  const safeWebsiteUrl = useMemo(() => resolveSafePartnerWebsiteUrl(partner.websiteUrl), [partner.websiteUrl]);
  const websiteDisplay = useMemo(() => formatPartnerWebsiteDisplay(safeWebsiteUrl), [safeWebsiteUrl]);
  const canonicalUrl = formatCanonicalUrl(null, null, partner.id);
  const partnerJsonLd = generatePartnerJsonLd(partner);

  const handleShare = () => {
    const sharePromise = sharePublicPage({
      title: `${partner.name} - ${partner.categoryLabel}`,
      text: `${partner.name} — ${partner.tagline}. Served regions: ${partner.serviceRegions
        .map((r) => r.country)
        .join(', ')}.`,
      url: canonicalUrl,
    });
    trackConversion('share_partner', { partnerId: partner.id, name: partner.name });
    void sharePromise.then((result) => {
      if (result.copied) {
        setCopiedKey('share');
        setTimeout(() => setCopiedKey(null), 2500);
      }
      if (!result.cancelled) {
        setShareFeedbackUrl(canonicalUrl);
      }
    });
  };

  return (
    <>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10 animate-scaleIn">
      <SEO
        title={`${partner.name} | Cargo Service — LuuKyone`}
        description={partner.description}
        canonicalUrl={canonicalUrl}
        ogType="article"
        jsonLd={partnerJsonLd}
      />

      {/* Top Back & Share Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <button
          type="button"
          onClick={closePartnerDetail}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white py-2 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('backToListings')}</span>
        </button>

        <button
          type="button"
          data-testid="share-partner-btn"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {copiedKey === 'share' ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          <span>{copiedKey === 'share' ? t('linkCopied') || 'Link Copied' : t('sharePartnerPage')}</span>
        </button>
      </div>

      {shareFeedbackUrl && (
        <div
          data-testid="share-partner-link-bar"
          className="mb-6 px-4 py-2.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-semibold text-emerald-900 dark:text-emerald-200 shrink-0">
              Shareable link:
            </span>
            <a
              href={shareFeedbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-emerald-800 dark:text-emerald-300 underline truncate"
            >
              {shareFeedbackUrl}
            </a>
          </div>
          <button
            type="button"
            onClick={() => copyToClipboard(shareFeedbackUrl, 'share')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-100/60 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer shrink-0"
          >
            {copiedKey === 'share' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedKey === 'share' ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      )}

      {isPartnerOwner && (
        <div
          data-testid="partner-owner-toolbar"
          className="mb-6 p-4 rounded-2xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Cargo Service Account Signed In
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isPartnerSubscribed
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                }`}
              >
                {isPartnerSubscribed && <Crown className="w-2.5 h-2.5" />}
                <span>{isPartnerSubscribed ? 'Cargo Partner Active' : 'Free Plan'}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {isPartnerSubscribed
                ? 'You can update all business details as well as Freight Mode & Schedule.'
                : 'You can update all business details except Freight Mode & Schedule. Contact our Facebook page for Cargo Partner subscription.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isPartnerSubscribed && (
              <a
                href={LUUKYONE_FACEBOOK_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white text-xs font-bold transition-colors"
              >
                <Facebook className="w-3.5 h-3.5 fill-current" />
                <span>Upgrade via Facebook</span>
              </a>
            )}
            <button
              type="button"
              data-testid="partner-detail-edit-owner-btn"
              onClick={() => openCargoOwnerEditor(partner)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Cargo Info</span>
            </button>
          </div>
        </div>
      )}

      {/* Company Hero Profile Card */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs mb-8">
        <div
          className={`grid grid-cols-[auto_1fr] gap-x-4 sm:gap-x-6 gap-y-4 sm:gap-y-5 items-start ${
            safeWebsiteUrl ? 'md:grid-cols-[auto_1fr_auto]' : 'md:grid-cols-[auto_1fr]'
          }`}
        >
          {/* Company Logo */}
          {canEditLogo ? (
            <button
              type="button"
              onClick={() => {
                setNewLogoInput(partner.logoUrl || '');
                setLogoModalError(null);
                setLogoModalNote(null);
                setIsEditingLogo(true);
              }}
              aria-label="Edit service logo"
              title="Click to change logo (URL or upload image)"
              className="col-start-1 row-start-1 w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-2 relative group cursor-pointer hover:border-sky-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <PartnerLogoImg
                logoUrl={partner.logoUrl}
                fallbackLogoUrl={partner.fallbackLogoUrl}
                alt={`${partner.name} logo`}
                className="w-full h-full object-contain rounded-xl"
                fallback={
                  <span className="text-xl font-extrabold text-amber-700 dark:text-amber-400">
                    {initials}
                  </span>
                }
              />
              <span className="absolute inset-x-0 bottom-0 bg-slate-950/70 text-white text-[10px] font-bold py-0.5 text-center opacity-90 group-hover:opacity-100 transition-opacity">
                Edit Logo
              </span>
            </button>
          ) : (
            <div className="col-start-1 row-start-1 w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-2">
              <PartnerLogoImg
                logoUrl={partner.logoUrl}
                fallbackLogoUrl={partner.fallbackLogoUrl}
                alt={`${partner.name} logo`}
                className="w-full h-full object-contain rounded-xl"
                fallback={
                  <span className="text-xl font-extrabold text-amber-700 dark:text-amber-400">
                    {initials}
                  </span>
                }
              />
            </div>
          )}

          {/* Official Website Small Corner Button + Site Address Text (Top-Right Opposite Logo) */}
          {safeWebsiteUrl && (
            <div className="col-start-2 row-start-1 md:col-start-3 md:row-start-1 md:max-w-[220px] w-full min-w-0 flex flex-col items-end gap-1.5 justify-self-end">
              <a
                href={safeWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="partner-hero-website-btn"
                title={safeWebsiteUrl}
                onClick={() =>
                  trackConversion('contact_partner', {
                    channel: 'website',
                    partnerId: partner.id,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-xs font-semibold shadow-xs shadow-blue-600/20 transition-all whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Website</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-90" />
              </a>
              {websiteDisplay && (
                <span
                  data-testid="partner-hero-website-address"
                  title={safeWebsiteUrl}
                  className="text-[11px] font-medium text-slate-500 dark:text-slate-400 text-right max-w-full truncate"
                >
                  {websiteDisplay}
                </span>
              )}
            </div>
          )}

          {/* Company Title, Category & Overview */}
          <div className="col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
                <Truck className="w-3.5 h-3.5" />
                <span>{(partner.categoryLabel === 'Cargo Partner' ? 'Cargo Service' : partner.categoryLabel) || 'Cargo Service'}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{partner.tagline}</span>
              {partner.establishedYear && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Est. {partner.establishedYear}</span>
                </>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white tracking-tight text-balance">
              {partner.name}
            </h1>

            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed font-medium whitespace-pre-line">
              {partner.description}
            </p>

            {/* Core Services List (Clean Unboxed Typography) */}
            {partner.servicesOffered.length > 0 && (
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                {partner.servicesOffered.map((service) => (
                  <span key={service} className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{service}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Main Content (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Service Available Regions (Compact Mobile-Optimized Chips) */}
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Globe2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>{t('serviceAvailableRegions')}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Active destination delivery corridors worldwide
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {partner.serviceRegions.length} Regions
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {partner.serviceRegions.map((region) => (
                <div
                  key={region.country}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  <CountryFlagByName countryName={region.country} className="w-4 h-3" />
                  <span>{region.country}</span>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Announcements & Information Section */}
          {partner.announcements.length > 0 && (
            <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <span>{t('announcementsAndInfo')}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Latest dispatch updates, cut-off schedules, and parcel notices
                </p>
              </div>

              <div className="space-y-3">
                {partner.announcements.map((post) => (
                  <article
                    key={post.id}
                    className={`p-4 rounded-2xl border transition-colors ${
                      post.pinned
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                        {post.title}
                      </span>
                      <time className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateDisplay(post.date)}
                      </time>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {post.content}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 3. Freight Forwarding Services, Transit & Rate Structure */}
          {partner.freightModes.length > 0 && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span>{t('freightModesAndSchedule')}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare air, land, sea, and parcel consolidation options before booking
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {partner.freightModes.map((mode, modeIdx) => {
                const ModeIcon = MODE_ICON_MAP[mode.mode] || Package;
                return (
                  <div
                    key={`${mode.mode}-${mode.title}-${modeIdx}`}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <ModeIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span>{mode.title}</span>
                        </h3>
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                          {mode.transitTime}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 mb-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {mode.cutOffSchedule}
                        </div>
                        {mode.minWeight && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Minimum: {mode.minWeight}
                          </div>
                        )}
                      </div>

                      <ul className="space-y-1.5">
                        {mode.highlights.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-500 dark:text-slate-400">
                      {mode.rateNote}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          )}

          {/* 4. Branch & Warehouse Addresses Grouped by Country */}
          {addressesByCountry.length > 0 && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Warehouses & Branch Addresses</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Multiple drop-off warehouses and pickup offices organized by country
              </p>
            </div>

            <div className="space-y-6">
              {addressesByCountry.map(([country, branches]) => (
                <div key={country} className="space-y-3">
                  <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <CountryFlagByName countryName={country} className="w-6 h-4" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {country}
                    </h3>
                    <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                      ({branches.length} {branches.length === 1 ? 'location' : 'locations'})
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {branches.map((branch) => {
                      const fullAddressText = `${branch.branchName}, ${branch.addressLine}, ${branch.city}${
                        branch.postalCode ? ` ${branch.postalCode}` : ''
                      }, ${branch.country}`;
                      const mapsUrl = formatGoogleMapsSearchUrl(
                        `${branch.addressLine}, ${branch.city}, ${branch.country}`
                      );
                      return (
                        <div
                          key={branch.id}
                          className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                {branch.branchName}
                              </h4>
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                {branch.city}
                              </span>
                            </div>

                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                              <span>
                                {branch.addressLine}
                                {branch.postalCode ? `, ${branch.postalCode}` : ''}
                              </span>
                            </p>

                            {branch.receivingCodeHint && (
                              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-xl px-2.5 py-1.5">
                                {branch.receivingCodeHint}
                              </p>
                            )}

                            {branch.hoursNote && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {branch.hoursNote}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(fullAddressText, branch.id)}
                              className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {copiedKey === branch.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedKey === branch.id ? 'Copied' : 'Copy Address'}</span>
                            </button>

                            {mapsUrl && (
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <span>Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
          )}

          {/* 5. Warehouse Drop-Off Guide + Accepted & Restricted Cargo */}
          {(partner.warehouseLabelingSteps.length > 0 ||
            partner.acceptedCargo.length > 0 ||
            partner.restrictedCargo.length > 0) && (
          <section className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Shipping Instructions & Cargo Guidelines
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                How to label parcels for consolidation and customs compliance checklist
              </p>
            </div>

            {/* Step-by-step intake */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {partner.warehouseLabelingSteps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex items-start gap-3"
                >
                  <span className="text-xs font-extrabold text-blue-700 dark:text-blue-300 tabular-nums shrink-0 mt-0.5">
                    0{idx + 1}.
                  </span>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {step}
                  </p>
                </div>
              ))}
            </div>

            {/* Accepted vs Restricted */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide mb-2.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Accepted Cargo</span>
                </h3>
                <ul className="space-y-2">
                  {partner.acceptedCargo.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wide mb-2.5 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Restricted / Prohibited Cargo</span>
                </h3>
                <ul className="space-y-2">
                  {partner.restrictedCargo.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
          )}
        </div>

        {/* Right Sidebar: Business Hours & Direct Contact Buttons (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Direct Contact Card */}
          <aside aria-label="Direct Business Contacts" className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5 lg:sticky lg:top-24">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Direct Business Contacts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Reach dispatch desks directly for rate quotes, parcel tracking, and warehouse drop-offs.
              </p>
            </div>

            {/* Multiple Direct Phone Numbers */}
            {partner.contacts.phones.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>Direct Phone Numbers</span>
                </h3>

                <div className="space-y-2.5">
                  {partner.contacts.phones.map((phone) => {
                    const telUrl = formatTelUrl(phone.number);
                    if (!telUrl) return null;
                    return (
                      <div key={phone.id} className="space-y-1">
                        <a
                          href={telUrl}
                          onClick={() =>
                            trackConversion('contact_partner', {
                              channel: 'phone',
                              partnerId: partner.id,
                              label: phone.label,
                            })
                          }
                          className="w-full min-h-[48px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-xl flex items-center gap-3 transition-all active:scale-[0.98]"
                        >
                          <Phone className="w-4 h-4 shrink-0" />
                          <span className="min-w-0 flex-1 text-left">
                            <span className="block text-[11px] font-medium text-slate-300 dark:text-slate-600 leading-tight">
                              {phone.label}
                            </span>
                            <span className="block font-mono text-xs sm:text-sm font-bold tabular-nums leading-snug">
                              {phone.number}
                            </span>
                          </span>
                        </a>
                        <div className="flex items-center justify-between px-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1.5">
                            {phone.country && (
                              <CountryFlagByName countryName={phone.country} className="w-3.5 h-2.5" />
                            )}
                            <span>{phone.country || 'Hotline'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(phone.number, phone.id)}
                            className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-medium"
                          >
                            {copiedKey === phone.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedKey === phone.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Direct WhatsApp Buttons */}
            {partner.contacts.whatsapp.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  WhatsApp Desks
                </h3>
                {partner.contacts.whatsapp.map((wa) => {
                  const waUrl = formatWhatsAppUrl(wa.value, prefilledInquiry);
                  if (!waUrl) return null;
                  return (
                    <div key={wa.id} className="space-y-1">
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackConversion('contact_partner', {
                            channel: 'whatsapp',
                            partnerId: partner.id,
                            label: wa.label,
                          })
                        }
                        className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-semibold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm shadow-emerald-600/20 transition-all"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span className="truncate">{wa.label}</span>
                      </a>
                      <div className="flex items-center justify-between px-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        <span>{wa.value}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(wa.value, wa.id)}
                          className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-sans font-medium"
                        >
                          {copiedKey === wa.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === wa.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Direct Viber Buttons */}
            {partner.contacts.viber.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Viber Hotlines
                </h3>
                {partner.contacts.viber.map((vb) => {
                  const viberUrl = formatViberUrl(vb.value);
                  if (!viberUrl) return null;
                  return (
                    <div key={vb.id} className="space-y-1">
                      <a
                        href={viberUrl}
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackConversion('contact_partner', {
                            channel: 'viber',
                            partnerId: partner.id,
                            label: vb.label,
                          })
                        }
                        className="w-full min-h-[44px] px-4 py-2.5 bg-purple-600 hover:bg-purple-500 active:scale-[0.98] text-white font-semibold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm shadow-purple-600/20 transition-all"
                      >
                        <PhoneCall className="w-4 h-4 shrink-0" />
                        <span className="truncate">{vb.label}</span>
                      </a>
                      <div className="flex items-center justify-between px-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        <span>{vb.value}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(vb.value, vb.id)}
                          className="text-purple-700 dark:text-purple-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-sans font-medium"
                        >
                          {copiedKey === vb.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === vb.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Direct Facebook Page Link Button */}
            {partner.contacts.facebook.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Official Facebook Page
                </h3>
                {partner.contacts.facebook.map((fb, idx) => {
                  const fbUrl = formatFacebookUrl(fb.url);
                  if (!fbUrl) return null;
                  return (
                    <div key={fb.url} className="space-y-1">
                      <a
                        href={fbUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackConversion('contact_partner', {
                            channel: 'facebook',
                            partnerId: partner.id,
                          })
                        }
                        className="w-full min-h-[44px] px-4 py-2.5 bg-[#1877F2] hover:bg-[#166fe5] active:scale-[0.98] text-white font-semibold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm shadow-[#1877F2]/25 transition-all"
                      >
                        <Facebook className="w-4 h-4 fill-current shrink-0" />
                        <span className="truncate">{fb.label}</span>
                      </a>
                      <div className="flex items-center justify-between px-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        <span className="truncate max-w-[200px]">{getFacebookDisplay(fb.url)}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(fbUrl, `fb-${idx}`)}
                          className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-sans font-medium shrink-0"
                        >
                          {copiedKey === `fb-${idx}` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedKey === `fb-${idx}` ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Optional Website Link */}
            {safeWebsiteUrl && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <a
                  href={safeWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackConversion('contact_partner', {
                      channel: 'website',
                      partnerId: partner.id,
                    })
                  }
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors"
                >
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>Visit Official Website</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            )}

            {/* Business Hours Card (Inside Sidebar) */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Business Hours</span>
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {partner.businessHours.timezone}
                </span>
              </div>

              <div className="space-y-2">
                {partner.businessHours.schedule.map((row) => (
                  <div
                    key={row.days}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-slate-800 dark:text-slate-200">
                      <span>{row.days}</span>
                      <span className="tabular-nums text-slate-900 dark:text-white">{row.hours}</span>
                    </div>
                    {row.note && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {row.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>

      {isEditingLogo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-service-logo-title"
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 id="change-service-logo-title" className="text-base font-bold text-slate-900 dark:text-white">
              Change Service Logo
            </h3>
            <p className="text-xs text-slate-500">
              Enter an image URL address or attach an image file (PNG, JPG, WebP) to update the company logo.
            </p>
            {logoModalError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-medium">
                {logoModalError}
              </div>
            )}
            {logoModalNote && (
              <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-sky-700 dark:text-sky-300 text-xs">
                {logoModalNote}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Image URL Address
                </label>
                <input
                  type="text"
                  maxLength={500000}
                  value={newLogoInput}
                  onChange={(e) => {
                    setNewLogoInput(e.target.value);
                    setLogoModalError(null);
                  }}
                  placeholder={`https://... or ${DEFAULT_LUUKYONE_LOGO_URL}`}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Or Upload Image File
                </label>
                <div
                  className={`relative overflow-hidden w-full py-2.5 px-4 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition-colors flex items-center justify-center gap-2 font-semibold cursor-pointer select-none ${
                    isUploadingLogo ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <span className="pointer-events-none">
                    {isUploadingLogo ? 'Processing Image...' : 'Choose Image File (PNG, JPG, WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingLogo}
                    aria-label="Upload service logo image"
                    onChange={async (e) => {
                      const inputEl = e.currentTarget;
                      const file = inputEl.files?.[0];
                      if (!file) {
                        inputEl.value = '';
                        return;
                      }
                      if (file.size >= 15 * 1024 * 1024) {
                        setLogoModalError('Image file size must be smaller than 15 MB.');
                        inputEl.value = '';
                        return;
                      }
                      setLogoModalError(null);
                      setLogoModalNote(null);
                      setIsUploadingLogo(true);
                      try {
                        const compressedUrl = await compressImageToDataUrl(file);
                        setNewLogoInput(compressedUrl);
                        setLogoModalNote('Image compressed & ready — click Save Logo to apply.');
                      } catch (err: any) {
                        setLogoModalError(err?.message || 'Could not process image file.');
                      } finally {
                        setIsUploadingLogo(false);
                        inputEl.value = '';
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                </div>
              </div>
                {newLogoInput.trim() && (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <div className="w-12 h-12 rounded-lg bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center p-1 shrink-0">
                      <PartnerLogoImg
                        logoUrl={newLogoInput}
                        alt="Preview"
                        className="w-full h-full object-contain"
                        fallback={<Truck className="w-5 h-5 text-slate-400" />}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 truncate font-mono">
                      {newLogoInput.startsWith('data:') ? 'Uploaded image ready to save' : newLogoInput}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditingLogo(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isUploadingLogo || isSavingLogo || !newLogoInput.trim()}
                  onClick={async () => {
                    const normalized = normalizeImageInputUrl(newLogoInput);
                    if (!normalized) {
                      setLogoModalError('Please enter a valid image URL or upload a file.');
                      return;
                    }
                    setLogoModalError(null);
                    setIsSavingLogo(true);
                    try {
                      const {
                        ownerUid: _omittedOwnerUid,
                        loginHash: _omittedLoginHash,
                        authRevision: _omittedAuthRevision,
                        hasAccount: _omittedHasAccount,
                        accountEmail: _omittedAccountEmail,
                        accountUsername: _omittedAccountUsername,
                        isDeleted: _omittedIsDeleted,
                        freightModes: existingFreightModes,
                        ...safePartnerFields
                      } = partner;
                      await saveCargoPartner(
                        {
                          ...safePartnerFields,
                          ...(isPartnerSubscribed ? { freightModes: existingFreightModes } : {}),
                          logoUrl: normalized,
                          fallbackLogoUrl: resolveCargoPartnerFallbackLogoUrl(
                            partner.id,
                            partner.fallbackLogoUrl,
                            normalized
                          ),
                        },
                        false
                      );
                      setIsEditingLogo(false);
                    } catch (err: any) {
                      setLogoModalError(err?.message || 'Failed to update logo.');
                    } finally {
                      setIsSavingLogo(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer disabled:opacity-50"
                >
                  {isUploadingLogo ? 'Uploading...' : isSavingLogo ? 'Saving...' : 'Save Logo'}
                </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
