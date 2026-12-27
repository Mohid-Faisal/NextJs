"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CountryFlagImg } from "@/components/ui/location-pickers";
import {
  COUNTRY_AUTOFILL_LIST,
  findExactCountryByCode,
  findExactCountryByName,
  findUniqueCountryByPhoneCode,
  resolveCountryMatch,
  searchCountries,
  type CountryAutofillEntry,
  type CountryAutofillField,
} from "@/lib/rates/countryAutofill";

export interface ZoneCountryValues {
  code: string;
  country: string;
  phoneCode: string;
}

export interface AssignedZoneInfo {
  id?: number;
  code: string;
  country: string;
  zone: string;
  isActive?: boolean | null;
}

interface ZoneCountryAutofillFieldsProps {
  values: ZoneCountryValues;
  onChange: (next: Partial<ZoneCountryValues>) => void;
  zoneField: React.ReactNode;
  existingMappings?: AssignedZoneInfo[];
}

function getAssignedInfo(
  entry: CountryAutofillEntry,
  existingMappings?: AssignedZoneInfo[]
): AssignedZoneInfo | null {
  if (!existingMappings || existingMappings.length === 0) return null;
  const codeUpper = entry.code.toUpperCase();
  const nameLower = entry.name.toLowerCase();
  return (
    existingMappings.find(
      (m) =>
        (m.code && m.code.trim().toUpperCase() === codeUpper) ||
        (m.country && m.country.trim().toLowerCase() === nameLower)
    ) ?? null
  );
}

function CountryDropdown({
  options,
  selectedCode,
  existingMappings,
  highlightedIndex,
  onHighlight,
  onSelect,
  align = "left",
}: {
  options: CountryAutofillEntry[];
  selectedCode: string | null;
  existingMappings?: AssignedZoneInfo[];
  highlightedIndex: number;
  onHighlight: (index: number) => void;
  onSelect: (entry: CountryAutofillEntry) => void;
  align?: "left" | "right";
}) {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (highlightedIndex < 0 || !listRef.current) return;
    const item = listRef.current.querySelector<HTMLElement>(
      `[data-country-option-index="${highlightedIndex}"]`
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex]);

  return (
    <div
      ref={listRef}
      role="listbox"
      className={`absolute top-full mt-1 z-[70] w-80 sm:w-96 max-w-[calc(100vw-3rem)] max-h-60 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-xl py-1 ${
        align === "right" ? "right-0" : "left-0"
      }`}
    >
      {options.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-muted-foreground">
          No matching countries found. You can keep typing a custom value.
        </div>
      ) : (
        options.map((entry, idx) => {
          const isSelected = selectedCode === entry.code;
          const isHighlighted = idx === highlightedIndex;
          const assigned = getAssignedInfo(entry, existingMappings);
          const isDisabled = assigned !== null;
          const assignedActive = assigned?.isActive !== false;
          return (
            <button
              key={entry.code}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-disabled={isDisabled}
              disabled={isDisabled}
              data-country-option-index={idx}
              title={
                isDisabled
                  ? `Already in ${assigned.zone} (${assignedActive ? "Active" : "Inactive"})`
                  : undefined
              }
              onMouseDown={(e) => {
                // Keep focus handling from dismissing the menu before click completes
                e.preventDefault();
                if (isDisabled) return;
                onSelect(entry);
              }}
              onMouseEnter={() => {
                if (!isDisabled) onHighlight(idx);
              }}
              className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2 transition-colors ${
                isDisabled
                  ? "opacity-55 cursor-not-allowed text-muted-foreground bg-muted/20"
                  : isHighlighted
                    ? "bg-accent text-accent-foreground cursor-pointer"
                    : isSelected
                      ? "bg-blue-50/80 dark:bg-blue-950/40 text-foreground cursor-pointer"
                      : "text-foreground hover:bg-accent/70 cursor-pointer"
              }`}
            >
              <CountryFlagImg
                isoCode={entry.code}
                name={entry.name}
                className="w-5 h-3.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
              />
              <span className="flex-1 min-w-0 truncate font-medium">{entry.name}</span>
              {isDisabled ? (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                    assignedActive
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                      : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700"
                  }`}
                >
                  {assigned.zone} · {assignedActive ? "Active" : "Inactive"}
                </span>
              ) : (
                <>
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                    {entry.code}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground min-w-[3.25rem] text-right shrink-0">
                    {entry.phoneCode || "—"}
                  </span>
                </>
              )}
              {isSelected && !isDisabled && (
                <Check className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400 shrink-0" />
              )}
            </button>
          );
        })
      )}
    </div>
  );
}

function FlagPrefix({ match }: { match: CountryAutofillEntry | null }) {
  return (
    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center">
      {match ? (
        <CountryFlagImg
          isoCode={match.code}
          name={match.name}
          className="w-4.5 h-3 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
        />
      ) : (
        <Globe className="w-3.5 h-3.5 text-muted-foreground/60 shrink-0" />
      )}
    </span>
  );
}

export function ZoneCountryAutofillFields({
  values,
  onChange,
  zoneField,
  existingMappings,
}: ZoneCountryAutofillFieldsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [openField, setOpenField] = useState<CountryAutofillField | null>(null);
  const [filterDirty, setFilterDirty] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const matchedCountry = useMemo(() => resolveCountryMatch(values), [values]);

  const activeQuery = useMemo(() => {
    if (!openField || !filterDirty) return "";
    return values[openField];
  }, [openField, filterDirty, values]);

  const options = useMemo(() => {
    if (!openField) return [];
    const results = searchCountries(activeQuery, openField, COUNTRY_AUTOFILL_LIST, 250);
    if (!filterDirty && matchedCountry) {
      return [
        matchedCountry,
        ...results.filter((entry) => entry.code !== matchedCountry.code),
      ];
    }
    return results;
  }, [openField, activeQuery, filterDirty, matchedCountry]);

  useEffect(() => {
    if (!openField) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenField(null);
        setFilterDirty(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [openField]);

  const openFor = (field: CountryAutofillField) => {
    if (openField !== field) {
      setOpenField(field);
      setFilterDirty(false);
      setHighlightedIndex(0);
    }
  };

  const applyCountry = (entry: CountryAutofillEntry) => {
    onChange({
      code: entry.code,
      country: entry.name,
      phoneCode: entry.phoneCode,
    });
    setOpenField(null);
    setFilterDirty(false);
    setHighlightedIndex(0);
  };

  const handleFieldChange = (field: CountryAutofillField, rawValue: string) => {
    setOpenField(field);
    setFilterDirty(true);
    setHighlightedIndex(0);

    if (field === "code") {
      const upper = rawValue.toUpperCase();
      const exact = findExactCountryByCode(upper);
      if (exact) {
        onChange({
          code: exact.code,
          country: exact.name,
          phoneCode: exact.phoneCode,
        });
      } else {
        onChange({ code: upper });
      }
      return;
    }

    if (field === "country") {
      const exact = findExactCountryByName(rawValue);
      if (exact) {
        onChange({
          code: exact.code,
          country: rawValue,
          phoneCode: exact.phoneCode,
        });
      } else {
        onChange({ country: rawValue });
      }
      return;
    }

    // field === "phoneCode"
    const unique = findUniqueCountryByPhoneCode(rawValue);
    if (unique) {
      onChange({
        code: unique.code,
        country: unique.name,
        phoneCode: rawValue,
      });
    } else {
      onChange({ phoneCode: rawValue });
    }
  };

  const findNextEnabledIndex = (from: number, step: 1 | -1) => {
    if (options.length === 0) return 0;
    for (let i = 1; i <= options.length; i++) {
      const idx = (from + step * i + options.length) % options.length;
      if (!getAssignedInfo(options[idx], existingMappings)) {
        return idx;
      }
    }
    return from;
  };

  const handleKeyDown = (field: CountryAutofillField, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (openField === field) {
        e.preventDefault();
        e.stopPropagation();
        setOpenField(null);
        setFilterDirty(false);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (openField !== field) {
        openFor(field);
        return;
      }
      setHighlightedIndex((prev) => findNextEnabledIndex(prev, 1));
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (openField !== field) {
        openFor(field);
        return;
      }
      setHighlightedIndex((prev) => findNextEnabledIndex(prev, -1));
      return;
    }

    if (e.key === "Enter" && openField === field && options.length > 0) {
      const chosen = options[Math.min(highlightedIndex, options.length - 1)];
      if (chosen && !getAssignedInfo(chosen, existingMappings)) {
        e.preventDefault();
        applyCountry(chosen);
      }
    }
  };

  const fieldTriggerButton = (field: CountryAutofillField, label: string) => (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`Browse countries by ${label}`}
      onMouseDown={(e) => {
        e.preventDefault();
        if (openField === field) {
          setOpenField(null);
          setFilterDirty(false);
        } else {
          openFor(field);
        }
      }}
      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground/70 hover:text-foreground cursor-pointer p-0.5"
    >
      <ChevronDown
        className={`w-3.5 h-3.5 transition-transform ${
          openField === field ? "rotate-180" : ""
        }`}
      />
    </button>
  );

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="relative">
          <Label className="text-xs mb-1 block">Country / IATA Code</Label>
          <div className="relative">
            <FlagPrefix match={matchedCountry} />
            <Input
              value={values.code}
              onFocus={() => openFor("code")}
              onClick={() => openFor("code")}
              onChange={(e) => handleFieldChange("code", e.target.value)}
              onKeyDown={(e) => handleKeyDown("code", e)}
              placeholder="US"
              autoComplete="off"
              className="font-mono uppercase pl-9 pr-7"
            />
            {fieldTriggerButton("code", "country code")}
          </div>
          {openField === "code" && (
            <CountryDropdown
              options={options}
              selectedCode={matchedCountry?.code ?? null}
              existingMappings={existingMappings}
              highlightedIndex={highlightedIndex}
              onHighlight={setHighlightedIndex}
              onSelect={applyCountry}
              align="left"
            />
          )}
        </div>
        {zoneField}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2 relative">
          <Label className="text-xs mb-1 block">Country Name</Label>
          <div className="relative">
            <FlagPrefix match={matchedCountry} />
            <Input
              value={values.country}
              onFocus={() => openFor("country")}
              onClick={() => openFor("country")}
              onChange={(e) => handleFieldChange("country", e.target.value)}
              onKeyDown={(e) => handleKeyDown("country", e)}
              placeholder="United States"
              autoComplete="off"
              className="pl-9 pr-7"
            />
            {fieldTriggerButton("country", "country name")}
          </div>
          {openField === "country" && (
            <CountryDropdown
              options={options}
              selectedCode={matchedCountry?.code ?? null}
              existingMappings={existingMappings}
              highlightedIndex={highlightedIndex}
              onHighlight={setHighlightedIndex}
              onSelect={applyCountry}
              align="left"
            />
          )}
        </div>

        <div className="relative">
          <Label className="text-xs mb-1 block">Phone Code</Label>
          <div className="relative">
            <FlagPrefix match={matchedCountry} />
            <Input
              value={values.phoneCode}
              onFocus={() => openFor("phoneCode")}
              onClick={() => openFor("phoneCode")}
              onChange={(e) => handleFieldChange("phoneCode", e.target.value)}
              onKeyDown={(e) => handleKeyDown("phoneCode", e)}
              placeholder="+1"
              autoComplete="off"
              className="font-mono pl-9 pr-7"
            />
            {fieldTriggerButton("phoneCode", "phone code")}
          </div>
          {openField === "phoneCode" && (
            <CountryDropdown
              options={options}
              selectedCode={matchedCountry?.code ?? null}
              existingMappings={existingMappings}
              highlightedIndex={highlightedIndex}
              onHighlight={setHighlightedIndex}
              onSelect={applyCountry}
              align="right"
            />
          )}
        </div>
      </div>
    </div>
  );
}
