import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CargoCredentialSummary,
  CargoPartner,
  PartnerSubscriptionTier,
} from '../types/partner';
import { useTrips } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import { hasCargoPartnerSubscription, normalizeCargoLoginIdentifier } from '../utils/partnerUtils';
import { CountryFlagByName } from './CountrySelect';
import { CargoPartnerEditorModal } from './CargoPartnerEditorModal';
import {
  Search,
  Plus,
  Pencil,
  ExternalLink,
  Trash2,
  Truck,
  MapPin,
  Megaphone,
  Phone,
  KeyRound,
  Crown,
  Check,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { PartnerLogoImg } from './PartnerLogoImg';

interface AdminCargoPartnersSectionProps {
  onFeedback: (banner: { type: 'success' | 'error'; message: string } | null) => void;
}

export const AdminCargoPartnersSection: React.FC<AdminCargoPartnersSectionProps> = ({
  onFeedback,
}) => {
  const { cargoPartners, saveCargoPartner, deleteCargoPartner, openPartnerDetail, upsertPartnerLocally } = useTrips();
  const { isAdmin, getAuthHeaders } = useAuth();

  const [query, setQuery] = useState('');
  const [editingPartner, setEditingPartner] = useState<CargoPartner | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Per-service login credentials & Cargo Partner subscription map
  const [credentialsByPartnerId, setCredentialsByPartnerId] = useState<Record<string, CargoCredentialSummary>>({});
  const [expandedCredPartnerId, setExpandedCredPartnerId] = useState<string | null>(null);
  const [inlineIdentifier, setInlineIdentifier] = useState('');
  const [inlinePassword, setInlinePassword] = useState('');
  const [showInlinePassword, setShowInlinePassword] = useState(false);
  const [inlineTier, setInlineTier] = useState<PartnerSubscriptionTier>('free');
  const [isSavingInlineCreds, setIsSavingInlineCreds] = useState(false);
  const [inlineCredError, setInlineCredError] = useState<string | null>(null);

  const loadCredentials = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;
      const res = await fetch('/api/admin/cargo-credentials', { headers });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          onFeedback({
            type: 'error',
            message: errData?.error || 'Admin session expired. Please sign in again to manage cargo logins.',
          });
        }
        return;
      }
      const list = (await res.json()) as CargoCredentialSummary[];
      if (Array.isArray(list)) {
        const map: Record<string, CargoCredentialSummary> = {};
        for (const item of list) {
          if (item?.partnerId) {
            map[item.partnerId.toLowerCase()] = item;
          }
        }
        setCredentialsByPartnerId(map);
      }
    } catch {}
  }, [isAdmin, getAuthHeaders, onFeedback]);

  useEffect(() => {
    loadCredentials();
  }, [loadCredentials]);

  const filteredPartners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cargoPartners;
    return cargoPartners.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.shortName || '').toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.serviceRegions.some((r) => r.country.toLowerCase().includes(q))
    );
  }, [cargoPartners, query]);

  const handleToggleCredentialsPanel = (partner: CargoPartner) => {
    const cleanId = partner.id.toLowerCase();
    setInlineCredError(null);
    if (expandedCredPartnerId === cleanId) {
      setExpandedCredPartnerId(null);
      return;
    }
    const existingCred = credentialsByPartnerId[cleanId];
    setExpandedCredPartnerId(cleanId);
    setInlineIdentifier(
      existingCred?.identifier ||
        existingCred?.username ||
        existingCred?.email ||
        partner.accountUsername ||
        partner.accountEmail ||
        partner.contacts?.email ||
        ''
    );
    setInlinePassword('');
    setShowInlinePassword(false);
    setInlineTier(hasCargoPartnerSubscription(partner) ? 'cargo_partner' : 'free');
  };

  const handleSaveCredentialsForPartner = async (
    partnerId: string,
    payload: {
      identifier?: string;
      email?: string;
      username?: string;
      password?: string;
      subscriptionTier: PartnerSubscriptionTier;
    },
    partnerSnapshot?: CargoPartner
  ) => {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) {
      throw new Error('Admin authentication required');
    }
    const res = await fetch(`/api/admin/partners/${encodeURIComponent(partnerId)}/credentials`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        ...payload,
        ...(partnerSnapshot ? { partnerSnapshot } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to save cargo login & subscription');
    }
    if (data?.credentialSummary) {
      setCredentialsByPartnerId((prev) => ({
        ...prev,
        [partnerId.toLowerCase()]: data.credentialSummary as CargoCredentialSummary,
      }));
    }
    if (data?.partner) {
      upsertPartnerLocally(data.partner as CargoPartner, { syncFirestore: true });
    }
  };

  const handleSubmitInlineCredentials = async (e: React.FormEvent, partner: CargoPartner) => {
    e.preventDefault();
    onFeedback(null);
    setInlineCredError(null);
    const norm = normalizeCargoLoginIdentifier(inlineIdentifier);
    const existingCred = credentialsByPartnerId[partner.id.toLowerCase()];
    const hasExistingAuth = Boolean(existingCred?.hasPassword || partner.ownerUid || partner.hasAccount);
    if (norm.kind === 'invalid') {
      setInlineCredError(norm.error || 'Please enter a valid login username or email address.');
      return;
    }
    if (inlinePassword && inlinePassword.length < 8) {
      setInlineCredError('Password must be at least 8 characters long.');
      return;
    }
    if (!inlinePassword && !hasExistingAuth) {
      setInlineCredError('Please enter an initial password (at least 8 characters).');
      return;
    }

    setIsSavingInlineCreds(true);
    try {
      await handleSaveCredentialsForPartner(
        partner.id,
        {
          identifier: norm.value,
          ...(norm.kind === 'email' ? { email: norm.value } : { username: norm.value }),
          ...(inlinePassword ? { password: inlinePassword } : {}),
          subscriptionTier: inlineTier,
        },
        partner
      );
      setInlinePassword('');
      setExpandedCredPartnerId(null);
      onFeedback({
        type: 'success',
        message: `Updated login & ${
          inlineTier === 'cargo_partner' ? 'Cargo Partner subscription' : 'Free plan'
        } for "${partner.shortName || partner.name}".`,
      });
    } catch (err: any) {
      const message = err?.message || 'Failed to save login credentials.';
      setInlineCredError(message);
      onFeedback({
        type: 'error',
        message,
      });
    } finally {
      setIsSavingInlineCreds(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingPartner(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (partner: CargoPartner) => {
    setEditingPartner(partner);
    setIsEditorOpen(true);
  };

  const handleSave = async (
    data: Partial<CargoPartner>,
    isNew: boolean,
    credentialPayload?: {
      identifier?: string;
      email?: string;
      username?: string;
      password?: string;
      subscriptionTier: PartnerSubscriptionTier;
    }
  ) => {
    onFeedback(null);
    let saved: CargoPartner;

    if (isNew) {
      const cleanLogin =
        credentialPayload?.identifier?.trim().toLowerCase() ||
        credentialPayload?.username?.trim().toLowerCase() ||
        credentialPayload?.email?.trim().toLowerCase() ||
        '';
      saved = await saveCargoPartner(
        {
          ...data,
          ...(credentialPayload ? { subscriptionTier: credentialPayload.subscriptionTier } : {}),
          ...(cleanLogin ? { accountIdentifier: cleanLogin } : {}),
          ...(credentialPayload?.email?.trim()
            ? { accountEmail: credentialPayload.email.trim().toLowerCase() }
            : {}),
          ...(credentialPayload?.username?.trim()
            ? { accountUsername: credentialPayload.username.trim().toLowerCase() }
            : {}),
          ...(credentialPayload?.password ? { accountPassword: credentialPayload.password } : {}),
        },
        true
      );
    } else {
      const targetId = (data.id || editingPartner?.id || '').trim().toLowerCase();
      if (!targetId) {
        throw new Error('Cargo service ID is required to save changes.');
      }
      const existingCred = credentialsByPartnerId[targetId];
      const tierChanged = Boolean(
        credentialPayload && credentialPayload.subscriptionTier !== (editingPartner?.subscriptionTier || 'free')
      );
      const shouldUpdateCreds = Boolean(
        credentialPayload &&
          (credentialPayload.identifier?.trim() ||
            credentialPayload.email?.trim() ||
            credentialPayload.username?.trim() ||
            credentialPayload.password ||
            (existingCred && tierChanged))
      );

      if (shouldUpdateCreds && credentialPayload) {
        const snapshot = {
          ...(editingPartner || {}),
          ...data,
          id: targetId,
        } as CargoPartner;
        await handleSaveCredentialsForPartner(targetId, credentialPayload, snapshot);
      }

      saved = await saveCargoPartner(
        {
          ...data,
          id: targetId,
          ...(credentialPayload ? { subscriptionTier: credentialPayload.subscriptionTier } : {}),
        },
        false
      );
    }

    await loadCredentials();
    onFeedback({
      type: 'success',
      message: isNew
        ? `Created cargo service "${saved.name}".`
        : `Updated cargo service "${saved.name}".`,
    });
  };

  const handleDelete = async (partner: CargoPartner) => {
    onFeedback(null);
    try {
      await deleteCargoPartner(partner.id);
      setConfirmDeleteId(null);
      setCredentialsByPartnerId((prev) => {
        const next = { ...prev };
        delete next[partner.id.toLowerCase()];
        return next;
      });
      onFeedback({
        type: 'success',
        message: `Removed cargo service "${partner.name}".`,
      });
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Failed to delete cargo service.',
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cargo services by name, slug ID, or country..."
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="px-4 py-2.5 bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Cargo Service</span>
        </button>
      </div>

      {filteredPartners.length === 0 ? (
        <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 text-xs text-slate-500">
          <Truck className="w-7 h-7 mx-auto text-slate-400" />
          <p>No cargo services match your search.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPartners.map((partner) => {
            const cleanId = partner.id.toLowerCase();
            const activeOnFeed = partner.isActive !== false;
            const previewCountries = (partner.serviceRegions || []).slice(0, 6);
            const cred = credentialsByPartnerId[cleanId];
            const isSubscribed = hasCargoPartnerSubscription(partner);
            const isCredPanelOpen = expandedCredPartnerId === cleanId;

            return (
              <div
                key={partner.id}
                data-admin-partner-id={partner.id}
                className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
                      <PartnerLogoImg
                        logoUrl={partner.logoUrl}
                        fallbackLogoUrl={partner.fallbackLogoUrl}
                        alt={partner.name}
                        className="w-full h-full object-contain rounded-lg"
                        fallback={<Truck className="w-6 h-6 text-sky-600" />}
                      />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {partner.name}
                        </h4>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            activeOnFeed
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {activeOnFeed ? 'Active on Feed' : 'Hidden'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isSubscribed
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {isSubscribed && <Crown className="w-2.5 h-2.5" />}
                          <span>{isSubscribed ? 'Cargo Partner' : 'Free Plan'}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            cred?.hasPassword || partner.hasAccount || partner.ownerUid
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          }`}
                        >
                          <KeyRound className="w-2.5 h-2.5" />
                          <span>
                            {cred?.identifier || cred?.username || cred?.email || partner.accountUsername || partner.accountEmail
                              ? `Login: ${
                                  cred?.identifier ||
                                  cred?.username ||
                                  cred?.email ||
                                  partner.accountUsername ||
                                  partner.accountEmail
                                }`
                              : partner.hasAccount || partner.ownerUid
                              ? 'Login Enabled'
                              : 'No Login Set'}
                          </span>
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
                        {partner.feedText || partner.tagline}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono">ID: {partner.id}</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {partner.addresses.length} {partner.addresses.length === 1 ? 'branch' : 'branches'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {partner.contacts?.phones?.length || 0} phones
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Megaphone className="w-3 h-3" />
                          {partner.announcements?.length || 0} announcements
                        </span>
                      </div>

                      {previewCountries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {previewCountries.map((r) => (
                            <span
                              key={r.country}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-[10px] text-slate-600 dark:text-slate-300"
                            >
                              <CountryFlagByName countryName={r.country} className="w-3 h-2" />
                              <span>{r.country}</span>
                            </span>
                          ))}
                          {partner.serviceRegions.length > previewCountries.length && (
                            <span className="text-[10px] text-slate-400">
                              +{partner.serviceRegions.length - previewCountries.length} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`admin-cargo-creds-toggle-${partner.id}`}
                      onClick={() => handleToggleCredentialsPanel(partner)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 border ${
                        isCredPanelOpen
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Login &amp; Plan</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(partner)}
                      className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Service</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openPartnerDetail(partner.id)}
                      className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition-colors cursor-pointer"
                      title="View Business Page"
                      aria-label={`View Business Page for ${partner.name}`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === partner.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(partner)}
                          className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold rounded-xl cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(partner.id)}
                        className="p-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 rounded-xl border border-rose-200/70 dark:border-rose-900/60 transition-colors cursor-pointer"
                        title="Delete Cargo Service"
                        aria-label={`Delete ${partner.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Cargo Service Login Credentials & Subscription Drawer */}
                {isCredPanelOpen && (
                  <form
                    noValidate
                    onSubmit={(e) => handleSubmitInlineCredentials(e, partner)}
                    data-testid={`admin-cargo-creds-form-${partner.id}`}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>Cargo Service Login &amp; Cargo Partner Subscription</span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Assign username or email &amp; password so this service can sign in independently
                      </span>
                    </div>

                    {inlineCredError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-medium">
                        {inlineCredError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Login Username or Email
                        </label>
                        <input
                          type="text"
                          required
                          value={inlineIdentifier}
                          onChange={(e) => setInlineIdentifier(e.target.value)}
                          placeholder="cargo_username or service@cargo.com"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Password {cred?.hasPassword || partner.ownerUid ? '(leave blank to keep)' : '* (min 8 chars)'}
                        </label>
                        <div className="relative">
                          <input
                            type={showInlinePassword ? 'text' : 'password'}
                            required={!cred?.hasPassword && !partner.ownerUid}
                            minLength={inlinePassword ? 8 : undefined}
                            value={inlinePassword}
                            onChange={(e) => setInlinePassword(e.target.value)}
                            placeholder={cred?.hasPassword || partner.ownerUid ? '•••••••• (unchanged)' : 'Set password (8+ chars)'}
                            className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => setShowInlinePassword((s) => !s)}
                            aria-label={showInlinePassword ? 'Hide password' : 'Show password'}
                            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showInlinePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Subscription Tier
                        </label>
                        <select
                          value={inlineTier}
                          onChange={(e) => setInlineTier(e.target.value as PartnerSubscriptionTier)}
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          <option value="free">Free Plan (Basic Info Only)</option>
                          <option value="cargo_partner">Cargo Partner (Unlocks Freight Modes &amp; Schedule)</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedCredPartnerId(null)}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingInlineCreds}
                        className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingInlineCreds ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span>Save Login &amp; Plan</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isEditorOpen && (
        <CargoPartnerEditorModal
          mode="admin"
          partner={editingPartner}
          initialCredential={editingPartner ? credentialsByPartnerId[editingPartner.id.toLowerCase()] || null : null}
          onClose={() => setIsEditorOpen(false)}
          onSave={handleSave}
        />
      )}
    </div>
  );
};
