import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, Check, X, MapPin, Plus } from 'lucide-react';
import { CityOption, filterCities, getCustomCityCandidate } from '../data/cities';

interface CitySelectProps {
  value: string;
  onChange: (city: string, country?: string) => void;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  required?: boolean;
}

export const CitySelect: React.FC<CitySelectProps> = ({
  value,
  onChange,
  placeholder = 'Select or type city',
  id,
  ariaLabel,
  required = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredOptions = useMemo(() => filterCities(searchQuery), [searchQuery]);

  const customCityCandidate = useMemo(() => getCustomCityCandidate(searchQuery), [searchQuery]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (cityOpt: CityOption) => {
    onChange(cityOpt.city, cityOpt.country);
    setSearchQuery('');
    setIsOpen(false);
  };

  const handleApplyCustomCity = (cityName: string) => {
    const trimmed = cityName.trim();
    if (!trimmed) return;
    onChange(trimmed);
    setSearchQuery('');
    setIsOpen(false);
  };

  const handleToggleDropdown = () => {
    if (isOpen) {
      setIsOpen(false);
    } else {
      setSearchQuery('');
      setIsOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 10);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          required={required}
          value={value}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChange(nextVal);
            setSearchQuery(nextVal);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            setSearchQuery(value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isOpen) {
              e.preventDefault();
              if (filteredOptions.length === 1 && !customCityCandidate) {
                handleSelect(filteredOptions[0]);
              } else if (customCityCandidate) {
                handleApplyCustomCity(customCityCandidate);
              } else {
                setIsOpen(false);
              }
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel || placeholder}
          className="w-full pl-3.5 pr-16 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
        />

        <div className="absolute inset-y-0 right-0 pr-2 flex items-center gap-1">
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setSearchQuery('');
              }}
              className="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label="Clear city"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleDropdown}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Toggle city dropdown"
          >
            <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180 text-amber-600' : ''}`} />
          </button>
        </div>
      </div>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden animate-fadeIn"
        >
          <div className="p-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredOptions.length === 1 && !customCityCandidate) {
                      handleSelect(filteredOptions[0]);
                    } else if (customCityCandidate) {
                      handleApplyCustomCity(customCityCandidate);
                    } else if (filteredOptions.length > 0) {
                      handleSelect(filteredOptions[0]);
                    }
                  }
                }}
                placeholder="Search city, airport, or type custom..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
            {customCityCandidate && (
              <button
                type="button"
                role="option"
                aria-selected={value.trim().toLowerCase() === customCityCandidate.toLowerCase()}
                onClick={() => handleApplyCustomCity(customCityCandidate)}
                className="w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 font-semibold border border-blue-200/70 dark:border-blue-800/50 mb-1"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Use &ldquo;{customCityCandidate}&rdquo;</span>
                </span>
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 text-blue-600 dark:text-blue-300 shrink-0">
                  Custom city
                </span>
              </button>
            )}

            {filteredOptions.length === 0 && !customCityCandidate ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400 dark:text-slate-500">
                Type a city name or airport code
              </div>
            ) : (
              filteredOptions.map((cityOpt) => {
                const isSelected = value.trim().toLowerCase() === cityOpt.city.toLowerCase();
                return (
                  <button
                    key={`${cityOpt.city}-${cityOpt.country}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(cityOpt)}
                    className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 text-left cursor-pointer transition-colors [content-visibility:auto] [contain-intrinsic-size:36px] ${
                      isSelected
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="truncate font-medium">{cityOpt.city}</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">({cityOpt.country})</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {cityOpt.code && (
                        <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300">
                          {cityOpt.code}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

