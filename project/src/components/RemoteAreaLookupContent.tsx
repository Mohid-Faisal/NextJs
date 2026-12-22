"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Search,
  Check,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  RotateCcw,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Country } from "country-state-city";
import {
  findCuratedByPostal,
  searchCuratedByCity,
  type CityPostalEntry,
} from "@/lib/postalCodes";
import { useTopLoader } from "@/hooks/useTopLoader";

const TARGET_CARRIERS = [
  { key: "DHL", name: "DHL Express", logo: "/logo/DHL.png" },
  { key: "FEDEX", name: "FedEx", logo: "/logo/FedEx.png" },
  { key: "UPS", name: "UPS", logo: "/logo/UPS.png" },
] as const;

type CarrierResult = {
  key: string;
  name: string;
  logo: string;
  isRemote: boolean;
  area?: any;
};

function FlagIcon({
  country,
  className,
}: {
  country: { isoCode?: string; name?: string };
  className?: string;
}) {
  if (!country?.isoCode) return null;
  const code = country.isoCode.toLowerCase();
  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={country.name || code}
      className={className ?? "w-5 h-3.5 object-cover rounded-sm inline-block"}
      loading="lazy"
    />
  );
}

function GreenCheckIcon() {
  return (
    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#4B7F2C] text-white shrink-0">
      <Check className="h-2.5 w-2.5 stroke-[3]" />
    </span>
  );
}

interface RemoteAreaLookupContentProps {
  publicView?: boolean;
  onBack?: () => void;
}

export default function RemoteAreaLookupContent({
  publicView = false,
  onBack,
}: RemoteAreaLookupContentProps) {
  const countries = Country.getAllCountries();
  const [country, setCountry] = useState<string>("");
  const [city, setCity] = useState<string>("");
  const [zipCode, setZipCode] = useState<string>("");
  const [isSearching, setIsSearching] = useState(false);
  const [result, setResult] = useState<{
    isRemote: boolean;
    carriers: CarrierResult[];
    extraMatches: Array<{ company: string; area: any }>;
  } | null>(null);

  const [citySuggestions, setCitySuggestions] = useState<CityPostalEntry[]>([]);
  const [openCityDropdown, setOpenCityDropdown] = useState(false);
  const [openCountryDropdown, setOpenCountryDropdown] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const cityBoxRef = useRef<HTMLDivElement>(null);
  const countryBoxRef = useRef<HTMLDivElement>(null);

  useTopLoader(!publicView && isSearching);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (cityBoxRef.current && !cityBoxRef.current.contains(e.target as Node)) {
        setOpenCityDropdown(false);
      }
      if (countryBoxRef.current && !countryBoxRef.current.contains(e.target as Node)) {
        setOpenCountryDropdown(false);
        setCountrySearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Forward lookup: City -> City + Postal Code dropdown
  useEffect(() => {
    if (!country) {
      setCitySuggestions([]);
      return;
    }
    const instant = searchCuratedByCity(country, city);
    setCitySuggestions(instant);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/locations/postal-lookup?country=${encodeURIComponent(country)}&city=${encodeURIComponent(city)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) setCitySuggestions(data.results);
        }
      } catch {
        // Keep instant curated suggestions
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [country, city]);

  // Reverse lookup: Postal Code -> City auto-fill
  const lookupCityByPostal = (postalValue: string) => {
    const trimmed = postalValue.trim();
    if (!country || trimmed.length < 3) return;

    const curated = findCuratedByPostal(country, trimmed);
    const exactCurated = curated.find(
      (c) => c.postalCode.toLowerCase() === trimmed.toLowerCase()
    );
    if (exactCurated) {
      setCity(exactCurated.city);
      return;
    }

    fetch(
      `/api/locations/postal-lookup?country=${encodeURIComponent(country)}&postalCode=${encodeURIComponent(trimmed)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const first = data?.results?.[0];
        if (first?.city) {
          setCity(first.city);
        }
      })
      .catch(() => {});
  };

  const handleSearch = async () => {
    if (!country) {
      toast.error("Please select a country or territory");
      return;
    }
    if (!zipCode.trim() && !city.trim()) {
      toast.error("Please enter a city or postal code");
      return;
    }

    setIsSearching(true);
    setResult(null);

    try {
      const response = await fetch("/api/remote-areas");
      const data = await response.json();

      if (data.success && data.data) {
        const selectedCountry = countries.find((c) => c.isoCode === country);
        const searchCountryName = (selectedCountry?.name || country).toLowerCase();
        const searchCountryCodeLower = country.toLowerCase();

        let matchingAreas = data.data.filter((area: any) => {
          const areaCountry = (area.country?.toLowerCase() || "").trim();
          const areaIataCode = (area.iataCode?.toLowerCase() || "").trim();
          return (
            areaCountry === searchCountryCodeLower ||
            areaCountry === searchCountryName ||
            areaIataCode === searchCountryCodeLower ||
            areaCountry.includes(searchCountryName) ||
            searchCountryName.includes(areaCountry)
          );
        });

        if (matchingAreas.length === 0) {
          matchingAreas = data.data.filter(
            (area: any) => (area.iataCode?.toLowerCase() || "").trim() === searchCountryCodeLower
          );
        }

        const matchedAreas: Array<{ company: string; area: any }> = [];
        const addMatch = (area: any) => {
          if (!matchedAreas.some((m) => m.company === area.company && m.area.id === area.id)) {
            matchedAreas.push({ company: area.company, area });
          }
        };

        const zipTrimmed = zipCode.trim();
        if (zipTrimmed) {
          const zipNumber = parseFloat(zipTrimmed);
          if (!isNaN(zipNumber)) {
            matchingAreas.forEach((area: any) => {
              const low = parseFloat(String(area.low || "").trim());
              const high = parseFloat(String(area.high || "").trim());
              let inRange = false;
              if (!isNaN(low) && !isNaN(high)) {
                inRange = zipNumber >= low && zipNumber <= high;
              } else if (!isNaN(low) && isNaN(high)) {
                inRange = zipNumber === low;
              } else if (isNaN(low) && !isNaN(high)) {
                inRange = zipNumber === high;
              }
              if (inRange) addMatch(area);
            });
          }
          matchingAreas.forEach((area: any) => {
            const lowStr = String(area.low || "").trim().toLowerCase();
            const highStr = String(area.high || "").trim().toLowerCase();
            const q = zipTrimmed.toLowerCase();
            if (lowStr.includes(q) || highStr.includes(q)) {
              addMatch(area);
            }
          });
        }

        const cityTrimmed = city.trim().toLowerCase();
        if (cityTrimmed) {
          matchingAreas.forEach((area: any) => {
            const areaCity = (area.city?.toLowerCase() || "").trim();
            if (areaCity && (areaCity.includes(cityTrimmed) || cityTrimmed.includes(areaCity))) {
              addMatch(area);
            }
          });
        }

        // Map matches specifically to DHL, FedEx, and UPS
        const carriers: CarrierResult[] = TARGET_CARRIERS.map((carrier) => {
          const match = matchedAreas.find((m) =>
            (m.company || "").toUpperCase().includes(carrier.key)
          );
          return {
            key: carrier.key,
            name: carrier.name,
            logo: carrier.logo,
            isRemote: Boolean(match),
            area: match?.area,
          };
        });

        const extraMatches = Array.from(
          new Map(
            matchedAreas
              .filter((m) => {
                const upper = (m.company || "").toUpperCase();
                return !TARGET_CARRIERS.some((c) => upper.includes(c.key));
              })
              .map((m) => [m.company, m])
          ).values()
        );

        setResult({
          isRemote: carriers.some((c) => c.isRemote) || extraMatches.length > 0,
          carriers,
          extraMatches,
        });
      } else {
        toast.error(data.error || "Failed to fetch remote areas");
      }
    } catch (error) {
      console.error("Error searching remote areas:", error);
      toast.error("An error occurred while searching");
    } finally {
      setIsSearching(false);
    }
  };

  const handleReset = () => {
    setCountry("");
    setZipCode("");
    setCity("");
    setResult(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearch();
    }
  };

  const hasInputs = Boolean(country || city || zipCode || result !== null);

  return (
    <div className="space-y-5">
      {/* Main Lookup Card */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.12)] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-600 shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Destination Verification
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Check remote area status across DHL, FedEx, and UPS.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {TARGET_CARRIERS.map((c) => (
              <div
                key={c.key}
                className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={c.logo}
                  alt={c.name}
                  className="h-4 w-auto object-contain"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Single-row Country, City & Postal Code */}
        <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr_0.85fr] gap-3 items-start">
          {/* Country or Territory * (Searchable) */}
          {(() => {
            const selectedCountryObj = countries.find((c) => c.isoCode === country);
            const filteredCountries = countrySearch.trim()
              ? countries.filter(
                  (c) =>
                    c.name.toLowerCase().includes(countrySearch.trim().toLowerCase()) ||
                    c.isoCode.toLowerCase().includes(countrySearch.trim().toLowerCase())
                )
              : countries;

            return (
              <div ref={countryBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setCountrySearch("");
                    setOpenCountryDropdown((prev) => !prev);
                  }}
                  className={`w-full text-left h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    openCountryDropdown
                      ? "border-[#0057FF] ring-1 ring-[#0057FF]/30"
                      : "border-gray-300 dark:border-slate-600"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {selectedCountryObj && (
                      <FlagIcon
                        country={selectedCountryObj}
                        className="w-8 h-5.5 object-cover rounded-[3px] border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 flex flex-col justify-center">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                        Country or Territory <span className="text-[#D40511]">*</span>
                      </span>
                      <span
                        className={`block text-sm leading-5 truncate ${
                          selectedCountryObj
                            ? "font-medium text-slate-900 dark:text-white"
                            : "text-slate-400"
                        }`}
                      >
                        {selectedCountryObj?.name || "Country or Territory"}
                      </span>
                    </div>
                  </div>
                  {country && <GreenCheckIcon />}
                </button>

                {openCountryDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-slate-200 dark:border-slate-700">
                      <input
                        type="text"
                        autoFocus
                        value={countrySearch}
                        onChange={(e) => setCountrySearch(e.target.value)}
                        placeholder="Search country or territory..."
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0057FF]"
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      {filteredCountries.length === 0 ? (
                        <div className="px-3 py-2.5 text-sm text-slate-400">No country found</div>
                      ) : (
                        filteredCountries.map((c) => (
                          <button
                            key={c.isoCode}
                            type="button"
                            onClick={() => {
                              setCountry(c.isoCode);
                              setCity("");
                              setZipCode("");
                              setResult(null);
                              setOpenCountryDropdown(false);
                              setCountrySearch("");
                            }}
                            className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                              country === c.isoCode
                                ? "bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold text-slate-900 dark:text-white"
                                : "text-slate-800 dark:text-slate-200"
                            }`}
                          >
                            <FlagIcon country={c} />
                            <span className="truncate">{c.name}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* City with Dropdown */}
          <div ref={cityBoxRef} className="relative">
            <div
              className={`h-[54px] rounded-lg border px-3 flex flex-col justify-center transition-colors ${
                !country
                  ? "border-gray-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70"
                  : openCityDropdown
                  ? "border-[#0057FF] ring-1 ring-[#0057FF]/30 bg-white dark:bg-slate-950"
                  : "border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-950 focus-within:border-gray-500"
              }`}
            >
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                City <span className="text-[#D40511]">*</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={city}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCity(val);
                    setResult(null);
                    setOpenCityDropdown(Boolean(country && val.trim()));
                  }}
                  onKeyDown={handleKeyDown}
                  disabled={!country}
                  autoComplete="off"
                  placeholder="City"
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
                />
                {country && city.trim() && <GreenCheckIcon />}
              </div>
            </div>
            {country && openCityDropdown && city.trim().length > 0 && citySuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-0.5 z-50 rounded-b-lg border border-slate-800 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto">
                {citySuggestions.map((entry, idx) => (
                  <button
                    key={`${entry.city}-${entry.postalCode}-${idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCity(entry.city);
                      if (entry.postalCode) setZipCode(entry.postalCode);
                      setResult(null);
                      setOpenCityDropdown(false);
                    }}
                    className="w-full text-left px-3 py-2 text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {entry.postalCode ? `${entry.city}, ${entry.postalCode}` : entry.city}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Postal Code */}
          <div
            className={`h-[54px] rounded-lg border px-3 flex flex-col justify-center transition-colors ${
              !country
                ? "border-gray-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70"
                : "border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-950 focus-within:border-gray-500"
            }`}
          >
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
              Postal Code <span className="text-[#D40511]">*</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={zipCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setZipCode(val);
                  setResult(null);
                  lookupCityByPostal(val);
                }}
                onKeyDown={handleKeyDown}
                disabled={!country}
                placeholder="Postal Code"
                className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
              />
              {country && zipCode.trim() && <GreenCheckIcon />}
            </div>
          </div>
        </div>
      </div>

      {/* Action Buttons Row (Back at bottom-left, Reset & Check Remote Area at bottom-right) */}
      <div className="flex items-center justify-between gap-3">
        <div>
          {onBack && (
            <Button
              type="button"
              variant="outline"
              onClick={onBack}
              className="h-11 px-4 rounded-lg border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Back
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {hasInputs && (
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              className="h-11 px-5 rounded-lg border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 mr-1.5" />
              Reset
            </Button>
          )}
          <Button
            type="button"
            onClick={handleSearch}
            disabled={isSearching || !country || (!zipCode.trim() && !city.trim())}
            className="h-11 px-7 rounded-lg bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 disabled:opacity-50 text-white font-bold text-sm shadow-sm cursor-pointer transition-all"
          >
            {isSearching ? (
              "Checking..."
            ) : (
              <>
                <Search className="w-4 h-4 mr-2" />
                Check Remote Area
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Carrier Results Panel (DHL, FedEx, UPS) */}
      <AnimatePresence>
        {result !== null && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {result.carriers.map((carrier) => (
                <div
                  key={carrier.key}
                  className={`rounded-xl border p-4 sm:p-5 bg-white dark:bg-slate-900 shadow-sm flex flex-col justify-between gap-3 ${
                    carrier.isRemote
                      ? "border-amber-400 dark:border-amber-500 animate-remote-area-blink"
                      : "border-emerald-300 dark:border-emerald-700/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-10 px-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={carrier.logo}
                        alt={carrier.name}
                        className="h-6 w-auto object-contain"
                      />
                    </div>
                    {carrier.isRemote ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300 animate-pulse">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Remote Area
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Standard Area
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {carrier.name}
                    </h3>
                    {carrier.isRemote ? (
                      <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                        <p className="text-amber-700 dark:text-amber-400 font-medium">
                          Remote area surcharge applies
                        </p>
                        {carrier.area?.low != null && carrier.area?.high != null && (
                          <p>
                            Zip range:{" "}
                            <span className="font-semibold">
                              {carrier.area.low} – {carrier.area.high}
                            </span>
                          </p>
                        )}
                        {carrier.area?.city && (
                          <p>
                            Matched city:{" "}
                            <span className="font-semibold">{carrier.area.city}</span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                        No remote area surcharge. Standard delivery applies.
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {result.extraMatches.length > 0 && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-800 dark:text-white mr-2">
                  Other matching carriers:
                </span>
                {result.extraMatches.map((m) => m.company).join(", ")}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
