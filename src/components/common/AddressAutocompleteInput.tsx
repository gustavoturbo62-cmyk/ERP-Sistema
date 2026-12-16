import React, { useEffect, useRef, useState } from 'react';
import { Building2, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  AddressSuggestion,
  ResolvedAddress,
  createSearchSessionToken,
  resolveAddressSuggestion,
  searchAddressSuggestions,
} from '../../utils/addressSearchService';

export interface AddressAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (resolved: ResolvedAddress) => void;
  placeholder?: string;
  nearLat?: number;
  nearLng?: number;
  countryCode?: string;
  isLightTheme?: boolean;
  inputClassName?: string;
  containerClassName?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  minChars?: number;
  debounceMs?: number;
  /** Si se pasa true, renderiza el dropdown hacia arriba (útil en drawers/footers) */
  dropUp?: boolean;
  onNoResults?: (query: string) => void;
}

export const AddressAutocompleteInput: React.FC<AddressAutocompleteInputProps> = ({
  value,
  onChange,
  onSelect,
  placeholder = 'Buscar calle, urbanización o referencia...',
  nearLat,
  nearLng,
  countryCode,
  isLightTheme,
  inputClassName,
  containerClassName = '',
  disabled = false,
  autoFocus = false,
  minChars = 3,
  debounceMs = 320,
  dropUp = false,
  onNoResults,
}) => {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<string>(createSearchSessionToken());
  const skipNextFetchRef = useRef<boolean>(false);
  const onNoResultsRef = useRef(onNoResults);

  useEffect(() => {
    onNoResultsRef.current = onNoResults;
  }, [onNoResults]);

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  // Búsqueda con debounce
  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const q = value.trim();
    if (q.length < minChars) {
      abortRef.current?.abort();
      return;
    }

    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsSearching(true);

      try {
        const results = await searchAddressSuggestions(q, {
          nearLat,
          nearLng,
          countryCode,
          limit: 6,
          signal: ctrl.signal,
          sessionToken: sessionTokenRef.current,
        });
        if (ctrl.signal.aborted) return;
        setSuggestions(results);
        setHighlightedIndex(results.length > 0 ? 0 : -1);
        setIsOpen(results.length > 0);
        if (results.length === 0) {
          onNoResultsRef.current?.(q);
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [value, nearLat, nearLng, countryCode, minChars, debounceMs]);

  // Limpieza al desmontar
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handlePickSuggestion = async (item: AddressSuggestion) => {
    setIsOpen(false);
    setSuggestions([]);
    setHighlightedIndex(-1);
    setIsResolving(true);

    try {
      const resolved = await resolveAddressSuggestion(item);
      // Rotar sessionToken al completar la selección para cerrar la sesión de Google Places
      sessionTokenRef.current = createSearchSessionToken();

      if (resolved) {
        skipNextFetchRef.current = true;
        onChange(resolved.fullAddress);
        onSelect(resolved);
      }
    } finally {
      setIsResolving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      const picked = suggestions[highlightedIndex >= 0 ? highlightedIndex : 0];
      if (picked) {
        e.preventDefault();
        void handlePickSuggestion(picked);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    sessionTokenRef.current = createSearchSessionToken();
    skipNextFetchRef.current = true;
    onChange('');
    setSuggestions([]);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const defaultInputStyles =
    isLightTheme === true
      ? 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder:text-zinc-400'
      : isLightTheme === false
        ? 'bg-neutral-950 border-neutral-800 text-white placeholder:text-neutral-500'
        : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white placeholder:text-zinc-400';

  const dropdownStyles =
    isLightTheme === true
      ? 'bg-white border-zinc-200 text-zinc-900 shadow-xl'
      : isLightTheme === false
        ? 'bg-neutral-900 border-neutral-700 text-white shadow-2xl'
        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white shadow-xl';

  const itemHoverStyles = (active: boolean) => {
    if (isLightTheme === true) {
      return active ? 'bg-rose-50 text-zinc-900' : 'hover:bg-zinc-50 text-zinc-800';
    }
    if (isLightTheme === false) {
      return active ? 'bg-neutral-800 text-white' : 'hover:bg-neutral-800/70 text-neutral-200';
    }
    return active
      ? 'bg-rose-50 dark:bg-zinc-800 text-zinc-900 dark:text-white'
      : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200';
  };

  const busy = isSearching || isResolving;

  return (
    <div ref={rootRef} className={`relative ${containerClassName}`}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400">
          {busy ? <Loader2 className="w-4 h-4 animate-spin text-rose-500" /> : <Search className="w-4 h-4" />}
        </span>
        <input
          type="text"
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          placeholder={placeholder}
          onChange={e => {
            const next = e.target.value;
            onChange(next);
            if (next.trim().length < minChars) {
              abortRef.current?.abort();
              setSuggestions([]);
              setIsOpen(false);
              setIsSearching(false);
              setHighlightedIndex(-1);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={
            inputClassName ||
            `w-full pl-9 pr-8 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${defaultInputStyles}`
          }
        />
        {value && !disabled && (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={handleClear}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <div
          role="listbox"
          className={`absolute left-0 right-0 z-[120] rounded-xl border overflow-hidden max-h-64 overflow-y-auto divide-y ${
            isLightTheme === false
              ? 'divide-neutral-800'
              : isLightTheme === true
                ? 'divide-zinc-100'
                : 'divide-zinc-100 dark:divide-zinc-800'
          } ${dropdownStyles} ${dropUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
        >
          {suggestions.map((item, idx) => {
            const active = idx === highlightedIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onMouseDown={e => {
                  // Prevent input blur before selection fires
                  e.preventDefault();
                  void handlePickSuggestion(item);
                }}
                className={`w-full px-3 py-2.5 text-left flex items-start gap-2.5 transition-colors ${itemHoverStyles(
                  active
                )}`}
              >
                <span
                  className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    item.isPoi
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {item.isPoi ? <Building2 className="w-3.5 h-3.5" /> : <MapPin className="w-3.5 h-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">{item.title}</div>
                  {item.subtitle && (
                    <div
                      className={`text-[11px] truncate ${
                        isLightTheme === false
                          ? 'text-neutral-400'
                          : isLightTheme === true
                            ? 'text-zinc-500'
                            : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
