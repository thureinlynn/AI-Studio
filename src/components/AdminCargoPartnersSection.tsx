import React, { useMemo, useState } from 'react';
import { CargoPartner } from '../types/partner';
import { useTrips } from '../context/TripContext';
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
} from 'lucide-react';
import { getProxiedImageUrl } from '../utils/adUtils';

interface AdminCargoPartnersSectionProps {
  onFeedback: (banner: { type: 'success' | 'error'; message: string } | null) => void;
}

export const AdminCargoPartnersSection: React.FC<AdminCargoPartnersSectionProps> = ({
  onFeedback,
}) => {
  const { cargoPartners, saveCargoPartner, deleteCargoPartner, openPartnerDetail } = useTrips();

  const [query, setQuery] = useState('');
  const [editingPartner, setEditingPartner] = useState<CargoPartner | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  const handleOpenCreate = () => {
    setEditingPartner(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (partner: CargoPartner) => {
    setEditingPartner(partner);
    setIsEditorOpen(true);
  };

  const handleSave = async (data: Partial<CargoPartner>, isNew: boolean) => {
    onFeedback(null);
    const saved = await saveCargoPartner(data, isNew);
    onFeedback({
      type: 'success',
      message: isNew
        ? `Created cargo partner "${saved.name}".`
        : `Updated cargo partner "${saved.name}".`,
    });
  };

  const handleDelete = async (partner: CargoPartner) => {
    onFeedback(null);
    try {
      await deleteCargoPartner(partner.id);
      setConfirmDeleteId(null);
      onFeedback({
        type: 'success',
        message: `Removed cargo partner "${partner.name}".`,
      });
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Failed to delete cargo partner.',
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
            placeholder="Search cargo partners by name, slug ID, or country..."
            className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="px-4 py-2.5 bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Cargo Partner</span>
        </button>
      </div>

      {filteredPartners.length === 0 ? (
        <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2 text-xs text-slate-500">
          <Truck className="w-7 h-7 mx-auto text-slate-400" />
          <p>No cargo partners match your search.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPartners.map((partner) => {
            const activeOnFeed = partner.isActive !== false;
            const previewCountries = (partner.serviceRegions || []).slice(0, 6);
            return (
              <div
                key={partner.id}
                data-admin-partner-id={partner.id}
                className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
                    {partner.logoUrl ? (
                      <img
                        src={getProxiedImageUrl(partner.logoUrl)}
                        alt={partner.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          if (partner.fallbackLogoUrl && target.src !== partner.fallbackLogoUrl) {
                            target.src = partner.fallbackLogoUrl;
                          } else {
                            target.style.display = 'none';
                          }
                        }}
                        className="w-full h-full object-contain rounded-lg"
                      />
                    ) : (
                      <Truck className="w-6 h-6 text-sky-600" />
                    )}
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
                    onClick={() => handleOpenEdit(partner)}
                    className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Partner</span>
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
                      title="Delete Cargo Partner"
                      aria-label={`Delete ${partner.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isEditorOpen && (
        <CargoPartnerEditorModal
          partner={editingPartner}
          onClose={() => setIsEditorOpen(false)}
          onSave={handleSave}
        />
      )}
    </div>
  );
};
