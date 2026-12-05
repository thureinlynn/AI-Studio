import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTrips } from '../context/TripContext';
import { useAuth } from '../context/AuthContext';
import {
  findDidYouMeanPartnerSuggestion,
  getCargoPartnerSearchSuggestions,
  loadRecentPartnerSearches,
  paginateCargoItems,
  removeRecentPartnerSearch,
  saveRecentPartnerSearch,
  searchCargoPartnersDirectory,
  sortCargoPartnersAlphabetically,
} from '../utils/partnerUtils';
import { PartnerLogoImg } from './PartnerLogoImg';
import { CountryFlagByName } from './CountrySelect';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe2,
  Loader2,
  MapPin,
  Pencil,
  Search,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';

const PARTNER_SEARCH_DEBOUNCE_MS = 300;

type PartnerPopoverOption =
  | { kind: 'intent'; query: string }
  | { kind: 'partner'; id: string; name: string }
  | { kind: 'freight'; modeTitle: string; partnerId: string }
  | { kind: 'country'; country: string }
  | { kind: 'recent'; query: string };

export const CargoPartnersView: React.FC = () => {
  const { cargoPartners, openPartnerDetail, openCargoOwnerEditor } = useTrips();
  const { isCargo, cargoPartnerId } = useAuth();
  const [inputQuery, setInputQuery] = useState('');
  const [committedQuery, setCommittedQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentPartnerSearches()
  );
  const [currentPage, setCurrentPage] = useState(1);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isPopoverOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsPopoverOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isPopoverOpen]);

  const sortedPartners = useMemo(() => {
    return sortCargoPartnersAlphabetically(cargoPartners);
  }, [cargoPartners]);

  const searchResults = useMemo(() => {
    return searchCargoPartnersDirectory(sortedPartners, committedQuery);
  }, [sortedPartners, committedQuery]);

  const pagination = useMemo(() => {
    return paginateCargoItems(searchResults, currentPage);
  }, [searchResults, currentPage]);

  useEffect(() => {
    if (currentPage !== pagination.currentPage) {
      setCurrentPage(pagination.currentPage);
    }
  }, [currentPage, pagination.currentPage]);

  const goToPage = useCallback((targetPage: number) => {
    setCurrentPage(targetPage);
    if (typeof window !== 'undefined') {
      if (sectionRef.current && typeof sectionRef.current.scrollIntoView === 'function') {
        sectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, []);

  const suggestions = useMemo(() => {
    return getCargoPartnerSearchSuggestions(sortedPartners, inputQuery, recentSearches);
  }, [sortedPartners, inputQuery, recentSearches]);

  const didYouMean = useMemo(() => {
    if (!committedQuery.trim() || searchResults.length > 0) return null;
    return findDidYouMeanPartnerSuggestion(sortedPartners, committedQuery);
  }, [committedQuery, searchResults.length, sortedPartners]);

  const flatOptions = useMemo<PartnerPopoverOption[]>(() => {
    const list: PartnerPopoverOption[] = [];
    if (suggestions.parsedIntent && inputQuery.trim()) {
      list.push({ kind: 'intent', query: inputQuery.trim() });
    }
    for (const p of suggestions.topPartners) {
      list.push({ kind: 'partner', id: p.id, name: p.name });
    }
    for (const f of suggestions.freightModes) {
      list.push({ kind: 'freight', modeTitle: f.modeTitle, partnerId: f.partnerId });
    }
    for (const c of suggestions.countries) {
      list.push({ kind: 'country', country: c });
    }
    for (const r of suggestions.recentSearches) {
      list.push({ kind: 'recent', query: r });
    }
    return list;
  }, [suggestions, inputQuery]);

  const commitSearch = useCallback(
    (nextQuery: string, options: { recordHistory?: boolean; closePopover?: boolean } = {}) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      const trimmed = nextQuery.trim();
      if (options.recordHistory && trimmed.length >= 2) {
        setRecentSearches(saveRecentPartnerSearch(trimmed));
      }
      if (options.closePopover) {
        setIsPopoverOpen(false);
        setHighlightedIndex(-1);
      }
      setCommittedQuery(nextQuery);
      setCurrentPage(1);
      setIsSearching(false);
    },
    []
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputQuery(val);
    setIsPopoverOpen(true);
    setHighlightedIndex(-1);

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    if (val === committedQuery) {
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    debounceRef.current = setTimeout(() => {
      commitSearch(val);
    }, PARTNER_SEARCH_DEBOUNCE_MS);
  };

  const handleSelectOption = useCallback(
    (opt: PartnerPopoverOption) => {
      if (opt.kind === 'partner') {
        setRecentSearches(saveRecentPartnerSearch(opt.name));
        setInputQuery(opt.name);
        commitSearch(opt.name, { closePopover: true });
        return;
      }
      const targetQuery =
        opt.kind === 'freight'
          ? opt.modeTitle
          : opt.kind === 'country'
            ? opt.country
            : opt.query;
      setInputQuery(targetQuery);
      commitSearch(targetQuery, { recordHistory: true, closePopover: true });
    },
    [commitSearch]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsPopoverOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    if (e.key === 'ArrowDown' && flatOptions.length > 0) {
      e.preventDefault();
      setIsPopoverOpen(true);
      setHighlightedIndex((prev) => (prev + 1) % flatOptions.length);
      return;
    }

    if (e.key === 'ArrowUp' && flatOptions.length > 0) {
      e.preventDefault();
      setIsPopoverOpen(true);
      setHighlightedIndex((prev) => (prev <= 0 ? flatOptions.length - 1 : prev - 1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (isPopoverOpen && highlightedIndex >= 0 && flatOptions[highlightedIndex]) {
        handleSelectOption(flatOptions[highlightedIndex]);
      } else {
        commitSearch(inputQuery, { recordHistory: true, closePopover: true });
      }
    }
  };

  const clearSearch = () => {
    setInputQuery('');
    commitSearch('', { closePopover: false });
    inputRef.current?.focus();
  };

  const hasActiveSearch = Boolean(committedQuery.trim());
  const showPopover =
    isPopoverOpen &&
    (Boolean(suggestions.parsedIntent) ||
      suggestions.topPartners.length > 0 ||
      suggestions.freightModes.length > 0 ||
      suggestions.countries.length > 0 ||
      suggestions.recentSearches.length > 0);

  return (
    <section ref={sectionRef} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header & Filter */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/50">
            <Truck className="w-6 h-6 stroke-[2]" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Cargo Services
              </h1>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {searchResults.length}{' '}
                {hasActiveSearch
                  ? searchResults.length === 1
                    ? 'match · Best match'
                    : 'matches · Best match'
                  : searchResults.length === 1
                    ? 'service · A–Z'
                    : 'services · A–Z'}
                {pagination.totalPages > 1
                  ? ` · Page ${pagination.currentPage} of ${pagination.totalPages}`
                  : ''}
              </span>
              {isSearching && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 animate-pulse">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Ranking...</span>
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
              Browse verified cargo services sorted A–Z, or search by service name, freight mode, schedule, subject, or destination country.
            </p>
          </div>
        </div>

        {/* Search Input & Owner Quick Action */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full md:w-auto shrink-0">
          {isCargo && cargoPartnerId && (
            <button
              type="button"
              data-testid="cargo-directory-manage-my-service-btn"
              onClick={() => openCargoOwnerEditor()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Manage My Cargo Service</span>
            </button>
          )}
          <div ref={searchBoxRef} className="relative w-full md:w-96 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showPopover}
            aria-controls="cargo-partner-search-listbox"
            aria-autocomplete="list"
            value={inputQuery}
            onFocus={() => setIsPopoverOpen(true)}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder="Search cargo service, freight mode, subject, or country..."
            aria-label="Filter cargo services"
            className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
          />
          {isSearching ? (
            <div
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-blue-600 dark:text-blue-400 pointer-events-none"
              aria-label="Searching cargo services"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            </div>
          ) : (
            inputQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear cargo service filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )
          )}

          {showPopover && (
            <div
              id="cargo-partner-search-listbox"
              role="listbox"
              aria-label="Cargo service smart search suggestions"
              className="absolute left-0 right-0 mt-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden animate-fadeIn max-h-96 overflow-y-auto"
            >
              {suggestions.parsedIntent && inputQuery.trim() && (() => {
                const idx = flatOptions.findIndex((o) => o.kind === 'intent');
                const isHighlighted = idx === highlightedIndex;
                return (
                  <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-blue-50/70 dark:bg-blue-950/30">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() =>
                        handleSelectOption({ kind: 'intent', query: inputQuery.trim() })
                      }
                      className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-blue-100 dark:bg-blue-900/60'
                          : 'hover:bg-blue-100/70 dark:hover:bg-blue-900/40'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="font-semibold text-blue-900 dark:text-blue-100">
                          Smart search:
                        </span>
                        {suggestions.parsedIntent.interpretationBadges.map((b, i) => (
                          <span
                            key={`${b.kind}-${i}`}
                            className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium text-[11px]"
                          >
                            {b.label}
                          </span>
                        ))}
                      </div>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                        Enter ↵
                      </span>
                    </button>
                  </div>
                );
              })()}

              {suggestions.topPartners.length > 0 && (
                <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Best Matching Services
                  </div>
                  <div className="space-y-0.5">
                    {suggestions.topPartners.map((p) => {
                      const idx = flatOptions.findIndex(
                        (o) => o.kind === 'partner' && o.id === p.id
                      );
                      const isHighlighted = idx === highlightedIndex;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() =>
                            handleSelectOption({ kind: 'partner', id: p.id, name: p.name })
                          }
                          className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Truck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="font-semibold truncate">{p.name}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.freightModes.length > 0 && (
                <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Freight Modes &amp; Schedules
                  </div>
                  <div className="space-y-0.5">
                    {suggestions.freightModes.map((f, fIdx) => {
                      const idx = flatOptions.findIndex(
                        (o) =>
                          o.kind === 'freight' &&
                          o.partnerId === f.partnerId &&
                          o.modeTitle === f.modeTitle
                      );
                      const isHighlighted = idx === highlightedIndex;
                      return (
                        <button
                          key={`${f.partnerId}-${f.modeTitle}-${fIdx}`}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() =>
                            handleSelectOption({
                              kind: 'freight',
                              modeTitle: f.modeTitle,
                              partnerId: f.partnerId,
                            })
                          }
                          className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="font-medium truncate">{f.modeTitle}</span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                              · {f.partnerName}
                            </span>
                          </span>
                          {f.transitTime && (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
                              {f.transitTime}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.countries.length > 0 && (
                <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Countries &amp; Corridors
                  </div>
                  <div className="space-y-0.5">
                    {suggestions.countries.map((country) => {
                      const idx = flatOptions.findIndex(
                        (o) => o.kind === 'country' && o.country === country
                      );
                      const isHighlighted = idx === highlightedIndex;
                      return (
                        <button
                          key={country}
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleSelectOption({ kind: 'country', country })}
                          className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Globe2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="font-medium truncate">{country}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {suggestions.recentSearches.length > 0 && (
                <div className="p-2">
                  <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Recent Searches
                  </div>
                  <div className="space-y-0.5">
                    {suggestions.recentSearches.map((recent) => {
                      const idx = flatOptions.findIndex(
                        (o) => o.kind === 'recent' && o.query === recent
                      );
                      const isHighlighted = idx === highlightedIndex;
                      return (
                        <div
                          key={recent}
                          className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 text-xs transition-colors ${
                            isHighlighted
                              ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => handleSelectOption({ kind: 'recent', query: recent })}
                            className="flex-1 flex items-center gap-2 min-w-0 text-left py-0.5 cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate font-medium">{recent}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove recent search ${recent}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRecentSearches(removeRecentPartnerSearch(recent));
                            }}
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      {searchResults.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3">
          <Truck className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500" />
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {sortedPartners.length === 0
                ? 'No cargo services available yet'
                : 'No matching cargo services'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {sortedPartners.length === 0
                ? 'Verified logistics and cargo services will appear here once published.'
                : 'Try searching by cargo service name, freight mode, service subject, or country.'}
            </p>
            {didYouMean && (
              <div className="pt-2 flex items-center justify-center">
                <button
                  type="button"
                  data-testid="partner-did-you-mean-btn"
                  onClick={() => {
                    setInputQuery(didYouMean);
                    commitSearch(didYouMean, { recordHistory: true, closePopover: true });
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                >
                  Did you mean &ldquo;{didYouMean}&rdquo;?
                </button>
              </div>
            )}
          </div>
          {inputQuery && (
            <button
              type="button"
              onClick={clearSearch}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Show All Services
            </button>
          )}
        </div>
      ) : (
        <>
          <div
            data-testid="cargo-partners-directory-grid"
            className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 transition-opacity duration-150 ${
              isSearching ? 'opacity-65' : 'opacity-100'
            }`}
          >
            {pagination.items.map(({ partner, matchedReasons }) => {
            const initials = partner.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() || '')
              .join('');

            const serviceCountries = Array.from(
              new Set((partner.serviceRegions || []).map((r) => r.country).filter(Boolean))
            );
            const previewCountries = serviceCountries.slice(0, 5);
            const remainingCountriesCount = Math.max(
              0,
              serviceCountries.length - previewCountries.length
            );

            const modeTitles = (partner.freightModes || [])
              .map((m) => m.title)
              .filter(Boolean)
              .slice(0, 3);

            const branchCount = (partner.addresses || []).length;

            return (
              <button
                key={partner.id}
                type="button"
                data-testid={`cargo-partner-card-${partner.id}`}
                onClick={() => openPartnerDetail(partner.id)}
                className="group text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 p-5 shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between gap-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div className="space-y-4 w-full">
                  {/* Top Identity Row */}
                  <div className="flex items-start gap-3.5">
                    <div className="w-14 h-14 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0 overflow-hidden flex items-center justify-center p-1">
                      <PartnerLogoImg
                        logoUrl={partner.logoUrl}
                        fallbackLogoUrl={partner.fallbackLogoUrl}
                        alt={partner.name}
                        className="w-full h-full object-contain rounded-lg"
                        fallback={
                          <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
                            {initials}
                          </span>
                        }
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-medium text-sky-700 dark:text-sky-400 truncate">
                        {(partner.categoryLabel === 'Cargo Partner' ? 'Cargo Service' : partner.categoryLabel) || 'Cargo Service'}
                      </p>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors mt-0.5">
                        {partner.name}
                      </h2>
                    </div>
                  </div>

                  {/* Tagline / Summary */}
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 min-h-[2.25rem]">
                    {partner.tagline || partner.description}
                  </p>

                  {/* Active Search Match Insight */}
                  {hasActiveSearch && matchedReasons.length > 0 && (
                    <div
                      data-testid={`partner-match-insight-${partner.id}`}
                      className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/75 dark:bg-blue-950/35 border border-blue-100 dark:border-blue-900/50 rounded-xl px-2.5 py-1.5 truncate"
                    >
                      <span className="font-semibold">Matched: </span>
                      <span>
                        {matchedReasons.map((r) => r.label).join(' · ')}
                      </span>
                    </div>
                  )}

                  {/* Service Countries + Freight Modes (Unboxed Clean Metadata) */}
                  <div className="space-y-2">
                    {previewCountries.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="inline-flex items-center gap-1.5">
                          {previewCountries.map((country) => (
                            <CountryFlagByName
                              key={country}
                              countryName={country}
                              className="w-4 h-3"
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {previewCountries.join(' · ')}
                          {remainingCountriesCount > 0
                            ? ` · +${remainingCountriesCount} more`
                            : ''}
                        </p>
                      </div>
                    )}

                    {(modeTitles.length > 0 || branchCount > 0) && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {[
                          ...modeTitles,
                          branchCount > 0
                            ? `${branchCount} ${branchCount === 1 ? 'branch' : 'branches'}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Action Row */}
                <div className="w-full pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 truncate">
                    <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="truncate">Branches · Phone · WhatsApp</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 group-hover:text-blue-700 dark:group-hover:text-blue-300 shrink-0 whitespace-nowrap">
                    <span>Business Page</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </button>
            );
          })}
          </div>

          {pagination.totalPages > 1 && (
            <nav
              aria-label="Cargo services pagination"
              data-testid="cargo-pagination-controls"
              className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs"
            >
              <span
                data-testid="cargo-pagination-summary"
                className="text-xs text-slate-500 dark:text-slate-400 tabular-nums"
              >
                Showing {pagination.startIndex + 1}–{pagination.endIndex} of {pagination.totalItems}{' '}
                cargo services
              </span>

              <div className="flex items-center gap-1.5 flex-wrap justify-center">
                <button
                  type="button"
                  data-testid="cargo-pagination-prev"
                  aria-label="Previous page"
                  onClick={() => goToPage(Math.max(1, pagination.currentPage - 1))}
                  disabled={pagination.currentPage === 1}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1 cursor-pointer font-semibold text-xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Prev</span>
                </button>

                <div className="flex items-center gap-1">
                  {pagination.pageNumbers.map((token, idx) =>
                    token === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        aria-hidden="true"
                        className="px-1.5 text-slate-400 dark:text-slate-500 select-none"
                      >
                        ...
                      </span>
                    ) : (
                      <button
                        key={token}
                        type="button"
                        data-testid={`cargo-pagination-page-${token}`}
                        aria-label={`Page ${token}`}
                        aria-current={pagination.currentPage === token ? 'page' : undefined}
                        onClick={() => goToPage(token)}
                        className={`w-8 h-8 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center justify-center tabular-nums ${
                          pagination.currentPage === token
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
                  data-testid="cargo-pagination-next"
                  aria-label="Next page"
                  onClick={() => goToPage(Math.min(pagination.totalPages, pagination.currentPage + 1))}
                  disabled={pagination.currentPage === pagination.totalPages}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1 cursor-pointer font-semibold text-xs"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </section>
  );
};
