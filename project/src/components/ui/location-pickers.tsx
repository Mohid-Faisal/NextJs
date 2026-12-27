"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Country from "country-state-city/lib/country";
import type CityModule from "country-state-city/lib/city";
import type StateModule from "country-state-city/lib/state";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  CURATED_POSTAL_DATA,
  findCuratedByPostal,
  getCachedStateModule,
  loadStateModule,
  resolveStateCode,
  searchCuratedByCity,
  type CityPostalEntry,
} from "@/lib/postalCodes";

let cachedCityModule: typeof CityModule | null = null;
let cityModulePromise: Promise<typeof CityModule> | null = null;

function loadCityModule(): Promise<typeof CityModule> {
  if (cachedCityModule) return Promise.resolve(cachedCityModule);
  if (!cityModulePromise) {
    cityModulePromise = import("country-state-city/lib/city").then((m) => {
      cachedCityModule = m.default;
      return m.default;
    });
  }
  return cityModulePromise;
}

const ALL_COUNTRIES = Country.getAllCountries();

export function findCountryByName(name: string) {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return null;
  return ALL_COUNTRIES.find((c) => c.name.toLowerCase() === normalized) ?? null;
}

export function findCountryByCode(isoCode: string) {
  const normalized = isoCode.trim().toUpperCase();
  if (!normalized) return null;
  return ALL_COUNTRIES.find((c) => c.isoCode.toUpperCase() === normalized) ?? null;
}

function resolveCountryIso(countryValue: string): string {
  return findCountryByCode(countryValue)?.isoCode ?? findCountryByName(countryValue)?.isoCode ?? "";
}

export function CountryFlagImg({ isoCode, name, className = "w-5 h-3.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0" }: { isoCode?: string; name?: string; className?: string }) {
  if (!isoCode) return null;
  const code = isoCode.toLowerCase();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`https://flagcdn.com/w40/${code}.png`} srcSet={`https://flagcdn.com/w80/${code}.png 2x`} alt={name || code} loading="lazy" className={className} />
  );
}

type OptionItem = {
  key: string; value: string; label: string; searchText: string; icon?: ReactNode;
  meta?: { postalCode?: string; stateCode?: string };
};

function SearchablePicker({
  options, value, onValueChange, onSelectOption, onQueryChange, onOpenChange, onTriggerInteract, placeholder, searchPlaceholder, emptyText,
  disabled = false, allowCustom = false, renderSelected, className = "", triggerClassName = "",
}: {
  options: OptionItem[]; value: string; onValueChange: (val: string) => void;
  onSelectOption?: (opt: OptionItem) => void; onQueryChange?: (q: string) => void;
  onOpenChange?: (open: boolean) => void; onTriggerInteract?: () => void;
  placeholder: string; searchPlaceholder: string; emptyText: string;
  disabled?: boolean; allowCustom?: boolean;
  renderSelected?: (selected: OptionItem | null, rawValue: string) => ReactNode;
  className?: string; triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value.toLowerCase() === value.trim().toLowerCase()) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 250);
    const matched = options.filter((opt) => opt.searchText.includes(q));
    matched.sort((a, b) => {
      const aLabel = a.label.toLowerCase();
      const bLabel = b.label.toLowerCase();
      const aVal = a.value.toLowerCase();
      const bVal = b.value.toLowerCase();
      const rank = (label: string, val: string) =>
        val === q || label === q ? 0 : label.startsWith(q) ? 1 : val.startsWith(q) ? 2 : 3;
      const diff = rank(aLabel, aVal) - rank(bLabel, bVal);
      if (diff !== 0) return diff;
      return aLabel.localeCompare(bLabel);
    });
    return matched.slice(0, 250);
  }, [options, query]);

  const selectOption = (opt: OptionItem) => {
    if (onSelectOption) onSelectOption(opt);
    else onValueChange(opt.value);
    setOpen(false);
    setQuery("");
    setHighlightedIndex(0);
    onQueryChange?.("");
  };

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => searchInputRef.current?.focus());
    const onOutside = (e: MouseEvent) => { if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onOutside); document.removeEventListener("keydown", onKey); };
  }, [open]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.querySelector<HTMLElement>(
      `[data-picker-option-index="${highlightedIndex}"]`
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [open, highlightedIndex, filteredOptions.length]);

  const trimmedQuery = query.trim();
  const hasExactMatch = trimmedQuery.length > 0 && filteredOptions.some((opt) => opt.value.toLowerCase() === trimmedQuery.toLowerCase());

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        const chosen = filteredOptions[Math.min(highlightedIndex, filteredOptions.length - 1)];
        if (chosen) {
          selectOption(chosen);
          return;
        }
      }
      if (allowCustom && trimmedQuery.length > 0) {
        onValueChange(trimmedQuery);
        setOpen(false);
        setQuery("");
        setHighlightedIndex(0);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onMouseEnter={onTriggerInteract}
        onFocus={onTriggerInteract}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            const next = !prev;
            if (next) {
              setQuery("");
              const existingIdx = value
                ? options.findIndex((opt) => opt.value.toLowerCase() === value.trim().toLowerCase())
                : -1;
              setHighlightedIndex(existingIdx >= 0 ? existingIdx : 0);
            }
            return next;
          });
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp") && !disabled) {
            e.preventDefault();
            setQuery("");
            setHighlightedIndex(0);
            setOpen(true);
          }
        }}
        aria-expanded={open}
        className={`w-full h-9 px-3 rounded-md border border-input bg-background text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {renderSelected ? renderSelected(selectedOption, value) : selectedOption ? (
            <>{selectedOption.icon}<span className="truncate">{selectedOption.label}</span></>
          ) : value ? <span className="truncate">{value}</span> : <span className="truncate text-muted-foreground">{placeholder}</span>}
        </span>
        <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 opacity-60" />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 top-full mt-1 w-full min-w-[230px] rounded-xl border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl z-50 overflow-hidden">
          <div className="p-2 border-b border-blue-100 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightedIndex(0);
                  onQueryChange?.(e.target.value);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0057FF]/30"
              />
            </div>
          </div>
          <div ref={listRef} role="listbox" className="max-h-60 overflow-y-auto divide-y divide-slate-100/80 dark:divide-zinc-800/70">
            {allowCustom && trimmedQuery.length > 0 && !hasExactMatch && (
              <button type="button" onClick={() => { onValueChange(trimmedQuery); setOpen(false); setQuery(""); setHighlightedIndex(0); }} className="w-full px-3 py-2 text-left text-xs font-semibold text-[#0057FF] dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-zinc-800 cursor-pointer">
                Use &ldquo;{trimmedQuery}&rdquo;
              </button>
            )}
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">{emptyText}</div>
            ) : filteredOptions.map((opt, idx) => {
              const isSelected = selectedOption?.key === opt.key;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-picker-option-index={idx}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => selectOption(opt)}
                  className={`w-full px-3 py-2 text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isHighlighted
                      ? "bg-[#EFF6FF] dark:bg-zinc-800 text-[#0B1F3A] dark:text-white"
                      : isSelected
                        ? "bg-blue-50 dark:bg-blue-950/50 text-[#0057FF] dark:text-sky-300 font-semibold"
                        : "text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F5F9FF] dark:hover:bg-zinc-800"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">{opt.icon}<span className="truncate">{opt.label}</span></span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function CountryFlagSelect({
  value, onValueChange, valueType = "name", placeholder = "Select a country", disabled = false, className = "", triggerClassName = "",
}: {
  value: string; onValueChange: (countryValue: string) => void; valueType?: "name" | "isoCode";
  placeholder?: string; disabled?: boolean; className?: string; triggerClassName?: string;
}) {
  const options = useMemo<OptionItem[]>(
    () => ALL_COUNTRIES.map((c) => ({
      key: c.isoCode,
      value: valueType === "isoCode" ? c.isoCode : c.name,
      label: c.name,
      searchText: `${c.name} ${c.isoCode}`.toLowerCase(),
      icon: <CountryFlagImg isoCode={c.isoCode} name={c.name} />,
    })),
    [valueType]
  );
  return <SearchablePicker options={options} value={value} onValueChange={onValueChange} placeholder={placeholder} searchPlaceholder="Search country..." emptyText="No countries found" disabled={disabled} className={className} triggerClassName={triggerClassName} />;
}

export function StateSelect({
  countryCode, value, onValueChange, placeholder = "Select state / province", disabled = false, className = "", triggerClassName = "",
}: {
  countryCode: string; value: string; onValueChange: (stateIsoCode: string) => void;
  placeholder?: string; disabled?: boolean; className?: string; triggerClassName?: string;
}) {
  const resolvedIso = useMemo(() => resolveCountryIso(countryCode), [countryCode]);
  const [stateMod, setStateMod] = useState<typeof StateModule | null>(() => getCachedStateModule());

  useEffect(() => {
    if (!resolvedIso || stateMod) return;
    let cancelled = false;
    void loadStateModule().then((mod) => {
      if (!cancelled) setStateMod(mod);
    });
    return () => { cancelled = true; };
  }, [resolvedIso, stateMod]);

  const options = useMemo<OptionItem[]>(
    () => (resolvedIso && stateMod ? stateMod.getStatesOfCountry(resolvedIso).map((st) => ({
      key: st.isoCode, value: st.isoCode, label: `${st.name} (${st.isoCode})`, searchText: `${st.name} ${st.isoCode}`.toLowerCase(),
    })) : []),
    [resolvedIso, stateMod]
  );
  return <SearchablePicker options={options} value={value} onValueChange={onValueChange} placeholder={placeholder} searchPlaceholder="Search state / province..." emptyText={resolvedIso ? (stateMod ? "No states found" : "Loading states...") : "Select a country first"} disabled={disabled || !resolvedIso} className={className} triggerClassName={triggerClassName} />;
}

export function CitySelect({
  countryCode, stateCode = "", value, onValueChange, onSelectWithPostal, placeholder = "Select a city",
  disabled = false, allowCustom = false, className = "", triggerClassName = "",
}: {
  countryCode: string; stateCode?: string; value: string; onValueChange: (cityName: string) => void;
  onSelectWithPostal?: (entry: { city: string; postalCode?: string; stateCode?: string }) => void;
  placeholder?: string; disabled?: boolean; allowCustom?: boolean; className?: string; triggerClassName?: string;
}) {
  const resolvedIso = useMemo(() => resolveCountryIso(countryCode), [countryCode]);
  const [searchQuery, setSearchQuery] = useState("");
  const [liveEntries, setLiveEntries] = useState<CityPostalEntry[]>([]);
  const [cityMod, setCityMod] = useState<typeof CityModule | null>(() => cachedCityModule);
  const [stateMod, setStateMod] = useState<typeof StateModule | null>(() => getCachedStateModule());

  const ensureDatasets = useCallback(() => {
    if (!cityMod) {
      void loadCityModule().then((mod) => setCityMod(mod));
    }
    if (onSelectWithPostal && !stateMod) {
      void loadStateModule().then((mod) => setStateMod(mod));
    }
  }, [cityMod, stateMod, onSelectWithPostal]);

  const handleOpenChange = useCallback((isOpen: boolean) => {
    if (isOpen && resolvedIso) ensureDatasets();
  }, [resolvedIso, ensureDatasets]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!onSelectWithPostal || !resolvedIso || q.length < 2) { setLiveEntries([]); return; }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/locations/postal-lookup?country=${encodeURIComponent(resolvedIso)}&city=${encodeURIComponent(q)}`);
        if (res.ok) { const d = await res.json(); if (Array.isArray(d.results)) setLiveEntries(d.results); }
      } catch { /* non-fatal */ }
    }, 220);
    return () => clearTimeout(timer);
  }, [resolvedIso, searchQuery, onSelectWithPostal]);

  const options = useMemo<OptionItem[]>(() => {
    if (!resolvedIso) return [];
    const items: OptionItem[] = [];
    const seenKeys = new Set<string>();
    if (onSelectWithPostal) {
      for (const entry of [...liveEntries, ...(CURATED_POSTAL_DATA[resolvedIso.toUpperCase()] ?? [])]) {
        const entryStateCode = entry.state ? resolveStateCode(resolvedIso, entry.state, stateMod) : "";
        if (stateCode && entryStateCode && entryStateCode !== stateCode) continue;
        const key = `postal-${entryStateCode}-${entry.city}-${entry.postalCode}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        items.push({
          key, value: entry.city, label: entry.postalCode ? `${entry.city}, ${entry.postalCode}` : entry.city,
          searchText: `${entry.city} ${entry.postalCode}`.toLowerCase(),
          meta: { postalCode: entry.postalCode || undefined, stateCode: entryStateCode || undefined },
        });
      }
    }
    if (cityMod) {
      const seenNames = new Set<string>();
      const list = stateCode ? cityMod.getCitiesOfState(resolvedIso, stateCode) : cityMod.getCitiesOfCountry(resolvedIso) ?? [];
      for (const city of list) {
        if (seenNames.has(city.name)) continue;
        seenNames.add(city.name);
        const key = `${city.stateCode}-${city.name}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        items.push({ key, value: city.name, label: city.name, searchText: city.name.toLowerCase(), meta: { stateCode: city.stateCode || undefined } });
      }
    }
    return items;
  }, [resolvedIso, stateCode, onSelectWithPostal, liveEntries, cityMod, stateMod]);

  return (
    <SearchablePicker
      options={options} value={value} onValueChange={onValueChange}
      onOpenChange={handleOpenChange}
      onTriggerInteract={resolvedIso ? ensureDatasets : undefined}
      onQueryChange={onSelectWithPostal ? setSearchQuery : undefined}
      onSelectOption={onSelectWithPostal ? (opt) => { onValueChange(opt.value); onSelectWithPostal({ city: opt.value, postalCode: opt.meta?.postalCode, stateCode: opt.meta?.stateCode }); } : undefined}
      renderSelected={(_sel, raw) => raw ? <span className="truncate">{raw}</span> : <span className="text-slate-400 truncate">{placeholder}</span>}
      placeholder={placeholder} searchPlaceholder="Search city..." emptyText={resolvedIso ? (cityMod ? "No cities found" : "Loading cities...") : "Select a country first"}
      disabled={disabled} allowCustom={allowCustom} className={className} triggerClassName={triggerClassName}
    />
  );
}

const GreenCheckIcon = () => (
  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#4B7F2C] text-white shrink-0">
    <Check className="h-2.5 w-2.5 stroke-[3]" />
  </span>
);

/**
 * Floating-label Country + City (postal-assisted) + Postal Code (reverse city lookup) group
 * shared across RateCalculatorContent and RemoteAreaLookupContent.
 */
export function CountryCityPostalGroup({
  country, city, postalCode, valueType = "name", layout = "stacked",
  disableWhenNoCountry = false, onCountryChange, onCityChange, onPostalChange, onSelectSuggestion, onKeyDown,
}: {
  country: string; city: string; postalCode: string;
  valueType?: "name" | "isoCode"; layout?: "stacked" | "inline"; disableWhenNoCountry?: boolean;
  onCountryChange: (val: string) => void;
  onCityChange: (val: string) => void;
  onPostalChange: (val: string) => void;
  onSelectSuggestion: (entry: CityPostalEntry) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const [countryOpen, setCountryOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [countryHighlightedIdx, setCountryHighlightedIdx] = useState(0);
  const [cityOpen, setCityOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<CityPostalEntry[]>([]);
  const countryRef = useRef<HTMLDivElement>(null);
  const countryListRef = useRef<HTMLDivElement>(null);
  const cityRef = useRef<HTMLDivElement>(null);

  const selectedCountry = useMemo(
    () => (valueType === "isoCode" ? findCountryByCode(country) : findCountryByName(country)),
    [country, valueType]
  );
  const iso = selectedCountry?.isoCode || "";
  const fieldsDisabled = disableWhenNoCountry && !country;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (countryRef.current && !countryRef.current.contains(target)) { setCountryOpen(false); setCountrySearch(""); }
      if (cityRef.current && !cityRef.current.contains(target)) setCityOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    if (!iso) { setSuggestions([]); return; }
    setSuggestions(searchCuratedByCity(iso, city));
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&city=${encodeURIComponent(city)}`);
        if (res.ok) { const data = await res.json(); if (Array.isArray(data.results)) setSuggestions(data.results); }
      } catch { /* keep curated */ }
    }, 220);
    return () => clearTimeout(timer);
  }, [iso, city]);

  const reverseLookupCity = (postalVal: string) => {
    const trimmed = postalVal.trim();
    if (!iso || trimmed.length < 3) return;
    const exact = findCuratedByPostal(iso, trimmed).find((c) => c.postalCode.toLowerCase() === trimmed.toLowerCase());
    if (exact) { onCityChange(exact.city); return; }
    fetch(`/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&postalCode=${encodeURIComponent(trimmed)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data?.results?.[0]?.city) onCityChange(data.results[0].city); })
      .catch(() => {});
  };

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return ALL_COUNTRIES;
    return ALL_COUNTRIES
      .filter((c) => c.name.toLowerCase().includes(q) || c.isoCode.toLowerCase().includes(q))
      .sort((a, b) => {
        const rank = (c: (typeof ALL_COUNTRIES)[number]) =>
          c.isoCode.toLowerCase() === q || c.name.toLowerCase() === q
            ? 0
            : c.name.toLowerCase().startsWith(q)
              ? 1
              : 2;
        const diff = rank(a) - rank(b);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
  }, [countrySearch]);

  useEffect(() => {
    if (!countryOpen || !countryListRef.current) return;
    const item = countryListRef.current.querySelector<HTMLElement>(
      `[data-country-idx="${countryHighlightedIdx}"]`
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [countryOpen, countryHighlightedIdx, filteredCountries.length]);

  const fieldCls = (focused: boolean) =>
    `h-[54px] rounded-lg border px-3 flex flex-col justify-center transition-colors ${
      fieldsDisabled
        ? "border-gray-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70"
        : focused
          ? "border-[#0057FF] ring-1 ring-[#0057FF]/30 bg-white dark:bg-slate-950"
          : "border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-950 focus-within:border-gray-500"
    }`;

  const countryPicker = (
    <div ref={countryRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setCountrySearch("");
          setCountryHighlightedIdx(0);
          setCountryOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (!countryOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setCountrySearch("");
            setCountryHighlightedIdx(0);
            setCountryOpen(true);
          }
        }}
        className={`w-full text-left h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
          countryOpen ? "border-[#0057FF] ring-1 ring-[#0057FF]/30" : "border-gray-300 dark:border-slate-600"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {selectedCountry && <CountryFlagImg isoCode={selectedCountry.isoCode} name={selectedCountry.name} className="w-8 h-5.5 object-cover rounded-[3px] border border-slate-200 shrink-0" />}
          <div className="min-w-0 flex-1 flex flex-col justify-center">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
              Country or Territory <span className="text-[#D40511]">*</span>
            </span>
            <span className={`block text-sm leading-5 truncate ${selectedCountry ? "font-medium text-slate-900 dark:text-white" : "text-slate-400"}`}>
              {selectedCountry?.name || country || "Country or Territory"}
            </span>
          </div>
        </div>
        {country && <GreenCheckIcon />}
      </button>
      {countryOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-200 dark:border-slate-700">
            <input
              type="text"
              autoFocus
              value={countrySearch}
              onChange={(e) => {
                setCountrySearch(e.target.value);
                setCountryHighlightedIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (filteredCountries.length > 0) {
                    setCountryHighlightedIdx((p) => (p + 1) % filteredCountries.length);
                  }
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  if (filteredCountries.length > 0) {
                    setCountryHighlightedIdx((p) => (p - 1 + filteredCountries.length) % filteredCountries.length);
                  }
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  const chosen = filteredCountries[Math.min(countryHighlightedIdx, filteredCountries.length - 1)];
                  if (chosen) {
                    const optVal = valueType === "isoCode" ? chosen.isoCode : chosen.name;
                    onCountryChange(optVal);
                    setCountryOpen(false);
                    setCountrySearch("");
                    setCountryHighlightedIdx(0);
                  }
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setCountryOpen(false);
                  setCountrySearch("");
                }
              }}
              placeholder="Search country or territory..."
              className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0057FF]"
            />
          </div>
          <div ref={countryListRef} role="listbox" className="max-h-56 overflow-y-auto">
            {filteredCountries.length === 0 ? (
              <div className="px-3 py-2.5 text-sm text-slate-400">No country found</div>
            ) : filteredCountries.map((c, idx) => {
              const optVal = valueType === "isoCode" ? c.isoCode : c.name;
              const isHighlighted = idx === countryHighlightedIdx;
              return (
                <button
                  key={c.isoCode}
                  type="button"
                  role="option"
                  aria-selected={country === optVal}
                  data-country-idx={idx}
                  onMouseEnter={() => setCountryHighlightedIdx(idx)}
                  onClick={() => {
                    onCountryChange(optVal);
                    setCountryOpen(false);
                    setCountrySearch("");
                    setCountryHighlightedIdx(0);
                  }}
                  className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isHighlighted
                      ? "bg-[#EFF6FF] dark:bg-slate-800 text-slate-900 dark:text-white"
                      : country === optVal
                        ? "bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold text-slate-900 dark:text-white"
                        : "text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <CountryFlagImg isoCode={c.isoCode} name={c.name} className="w-5 h-3.5 object-cover rounded-sm inline-block" />
                  <span className="truncate">{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const cityField = (
    <div ref={cityRef} className="relative">
      <div className={fieldCls(cityOpen)}>
        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
          City <span className="text-[#D40511]">*</span>
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text" value={city} disabled={fieldsDisabled} autoComplete="off" placeholder="City" onKeyDown={onKeyDown}
            onChange={(e) => { const v = e.target.value; onCityChange(v); setCityOpen(Boolean((!disableWhenNoCountry || country) && v.trim())); }}
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
          />
          {!fieldsDisabled && city.trim() && <GreenCheckIcon />}
        </div>
      </div>
      {!fieldsDisabled && cityOpen && city.trim().length > 0 && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-0.5 z-50 rounded-b-lg border border-slate-800 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto">
          {suggestions.map((entry, idx) => (
            <button key={`${entry.city}-${entry.postalCode}-${idx}`} type="button" onMouseDown={(e) => { e.preventDefault(); onSelectSuggestion(entry); setCityOpen(false); }} className="w-full text-left px-3 py-2 text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
              {entry.postalCode ? `${entry.city}, ${entry.postalCode}` : entry.city}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const postalField = (
    <div className={fieldCls(false)}>
      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
        Postal Code <span className="text-[#D40511]">*</span>
      </label>
      <div className="flex items-center gap-2">
        <input
          type="text" value={postalCode} disabled={fieldsDisabled} placeholder="Postal Code" onKeyDown={onKeyDown}
          onChange={(e) => { const v = e.target.value; onPostalChange(v); reverseLookupCity(v); }}
          className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
        />
        {!fieldsDisabled && postalCode.trim() && <GreenCheckIcon />}
      </div>
    </div>
  );

  if (layout === "inline") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr_0.85fr] gap-3 items-start">
        {countryPicker}{cityField}{postalField}
      </div>
    );
  }
  return (
    <>
      {countryPicker}
      <div className="grid grid-cols-[1.35fr_1fr] gap-3">{cityField}{postalField}</div>
    </>
  );
}
