import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTrips } from '../context/TripContext';
import { useLanguage } from '../context/LanguageContext';
import { Search, X, Filter, Loader2 } from 'lucide-react';
import { CitySelect } from './CitySelect';

const SEARCH_DEBOUNCE_MS = 350;

export const SearchBar: React.FC = () => {
  const { filters, setFilters, updateFilterField, resetFilters, isSearching, setIsSearching } = useTrips();
  const { t } = useLanguage();

  const [localQuery, setLocalQuery] = useState(filters.query);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const commitQuery = useCallback(
    (nextQuery: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setFilters((prev) => {
        const trimmed = nextQuery.trim();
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

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setLocalQuery(val);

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
    if (e.key === 'Enter') {
      e.preventDefault();
      commitQuery(localQuery);
    }
  };

  const handleResetAll = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setLocalQuery('');
    setIsSearching(false);
    resetFilters();
  };

  const hasActiveFilters = Boolean(
    localQuery || filters.query || filters.departureCity || filters.arrivalCity || filters.minWeight || filters.maxWeight
  );

  return (
    <section className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 py-4 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Search controls form */}
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {/* General Search Input */}
            <div className="md:col-span-5 relative">
              <label htmlFor="search-query" className="sr-only">Search trips, cities, or keywords</label>
              <div className="absolute inset-y-0 left-0 z-10 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                <Search className="w-4 h-4" />
              </div>
              <input
                id="search-query"
                type="text"
                value={localQuery}
                onChange={handleQueryChange}
                onKeyDown={handleQueryKeyDown}
                placeholder={t('searchQueryPlaceholder')}
                className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
              />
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
                  }}
                  aria-label="Clear search query"
                  className="absolute inset-y-0 right-0 z-10 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>

            {/* Departure City */}
            <div className="md:col-span-3">
              <label htmlFor="dept-city" className="sr-only">Departure city</label>
              <CitySelect
                id="dept-city"
                value={filters.departureCity}
                onChange={(city) => updateFilterField('departureCity', city)}
                placeholder={t('fromPlaceholder')}
                ariaLabel="Departure city"
              />
            </div>

            {/* Arrival City */}
            <div className="md:col-span-3">
              <label htmlFor="arr-city" className="sr-only">Arrival city</label>
              <CitySelect
                id="arr-city"
                value={filters.arrivalCity}
                onChange={(city) => updateFilterField('arrivalCity', city)}
                placeholder={t('toPlaceholder')}
                ariaLabel="Arrival city"
              />
            </div>

            {/* Weight / Filter quick button */}
            <div className="md:col-span-1 flex items-center">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="w-full py-2.5 px-3 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer"
                  title="Clear all filters"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('clearFilters')}</span>
                </button>
              ) : (
                <div className="w-full py-2.5 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 text-xs font-medium rounded-xl flex items-center justify-center gap-1">
                  <Filter className="w-3.5 h-3.5" />
                  <span>All</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
