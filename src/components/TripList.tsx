import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useTrips } from '../context/TripContext';
import { useLanguage } from '../context/LanguageContext';
import { TripCard } from './TripCard';
import { AdsterraAdCard } from './AdsterraAdCard';
import { deduplicateActiveTrips, filterAndSortTrips } from '../utils/tripUtils';
import { findDidYouMeanSuggestion } from '../utils/searchEngine';
import {
  buildPartnerMatchGroupKey,
  filterMatchingCargoPartners,
  getLastSearchLeadPartnerId,
  getRelevantFreightModesForSearch,
  isContinuingSearchQuery,
  randomizeCargoPartnersAlternately,
  setLastSearchLeadPartnerId,
} from '../utils/partnerUtils';
import {
  buildFeedWithAds,
  buildFilteredFeedWithPartners,
  buildMatchedPartnerFeedAds,
  buildShuffledFreightModeFeedAds,
} from '../utils/adUtils';
import { SearchX, Luggage, ArrowUpDown, Plus, Loader2, ChevronDown } from 'lucide-react';

export const TripList: React.FC = () => {
  const { trips: allTrips, cargoPartners, isLoadingTrips, isSearching, filters, updateFilterField, resetFilters, openPostModal } = useTrips();
  const { t } = useLanguage();

  const feedFreightModeAds = useMemo(
    () => buildShuffledFreightModeFeedAds(cargoPartners),
    [cargoPartners]
  );

  // Client-Side Pagination & Infinite Scroll state
  const [displayedCount, setDisplayedCount] = useState<number>(10);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const hasLocationOrQueryFilter = Boolean(
    (filters.query && filters.query.trim()) ||
    (filters.departureCity && filters.departureCity.trim() && filters.departureCity.trim().toLowerCase() !== 'all') ||
    (filters.arrivalCity && filters.arrivalCity.trim() && filters.arrivalCity.trim().toLowerCase() !== 'all')
  );

  // Determine if user has typed into search inputs or applied filters
  const hasActiveFilters = Boolean(
    hasLocationOrQueryFilter ||
    filters.minWeight !== undefined ||
    filters.maxWeight !== undefined ||
    filters.dateFrom ||
    filters.dateTo ||
    filters.exactDate ||
    (filters.serviceFeeType && filters.serviceFeeType !== 'all')
  );

  // Collapse any accidental duplicate active trips (same traveler, route, and dates)
  const uniqueTrips = useMemo(() => {
    return deduplicateActiveTrips(allTrips);
  }, [allTrips]);

  // Perform search filtering across the deduplicated trips dataset in memory
  const filteredTrips = useMemo(() => {
    return filterAndSortTrips(uniqueTrips, filters);
  }, [uniqueTrips, filters]);

  const didYouMean = useMemo(() => {
    if (filteredTrips.length > 0 || !filters.query.trim()) return null;
    return findDidYouMeanSuggestion(uniqueTrips, filters.query, cargoPartners);
  }, [filteredTrips.length, filters.query, uniqueTrips, cargoPartners]);

  // Match active Cargo Partners that have Freight Modes & Schedules relevant to active search filters
  const matchingPartners = useMemo(() => {
    if (!hasLocationOrQueryFilter) return [];
    const searchScope = {
      query: filters.query,
      departureCity: filters.departureCity,
      arrivalCity: filters.arrivalCity,
    };
    return filterMatchingCargoPartners(cargoPartners, searchScope).filter(
      (partner) => getRelevantFreightModesForSearch(partner, searchScope).length > 0
    );
  }, [hasLocationOrQueryFilter, cargoPartners, filters.query, filters.departureCity, filters.arrivalCity]);

  const searchPartnerOrderRef = useRef<{
    query: string;
    dep: string;
    arr: string;
    groupKey: string;
    orderedIds: string[];
  } | null>(null);

  const orderedMatchingPartners = useMemo(() => {
    if (!hasLocationOrQueryFilter || matchingPartners.length === 0) {
      searchPartnerOrderRef.current = null;
      return [];
    }

    const normQuery = (filters.query || '').trim().toLowerCase();
    const normDep = (filters.departureCity || '').trim().toLowerCase();
    const normArr = (filters.arrivalCity || '').trim().toLowerCase();
    const groupKey = buildPartnerMatchGroupKey(matchingPartners);
    const prev = searchPartnerOrderRef.current;

    const isSameSearchSession =
      prev !== null &&
      prev.dep === normDep &&
      prev.arr === normArr &&
      prev.groupKey === groupKey &&
      (prev.query === normQuery || isContinuingSearchQuery(prev.query, normQuery));

    let ordered = matchingPartners;
    if (isSameSearchSession && prev) {
      const byId = new Map(matchingPartners.map((p) => [p.id, p]));
      const preserved = prev.orderedIds
        .map((id) => byId.get(id))
        .filter((p): p is (typeof matchingPartners)[number] => Boolean(p));

      ordered =
        preserved.length === matchingPartners.length
          ? preserved
          : randomizeCargoPartnersAlternately(matchingPartners, {
              lastFirstPartnerId: getLastSearchLeadPartnerId(groupKey),
            });
    } else {
      ordered = randomizeCargoPartnersAlternately(matchingPartners, {
        lastFirstPartnerId: getLastSearchLeadPartnerId(groupKey),
      });
    }

    searchPartnerOrderRef.current = {
      query: normQuery,
      dep: normDep,
      arr: normArr,
      groupKey,
      orderedIds: ordered.map((p) => p.id),
    };

    return ordered;
  }, [hasLocationOrQueryFilter, matchingPartners, filters.query, filters.departureCity, filters.arrivalCity]);

  useEffect(() => {
    if (orderedMatchingPartners.length >= 2) {
      const groupKey = buildPartnerMatchGroupKey(orderedMatchingPartners);
      setLastSearchLeadPartnerId(orderedMatchingPartners[0].id, groupKey);
    }
  }, [orderedMatchingPartners]);

  const matchingPartnerAds = useMemo(() => {
    return buildMatchedPartnerFeedAds(orderedMatchingPartners, {
      query: filters.query,
      departureCity: filters.departureCity,
      arrivalCity: filters.arrivalCity,
    });
  }, [orderedMatchingPartners, filters.query, filters.departureCity, filters.arrivalCity]);

  // Reset displayedCount when search inputs change
  useEffect(() => {
    setDisplayedCount(10);
  }, [
    filters.query,
    filters.departureCity,
    filters.arrivalCity,
    filters.minWeight,
    filters.maxWeight,
    filters.dateFrom,
    filters.dateTo,
    filters.exactDate,
    filters.serviceFeeType,
  ]);

  // Render displayedCount items when unfiltered, or all matching results when filtered
  const visibleTrips = useMemo(() => {
    if (hasActiveFilters) {
      return filteredTrips;
    }
    return filteredTrips.slice(0, displayedCount);
  }, [hasActiveFilters, filteredTrips, displayedCount]);

  const hasMoreTripsToLoad = !hasActiveFilters && displayedCount < filteredTrips.length;

  // Interleave matching Cargo Partners on filtered views, or randomly sorted Freight Mode & Schedule cards every 5 trips on browse view.
  // Append remaining unshown Freight Mode & Schedule cards only after scrolling/loading all regular trips has ended.
  const feedItems = useMemo(() => {
    if (hasActiveFilters) {
      return buildFilteredFeedWithPartners(visibleTrips, matchingPartnerAds);
    }
    return buildFeedWithAds(visibleTrips, 5, 0, feedFreightModeAds, {
      appendRemainingAds: !hasMoreTripsToLoad,
      includeFallbackAds: false,
    });
  }, [hasActiveFilters, visibleTrips, matchingPartnerAds, feedFreightModeAds, hasMoreTripsToLoad]);

  // Load the next 10 items immediately without artificial timers
  const loadMoreItems = useCallback(() => {
    if (hasActiveFilters || displayedCount >= filteredTrips.length) {
      return;
    }
    setDisplayedCount((prev) => Math.min(prev + 10, filteredTrips.length));
  }, [hasActiveFilters, displayedCount, filteredTrips.length]);

  // Infinite Scroll detector using IntersectionObserver
  useEffect(() => {
    if (hasActiveFilters || displayedCount >= filteredTrips.length) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreItems();
        }
      },
      {
        root: null,
        rootMargin: '250px',
        threshold: 0.1,
      }
    );

    const currentSentinel = sentinelRef.current;
    if (currentSentinel) {
      observer.observe(currentSentinel);
    }

    return () => {
      if (currentSentinel) {
        observer.unobserve(currentSentinel);
      }
      observer.disconnect();
    };
  }, [hasActiveFilters, displayedCount, filteredTrips.length, loadMoreItems]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 relative">
      
      {/* Sub-header: Results count & Sort control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            {t('availableTripsHeading')}
          </h2>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full tabular-nums">
            {hasActiveFilters
              ? matchingPartnerAds.length > 0
                ? `${filteredTrips.length} ${filteredTrips.length === 1 ? 'trip' : 'trips'} · ${matchingPartnerAds.length} ${
                    matchingPartnerAds.some((ad) => ad.category === 'cargo_freight_mode')
                      ? matchingPartnerAds.length === 1
                        ? 'cargo service'
                        : 'cargo services'
                      : matchingPartnerAds.length === 1
                        ? 'cargo service'
                        : 'cargo services'
                  }`
                : `${filteredTrips.length} ${filteredTrips.length === 1 ? 'match' : 'matches'}`
              : `${visibleTrips.length} of ${filteredTrips.length} ${filteredTrips.length === 1 ? t('tripSingular') : t('tripPlural')}`}
          </span>
          {isSearching && (
            <span
              data-testid="results-updating-indicator"
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400 animate-pulse"
            >
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Updating results...</span>
            </span>
          )}
        </div>

        {/* Sort Dropdown */}
        {allTrips.length > 0 && (
          <div className="flex items-center gap-2 self-start sm:self-auto text-xs">
            <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5" />
              {t('sortLabel')}
            </span>
            <select
              aria-label="Sort trips"
              value={filters.sortBy}
              onChange={(e) => updateFilterField('sortBy', e.target.value as any)}
              className="sort-select-compact px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs md:text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              {(Boolean(filters.query.trim()) || filters.sortBy === 'relevance') && (
                <option value="relevance">Best Match (Relevance)</option>
              )}
              <option value="date_asc">{t('sortDateAsc')}</option>
              <option value="newest">{t('sortNewest')}</option>
            </select>
          </div>
        )}
      </div>

      {/* Loading state indicator */}
      {isLoadingTrips && allTrips.length === 0 && !hasActiveFilters ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600 dark:text-blue-400" />
          <span className="text-xs font-medium">Loading listings...</span>
        </div>
      ) : allTrips.length === 0 && feedItems.length === 0 ? (
        /* Empty State (No trips at all in database) */
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-10 sm:p-14 text-center border border-slate-200 dark:border-slate-800 max-w-lg mx-auto space-y-4 shadow-xs my-6">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <Luggage className="w-8 h-8 stroke-[1.8]" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('noTripsTitle')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
              {t('noTripsDesc')}
            </p>
          </div>
          <div className="pt-2">
            <button
              onClick={openPostModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-md shadow-blue-600/25 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{t('postFirstTripBtn')}</span>
            </button>
          </div>
        </div>
      ) : filteredTrips.length === 0 && feedItems.length === 0 ? (
        /* Empty Filter State */
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-10 sm:p-14 text-center border border-slate-200 dark:border-slate-800 max-w-lg mx-auto space-y-4 shadow-xs my-6">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <SearchX className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t('noMatchingTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
              {t('noMatchingDesc')}
            </p>
            {didYouMean && (
              <div className="mt-3 flex items-center justify-center">
                <button
                  type="button"
                  data-testid="did-you-mean-btn"
                  onClick={() => updateFilterField('query', didYouMean.suggestedQuery)}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                >
                  Did you mean &ldquo;{didYouMean.label}&rdquo;?
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {t('clearFilters')}
              </button>
            )}
            <button
              onClick={openPostModal}
              className="inline-flex items-center gap-1.5 px-4.5 py-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white text-xs sm:text-sm font-bold rounded-xl transition-all shadow-md shadow-blue-600/25 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>{t('navPost')}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Grid of Trips & Matched Cargo Partners */
        <>
          {filteredTrips.length === 0 && hasActiveFilters && matchingPartnerAds.length > 0 && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-sky-50/80 dark:bg-slate-900 border border-sky-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {t('noMatchingTitle')} — showing matching Freight Modes & Schedules:
                </span>
                {didYouMean && (
                  <button
                    type="button"
                    data-testid="did-you-mean-btn"
                    onClick={() => updateFilterField('query', didYouMean.suggestedQuery)}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    Did you mean &ldquo;{didYouMean.label}&rdquo;?
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="self-start sm:self-auto px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
              >
                {t('clearFilters')}
              </button>
            </div>
          )}

          {filteredTrips.length === 0 && !hasActiveFilters && feedItems.length > 0 && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span className="text-slate-700 dark:text-slate-200 font-medium">
                {t('noTripsTitle')} — showing Cargo Service Freight Modes &amp; Schedules:
              </span>
              <button
                type="button"
                onClick={openPostModal}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                <span>{t('postFirstTripBtn')}</span>
              </button>
            </div>
          )}

          <div
            className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity duration-150 ${
              isSearching ? 'opacity-60' : 'opacity-100'
            }`}
          >
            {feedItems.map((item) =>
              item.type === 'trip' ? (
                <TripCard key={item.trip.id} trip={item.trip} matchQuery={filters.query} />
              ) : item.customAd?.category === 'cargo_freight_mode' ? (
                <AdsterraAdCard
                  key={item.id}
                  variant="feed"
                  slotKey={item.id}
                  customAd={item.customAd}
                />
              ) : null
            )}
          </div>

          {/* Infinite Scroll detector element */}
          {!hasActiveFilters && displayedCount < filteredTrips.length && (
            <div ref={sentinelRef} className="py-8 flex flex-col items-center justify-center space-y-3">
              <button
                type="button"
                onClick={loadMoreItems}
                className="px-6 py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-600/25 transition-all transform active:scale-95 flex items-center gap-2 cursor-pointer border border-blue-400/30"
              >
                <span>Load More Trips ({filteredTrips.length - displayedCount} remaining)</span>
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* End of feed banner when all items are displayed */}
          {!hasActiveFilters && displayedCount >= filteredTrips.length && filteredTrips.length > 10 && (
            <div className="text-center py-8 text-xs text-slate-400 dark:text-slate-500 font-medium">
              You've viewed all {filteredTrips.length} available trips
            </div>
          )}
        </>
      )}

    </section>
  );
};
