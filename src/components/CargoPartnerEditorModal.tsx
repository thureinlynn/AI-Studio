import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  CargoCredentialSummary,
  CargoPartner,
  PartnerAnnouncement,
  PartnerBranchAddress,
  PartnerFreightMode,
  PartnerMessagingContact,
  PartnerPhoneContact,
  PartnerSubscriptionTier,
} from '../types/partner';
import {
  X,
  Plus,
  Trash2,
  Check,
  Loader2,
  Truck,
  Crown,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Facebook,
  ExternalLink,
} from 'lucide-react';
import { normalizeImageInputUrl } from '../utils/adUtils';
import { compressImageToDataUrl } from '../utils/supabaseStorage';
import { PartnerLogoImg } from './PartnerLogoImg';
import { CountryFlag, CountryFlagByName } from './CountrySelect';
import {
  findCountryByName,
  getActiveCountrySegment,
  getPreloadedCountryOptions,
  insertCountryIntoRegionsText,
  parseCommaSeparatedCountries,
  removeCountryFromRegionsText,
} from '../data/countries';
import {
  DEFAULT_LUUKYONE_LOGO_URL,
  LUUKYONE_FACEBOOK_PAGE_URL,
  appendServicesFromInput,
  applySanitizedDialPaste,
  hasCargoPartnerSubscription,
  normalizeCargoLoginIdentifier,
  normalizeServiceItemsList,
  removeServiceItemAt,
  resolveCargoPartnerFallbackLogoUrl,
  resolveCargoPartnerLogoUrl,
  resolveSafePartnerWebsiteUrl,
  sanitizePhoneDialInput,
} from '../utils/partnerUtils';

interface CargoPartnerEditorModalProps {
  mode?: 'admin' | 'cargo_owner';
  partner: CargoPartner | null; // null = Create New Cargo Service (admin only)
  initialCredential?: CargoCredentialSummary | null;
  onClose: () => void;
  onSave: (
    data: Partial<CargoPartner>,
    isNew: boolean,
    credentialPayload?: {
      identifier?: string;
      email?: string;
      username?: string;
      password?: string;
      subscriptionTier: PartnerSubscriptionTier;
    }
  ) => Promise<void>;
}

type EditorTab = 'general' | 'regions' | 'branches' | 'contacts';

const createEmptyPartnerDraft = (): CargoPartner => ({
  id: '',
  name: '',
  shortName: '',
  categoryLabel: 'Cargo Service',
  tagline: 'International Air Cargo & Logistics',
  feedText: 'Cargo & Logistics',
  description: '',
  logoUrl: DEFAULT_LUUKYONE_LOGO_URL,
  fallbackLogoUrl: DEFAULT_LUUKYONE_LOGO_URL,
  websiteUrl: '',
  establishedYear: String(new Date().getFullYear()),
  isActive: true,
  servicesOffered: ['Air Cargo Express', 'Door-to-Door Delivery Service'],
  serviceRegions: [{ country: 'Myanmar' }, { country: 'Thailand' }, { country: 'Singapore' }],
  freightModes: [
    {
      mode: 'air',
      title: 'Air Cargo Express',
      transitTime: '3 – 5 Business Days',
      cutOffSchedule: 'Daily intake and dispatch',
      minWeight: '1 kg minimum',
      rateNote: 'Billed by actual or volumetric weight (whichever is higher)',
      highlights: ['Fast door-to-door delivery', 'Affordable kilo rates'],
    },
  ],
  addresses: [
    {
      id: `branch-${Date.now()}`,
      country: 'Myanmar',
      city: 'Yangon',
      branchName: 'Main Warehouse & Office',
      addressLine: '',
      postalCode: '',
      receivingCodeHint: '',
      hoursNote: 'Mon – Sat: 09:00 AM – 06:00 PM',
    },
  ],
  businessHours: {
    timezone: 'MMT (UTC+6:30)',
    summary: 'Mon – Sat: 09:00 AM – 06:00 PM',
    schedule: [{ days: 'Monday – Saturday', hours: '09:00 AM – 06:00 PM', note: 'Parcel drop-off & inquiries' }],
  },
  announcements: [],
  contacts: {
    phones: [{ id: `phone-${Date.now()}`, label: 'Main Dispatch Desk', country: 'Myanmar', number: '' }],
    whatsapp: [{ id: `wa-${Date.now()}`, label: 'WhatsApp Support', value: '' }],
    viber: [{ id: `vb-${Date.now()}`, label: 'Viber Hotline', value: '' }],
    facebook: [{ label: 'Official Facebook Page', url: '' }],
    email: '',
  },
  volumetricRule:
    'Length (cm) × Width (cm) × Height (cm) ÷ 6,000 = Volumetric Weight (kg). Chargeable weight is the greater of Actual Weight or Volumetric Weight.',
  warehouseLabelingSteps: [
    'Contact our support desk via WhatsApp or Viber before dropping off cargo.',
    'Label your parcel clearly with recipient name and active phone number.',
  ],
  acceptedCargo: ['Apparel & Clothing', 'Cosmetics & Personal Care', 'Documents & Dry Goods'],
  restrictedCargo: ['Flammable Liquids & Aerosols', 'Weapons & Explosives', 'Illegal Substances'],
});

export const CargoPartnerEditorModal: React.FC<CargoPartnerEditorModalProps> = ({
  mode = 'admin',
  partner,
  initialCredential = null,
  onClose,
  onSave,
}) => {
  const isOwnerMode = mode === 'cargo_owner';
  const isNew = !isOwnerMode && partner === null;
  const initial = partner ? structuredClone(partner) : createEmptyPartnerDraft();
  const isPartnerSubscribed = hasCargoPartnerSubscription(initial);
  const canEditFreightModes = !isOwnerMode || isPartnerSubscribed;

  const [tab, setTab] = useState<EditorTab>('general');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin-only Cargo login credentials & subscription tier
  const [subscriptionTier, setSubscriptionTier] = useState<PartnerSubscriptionTier>(() =>
    hasCargoPartnerSubscription(initial) ? 'cargo_partner' : 'free'
  );
  const [accountEmail, setAccountEmail] = useState(
    initialCredential?.identifier ||
      initialCredential?.username ||
      initialCredential?.email ||
      initial.accountUsername ||
      initial.accountEmail ||
      ''
  );
  const hasEditedAccountEmailRef = useRef(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [showAccountPassword, setShowAccountPassword] = useState(false);

  useEffect(() => {
    const resolvedCredLogin =
      initialCredential?.identifier || initialCredential?.username || initialCredential?.email || '';
    if (!hasEditedAccountEmailRef.current && resolvedCredLogin) {
      setAccountEmail(resolvedCredLogin);
    }
  }, [initialCredential?.identifier, initialCredential?.username, initialCredential?.email]);

  const logoFileInputRef = useRef<HTMLInputElement>(null);

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) {
      inputEl.value = '';
      return;
    }
    if (file.size >= 15 * 1024 * 1024) {
      setUploadNote(null);
      setErrorMsg('Image file size must be smaller than 15 MB.');
      inputEl.value = '';
      return;
    }
    setErrorMsg(null);
    setUploadNote(null);
    setIsUploadingLogo(true);
    try {
      const compressedDataUrl = await compressImageToDataUrl(file);
      setLogoUrl(compressedDataUrl);
      setUploadNote('Image compressed & ready — click Save Cargo Service below to apply.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to read selected image file.');
    } finally {
      setIsUploadingLogo(false);
      inputEl.value = '';
    }
  };

  // General
  const [id, setId] = useState(initial.id);
  const [name, setName] = useState(initial.name);
  const [shortName, setShortName] = useState(initial.shortName || '');
  const [categoryLabel, setCategoryLabel] = useState(
    initial.categoryLabel === 'Cargo Partner' ? 'Cargo Service' : initial.categoryLabel || 'Cargo Service'
  );
  const [tagline, setTagline] = useState(initial.tagline || '');
  const [feedText, setFeedText] = useState(initial.feedText || initial.tagline || '');
  const [description, setDescription] = useState(initial.description || '');
  const [logoUrl, setLogoUrl] = useState(() => resolveCargoPartnerLogoUrl(initial.id, initial.logoUrl));
  const [websiteUrl, setWebsiteUrl] = useState(initial.websiteUrl || '');
  const [establishedYear, setEstablishedYear] = useState(initial.establishedYear || '');
  const [isActive, setIsActive] = useState(initial.isActive !== false);

  // Regions & Freight Modes
  const [regionsText, setRegionsText] = useState(
    (initial.serviceRegions || []).map((r) => r.country).join(', ')
  );
  const [regionsCursorPos, setRegionsCursorPos] = useState<number>(
    ((initial.serviceRegions || []).map((r) => r.country).join(', ')).length
  );
  const [isRegionsDropdownOpen, setIsRegionsDropdownOpen] = useState(false);
  const [highlightedRegionIndex, setHighlightedRegionIndex] = useState(0);
  const regionsContainerRef = useRef<HTMLDivElement>(null);
  const regionsTextareaRef = useRef<HTMLTextAreaElement>(null);

  const parsedRegionsPreview = useMemo(
    () => parseCommaSeparatedCountries(regionsText),
    [regionsText]
  );
  const selectedCountryCodes = useMemo(
    () =>
      new Set(
        parsedRegionsPreview
          .map((countryName) => findCountryByName(countryName)?.code)
          .filter((code): code is string => Boolean(code))
      ),
    [parsedRegionsPreview]
  );
  const activeCountrySegment = useMemo(
    () => getActiveCountrySegment(regionsText, regionsCursorPos),
    [regionsText, regionsCursorPos]
  );
  const preloadedCountryOptions = useMemo(
    () => getPreloadedCountryOptions(activeCountrySegment.query, 12),
    [activeCountrySegment.query]
  );

  useEffect(() => {
    setHighlightedRegionIndex(0);
  }, [activeCountrySegment.query]);

  useEffect(() => {
    if (!isRegionsDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (regionsContainerRef.current && !regionsContainerRef.current.contains(e.target as Node)) {
        setIsRegionsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isRegionsDropdownOpen]);

  const handlePickCountryOption = (countryName: string) => {
    const targetOption = findCountryByName(countryName);
    const isTogglingOff =
      Boolean(targetOption) &&
      !activeCountrySegment.query.trim() &&
      selectedCountryCodes.has(targetOption!.code);

    if (isTogglingOff && targetOption) {
      const idxToRemove = parsedRegionsPreview.findIndex(
        (token) => findCountryByName(token)?.code === targetOption.code
      );
      if (idxToRemove !== -1) {
        const nextText = removeCountryFromRegionsText(regionsText, idxToRemove);
        const formatted = nextText ? `${nextText}, ` : '';
        setRegionsText(formatted);
        setRegionsCursorPos(formatted.length);
        requestAnimationFrame(() => {
          const el = regionsTextareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(formatted.length, formatted.length);
          }
        });
        return;
      }
    }

    const { nextText, nextCursorPos } = insertCountryIntoRegionsText(
      regionsText,
      countryName,
      regionsCursorPos
    );
    setRegionsText(nextText);
    setRegionsCursorPos(nextCursorPos);
    setHighlightedRegionIndex(0);
    requestAnimationFrame(() => {
      const el = regionsTextareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }
    });
  };

  const handleRemoveCountryChip = (idx: number) => {
    const nextText = removeCountryFromRegionsText(regionsText, idx);
    setRegionsText(nextText);
    setRegionsCursorPos(nextText.length);
  };

  const handleRegionsKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isRegionsDropdownOpen || preloadedCountryOptions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedRegionIndex((prev) => (prev + 1) % preloadedCountryOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedRegionIndex((prev) =>
        (prev - 1 + preloadedCountryOptions.length) % preloadedCountryOptions.length
      );
    } else if (e.key === 'Enter') {
      const chosen = preloadedCountryOptions[highlightedRegionIndex];
      if (chosen) {
        e.preventDefault();
        handlePickCountryOption(chosen.name);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsRegionsDropdownOpen(false);
    }
  };

  const [servicesList, setServicesList] = useState<string[]>(() =>
    normalizeServiceItemsList(initial.servicesOffered || [])
  );
  const [serviceDraft, setServiceDraft] = useState('');
  const serviceInputRef = useRef<HTMLInputElement>(null);

  const handleCommitServiceDraft = () => {
    if (!serviceDraft.trim()) return;
    setServicesList((prev) => appendServicesFromInput(prev, serviceDraft));
    setServiceDraft('');
    requestAnimationFrame(() => {
      serviceInputRef.current?.focus();
    });
  };

  const [freightModes, setFreightModes] = useState<PartnerFreightMode[]>(initial.freightModes || []);
  const [volumetricRule, setVolumetricRule] = useState(initial.volumetricRule || '');

  // Branches & Hours
  const [addresses, setAddresses] = useState<PartnerBranchAddress[]>(initial.addresses || []);
  const [timezone, setTimezone] = useState(initial.businessHours?.timezone || 'MMT (UTC+6:30)');
  const [hoursSummary, setHoursSummary] = useState(initial.businessHours?.summary || '');
  const [scheduleRows, setScheduleRows] = useState(initial.businessHours?.schedule || []);

  // Contacts, Announcements & Cargo Guidelines
  const [phones, setPhones] = useState<PartnerPhoneContact[]>(() =>
    (initial.contacts?.phones || []).map((p) => ({
      ...p,
      number: sanitizePhoneDialInput(p.number),
    }))
  );
  const [whatsappList, setWhatsappList] = useState<PartnerMessagingContact[]>(() =>
    (initial.contacts?.whatsapp || []).map((w) => ({
      ...w,
      value: sanitizePhoneDialInput(w.value),
    }))
  );
  const [viberList, setViberList] = useState<PartnerMessagingContact[]>(() =>
    (initial.contacts?.viber || []).map((v) => ({
      ...v,
      value: sanitizePhoneDialInput(v.value),
    }))
  );
  const handleDialNumberKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === ' ' || e.code === 'Space') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
    }
  };
  const handleDialNumberPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    currentValue: string,
    onUpdate: (nextValue: string) => void
  ) => {
    const pasted =
      e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
    if (!pasted) return;
    e.preventDefault();
    const inputEl = e.currentTarget;
    const { nextValue, nextCaretPos } = applySanitizedDialPaste(
      currentValue,
      pasted,
      inputEl.selectionStart,
      inputEl.selectionEnd
    );
    onUpdate(nextValue);
    requestAnimationFrame(() => {
      try {
        inputEl.setSelectionRange(nextCaretPos, nextCaretPos);
      } catch {}
    });
  };
  const [facebookList, setFacebookList] = useState<{ label: string; url: string }[]>(
    initial.contacts?.facebook || []
  );
  const [contactEmail, setContactEmail] = useState(initial.contacts?.email || '');
  const [announcements, setAnnouncements] = useState<PartnerAnnouncement[]>(initial.announcements || []);
  const [acceptedCargoText, setAcceptedCargoText] = useState((initial.acceptedCargo || []).join('\n'));
  const [restrictedCargoText, setRestrictedCargoText] = useState((initial.restrictedCargo || []).join('\n'));
  const [labelingStepsText, setLabelingStepsText] = useState((initial.warehouseLabelingSteps || []).join('\n'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim() || !description.trim()) {
      setErrorMsg('Business Name and Description are required.');
      setTab('general');
      return;
    }

    const normalizeOptionalHttpUrl = (raw: string): string | null => {
      const trimmed = raw.trim();
      if (!trimmed) return '';
      if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
      const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      try {
        const parsed = new URL(withScheme);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        return parsed.toString();
      } catch {
        return null;
      }
    };

    const trimmedWebsiteInput = websiteUrl.trim();
    const normalizedWebsiteUrl = trimmedWebsiteInput
      ? resolveSafePartnerWebsiteUrl(trimmedWebsiteInput)
      : '';
    if (trimmedWebsiteInput && !normalizedWebsiteUrl) {
      setErrorMsg('Please enter a valid Website URL (e.g. https://example.com).');
      if (tab !== 'contacts') {
        setTab('general');
      }
      return;
    }

    const normalizedFacebookList: { label: string; url: string }[] = [];
    for (const fb of facebookList) {
      if (!fb.url.trim()) continue;
      const normalizedFbUrl = normalizeOptionalHttpUrl(fb.url);
      if (!normalizedFbUrl) {
        setErrorMsg('Please enter a valid Facebook page URL (e.g. https://facebook.com/yourpage).');
        setTab('contacts');
        return;
      }
      normalizedFacebookList.push({
        label: fb.label.trim() || 'Facebook Page',
        url: normalizedFbUrl,
      });
    }

    if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail.trim())) {
      setErrorMsg('Please enter a valid Contact Email address.');
      setTab('contacts');
      return;
    }

    let parsedCredentialLogin: ReturnType<typeof normalizeCargoLoginIdentifier> | null = null;
    if (!isOwnerMode) {
      const rawLogin = accountEmail.trim();
      const existingLogin =
        initialCredential?.identifier || initialCredential?.username || initialCredential?.email || '';
      if (existingLogin && !rawLogin) {
        setErrorMsg('Login username or email cannot be blank once login access is enabled.');
        setTab('general');
        return;
      }
      if (rawLogin) {
        parsedCredentialLogin = normalizeCargoLoginIdentifier(rawLogin);
        if (parsedCredentialLogin.kind === 'invalid') {
          setErrorMsg(
            parsedCredentialLogin.error || 'Please enter a valid Cargo Service login username or email address.'
          );
          setTab('general');
          return;
        }
      }
      if (accountPassword && accountPassword.length < 8) {
        setErrorMsg('Cargo Service login password must be at least 8 characters long.');
        setTab('general');
        return;
      }
      if (
        parsedCredentialLogin &&
        !initialCredential?.hasPassword &&
        !initial.ownerUid &&
        !initial.hasAccount &&
        !accountPassword
      ) {
        setErrorMsg('Please set an initial password (min 8 characters) for this Cargo Service login.');
        setTab('general');
        return;
      }
    }

    const parsedRegions = parseCommaSeparatedCountries(regionsText).map((country) => ({ country }));

    const parseLines = (raw: string) =>
      raw
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

    const finalServices = appendServicesFromInput(servicesList, serviceDraft);

    const payload: Partial<CargoPartner> = {
      ...(!isOwnerMode && id.trim() ? { id: id.trim().toLowerCase() } : {}),
      name: name.trim(),
      shortName: shortName.trim() || name.trim(),
      categoryLabel: categoryLabel.trim() || 'Cargo Service',
      tagline: tagline.trim() || 'International Air Cargo & Logistics',
      feedText: feedText.trim() || tagline.trim() || 'Cargo & Logistics',
      description: description.trim(),
      logoUrl: resolveCargoPartnerLogoUrl(initial.id || id, normalizeImageInputUrl(logoUrl)),
      fallbackLogoUrl: resolveCargoPartnerFallbackLogoUrl(
        initial.id || id,
        initial.fallbackLogoUrl,
        normalizeImageInputUrl(logoUrl)
      ),
      websiteUrl: normalizedWebsiteUrl,
      establishedYear: establishedYear.trim(),
      ...(!isOwnerMode ? { isActive, subscriptionTier } : {}),
      serviceRegions: parsedRegions,
      servicesOffered: finalServices,
      ...(canEditFreightModes
        ? {
            freightModes: freightModes
              .filter((m) => m.title.trim() || m.transitTime.trim() || m.cutOffSchedule.trim())
              .map((m) => ({
                ...m,
                title:
                  m.title.trim() ||
                  `${m.mode.charAt(0).toUpperCase()}${m.mode.slice(1)} Freight`,
              })),
          }
        : {}),
      addresses: addresses.filter((a) => a.branchName.trim() || a.addressLine.trim()),
      businessHours: {
        timezone: timezone.trim() || 'MMT (UTC+6:30)',
        summary: hoursSummary.trim() || 'Mon – Sat: 09:00 AM – 06:00 PM',
        schedule: scheduleRows.filter((row) => row.days.trim() && row.hours.trim()),
      },
      announcements: announcements.filter((a) => a.title.trim() || a.content.trim()),
      contacts: {
        phones: phones
          .map((p) => ({ ...p, number: sanitizePhoneDialInput(p.number) }))
          .filter((p) => p.number),
        whatsapp: whatsappList
          .map((w) => ({ ...w, value: sanitizePhoneDialInput(w.value) }))
          .filter((w) => w.value),
        viber: viberList
          .map((v) => ({ ...v, value: sanitizePhoneDialInput(v.value) }))
          .filter((v) => v.value),
        facebook: normalizedFacebookList,
        ...(contactEmail.trim() ? { email: contactEmail.trim() } : {}),
      },
      volumetricRule: volumetricRule.trim(),
      acceptedCargo: parseLines(acceptedCargoText),
      restrictedCargo: parseLines(restrictedCargoText),
      warehouseLabelingSteps: parseLines(labelingStepsText),
    };

    const cleanLoginIdentifier = parsedCredentialLogin?.value || '';
    const credentialPayload = !isOwnerMode
      ? {
          ...(cleanLoginIdentifier ? { identifier: cleanLoginIdentifier } : {}),
          ...(parsedCredentialLogin?.kind === 'email' ? { email: cleanLoginIdentifier } : {}),
          ...(parsedCredentialLogin?.kind === 'username' ? { username: cleanLoginIdentifier } : {}),
          ...(accountPassword ? { password: accountPassword } : {}),
          subscriptionTier,
        }
      : undefined;

    setIsSaving(true);
    try {
      await onSave(payload, isNew, credentialPayload);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save cargo service.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isNew ? 'Create New Cargo Service' : 'Edit Cargo Service'}
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 flex items-center justify-center">
              <Truck className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isNew ? 'Create New Cargo Service' : `Edit Cargo Service: ${partner?.shortName || partner?.name}`}
              </h3>
              <p className="text-[11px] text-slate-500">
                Changes update the home feed card and cargo service page immediately.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cargo service editor"
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5 shrink-0">
          {(
            [
              { id: 'general', label: '1. Identity & Feed Card' },
              { id: 'regions', label: '2. Regions & Freight Modes' },
              { id: 'branches', label: '3. Branches & Hours' },
              { id: 'contacts', label: '4. Contacts & Updates' },
            ] as { id: EditorTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Form Content */}
        <form noValidate onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-4 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium">
              {errorMsg}
            </div>
          )}

          {tab === 'general' && (
            <div className="space-y-3">
              {isOwnerMode && (
                <div
                  data-testid="owner-subscription-status-card"
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isPartnerSubscribed
                      ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                      : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {isPartnerSubscribed ? (
                        <Crown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>
                        {isPartnerSubscribed ? 'Cargo Partner Subscription Active' : 'Free Cargo Service Plan'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isPartnerSubscribed
                        ? 'Your account has full access to update company info, regions, branches, contacts, announcements, and Freight Mode & Schedule.'
                        : 'You can freely edit your profile, branches, contacts, regions, and announcements. To add or update Freight Mode & Schedule, subscribe as a Cargo Partner via our Facebook page.'}
                    </p>
                  </div>
                  {!isPartnerSubscribed && (
                    <a
                      href={LUUKYONE_FACEBOOK_PAGE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-[11px] shadow-xs transition-colors"
                    >
                      <Facebook className="w-3.5 h-3.5 fill-current" />
                      <span>Contact Facebook Page</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Business Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Khint Power International Trading Co.,Ltd."
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Short Display Name
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="e.g. Khint Power Cargo"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className={`grid grid-cols-1 ${isOwnerMode ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3`}>
                {!isOwnerMode && (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      URL Slug ID {isNew ? '(optional)' : '(locked)'}
                    </label>
                    <input
                      type="text"
                      disabled={!isNew}
                      value={id}
                      onChange={(e) => setId(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ''))}
                      placeholder="auto-generated-from-name"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white disabled:opacity-60"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Category Badge
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={categoryLabel}
                    onChange={(e) => setCategoryLabel(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Established Year
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={establishedYear}
                    onChange={(e) => setEstablishedYear(e.target.value)}
                    placeholder="2019"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Feed Card Subtitle
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={feedText}
                    onChange={(e) => setFeedText(e.target.value)}
                    placeholder="e.g. Cargo & E-commerce"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Detail Page Tagline
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="e.g. International Air Cargo & E-Commerce Forwarding"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  About / Description *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the cargo service's core shipping offerings and routes..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="cargo-editor-logo-file-input"
                      className="block font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Logo URL or Upload Image
                    </label>
                    <div
                      className={`relative overflow-hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 cursor-pointer select-none ${
                        isUploadingLogo ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      <span className="pointer-events-none">{isUploadingLogo ? 'Uploading...' : 'Upload File'}</span>
                      <input
                        id="cargo-editor-logo-file-input"
                        ref={logoFileInputRef}
                        type="file"
                        accept="image/*"
                        disabled={isUploadingLogo}
                        aria-label="Upload cargo service logo image"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                        onChange={handleImageFileChange}
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={500000}
                      value={logoUrl}
                      onChange={(e) => {
                        setLogoUrl(e.target.value);
                        setUploadNote(null);
                      }}
                      placeholder="https://... or attach image file"
                      className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                    <label
                      htmlFor="cargo-editor-logo-file-input"
                      aria-label="Attach cargo logo from preview"
                      title="Click to upload image file"
                      className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-0.5 cursor-pointer hover:border-sky-500 transition-colors"
                    >
                      <PartnerLogoImg
                        logoUrl={logoUrl || DEFAULT_LUUKYONE_LOGO_URL}
                        alt="Logo preview"
                        className="w-full h-full object-contain rounded-lg"
                        fallback={<Truck className="w-4 h-4 text-slate-400" />}
                      />
                    </label>
                  </div>
                  {uploadNote && (
                    <p className="mt-1 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                      {uploadNote}
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="cargo-editor-website-input"
                      className="block font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Website URL (optional)
                    </label>
                    {websiteUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => setWebsiteUrl('')}
                        className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    id="cargo-editor-website-input"
                    type="text"
                    maxLength={300}
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {!isOwnerMode && (
                <>
                  <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    <span className="font-semibold">Show this Cargo Service card in the public feed</span>
                  </label>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>Cargo Service Login Credentials &amp; Subscription</span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Username or email / password for direct Cargo Service login
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Subscription Tier
                        </label>
                        <select
                          value={subscriptionTier}
                          onChange={(e) => setSubscriptionTier(e.target.value as PartnerSubscriptionTier)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          <option value="free">Free Plan (Basic Info Only)</option>
                          <option value="cargo_partner">Cargo Partner (Freight Modes Unlocked)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Account Login Username or Email
                        </label>
                        <input
                          type="text"
                          value={accountEmail}
                          onChange={(e) => {
                            hasEditedAccountEmailRef.current = true;
                            setAccountEmail(e.target.value);
                          }}
                          placeholder="cargo_username or service@cargo.com"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                        {(initialCredential?.identifier || initialCredential?.username || initialCredential?.email) && (
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            Current login:{' '}
                            {initialCredential?.identifier ||
                              initialCredential?.username ||
                              initialCredential?.email}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {initialCredential?.hasPassword || initial.ownerUid
                            ? 'New Password (optional)'
                            : 'Login Password (min 8 chars)'}
                        </label>
                        <div className="relative">
                          <input
                            type={showAccountPassword ? 'text' : 'password'}
                            value={accountPassword}
                            onChange={(e) => setAccountPassword(e.target.value)}
                            placeholder={
                              initialCredential?.hasPassword || initial.ownerUid
                                ? '•••••••• (unchanged)'
                                : 'Min 8 characters'
                            }
                            className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAccountPassword((s) => !s)}
                            aria-label={showAccountPassword ? 'Hide login password' : 'Show login password'}
                            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showAccountPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'regions' && (
            <div className="space-y-4">
              <div ref={regionsContainerRef} className="relative">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Served Countries / Regions (comma-separated)
                </label>
                <textarea
                  ref={regionsTextareaRef}
                  rows={2}
                  value={regionsText}
                  onFocus={(e) => {
                    setRegionsCursorPos(e.currentTarget.selectionStart ?? regionsText.length);
                    setIsRegionsDropdownOpen(true);
                  }}
                  onClick={(e) => {
                    setRegionsCursorPos(e.currentTarget.selectionStart ?? regionsText.length);
                    setIsRegionsDropdownOpen(true);
                  }}
                  onKeyUp={(e) => {
                    setRegionsCursorPos(e.currentTarget.selectionStart ?? regionsText.length);
                  }}
                  onKeyDown={handleRegionsKeyDown}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setRegionsText(nextVal);
                    setRegionsCursorPos(e.target.selectionStart ?? nextVal.length);
                    setIsRegionsDropdownOpen(true);
                    setHighlightedRegionIndex(0);
                  }}
                  placeholder="Type a country name (e.g. Myanmar, Thailand, UK, Japan) and tap to select..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />

                {isRegionsDropdownOpen && preloadedCountryOptions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Preloaded country options"
                    className="mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden"
                  >
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {activeCountrySegment.query
                          ? `Matching countries for "${activeCountrySegment.query}" (tap to select)`
                          : 'Popular countries (tap to add)'}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setIsRegionsDropdownOpen(false);
                        }}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto p-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1">
                      {preloadedCountryOptions.map((country, idx) => {
                        const isAdded = selectedCountryCodes.has(country.code);
                        const isHighlighted = idx === highlightedRegionIndex;
                        return (
                          <button
                            key={country.code}
                            type="button"
                            role="option"
                            aria-selected={isAdded}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handlePickCountryOption(country.name);
                            }}
                            onMouseEnter={() => setHighlightedRegionIndex(idx)}
                            className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                              isHighlighted
                                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 ring-1 ring-sky-200 dark:ring-sky-800'
                                : isAdded
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <CountryFlag country={country} className="w-5 h-3.5" />
                              <span className="font-medium truncate">{country.name}</span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                {country.code}
                              </span>
                              {isAdded && (
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {parsedRegionsPreview.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Selected countries flag preview">
                    {parsedRegionsPreview.map((regionName, idx) => {
                      const matched = findCountryByName(regionName);
                      return (
                        <span
                          key={`${regionName}-${idx}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                            matched
                              ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                          }`}
                          title={
                            matched
                              ? `Matched flag: ${matched.name} (${matched.code})`
                              : 'Unrecognized country name — tap a preloaded option to match flag'
                          }
                        >
                          <CountryFlagByName countryName={regionName} className="w-4 h-3" />
                          <span>
                            {matched && matched.name.toLowerCase() !== regionName.toLowerCase()
                              ? `${regionName} (${matched.code})`
                              : regionName}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${regionName}`}
                            onClick={() => handleRemoveCountryChip(idx)}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="partner-services-input"
                    className="block font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Services Offered
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Type service and press Enter or click Add
                  </span>
                </div>

                <div className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus-within:ring-2 focus-within:ring-sky-500/30 focus-within:border-sky-500 transition-colors space-y-2.5">
                  {servicesList.length > 0 && (
                    <div className="flex flex-wrap gap-1.5" aria-label="Added services offered">
                      {servicesList.map((service, idx) => (
                        <span
                          key={`${service}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold shadow-2xs"
                        >
                          <span>{service}</span>
                          <button
                            type="button"
                            aria-label={`Remove service ${service}`}
                            onClick={() => setServicesList((prev) => removeServiceItemAt(prev, idx))}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      ref={serviceInputRef}
                      id="partner-services-input"
                      type="text"
                      value={serviceDraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.includes('\n')) {
                          setServicesList((prev) => appendServicesFromInput(prev, val));
                          setServiceDraft('');
                        } else {
                          setServiceDraft(val);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCommitServiceDraft();
                        } else if (e.key === 'Backspace' && !serviceDraft && servicesList.length > 0) {
                          setServicesList((prev) => removeServiceItemAt(prev, prev.length - 1));
                        }
                      }}
                      placeholder="Type a service (e.g. Air Cargo Express) and finish to add..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleCommitServiceDraft}
                      disabled={!serviceDraft.trim()}
                      className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 dark:disabled:text-slate-500 text-white rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Freight Mode &amp; Schedule
                    </span>
                    {isOwnerMode && isPartnerSubscribed && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <Crown className="w-2.5 h-2.5" />
                        <span>Cargo Partner Active</span>
                      </span>
                    )}
                  </div>
                  {canEditFreightModes && (
                    <button
                      type="button"
                      data-testid="add-freight-mode-btn"
                      onClick={() =>
                        setFreightModes((prev) => [
                          ...prev,
                          {
                            mode: 'air',
                            title: 'Air Cargo',
                            transitTime: '3 – 5 Days',
                            cutOffSchedule: 'Daily intake',
                            minWeight: '1 kg',
                            rateNote: 'Actual or volumetric weight',
                            highlights: [],
                          },
                        ])
                      }
                      className="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Freight Mode
                    </button>
                  )}
                </div>

                {!canEditFreightModes ? (
                  <div
                    data-testid="freight-mode-locked-banner"
                    className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          Cargo Partner Subscription Required
                        </h4>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          Adding or editing Freight Mode &amp; Schedule is a premium Cargo Partner feature. You can freely update your business info, regions, branches, contacts, and announcements on the Free Plan. Contact our Facebook page for a Cargo Partner subscription.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a
                        href={LUUKYONE_FACEBOOK_PAGE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="freight-mode-facebook-cta"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs shadow-xs transition-colors"
                      >
                        <Facebook className="w-3.5 h-3.5 fill-current" />
                        <span>Contact our Facebook Page</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    {freightModes.length > 0 && (
                      <div className="pt-2 border-t border-amber-200/70 dark:border-amber-800/50 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Current Published Freight Modes (Read-Only)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 opacity-80">
                          {freightModes.map((fm, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 text-[11px]"
                            >
                              <div className="font-bold text-slate-800 dark:text-slate-100">{fm.title}</div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {fm.transitTime} · {fm.cutOffSchedule}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  freightModes.map((fm, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={fm.mode}
                          aria-label={`Freight mode type ${idx + 1}`}
                          onChange={(e) =>
                            setFreightModes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, mode: e.target.value as PartnerFreightMode['mode'] } : item
                              )
                            )
                          }
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        >
                          <option value="air">Air Freight</option>
                          <option value="sea">Sea Freight</option>
                          <option value="land">Land / Express Truck</option>
                          <option value="express">Express Courier</option>
                          <option value="ecommerce">E-Commerce Parcel</option>
                        </select>
                        <input
                          type="text"
                          value={fm.title}
                          onChange={(e) =>
                            setFreightModes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                            )
                          }
                          placeholder="Title (e.g. Air Cargo Express)"
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={fm.minWeight || ''}
                            onChange={(e) =>
                              setFreightModes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, minWeight: e.target.value } : item))
                              )
                            }
                            placeholder="Min weight (e.g. 1 kg)"
                            className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => setFreightModes((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label={`Remove freight mode ${idx + 1}`}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={fm.transitTime}
                          onChange={(e) =>
                            setFreightModes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, transitTime: e.target.value } : item))
                            )
                          }
                          placeholder="Transit time"
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <input
                          type="text"
                          value={fm.cutOffSchedule}
                          onChange={(e) =>
                            setFreightModes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, cutOffSchedule: e.target.value } : item))
                            )
                          }
                          placeholder="Cut-off schedule"
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <input
                          type="text"
                          value={fm.rateNote}
                          onChange={(e) =>
                            setFreightModes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, rateNote: e.target.value } : item))
                            )
                          }
                          placeholder="Rate note"
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Chargeable / Volumetric Weight Rule
                </label>
                <textarea
                  rows={2}
                  value={volumetricRule}
                  onChange={(e) => setVolumetricRule(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          {tab === 'branches' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Warehouse &amp; Branch Addresses
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddresses((prev) => [
                        ...prev,
                        {
                          id: `branch-${Date.now()}`,
                          country: 'Myanmar',
                          city: '',
                          branchName: '',
                          addressLine: '',
                          postalCode: '',
                          receivingCodeHint: '',
                          hoursNote: '',
                        },
                      ])
                    }
                    className="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Branch
                  </button>
                </div>

                {addresses.map((addr, idx) => (
                  <div
                    key={addr.id || idx}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={addr.branchName}
                        onChange={(e) =>
                          setAddresses((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, branchName: e.target.value } : item))
                          )
                        }
                        placeholder="Branch Name"
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={addr.city}
                        onChange={(e) =>
                          setAddresses((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, city: e.target.value } : item))
                          )
                        }
                        placeholder="City (e.g. Yangon)"
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={addr.country}
                          onChange={(e) =>
                            setAddresses((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, country: e.target.value } : item))
                            )
                          }
                          placeholder="Country"
                          className="flex-1 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setAddresses((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove branch ${idx + 1}`}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={addr.addressLine}
                      onChange={(e) =>
                        setAddresses((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, addressLine: e.target.value } : item))
                        )
                      }
                      placeholder="Full street address"
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={addr.receivingCodeHint || ''}
                        onChange={(e) =>
                          setAddresses((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, receivingCodeHint: e.target.value } : item))
                          )
                        }
                        placeholder="Receiving label hint (optional)"
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={addr.hoursNote || ''}
                        onChange={(e) =>
                          setAddresses((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, hoursNote: e.target.value } : item))
                          )
                        }
                        placeholder="Hours note (optional)"
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Timezone</label>
                  <input
                    type="text"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Business Hours Summary
                  </label>
                  <input
                    type="text"
                    value={hoursSummary}
                    onChange={(e) => setHoursSummary(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Schedule Rows</span>
                  <button
                    type="button"
                    onClick={() => setScheduleRows((prev) => [...prev, { days: '', hours: '', note: '' }])}
                    className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Row
                  </button>
                </div>
                {scheduleRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={row.days}
                      onChange={(e) =>
                        setScheduleRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, days: e.target.value } : r))
                        )
                      }
                      placeholder="Days (e.g. Mon – Sat)"
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.hours}
                      onChange={(e) =>
                        setScheduleRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, hours: e.target.value } : r))
                        )
                      }
                      placeholder="Hours (e.g. 09:00 AM – 06:00 PM)"
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={row.note || ''}
                        onChange={(e) =>
                          setScheduleRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, note: e.target.value } : r))
                          )
                        }
                        placeholder="Note"
                        className="flex-1 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => setScheduleRows((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove schedule row ${idx + 1}`}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'contacts' && (
            <div className="space-y-4">
              {/* Phones */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Phone Numbers</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPhones((prev) => [...prev, { id: `phone-${Date.now()}`, label: 'Support Desk', country: '', number: '' }])
                    }
                    className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Phone
                  </button>
                </div>
                {phones.map((ph, idx) => (
                  <div key={ph.id || idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={ph.label}
                      onChange={(e) =>
                        setPhones((prev) => prev.map((p, i) => (i === idx ? { ...p, label: e.target.value } : p)))
                      }
                      placeholder="Label (e.g. Myanmar Desk)"
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <input
                      type="text"
                      value={ph.country || ''}
                      onChange={(e) =>
                        setPhones((prev) => prev.map((p, i) => (i === idx ? { ...p, country: e.target.value } : p)))
                      }
                      placeholder="Country (optional)"
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        inputMode="tel"
                        value={ph.number}
                        onKeyDown={handleDialNumberKeyDown}
                        onPaste={(e) =>
                          handleDialNumberPaste(e, ph.number, (clean) =>
                            setPhones((prev) => prev.map((p, i) => (i === idx ? { ...p, number: clean } : p)))
                          )
                        }
                        onChange={(e) => {
                          const clean = sanitizePhoneDialInput(e.target.value);
                          setPhones((prev) => prev.map((p, i) => (i === idx ? { ...p, number: clean } : p)));
                        }}
                        placeholder="+959..."
                        className="flex-1 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setPhones((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove phone ${idx + 1}`}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* WhatsApp & Viber */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">WhatsApp</span>
                    <button
                      type="button"
                      onClick={() =>
                        setWhatsappList((prev) => [...prev, { id: `wa-${Date.now()}`, label: 'WhatsApp', value: '' }])
                      }
                      className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                  {whatsappList.map((wa, idx) => (
                    <div key={wa.id || idx} className="flex gap-1.5">
                      <input
                        type="text"
                        value={wa.label}
                        onChange={(e) =>
                          setWhatsappList((prev) => prev.map((w, i) => (i === idx ? { ...w, label: e.target.value } : w)))
                        }
                        placeholder="Label"
                        className="w-1/2 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        inputMode="tel"
                        value={wa.value}
                        onKeyDown={handleDialNumberKeyDown}
                        onPaste={(e) =>
                          handleDialNumberPaste(e, wa.value, (clean) =>
                            setWhatsappList((prev) => prev.map((w, i) => (i === idx ? { ...w, value: clean } : w)))
                          )
                        }
                        onChange={(e) => {
                          const clean = sanitizePhoneDialInput(e.target.value);
                          setWhatsappList((prev) => prev.map((w, i) => (i === idx ? { ...w, value: clean } : w)));
                        }}
                        placeholder="+959..."
                        className="w-1/2 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setWhatsappList((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Viber</span>
                    <button
                      type="button"
                      onClick={() =>
                        setViberList((prev) => [...prev, { id: `vb-${Date.now()}`, label: 'Viber', value: '' }])
                      }
                      className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                  {viberList.map((vb, idx) => (
                    <div key={vb.id || idx} className="flex gap-1.5">
                      <input
                        type="text"
                        value={vb.label}
                        onChange={(e) =>
                          setViberList((prev) => prev.map((v, i) => (i === idx ? { ...v, label: e.target.value } : v)))
                        }
                        placeholder="Label"
                        className="w-1/2 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        inputMode="tel"
                        value={vb.value}
                        onKeyDown={handleDialNumberKeyDown}
                        onPaste={(e) =>
                          handleDialNumberPaste(e, vb.value, (clean) =>
                            setViberList((prev) => prev.map((v, i) => (i === idx ? { ...v, value: clean } : v)))
                          )
                        }
                        onChange={(e) => {
                          const clean = sanitizePhoneDialInput(e.target.value);
                          setViberList((prev) => prev.map((v, i) => (i === idx ? { ...v, value: clean } : v)));
                        }}
                        placeholder="+959..."
                        className="w-1/2 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setViberList((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Facebook & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Facebook Pages</span>
                    <button
                      type="button"
                      onClick={() => setFacebookList((prev) => [...prev, { label: 'Facebook Page', url: '' }])}
                      className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                  {facebookList.map((fb, idx) => (
                    <div key={idx} className="flex gap-1.5">
                      <input
                        type="text"
                        value={fb.label}
                        onChange={(e) =>
                          setFacebookList((prev) => prev.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f)))
                        }
                        placeholder="Label"
                        className="w-2/5 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={fb.url}
                        onChange={(e) =>
                          setFacebookList((prev) => prev.map((f, i) => (i === idx ? { ...f, url: e.target.value } : f)))
                        }
                        placeholder="https://facebook.com/..."
                        className="w-3/5 px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setFacebookList((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Contact Email (optional)
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="support@partner.com"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="cargo-editor-contacts-website-input"
                        className="block font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Website URL (optional)
                      </label>
                      {websiteUrl.trim() && (
                        <button
                          type="button"
                          onClick={() => setWebsiteUrl('')}
                          className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      id="cargo-editor-contacts-website-input"
                      type="text"
                      maxLength={300}
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://example.com"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Announcements */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Announcements</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAnnouncements((prev) => [
                        {
                          id: `ann-${Date.now()}`,
                          title: '',
                          date: new Date().toISOString().slice(0, 10),
                          pinned: false,
                          category: 'notice',
                          content: '',
                        },
                        ...prev,
                      ])
                    }
                    className="px-2.5 py-1 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Announcement
                  </button>
                </div>

                {announcements.map((ann, idx) => (
                  <div
                    key={ann.id || idx}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={ann.title}
                        onChange={(e) =>
                          setAnnouncements((prev) =>
                            prev.map((a, i) => (i === idx ? { ...a, title: e.target.value } : a))
                          )
                        }
                        placeholder="Announcement Title"
                        className="sm:col-span-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="date"
                          value={ann.date}
                          onChange={(e) =>
                            setAnnouncements((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, date: e.target.value } : a))
                            )
                          }
                          className="flex-1 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setAnnouncements((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={ann.content}
                      onChange={(e) =>
                        setAnnouncements((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, content: e.target.value } : a))
                        )
                      }
                      placeholder="Announcement details..."
                      className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={ann.category}
                        onChange={(e) =>
                          setAnnouncements((prev) =>
                            prev.map((a, i) =>
                              i === idx ? { ...a, category: e.target.value as PartnerAnnouncement['category'] } : a
                            )
                          )
                        }
                        className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                      >
                        <option value="notice">Notice</option>
                        <option value="rate_update">Rate Update</option>
                        <option value="schedule">Schedule</option>
                        <option value="promotion">Promotion</option>
                      </select>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(ann.pinned)}
                          onChange={(e) =>
                            setAnnouncements((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, pinned: e.target.checked } : a))
                            )
                          }
                        />
                        <span>Pinned</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Accepted Cargo (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={acceptedCargoText}
                    onChange={(e) => setAcceptedCargoText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Restricted Cargo (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={restrictedCargoText}
                    onChange={(e) => setRestrictedCargoText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Warehouse Labeling &amp; Handover Steps (one per line)
                </label>
                <textarea
                  rows={2}
                  value={labelingStepsText}
                  onChange={(e) => setLabelingStepsText(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>
            </div>
          )}

          {/* Footer Submit */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            {errorMsg && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium"
              >
                {errorMsg}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{isNew ? 'Create Cargo Service' : 'Save Cargo Service'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
