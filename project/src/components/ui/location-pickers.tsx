"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { City, Country, State } from "country-state-city";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  CURATED_POSTAL_DATA,
  resolveStateCode,
  type CityPostalEntry,
} from "@/lib/postalCodes";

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
  const byCode = findCountryByCode(countryValue);
  if (byCode) return byCode.isoCode;
  const byName = findCountryByName(countryValue);
  return byName?.isoCode ?? "";
}

type OptionItem = {
  key: string;
  value: string;
  label: string;
  searchText: string;
  icon?: ReactNode;
  meta?: {
    postalCode?: string;
    stateCode?: string;
  };
};

function SearchablePicker({
  options,
  value,
  onValueChange,
  onSelectOption,
  onQueryChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
  allowCustom = false,
  renderSelected,
  className = "",
  triggerClassName = "",
}: {
  options: OptionItem[];
  value: string;
  onValueChange: (val: string) => void;
  onSelectOption?: (opt: OptionItem) => void;
  onQueryChange?: (q: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  disabled?: boolean;
  allowCustom?: boolean;
  renderSelected?: (selected: OptionItem | null, rawValue: string) => ReactNode;
  className?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () =>
      options.find(
        (opt) => opt.value.toLowerCase() === value.trim().toLowerCase()
      ) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 250);
    return options.filter((opt) => opt.searchText.includes(q)).slice(0, 250);
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const trimmedQuery = query.trim();
  const hasExactMatch =
    trimmedQuery.length > 0 &&
    filteredOptions.some(
      (opt) => opt.value.toLowerCase() === trimmedQuery.toLowerCase()
    );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
          setQuery("");
        }}
        aria-expanded={open}
        className={`w-full h-9 px-3 rounded-md border border-input bg-background text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {renderSelected ? (
            renderSelected(selectedOption, value)
          ) : selectedOption ? (
            <>
              {selectedOption.icon}
              <span className="truncate">{selectedOption.label}</span>
            </>
          ) : value ? (
            <span className="truncate">{value}</span>
          ) : (
            <span className="truncate text-muted-foreground">{placeholder}</span>
          )}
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
                  onQueryChange?.(e.target.value);
                }}
                placeholder={searchPlaceholder}
                className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0057FF]/30"
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100/80 dark:divide-zinc-800/70">
            {allowCustom && trimmedQuery.length > 0 && !hasExactMatch && (
              <button
                type="button"
                onClick={() => {
                  onValueChange(trimmedQuery);
                  setOpen(false);
                  setQuery("");
                }}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-[#0057FF] dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Use &ldquo;{trimmedQuery}&rdquo;
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                {emptyText}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedOption?.key === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      if (onSelectOption) onSelectOption(opt);
                      else onValueChange(opt.value);
                      setOpen(false);
                      setQuery("");
                      onQueryChange?.("");
                    }}
                    className={`w-full px-3 py-2 text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 dark:bg-blue-950/50 text-[#0057FF] dark:text-sky-300 font-semibold"
                        : "text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F5F9FF] dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {opt.icon}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function CountryFlagSelect({
  value,
  onValueChange,
  valueType = "name",
  placeholder = "Select a country",
  disabled = false,
  className = "",
  triggerClassName = "",
}: {
  value: string;
  onValueChange: (countryValue: string) => void;
  valueType?: "name" | "isoCode";
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
}) {
  const options = useMemo<OptionItem[]>(
    () =>
      ALL_COUNTRIES.map((country) => ({
        key: country.isoCode,
        value: valueType === "isoCode" ? country.isoCode : country.name,
        label: country.name,
        searchText: `${country.name} ${country.isoCode}`.toLowerCase(),
        icon: (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`https://flagcdn.com/w40/${country.isoCode.toLowerCase()}.png`}
            srcSet={`https://flagcdn.com/w80/${country.isoCode.toLowerCase()}.png 2x`}
            alt={country.name}
            loading="lazy"
            className="w-5 h-3.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
          />
        ),
      })),
    [valueType]
  );

  return (
    <SearchablePicker
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder={placeholder}
      searchPlaceholder="Search country..."
      emptyText="No countries found"
      disabled={disabled}
      className={className}
      triggerClassName={triggerClassName}
    />
  );
}

export function StateSelect({
  countryCode,
  value,
  onValueChange,
  placeholder = "Select state / province",
  disabled = false,
  className = "",
  triggerClassName = "",
}: {
  countryCode: string;
  value: string;
  onValueChange: (stateIsoCode: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
}) {
  const resolvedIso = useMemo(() => resolveCountryIso(countryCode), [countryCode]);

  const options = useMemo<OptionItem[]>(() => {
    if (!resolvedIso) return [];
    return State.getStatesOfCountry(resolvedIso).map((st) => ({
      key: st.isoCode,
      value: st.isoCode,
      label: `${st.name} (${st.isoCode})`,
      searchText: `${st.name} ${st.isoCode}`.toLowerCase(),
    }));
  }, [resolvedIso]);

  return (
    <SearchablePicker
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder={placeholder}
      searchPlaceholder="Search state / province..."
      emptyText={resolvedIso ? "No states found" : "Select a country first"}
      disabled={disabled || !resolvedIso}
      className={className}
      triggerClassName={triggerClassName}
    />
  );
}

export function CitySelect({
  countryCode,
  stateCode = "",
  value,
  onValueChange,
  onSelectWithPostal,
  placeholder = "Select a city",
  disabled = false,
  allowCustom = false,
  className = "",
  triggerClassName = "",
}: {
  countryCode: string;
  stateCode?: string;
  value: string;
  onValueChange: (cityName: string) => void;
  onSelectWithPostal?: (entry: {
    city: string;
    postalCode?: string;
    stateCode?: string;
  }) => void;
  placeholder?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  className?: string;
  triggerClassName?: string;
}) {
  const resolvedIso = useMemo(() => resolveCountryIso(countryCode), [countryCode]);
  const [searchQuery, setSearchQuery] = useState("");
  const [liveEntries, setLiveEntries] = useState<CityPostalEntry[]>([]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!onSelectWithPostal || !resolvedIso || q.length < 2) {
      setLiveEntries([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/locations/postal-lookup?country=${encodeURIComponent(resolvedIso)}&city=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) setLiveEntries(data.results);
        }
      } catch {
        // Non-fatal
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [resolvedIso, searchQuery, onSelectWithPostal]);

  const options = useMemo<OptionItem[]>(() => {
    if (!resolvedIso) return [];
    const items: OptionItem[] = [];
    const seenKeys = new Set<string>();

    // 1. Add City + PostalCode suggestions (curated + live) when onSelectWithPostal is enabled
    if (onSelectWithPostal) {
      const curated = CURATED_POSTAL_DATA[resolvedIso.toUpperCase()] ?? [];
      for (const entry of [...liveEntries, ...curated]) {
        const entryStateCode = entry.state
          ? resolveStateCode(resolvedIso, entry.state)
          : "";
        if (stateCode && entryStateCode && entryStateCode !== stateCode) continue;
        const label = entry.postalCode
          ? `${entry.city}, ${entry.postalCode}`
          : entry.city;
        const key = `postal-${entryStateCode}-${entry.city}-${entry.postalCode}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        items.push({
          key,
          value: entry.city,
          label,
          searchText: `${entry.city} ${entry.postalCode}`.toLowerCase(),
          meta: {
            postalCode: entry.postalCode || undefined,
            stateCode: entryStateCode || undefined,
          },
        });
      }
    }

    // 2. Add standard cities from country-state-city
    const list = stateCode
      ? City.getCitiesOfState(resolvedIso, stateCode)
      : City.getCitiesOfCountry(resolvedIso) ?? [];
    const seenNames = new Set<string>();
    for (const city of list) {
      if (seenNames.has(city.name)) continue;
      seenNames.add(city.name);
      const key = `${city.stateCode}-${city.name}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      items.push({
        key,
        value: city.name,
        label: city.name,
        searchText: city.name.toLowerCase(),
        meta: {
          stateCode: city.stateCode || undefined,
        },
      });
    }
    return items;
  }, [resolvedIso, stateCode, onSelectWithPostal, liveEntries]);

  return (
    <SearchablePicker
      options={options}
      value={value}
      onValueChange={onValueChange}
      onQueryChange={onSelectWithPostal ? setSearchQuery : undefined}
      onSelectOption={
        onSelectWithPostal
          ? (opt) => {
              onValueChange(opt.value);
              onSelectWithPostal({
                city: opt.value,
                postalCode: opt.meta?.postalCode,
                stateCode: opt.meta?.stateCode,
              });
            }
          : undefined
      }
      renderSelected={(_selected, rawValue) =>
        rawValue ? (
          <span className="truncate">{rawValue}</span>
        ) : (
          <span className="text-slate-400 truncate">{placeholder}</span>
        )
      }
      placeholder={placeholder}
      searchPlaceholder="Search city..."
      emptyText={resolvedIso ? "No cities found" : "Select a country first"}
      disabled={disabled}
      allowCustom={allowCustom}
      className={className}
      triggerClassName={triggerClassName}
    />
  );
}
