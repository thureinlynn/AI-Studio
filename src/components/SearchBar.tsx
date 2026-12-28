import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useTrips } from '../context/TripContext';
import { useLanguage } from '../context/LanguageContext';
import {
  Search,
  X,
  SlidersHorizontal,
  Loader2,
  Clock,
  Plane,
  MapPin,
  Sparkles,
  Truck,
} from 'lucide-react';
import { CitySelect } from './CitySelect';
import {
  getSearchSuggestions,
  loadRecentSearches,
  parseSmartSearchQuery,
  removeRecentSearch,
  saveRecentSearch,
  type ActiveRouteSuggestion,
} from '../utils/searchEngine';
import { filterAndSortTrips, formatDateDisplay } from '../utils/tripUtils';

const SEARCH_DEBOUNCE_MS = 350;

const ANIMATED_SEARCH_PLACEHOLDERS = [
  "Try 'BKK to RGN 10kg free'",
  "Search 'Singapore to Yangon'",
  "Find 'documents' or 'medicines'",
  "Try 'Bangkok 5kg tomorrow'",
  "Search 'SIN', 'CDG', or 'LAX'",
  "Try 'Air cargo' or 'Khint Power'",
];
const TYPE_SPEED_MS = 52;
const DELETE_SPEED_MS = 32;
const HOLD_VISIBLE_MS = 1600;
const HOLD_EMPTY_MS = 260;

function getIsoDateDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type PopoverOption =
  | { kind: 'intent'; query: string }
  | { kind: 'route'; route: ActiveRouteSuggestion }
  | { kind: 'city'; city: string; country: string; code?: string }
  | { kind: 'freight'; modeTitle: string; partnerId: string }
  | { kind: 'recent'; query: string };

export const SearchBar: React.FC = () => {
  const {
    trips,
    cargoPartners,
    filters,
    setFilters,
    updateFilterField,
    resetFilters,
    isSearching,
    setIsSearching,
  } = useTrips();
  const { t } = useLanguage();

  const [localQuery, setLocalQuery] = useState(filters.query);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches());
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [animatedPlaceholder, setAnimatedPlaceholder] = useState('');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalQuery(filters.query);
  }, [filters.query]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Respect user's reduced-motion preference for the search placeholder animation
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(media.matches);
    sync();
    media.addEventListener?.('change', sync);
    return () => media.removeEventListener?.('change', sync);
  }, []);

  // Typewriter appearing & disappearing placeholder animation when search input is empty
  useEffect(() => {
    if (localQuery || prefersReducedMotion) {
      return;
    }

    let phraseIndex = 0;
    let charIndex = 0;
    let isDeleting = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const schedule = (delayMs: number) => {
      timeoutId = setTimeout(tick, delayMs);
    };

    const tick = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.hidden) {
        schedule(600);
        return;
      }

      const currentPhrase = ANIMATED_SEARCH_PLACEHOLDERS[phraseIndex];

      if (!isDeleting) {
        charIndex += 1;
        setAnimatedPlaceholder(currentPhrase.slice(0, charIndex));
        if (charIndex >= currentPhrase.length) {
          isDeleting = true;
          schedule(HOLD_VISIBLE_MS);
        } else {
          schedule(TYPE_SPEED_MS);
        }
      } else {
        charIndex -= 1;
        setAnimatedPlaceholder(currentPhrase.slice(0, Math.max(0, charIndex)));
        if (charIndex <= 0) {
          isDeleting = false;
          phraseIndex = (phraseIndex + 1) % ANIMATED_SEARCH_PLACEHOLDERS.length;
          schedule(HOLD_EMPTY_MS);
        } else {
          schedule(DELETE_SPEED_MS);
        }
      }
    };

    setAnimatedPlaceholder('');
    schedule(180);

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [localQuery, prefersReducedMotion]);

  // Global keyboard shortcuts: `/` or `Cmd+K` / `Ctrl+K` focuses search input
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditingField =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsPopoverOpen(true);
        return;
      }

      if (e.key === '/' && !isEditingField && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsPopoverOpen(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Close autocomplete popover on outside click
  useEffect(() => {
    if (!isPopoverOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsPopoverOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isPopoverOpen]);

  const activeTrips = useMemo(
    () =>
      filterAndSortTrips(
        trips,
        { query: '', departureCity: '', arrivalCity: '', sortBy: 'date_asc' },
        { hideExpired: true, hideFullyBooked: true }
      ),
    [trips]
  );

  const suggestions = useMemo(
    () => getSearchSuggestions(activeTrips, localQuery, recentSearches, cargoPartners),
    [activeTrips, localQuery, recentSearches, cargoPartners]
  );

  const parsedCommittedIntent = useMemo(() => {
    const q = filters.query.trim();
    if (!q) return null;
    const parsed = parseSmartSearchQuery(q);
    return parsed.interpretationBadges.length > 0 ? parsed : null;
  }, [filters.query]);

  const flatOptions = useMemo<PopoverOption[]>(() => {
    const list: PopoverOption[] = [];
    if (suggestions.parsedIntent && localQuery.trim()) {
      list.push({ kind: 'intent', query: localQuery.trim() });
    }
    for (const route of suggestions.activeRoutes) {
      list.push({ kind: 'route', route });
    }
    for (const c of suggestions.cities) {
      list.push({ kind: 'city', city: c.city, country: c.country, code: c.code });
    }
    for (const f of suggestions.freightServices) {
      list.push({ kind: 'freight', modeTitle: f.modeTitle, partnerId: f.partnerId });
    }
    for (const r of suggestions.recentSearches) {
      list.push({ kind: 'recent', query: r });
    }
    return list;
  }, [suggestions, localQuery]);

  const commitQuery = useCallback(
    (nextQuery: string, options: { recordHistory?: boolean; closePopover?: boolean } = {}) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const trimmed = nextQuery.trim();
      if (options.recordHistory && trimmed.length >= 2) {
        setRecentSearches(saveRecentSearch(trimmed));
      }
      if (options.closePopover) {
        setIsPopoverOpen(false);
        setHighlightedIndex(-1);
      }

      setFilters((prev) => {
        let nextSortBy = prev.sortBy;
        if (trimmed && prev.sortBy === 'date_asc') {
          nextSortBy = 'relevance';
        } else if (!trimmed && prev.sortBy === 'relevance') {
          nextSortBy = 'date_asc';
        }
        if (prev.query === nextQuery && prev.sortBy === nextSortBy) {
          return prev;
        }
        return { ...prev, query: nextQuery, sortBy: nextSortBy };
      });
      setIsSearching(false);
    },
    [setFilters, setIsSearching]
  );

  const handleSelectRouteSuggestion = useCallback(
    (route: ActiveRouteSuggestion) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const routeLabel = `${route.departureCity} to ${route.arrivalCity}`;
      setRecentSearches(saveRecentSearch(routeLabel));
      setLocalQuery('');
      setIsPopoverOpen(false);
      setHighlightedIndex(-1);
      setIsSearching(false);
      setFilters((prev) => ({
        ...prev,
        query: '',
        departureCity: route.departureCity,
        arrivalCity: route.arrivalCity,
        sortBy: prev.sortBy === 'relevance' ? 'date_asc' : prev.sortBy,
      }));
    },
    [setFilters, setIsSearching]
  );

  const handleSelectOption = useCallback(
    (opt: PopoverOption) => {
      if (opt.kind === 'route') {
        handleSelectRouteSuggestion(opt.route);
        return;
      }
      const targetQuery =
        opt.kind === 'city'
          ? opt.city
          : opt.kind === 'freight'
            ? opt.modeTitle
            : opt.query;
      setLocalQuery(targetQuery);
      commitQuery(targetQuery, { recordHistory: true, closePopover: true });
    },
    [commitQuery, handleSelectRouteSuggestion]
  );

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setLocalQuery(val);
    setIsPopoverOpen(true);
    setHighlightedIndex(-1);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (val === filters.query) {
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    debounceTimerRef.current = setTimeout(() => {
      commitQuery(val);
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleQueryKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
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
        commitQuery(localQuery, { recordHistory: true, closePopover: true });
      }
    }
  };

  const handleResetAll = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setLocalQuery('');
    setIsSearching(false);
    setIsPopoverOpen(false);
    setHighlightedIndex(-1);
    resetFilters();
  };

  const advancedFilterCount =
    (filters.minWeight !== undefined ? 1 : 0) +
    (filters.exactDate ? 1 : 0) +
    (filters.dateTo ? 1 : 0);

  const hasStructuredFilters = Boolean(
    filters.departureCity ||
      filters.arrivalCity ||
      filters.minWeight !== undefined ||
      filters.maxWeight !== undefined ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.exactDate
  );

  const hasActiveFilters = Boolean(localQuery || filters.query || hasStructuredFilters);

  const datePresetToday = getIsoDateDaysFromToday(0);
  const datePresetTomorrow = getIsoDateDaysFromToday(1);
  const datePreset7 = getIsoDateDaysFromToday(7);
  const datePreset14 = getIsoDateDaysFromToday(14);

  const showPopover =
    isPopoverOpen &&
    (Boolean(suggestions.parsedIntent) ||
      suggestions.activeRoutes.length > 0 ||
      suggestions.cities.length > 0 ||
      suggestions.freightServices.length > 0 ||
      suggestions.recentSearches.length > 0);

  return (
    <section className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 py-4 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 space-y-3">
          {/* Primary Search Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
            {/* Smart Search Query + Autocomplete Popover */}
            <div ref={searchBoxRef} className="lg:col-span-5 relative">
              <label htmlFor="search-query" className="sr-only">
                Search trips, routes, IATA codes, or keywords
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 z-10 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                  <Search className="w-4 h-4" />
                </div>
                <input
                  ref={searchInputRef}
                  id="search-query"
                  type="text"
                  role="combobox"
                  aria-expanded={showPopover}
                  aria-controls="smart-search-listbox"
                  aria-autocomplete="list"
                  value={localQuery}
                  onFocus={() => {
                    setIsInputFocused(true);
                    setIsPopoverOpen(true);
                  }}
                  onBlur={() => setIsInputFocused(false)}
                  onChange={handleQueryChange}
                  onKeyDown={handleQueryKeyDown}
                  placeholder={prefersReducedMotion ? ANIMATED_SEARCH_PLACEHOLDERS[0] : ''}
                  className={`w-full pl-10 ${
                    isSearching || localQuery ? 'pr-9' : 'pr-4 sm:pr-11'
                  } py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors`}
                />
                {!localQuery && !prefersReducedMotion && (
                  <div
                    aria-hidden="true"
                    data-testid="search-animated-placeholder"
                    className={`absolute inset-y-0 left-10 ${
                      isSearching ? 'right-9' : 'right-4 sm:right-11'
                    } z-10 flex items-center pointer-events-none select-none overflow-hidden transition-opacity duration-200 ${
                      isInputFocused ? 'opacity-65' : 'opacity-100'
                    }`}
                  >
                    <span className="truncate text-[16px] md:text-sm text-slate-400 dark:text-slate-500">
                      {animatedPlaceholder}
                    </span>
                    <span className="inline-block w-[1.5px] h-4 ml-0.5 shrink-0 bg-blue-500/75 dark:bg-blue-400/75 animate-searchCursorBlink" />
                  </div>
                )}
                {isSearching ? (
                  <div
                    className="absolute inset-y-0 right-0 z-10 pr-3 flex items-center pointer-events-none"
                    aria-label="Searching trips"
                    data-testid="search-loading-spinner"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                  </div>
                ) : localQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalQuery('');
                      commitQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="absolute inset-y-0 right-0 z-10 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10"
                  >
                    /
                  </kbd>
                )}
              </div>

              {/* Command / Typeahead Popover */}
              {showPopover && (
                <div
                  id="smart-search-listbox"
                  role="listbox"
                  aria-label="Smart search suggestions"
                  className="absolute left-0 right-0 mt-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden animate-fadeIn max-h-96 overflow-y-auto"
                >
                  {/* 1. Smart Query Intent Banner */}
                  {suggestions.parsedIntent && localQuery.trim() && (() => {
                    const idx = flatOptions.findIndex((o) => o.kind === 'intent');
                    const isHighlighted = idx === highlightedIndex;
                    return (
                      <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-blue-50/70 dark:bg-blue-950/30">
                        <button
                          type="button"
                          role="option"
                          aria-selected={isHighlighted}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleSelectOption({ kind: 'intent', query: localQuery.trim() })}
                          className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-blue-100 dark:bg-blue-900/60'
                              : 'hover:bg-blue-100/70 dark:hover:bg-blue-900/40'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="font-semibold text-blue-900 dark:text-blue-100 shrink-0 text-[11px] sm:text-xs">
                              Smart search:
                            </span>
                            {suggestions.parsedIntent.interpretationBadges.map((b, i) => (
                              <span
                                key={`${b.kind}-${i}`}
                                className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium text-[10px] sm:text-[11px]"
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

                  {/* 2. Live Active Routes */}
                  {suggestions.activeRoutes.length > 0 && (
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Active Routes
                      </div>
                      <div className="space-y-0.5">
                        {suggestions.activeRoutes.map((route) => {
                          const idx = flatOptions.findIndex(
                            (o) =>
                              o.kind === 'route' &&
                              o.route.departureCity === route.departureCity &&
                              o.route.arrivalCity === route.arrivalCity
                          );
                          const isHighlighted = idx === highlightedIndex;
                          return (
                            <button
                              key={`${route.departureCity}-${route.arrivalCity}`}
                              type="button"
                              role="option"
                              aria-selected={isHighlighted}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() => handleSelectOption({ kind: 'route', route })}
                              className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                isHighlighted
                                  ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0 font-medium">
                                <Plane className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                <span className="truncate">
                                  {route.departureCity} → {route.arrivalCity}
                                </span>
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                                {route.tripCount} {route.tripCount === 1 ? 'trip' : 'trips'}
                                {route.maxAvailableKg > 0 ? ` · up to ${route.maxAvailableKg} kg` : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 3. Matching Cities / Airport Codes */}
                  {suggestions.cities.length > 0 && (
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Cities & Airport Codes
                      </div>
                      <div className="space-y-0.5">
                        {suggestions.cities.map((c) => {
                          const idx = flatOptions.findIndex(
                            (o) => o.kind === 'city' && o.city === c.city && o.country === c.country
                          );
                          const isHighlighted = idx === highlightedIndex;
                          return (
                            <button
                              key={`${c.city}-${c.country}`}
                              type="button"
                              role="option"
                              aria-selected={isHighlighted}
                              onMouseEnter={() => setHighlightedIndex(idx)}
                              onClick={() =>
                                handleSelectOption({
                                  kind: 'city',
                                  city: c.city,
                                  country: c.country,
                                  code: c.code,
                                })
                              }
                              className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                isHighlighted
                                  ? 'bg-sky-50 dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span className="font-medium truncate">{c.city}</span>
                                <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                  ({c.country})
                                </span>
                              </span>
                              {c.code && (
                                <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300 shrink-0">
                                  {c.code}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 3b. Matching Cargo Freight Modes & Schedules */}
                  {suggestions.freightServices.length > 0 && (
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Cargo & Freight Services
                      </div>
                      <div className="space-y-0.5">
                        {suggestions.freightServices.map((f, fIdx) => {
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
                                <Truck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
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

                  {/* 4. Recent Searches */}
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
                                  setRecentSearches(removeRecentSearch(recent));
                                }}
                                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer shrink-0"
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

            {/* Route Pair + Swap */}
            <div className="lg:col-span-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 min-w-0">
                <label htmlFor="dept-city" className="sr-only">
                  Departure city
                </label>
                <CitySelect
                  id="dept-city"
                  value={filters.departureCity}
                  onChange={(city) => updateFilterField('departureCity', city)}
                  placeholder={t('fromPlaceholder')}
                  ariaLabel="Departure city"
                />
              </div>

              <div className="flex-1 min-w-0">
                <label htmlFor="arr-city" className="sr-only">
                  Arrival city
                </label>
                <CitySelect
                  id="arr-city"
                  value={filters.arrivalCity}
                  onChange={(city) => updateFilterField('arrivalCity', city)}
                  placeholder={t('toPlaceholder')}
                  ariaLabel="Arrival city"
                />
              </div>
            </div>

            {/* Quick Filters Toggle & Clear */}
            <div className="lg:col-span-2 flex items-center gap-2">
              <button
                type="button"
                aria-expanded={isFiltersExpanded}
                aria-controls="quick-filters-panel"
                onClick={() => setIsFiltersExpanded((prev) => !prev)}
                className={`flex-1 py-2.5 px-3 rounded-xl border text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  isFiltersExpanded || advancedFilterCount > 0
                    ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Filters</span>
                {advancedFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-md bg-blue-600 text-white text-[10px] font-bold leading-4 tabular-nums">
                    {advancedFilterCount}
                  </span>
                )}
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="py-2.5 px-3 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer shrink-0"
                  title="Clear all filters"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('clearFilters')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Quick Filters Strip */}
          {isFiltersExpanded && (
            <div
              id="quick-filters-panel"
              className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 grid grid-cols-1 md:grid-cols-3 gap-3 animate-fadeIn"
            >
              {/* Minimum Weight */}
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Minimum Available Weight
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Any', value: undefined },
                    { label: '5+ kg', value: 5 },
                    { label: '10+ kg', value: 10 },
                    { label: '20+ kg', value: 20 },
                  ].map((opt) => {
                    const active = filters.minWeight === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => updateFilterField('minWeight', opt.value)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pick an Exact Date */}
              <div>
                <label
                  htmlFor="filter-exact-date"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Pick an Exact Date
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateFilterField('exactDate', undefined)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      !filters.exactDate
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    Any
                  </button>
                  <button
                    type="button"
                    onClick={() => updateFilterField('exactDate', datePresetToday)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      filters.exactDate === datePresetToday
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => updateFilterField('exactDate', datePresetTomorrow)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      filters.exactDate === datePresetTomorrow
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    Tomorrow
                  </button>
                  <input
                    id="filter-exact-date"
                    type="date"
                    aria-label="Pick an exact date"
                    value={filters.exactDate || ''}
                    onChange={(e) => updateFilterField('exactDate', e.target.value || undefined)}
                    className="px-2 py-1 rounded-lg text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Drop-off Window */}
              <div>
                <label
                  htmlFor="filter-dropoff-before"
                  className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Drop-off Before
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateFilterField('dateTo', undefined)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      !filters.dateTo
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    Anytime
                  </button>
                  <button
                    type="button"
                    onClick={() => updateFilterField('dateTo', datePreset7)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      filters.dateTo === datePreset7
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    7 days
                  </button>
                  <button
                    type="button"
                    onClick={() => updateFilterField('dateTo', datePreset14)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      filters.dateTo === datePreset14
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-300'
                    }`}
                  >
                    14 days
                  </button>
                  <input
                    id="filter-dropoff-before"
                    type="date"
                    aria-label="Drop-off before date"
                    value={filters.dateTo || ''}
                    onChange={(e) => updateFilterField('dateTo', e.target.value || undefined)}
                    className="px-2 py-1 rounded-lg text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Active Filter Chips & Parsed Smart Intent Summary */}
          {(hasStructuredFilters || parsedCommittedIntent) && (
            <div
              data-testid="active-filter-chips"
              className="flex flex-wrap items-center gap-1.5 pt-1 text-xs"
            >
              {parsedCommittedIntent && (
                <div className="inline-flex items-center gap-1.5 flex-wrap mr-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    <Sparkles className="w-3 h-3" />
                    Smart match:
                  </span>
                  {parsedCommittedIntent.interpretationBadges.map((badge, i) => (
                    <span
                      key={`${badge.kind}-${i}`}
                      className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[11px] font-medium"
                    >
                      {badge.label}
                    </span>
                  ))}
                </div>
              )}

              {filters.departureCity && (
                <button
                  type="button"
                  onClick={() => updateFilterField('departureCity', '')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 text-[11px] font-medium cursor-pointer"
                >
                  <span>From: {filters.departureCity}</span>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}

              {filters.arrivalCity && (
                <button
                  type="button"
                  onClick={() => updateFilterField('arrivalCity', '')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 text-[11px] font-medium cursor-pointer"
                >
                  <span>To: {filters.arrivalCity}</span>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}

              {filters.minWeight !== undefined && (
                <button
                  type="button"
                  onClick={() => updateFilterField('minWeight', undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 text-[11px] font-medium cursor-pointer"
                >
                  <span>Min {filters.minWeight}+ kg</span>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}

              {filters.exactDate && (
                <button
                  type="button"
                  onClick={() => updateFilterField('exactDate', undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 text-[11px] font-medium cursor-pointer"
                >
                  <span>Date: {formatDateDisplay(filters.exactDate)}</span>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}

              {filters.dateTo && (
                <button
                  type="button"
                  onClick={() => updateFilterField('dateTo', undefined)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 text-[11px] font-medium cursor-pointer"
                >
                  <span>Drop-off by {formatDateDisplay(filters.dateTo)}</span>
                  <X className="w-3 h-3 text-slate-400" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
