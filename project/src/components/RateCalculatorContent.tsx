"use client";

import { useState, useEffect, useRef } from "react";
import {
  findCuratedByPostal,
  searchCuratedByCity,
  type CityPostalEntry,
} from "@/lib/postalCodes";
import Link from "next/link";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Country } from "country-state-city";
import { Plane, Info, Printer, Clock, Home, Truck, PackageSearch, Shield, AlertTriangle, ArrowRight, Mail, Package, FileText, Check, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

function FlagIcon({ country, className }: { country: any; className?: string }) {
  if (!country?.isoCode) return null;
  const code = country.isoCode.toLowerCase();
  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={country.name || code}
      className={className || "w-5 h-3.5 object-cover rounded-sm inline-block"}
      loading="lazy"
    />
  );
}

function getLogoForService(service: string | undefined): string | null {
  if (!service) return null;
  const s = service.toUpperCase();
  if (s.includes("UPS")) return "/logo/UPS.png";
  if (s.includes("DHL")) return "/logo/DHL.png";
  if (s.includes("FEDEX")) return "/logo/FedEx.png";
  if (s.includes("SNWWE") || s.includes("SKYNET")) return "/logo/Skynet.png";
  if (s.includes("PARCEL") || s.includes("PARCELFORCE")) return "/logo/Parcelforce.png";
  if (s.includes("DPD")) return "/logo/DPD.png";
  return null;
}

function getServiceTypeLabel(service: string | undefined): string {
  if (!service) return "International Priority";
  const s = service.toUpperCase();
  if (s.includes("DHL")) return "Express Worldwide";
  if (s.includes("UPS")) return "Express Saver\u00AE";
  if (s.includes("FEDEX")) return "International Priority";
  if (s.includes("SNWWE") || s.includes("SKYNET")) return "International Export Express";
  if (s.includes("PARCEL") || s.includes("PARCELFORCE")) return "Express 48";
  return "International Priority";
}

function getDeliveryDays(service: string | undefined, isExpress: boolean): string {
  if (isExpress) return "4-5 BD";
  const origin = getOriginFromService(service);
  const o = origin.toUpperCase();
  if (o === "DUBAI" || o === "UK" || o === "LONDON") return "8-10 BD";
  return "1-6 BD";
}

function getOriginFromService(service: string | undefined): string {
  if (!service) return "Pakistan";
  const s = service.toUpperCase();
  if (s.includes("LHE")) return "Lahore";
  if (s.includes("DXB")) return "Dubai";
  if (s.includes("KHI")) return "Karachi";
  if (s.includes("ISB")) return "Islamabad";
  if (s.includes("SNWWE") || s.includes("SKYNET")) return "Lahore";
  if (s.includes("LHR")) return "London";
  if (s.includes("EU")) return "Germany";
  if (s.includes("SIN")) return "Singapore";
  if (s.includes("NY") || s.includes("USA") || s.includes("US")) return "USA";
  if (s.includes("KUL")) return "Kuala Lumpur";
  return "Pakistan";
}

interface RateCalculatorContentProps {
  publicView?: boolean;
}

export default function RateCalculatorContent({ publicView = false }: RateCalculatorContentProps) {
  const [form, setForm] = useState({
    weight: "",
    length: "",
    width: "",
    height: "",
    origin: "Pakistan",
    originCity: "",
    destination: "",
    destinationCity: "",
    originZip: "",
    destinationZip: "",
    isBusinessAddress: false,
    docType: "",
    profitPercentage: publicView ? "5" : "",
  });
  const [showShipmentDetails, setShowShipmentDetails] = useState(false);

  const [countries, setCountries] = useState<any[]>([]);
  const [results, setResults] = useState<{
    profitPercentage: number;
    fixedCharge: {
      weight: number;
      amount: number;
    } | null;
    top3Rates: Array<{
      rank: number;
      zone: number;
      country: string;
      service: string;
      bestRate: { 
        weight: number; 
        price: number; 
        vendor: string;
        originalPrice: number;
      };
    }>;
    zones: Array<{
      zone: number;
      country: string;
      service: string;
      bestRate: { 
        weight: number; 
        price: number; 
        vendor: string;
        originalPrice: number;
      };
    }>;
    bestOverallRate: {
      zone: number;
      country: string;
      service: string;
      bestRate: { 
        weight: number; 
        price: number; 
        vendor: string;
        originalPrice: number;
      };
    };
    allRates: Array<{
      zone: number;
      weight: number;
      price: number;
      vendor: string;
      service: string;
      originalPrice: number;
    }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showFixedCharges, setShowFixedCharges] = useState(true);
  const [publicResultsTab, setPublicResultsTab] = useState<"all" | "express" | "standard" | "economy">("express");
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  const [originSuggestions, setOriginSuggestions] = useState<CityPostalEntry[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<CityPostalEntry[]>([]);
  const [openCityDropdown, setOpenCityDropdown] = useState<"origin" | "destination" | null>(null);
  const [openCountryDropdown, setOpenCountryDropdown] = useState<"origin" | "destination" | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const originCityRef = useRef<HTMLDivElement>(null);
  const destCityRef = useRef<HTMLDivElement>(null);
  const originCountryRef = useRef<HTMLDivElement>(null);
  const destCountryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        originCityRef.current &&
        !originCityRef.current.contains(target) &&
        destCityRef.current &&
        !destCityRef.current.contains(target)
      ) {
        setOpenCityDropdown(null);
      }
      if (
        originCountryRef.current &&
        !originCountryRef.current.contains(target) &&
        destCountryRef.current &&
        !destCountryRef.current.contains(target)
      ) {
        setOpenCountryDropdown(null);
        setCountrySearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const allCountries = Country.getAllCountries();
    setCountries(allCountries);
  }, []);

  const getIsoForCountryName = (name: string) =>
    countries.find((c) => c.name === name)?.isoCode || "";

  // Fetch city + postal suggestions when typing or focusing City
  useEffect(() => {
    const iso = getIsoForCountryName(form.origin);
    if (!iso) {
      setOriginSuggestions([]);
      return;
    }
    const instant = searchCuratedByCity(iso, form.originCity);
    setOriginSuggestions(instant);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&city=${encodeURIComponent(form.originCity)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) setOriginSuggestions(data.results);
        }
      } catch {
        // Keep instant curated suggestions
      }
    }, 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.origin, form.originCity, countries]);

  useEffect(() => {
    const iso = getIsoForCountryName(form.destination);
    if (!iso) {
      setDestSuggestions([]);
      return;
    }
    const instant = searchCuratedByCity(iso, form.destinationCity);
    setDestSuggestions(instant);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&city=${encodeURIComponent(form.destinationCity)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) setDestSuggestions(data.results);
        }
      } catch {
        // Keep instant curated suggestions
      }
    }, 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.destination, form.destinationCity, countries]);

  // Reverse lookup: when Postal Code is entered, auto-select matching City
  const lookupCityByPostal = (side: "origin" | "destination", postalValue: string) => {
    const countryName = side === "origin" ? form.origin : form.destination;
    const iso = getIsoForCountryName(countryName);
    const trimmed = postalValue.trim();
    if (!iso || trimmed.length < 3) return;

    const curated = findCuratedByPostal(iso, trimmed);
    const exactCurated = curated.find(
      (c) => c.postalCode.toLowerCase() === trimmed.toLowerCase()
    );
    if (exactCurated) {
      setForm((prev) => ({
        ...prev,
        [side === "origin" ? "originCity" : "destinationCity"]: exactCurated.city,
      }));
      return;
    }

    fetch(
      `/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&postalCode=${encodeURIComponent(trimmed)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const first = data?.results?.[0];
        if (first?.city) {
          setForm((prev) => ({
            ...prev,
            [side === "origin" ? "originCity" : "destinationCity"]: first.city,
          }));
        }
      })
      .catch(() => {});
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value =
      e.target.type === "number"
        ? Math.max(0, Number(e.target.value)).toString()
        : e.target.value;
    setForm((prev) => ({ ...prev, [e.target.name]: value }));
    if (e.target.name === "originZip") {
      lookupCityByPostal("origin", value);
    } else if (e.target.name === "destinationZip") {
      lookupCityByPostal("destination", value);
    }
  };

  const handleSelect = (value: string, field: string) => {
    if (field === "origin") {
      setForm((prev) => ({ ...prev, origin: value, originCity: "", originZip: "" }));
    } else if (field === "destination") {
      setForm((prev) => ({ ...prev, destination: value, destinationCity: "", destinationZip: "" }));
    } else {
      setForm((prev) => ({ ...prev, [field]: value }));
    }
  };

  const handleSelectCitySuggestion = (side: "origin" | "destination", entry: CityPostalEntry) => {
    setForm((prev) => ({
      ...prev,
      [side === "origin" ? "originCity" : "destinationCity"]: entry.city,
      ...(entry.postalCode
        ? { [side === "origin" ? "originZip" : "destinationZip"]: entry.postalCode }
        : {}),
    }));
    setOpenCityDropdown(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCalculate();
    }
  };

  const handleReset = () => {
    setForm({
      weight: "",
      length: "",
      width: "",
      height: "",
      origin: "Pakistan",
      originCity: "",
      destination: "",
      destinationCity: "",
      originZip: "",
      destinationZip: "",
      isBusinessAddress: false,
      docType: "",
      profitPercentage: publicView ? "5" : "",
    });
    setShowShipmentDetails(false);
    setResults(null);
    setError(null);
    setOpenCityDropdown(null);
  };

  const handleDescribeShipment = () => {
    if (!form.origin) {
      toast.error("Please select an origin country.");
      return;
    }
    if (!form.destination) {
      toast.error("Please select a destination country or territory.");
      return;
    }
    setError(null);
    setShowShipmentDetails(true);
  };

  const handleCalculate = async () => {
    const { weight, length, width, height, origin, destination, originZip, destinationZip, docType, profitPercentage } = form;
    const w = parseFloat(weight);
    const l = parseFloat(length || "0");
    const wd = parseFloat(width || "0");
    const h = parseFloat(height || "0");
    const profit = publicView ? 5 : parseFloat(profitPercentage || "0");

    if ([w, l, wd, h].some((v) => isNaN(v) || v < 0)) {
      const errMsg = "Please enter valid non-negative numbers for all dimensions and weight.";
      setError(errMsg);
      toast.error(errMsg);
      setResults(null);
      return;
    }

    if (!origin || !destination || !docType) {
      const errMsg = "Please fill in all required fields: Origin, Destination, and Document Type.";
      setError(errMsg);
      toast.error(errMsg);
      setResults(null);
      return;
    }

    if (!publicView && (isNaN(profit) || profit < 0)) {
      const errMsg = "Please enter a valid profit percentage (0 or greater).";
      setError(errMsg);
      toast.error(errMsg);
      setResults(null);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/rate-calc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          origin, 
          destination, 
          originZip,
          destinationZip,
          weight: w,
          docType,
          height: h,
          width: wd,
          length: l,
          profitPercentage: publicView ? 5 : profit
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "No matching rate found.");
        setResults(null);
      } else {
        setResults(data);
      }
    } catch {
      setError("Something went wrong while fetching rates.");
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  const GreenCheckIcon = () => (
    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#4B7F2C] text-white shrink-0">
      <Check className="h-2.5 w-2.5 stroke-[3]" />
    </span>
  );

  const filteredCountries = countrySearch.trim()
    ? countries.filter(
        (c) =>
          c.name.toLowerCase().includes(countrySearch.trim().toLowerCase()) ||
          c.isoCode.toLowerCase().includes(countrySearch.trim().toLowerCase())
      )
    : countries;

  const renderRouteSelectorCard = () => (
    <div className="space-y-4">
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.12)] p-5 sm:p-7">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-5 items-start">
          {/* ── FROM ── */}
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">From</h2>

            {/* Country or Territory * (Searchable) */}
            {(() => {
              const originCountryObj = countries.find((c) => c.name === form.origin);
              const isOpen = openCountryDropdown === "origin";
              return (
                <div ref={originCountryRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setCountrySearch("");
                      setOpenCountryDropdown(isOpen ? null : "origin");
                    }}
                    className={`w-full text-left h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isOpen
                        ? "border-[#0057FF] ring-1 ring-[#0057FF]/30"
                        : form.origin
                        ? "border-[#5C8D3E] dark:border-emerald-500"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {originCountryObj && (
                        <FlagIcon
                          country={originCountryObj}
                          className="w-8 h-5.5 object-cover rounded-[3px] border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 flex flex-col justify-center">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                          Country or Territory <span className="text-[#D40511]">*</span>
                        </span>
                        <span
                          className={`block text-sm leading-5 truncate ${
                            form.origin
                              ? "font-medium text-slate-900 dark:text-white"
                              : "text-slate-400"
                          }`}
                        >
                          {form.origin || "Country or Territory"}
                        </span>
                      </div>
                    </div>
                    {form.origin && <GreenCheckIcon />}
                  </button>

                  {isOpen && (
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
                          filteredCountries.map((country) => (
                            <button
                              key={country.isoCode}
                              type="button"
                              onClick={() => {
                                handleSelect(country.name, "origin");
                                setOpenCountryDropdown(null);
                                setCountrySearch("");
                              }}
                              className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                                form.origin === country.name
                                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold text-slate-900 dark:text-white"
                                  : "text-slate-800 dark:text-slate-200"
                              }`}
                            >
                              <FlagIcon country={country} />
                              <span className="truncate">{country.name}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* City & Postal Code */}
            <div className="grid grid-cols-[1.35fr_1fr] gap-3">
              <div ref={originCityRef} className="relative">
                <div
                  className={`relative h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex flex-col justify-center transition-colors ${
                    openCityDropdown === "origin"
                      ? "border-[#0057FF] ring-1 ring-[#0057FF]/30"
                      : form.originCity.trim()
                      ? "border-[#5C8D3E] dark:border-emerald-500"
                      : "border-slate-300 dark:border-slate-700 focus-within:border-slate-500"
                  }`}
                >
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                    City <span className="text-[#D40511]">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      name="originCity"
                      value={form.originCity}
                      onChange={(e) => {
                        handleChange(e);
                        setOpenCityDropdown(e.target.value.trim() ? "origin" : null);
                      }}
                      onKeyDown={handleKeyDown}
                      autoComplete="off"
                      placeholder="City"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                    />
                    {form.originCity.trim() && <GreenCheckIcon />}
                  </div>
                </div>
                {openCityDropdown === "origin" && form.originCity.trim().length > 0 && originSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-0.5 z-50 rounded-b-lg border border-slate-800 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto">
                    {originSuggestions.map((entry, idx) => (
                      <button
                        key={`${entry.city}-${entry.postalCode}-${idx}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectCitySuggestion("origin", entry);
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {entry.postalCode ? `${entry.city}, ${entry.postalCode}` : entry.city}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div
                className={`relative h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex flex-col justify-center transition-colors ${
                  form.originZip.trim()
                    ? "border-[#5C8D3E] dark:border-emerald-500"
                    : "border-slate-300 dark:border-slate-700 focus-within:border-slate-500"
                }`}
              >
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                  Postal Code <span className="text-[#D40511]">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    name="originZip"
                    value={form.originZip}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    placeholder="Postal Code"
                    className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  {form.originZip.trim() && <GreenCheckIcon />}
                </div>
              </div>
            </div>
          </div>

          {/* ── CENTER ARROW (centered across both rows in bold) ── */}
          <div className="flex items-center justify-center md:self-center md:mt-3">
            <ArrowRight className="w-6 h-6 text-slate-900 dark:text-white stroke-[3] rotate-90 md:rotate-0" />
          </div>

          {/* ── TO ── */}
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">To</h2>

            {/* Country or Territory * (Searchable) */}
            {(() => {
              const destCountryObj = countries.find((c) => c.name === form.destination);
              const isOpen = openCountryDropdown === "destination";
              return (
                <div ref={destCountryRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setCountrySearch("");
                      setOpenCountryDropdown(isOpen ? null : "destination");
                    }}
                    className={`w-full text-left h-[54px] rounded-lg border bg-white dark:bg-slate-950 px-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isOpen
                        ? "border-[#0057FF] ring-1 ring-[#0057FF]/30"
                        : form.destination
                        ? "border-[#5C8D3E] dark:border-emerald-500"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {destCountryObj && (
                        <FlagIcon
                          country={destCountryObj}
                          className="w-8 h-5.5 object-cover rounded-[3px] border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 flex flex-col justify-center">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                          Country or Territory <span className="text-[#D40511]">*</span>
                        </span>
                        <span
                          className={`block text-sm leading-5 truncate ${
                            form.destination
                              ? "font-medium text-slate-900 dark:text-white"
                              : "text-slate-400"
                          }`}
                        >
                          {form.destination || "Country or Territory"}
                        </span>
                      </div>
                    </div>
                    {form.destination && <GreenCheckIcon />}
                  </button>

                  {isOpen && (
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
                          filteredCountries.map((country) => (
                            <button
                              key={country.isoCode}
                              type="button"
                              onClick={() => {
                                handleSelect(country.name, "destination");
                                setOpenCountryDropdown(null);
                                setCountrySearch("");
                              }}
                              className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ${
                                form.destination === country.name
                                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold text-slate-900 dark:text-white"
                                  : "text-slate-800 dark:text-slate-200"
                              }`}
                            >
                              <FlagIcon country={country} />
                              <span className="truncate">{country.name}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* City & Postal Code */}
            <div className="grid grid-cols-[1.35fr_1fr] gap-3">
              <div ref={destCityRef} className="relative">
                <div
                  className={`h-[54px] rounded-lg border px-3 flex flex-col justify-center transition-colors ${
                    !form.destination
                      ? "border-transparent bg-slate-100 dark:bg-slate-800/70"
                      : openCityDropdown === "destination"
                      ? "border-[#0057FF] ring-1 ring-[#0057FF]/30 bg-white dark:bg-slate-950"
                      : form.destinationCity.trim()
                      ? "border-[#5C8D3E] dark:border-emerald-500 bg-white dark:bg-slate-950"
                      : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-slate-500"
                  }`}
                >
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                    City <span className="text-[#D40511]">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      name="destinationCity"
                      value={form.destinationCity}
                      onChange={(e) => {
                        handleChange(e);
                        setOpenCityDropdown(
                          form.destination && e.target.value.trim() ? "destination" : null
                        );
                      }}
                      onKeyDown={handleKeyDown}
                      disabled={!form.destination}
                      autoComplete="off"
                      placeholder="City"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
                    />
                    {form.destination && form.destinationCity.trim() && <GreenCheckIcon />}
                  </div>
                </div>
                {form.destination && openCityDropdown === "destination" && form.destinationCity.trim().length > 0 && destSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-0.5 z-50 rounded-b-lg border border-slate-800 dark:border-slate-600 bg-white dark:bg-slate-900 shadow-lg max-h-56 overflow-y-auto">
                    {destSuggestions.map((entry, idx) => (
                      <button
                        key={`${entry.city}-${entry.postalCode}-${idx}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectCitySuggestion("destination", entry);
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {entry.postalCode ? `${entry.city}, ${entry.postalCode}` : entry.city}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div
                className={`h-[54px] rounded-lg border px-3 flex flex-col justify-center transition-colors ${
                  !form.destination
                    ? "border-transparent bg-slate-100 dark:bg-slate-800/70"
                    : form.destinationZip.trim()
                    ? "border-[#5C8D3E] dark:border-emerald-500 bg-white dark:bg-slate-950"
                    : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-slate-500"
                }`}
              >
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mb-1">
                  Postal Code <span className="text-[#D40511]">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    name="destinationZip"
                    value={form.destinationZip}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    disabled={!form.destination}
                    placeholder="Postal Code"
                    className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
                  />
                  {form.destination && form.destinationZip.trim() && <GreenCheckIcon />}
                </div>
              </div>
            </div>

            {/* Business address checkbox */}
            <label className="inline-flex items-center gap-2.5 pt-0.5 cursor-pointer select-none">
              <Checkbox
                checked={form.isBusinessAddress}
                onCheckedChange={(checked) =>
                  setForm((prev) => ({ ...prev, isBusinessAddress: !!checked }))
                }
                className="h-5 w-5 rounded-[4px] border-slate-300 data-[state=checked]:bg-[#D40511] data-[state=checked]:border-[#D40511]"
              />
              <span className="text-sm text-slate-800 dark:text-slate-200">
                I&apos;m shipping to a business address
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Action buttons aligned right */}
      <div className="flex items-center justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={handleReset}
          title="Reset"
          className="h-11 px-4 rounded-lg border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 mr-1.5" />
          Reset
        </Button>
        <Button
          type="button"
          onClick={handleDescribeShipment}
          className="h-11 px-7 rounded-lg bg-[#D40511] hover:bg-[#B8040E] text-white font-bold text-sm shadow-sm cursor-pointer transition-colors"
        >
          Describe your Shipment
        </Button>
      </div>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full max-w-none mx-auto"
    >
      {/* ──── PUBLIC VIEW ──── */}
      {publicView && (
        <div className="space-y-6">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-center leading-snug">
            <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">One platform —</span>
            <br />
            <span className="text-slate-800">for all your shipping needs</span>
          </h1>

          {renderRouteSelectorCard()}

          {showShipmentDetails && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="rounded-xl bg-white border border-slate-200/90 shadow-sm p-5 sm:p-7 space-y-5">
                {/* Package type selector */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold tracking-wide text-slate-600">Type</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                    {([
                      { value: "Document", label: "Document", icon: Mail },
                      { value: "Non Document", label: "Non Document", icon: Package },
                      { value: "FedEx Pak", label: "FedEx Pak", icon: FileText },
                      { value: "Envelope", label: "Envelope", icon: Mail },
                    ] as const).map((pkg) => {
                      const Icon = pkg.icon;
                      const selected = form.docType === pkg.value;
                      return (
                        <button
                          key={pkg.value}
                          type="button"
                          onClick={() => handleSelect(pkg.value, "docType")}
                          className={`flex items-center justify-center gap-2 rounded-xl h-11 text-sm font-medium transition-all border ${
                            selected
                              ? "bg-white border-[#D40511] text-[#D40511] shadow-sm ring-1 ring-[#D40511]"
                              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white hover:border-slate-300"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{pkg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weight and dimensions row */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold tracking-wide text-slate-600">Package</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                    <div className="relative">
                      <Input
                        id="weight" name="weight" type="number" min="0" step="0.1"
                        value={form.weight} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="5"
                        className="h-11 bg-white border-slate-200 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">kg</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="length" name="length" type="number" min="0"
                        value={form.length} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="0"
                        className="h-11 bg-white border-slate-200 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="width" name="width" type="number" min="0"
                        value={form.width} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="0"
                        className="h-11 bg-white border-slate-200 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="height" name="height" type="number" min="0"
                        value={form.height} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="0"
                        className="h-11 bg-white border-slate-200 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Calculate button */}
              <div className="flex flex-col items-center gap-3 px-5 sm:px-7">
                <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full">
                  <div />
                  <Button
                    className="h-12 w-full rounded-full bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 text-white font-semibold text-sm sm:text-base shadow-lg shadow-sky-200/50 transition-all"
                    onClick={handleCalculate}
                    disabled={loading}
                  >
                    {loading ? "Calculating..." : "Calculate the Price"}
                    {!loading && <ArrowRight className="w-4 h-4 ml-2" />}
                  </Button>
                  <div />
                </div>
                <p className="text-xs sm:text-sm text-slate-500 text-center">
                  Delivery price is based on the greater of actual or volumetric weight. You can calculate the volumetric weight{" "}
                  <a
                    href="/tools/volumetric-calculator"
                    className="underline text-sky-500 hover:text-sky-600 font-medium"
                  >
                    here
                  </a>.
                </p>
              </div>
            </motion.div>
          )}

          {error && (
            <div className="text-red-500 text-center mt-2 font-medium text-xs sm:text-sm">{error}</div>
          )}

          {results && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 sm:mt-6 space-y-3 sm:space-y-4"
            >
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setPublicResultsTab("express")}
                  className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                    publicResultsTab === "express"
                      ? "bg-sky-400 text-white border-sky-400 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Express
                </button>
                <button
                  type="button"
                  onClick={() => setPublicResultsTab("standard")}
                  className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                    publicResultsTab === "standard"
                      ? "bg-indigo-500 text-white border-indigo-500 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() => setPublicResultsTab("economy")}
                  className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                    publicResultsTab === "economy"
                      ? "bg-emerald-500 text-white border-emerald-500 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Economy
                </button>
                <button
                  type="button"
                  onClick={() => setPublicResultsTab("all")}
                  className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                    publicResultsTab === "all"
                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  All
                </button>
              </div>

              {(() => {
                const allRates = results.allRates || [];
                const EXPRESS_SERVICES = ["ups_pk", "dhl_pk", "fedex_pk"];
                const STANDARD_SERVICES = ["skynet", "dpex"];
                const expressRates = allRates.filter(
                  (rate) => rate.service && EXPRESS_SERVICES.includes(rate.service.toLowerCase())
                );
                const standardRates = allRates.filter(
                  (rate) => rate.service && STANDARD_SERVICES.includes(rate.service.toLowerCase())
                );
                const economyRates = allRates.filter((rate) => {
                  const origin = getOriginFromService(rate.service).toUpperCase();
                  return origin === "DUBAI" || origin === "LONDON" || origin === "UK" || origin === "SINGAPORE" || origin === "USA";
                });
                const rawDisplayRates =
                  publicResultsTab === "express"
                    ? expressRates
                    : publicResultsTab === "standard"
                      ? standardRates
                      : publicResultsTab === "economy"
                        ? economyRates
                        : allRates;
                const byService = new Map<string, typeof allRates[0]>();
                for (const rate of rawDisplayRates) {
                  const key = rate.service ?? rate.vendor ?? String(Math.random());
                  const existing = byService.get(key);
                  if (!existing || rate.price > existing.price) {
                    byService.set(key, rate);
                  }
                }
                const displayRates = Array.from(byService.values()).sort(
                  (a, b) => a.price - b.price
                );

                return (
                  <div className="space-y-3">
                    {displayRates.map((rate, index) => {
                      const logoSrc = getLogoForService(rate.service);
                      const origin = getOriginFromService(rate.service);
                      const rank = index < 3 ? index + 1 : null;
                      return (
                        <div
                          key={`${rate.vendor}-${rate.service}-${rate.weight}-${index}`}
                          className="rounded-xl border border-slate-200 bg-white shadow-sm px-3 sm:px-5 py-2.5 sm:py-3 relative"
                        >
                          {rank !== null && (
                            <span
                              className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${
                                rank === 1 ? "bg-amber-500" : rank === 2 ? "bg-slate-400" : "bg-amber-700"
                              }`}
                              aria-label={`Rank ${rank}`}
                            >
                              {rank}
                            </span>
                          )}
                          <div className="flex items-center justify-between w-full flex-wrap gap-y-2">
                            <div className="flex items-center justify-center rounded-md bg-white border border-slate-200 px-2 py-1.5 shadow-sm shrink-0 w-[72px] h-[40px] sm:w-[90px] sm:h-[46px]">
                              {logoSrc ? (
                                <Image
                                  src={logoSrc}
                                  alt={rate.service || rate.vendor || "Carrier"}
                                  width={80} height={36}
                                  className="h-6 w-auto object-contain sm:h-8"
                                />
                              ) : (
                                <span className="text-[11px] sm:text-xs font-bold text-slate-900 text-center leading-tight">
                                  {rate.vendor || "Carrier"}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-col items-center gap-px shrink-0">
                              <Plane className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                              <span className="text-[10px] sm:text-xs font-semibold text-slate-800 text-center leading-tight">{getServiceTypeLabel(rate.service)}</span>
                              <span className="text-[9px] sm:text-[10px] text-slate-500 text-center leading-tight">Origin: {origin}</span>
                            </div>
                            <div className="flex flex-col items-center gap-px shrink-0">
                              <Home className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                              <span className="text-[10px] sm:text-xs font-medium text-slate-700 text-center leading-tight">Collection</span>
                              <span className="text-[9px] sm:text-[10px] text-slate-500 text-center leading-tight">Sender address</span>
                            </div>
                            <div className="flex flex-col items-center gap-px shrink-0">
                              <Clock className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                              <span className="text-[10px] sm:text-xs font-medium text-slate-700 text-center leading-tight">Delivery</span>
                              <span className="text-[9px] sm:text-[10px] text-slate-500 text-center leading-tight">on average {getDeliveryDays(rate.service, publicResultsTab === "express")}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInfoModalOpen(true)}
                              className="flex flex-col items-center gap-px shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                            >
                              <Info className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                              <span className="text-[10px] sm:text-xs font-medium text-slate-700 text-center leading-tight">Information</span>
                            </button>

                            <div className="text-right shrink-0">
                              <p className="text-base sm:text-lg font-bold text-slate-900 whitespace-nowrap">
                                Rs. {rate.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </p>
                              <p className="text-[10px] sm:text-xs text-slate-500 mt-0.5">
                                Rs. {(rate.price / rate.weight).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per kg
                              </p>
                            </div>

                            <Link
                              href="/auth/login"
                              className="inline-flex items-center justify-center gap-1 rounded-full border-2 border-sky-400 bg-white px-3.5 py-1.5 text-xs sm:text-sm font-bold text-sky-500 hover:bg-sky-50 transition-colors shrink-0 whitespace-nowrap"
                            >
                              BOOK <span>&#10145;</span>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </motion.div>
          )}
        </div>
      )}

      {/* ──── DASHBOARD VIEW ──── */}
      {!publicView && (
        <div className="space-y-6">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-center leading-snug">
            <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">Rate Calculator</span>
          </h1>

          {renderRouteSelectorCard()}

          {showShipmentDetails && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 sm:p-7 space-y-5 shadow-sm">
                {/* Package type selector */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                    {([
                      { value: "Document", label: "Document", icon: Mail },
                      { value: "Non Document", label: "Non Document", icon: Package },
                      { value: "FedEx Pak", label: "FedEx Pak", icon: FileText },
                      { value: "Envelope", label: "Envelope", icon: Mail },
                    ] as const).map((pkg) => {
                      const Icon = pkg.icon;
                      const selected = form.docType === pkg.value;
                      return (
                        <button
                          key={pkg.value}
                          type="button"
                          onClick={() => handleSelect(pkg.value, "docType")}
                          className={`flex items-center justify-center gap-2 rounded-xl h-11 text-sm font-medium transition-all border ${
                            selected
                              ? "bg-white dark:bg-slate-900 border-[#D40511] text-[#D40511] shadow-sm ring-1 ring-[#D40511]"
                              : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 hover:border-slate-300"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{pkg.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weight and dimensions row */}
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
                    <div className="relative">
                      <Input
                        id="weight" name="weight" type="number" min="0" step="0.1"
                        value={form.weight} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="Weight"
                        className="h-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">kg</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="length" name="length" type="number" min="0"
                        value={form.length} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="Length"
                        className="h-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="width" name="width" type="number" min="0"
                        value={form.width} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="Width"
                        className="h-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="height" name="height" type="number" min="0"
                        value={form.height} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="Height"
                        className="h-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">cm</span>
                    </div>
                    <div className="relative">
                      <Input
                        id="profitPercentage" name="profitPercentage" type="number" min="0" step="0.1"
                        value={form.profitPercentage} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="Profit"
                        className="h-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 rounded-xl text-sm pr-9"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">%</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Calculate button */}
              <div className="flex flex-col items-center gap-3">
                <Button
                  className="h-12 w-full sm:w-auto sm:min-w-[280px] rounded-full bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 text-white font-semibold text-sm sm:text-base shadow-lg shadow-sky-200/50 dark:shadow-sky-900/30 transition-all"
                  onClick={handleCalculate}
                  disabled={loading}
                >
                  {loading ? "Calculating..." : "Calculate Rate"}
                  {!loading && <ArrowRight className="w-4 h-4 ml-2" />}
                </Button>
              </div>
            </motion.div>
          )}

          {error && (
            <div className="text-red-500 text-center font-medium text-xs sm:text-sm">{error}</div>
          )}

          {results && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-3 sm:space-y-4"
            >
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
                {results.top3Rates.map((rate, index) => (
                  <Card 
                    key={index}
                    className={`${
                      index === 0 
                        ? 'bg-green-50 dark:bg-green-950 border-green-300 dark:border-green-700' 
                        : index === 1 
                        ? 'bg-blue-50 dark:bg-blue-950 border-blue-300 dark:border-blue-700'
                        : 'bg-orange-50 dark:bg-orange-950 border-orange-300 dark:border-orange-700'
                    } border`}
                  >
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex flex-col justify-between items-start gap-3 h-full">
                        <div className="w-full">
                          <div className="flex items-center justify-between mb-2">
                            <h3 className={`font-semibold text-sm sm:text-base lg:text-lg ${
                              index === 0 ? 'text-green-800 dark:text-green-200' : index === 1 ? 'text-blue-800 dark:text-blue-200' : 'text-orange-800 dark:text-orange-200'
                            }`}>
                              {index === 0 ? '🥇' : index === 1 ? '🥈' : '🥉'} {index === 0 ? 'Best' : index === 1 ? '2nd Best' : '3rd Best'} Rate
                            </h3>
                            <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                              index === 0 ? 'bg-green-200 text-green-800 dark:bg-green-800 dark:text-green-200' 
                                : index === 1 ? 'bg-blue-200 text-blue-800 dark:bg-blue-800 dark:text-blue-200'
                                : 'bg-orange-200 text-orange-800 dark:bg-orange-800 dark:text-orange-200'
                            }`}>
                              #{rate.rank}
                            </span>
                          </div>
                          <p className={`text-xs sm:text-sm mb-2 ${
                            index === 0 ? 'text-green-600 dark:text-green-300' : index === 1 ? 'text-blue-600 dark:text-blue-300' : 'text-orange-600 dark:text-orange-300'
                          }`}>
                            <span className="hidden sm:inline">Country: {rate.country} | Zone: {rate.zone} | Service: {rate.service}</span>
                            <span className="sm:hidden">{rate.country} | Z{rate.zone} | {rate.service}</span>
                          </p>
                          {results.profitPercentage > 0 && (
                            <p className={`text-xs mb-1 ${index === 0 ? 'text-green-500 dark:text-green-400' : index === 1 ? 'text-blue-500 dark:text-blue-400' : 'text-orange-500 dark:text-orange-400'}`}>
                              <span className="hidden sm:inline">Profit: +{results.profitPercentage}% | Original: Rs. {rate.bestRate.originalPrice}</span>
                              <span className="sm:hidden">+{results.profitPercentage}% | Orig: Rs. {rate.bestRate.originalPrice}</span>
                            </p>
                          )}
                          {results.fixedCharge && (
                            <p className={`text-xs ${index === 0 ? 'text-green-500 dark:text-green-400' : index === 1 ? 'text-blue-500 dark:text-blue-400' : 'text-orange-500 dark:text-orange-400'}`}>
                              <span className="hidden sm:inline">Total: Rs. {rate.bestRate.price}</span>
                              <span className="sm:hidden">Total: Rs. {rate.bestRate.price}</span>
                            </p>
                          )}
                        </div>
                        <div className="w-full text-left">
                          <p className={`text-sm sm:text-base lg:text-lg font-bold ${
                            index === 0 ? 'text-green-800 dark:text-green-200' : index === 1 ? 'text-blue-800 dark:text-blue-200' : 'text-orange-800 dark:text-orange-200'
                          }`}>
                            Rs. {rate.bestRate.price}
                          </p>
                          <p className={`text-xs sm:text-sm ${
                            index === 0 ? 'text-green-600 dark:text-green-300' : index === 1 ? 'text-blue-600 dark:text-blue-300' : 'text-orange-600 dark:text-orange-300'
                          }`}>
                            <span className="hidden sm:inline">Weight: {rate.bestRate.weight}kg | Vendor: {rate.bestRate.vendor}</span>
                            <span className="sm:hidden">{rate.bestRate.weight}kg | {rate.bestRate.vendor}</span>
                          </p>
                          <p className={`text-xs ${index === 0 ? 'text-green-500 dark:text-green-400' : index === 1 ? 'text-blue-500 dark:text-blue-400' : 'text-orange-500 dark:text-orange-400'}`}>
                            <span className="hidden sm:inline">Price per kg: Rs. {((rate.bestRate.price) / rate.bestRate.weight).toFixed(2)}</span>
                            <span className="sm:hidden">Rs. {((rate.bestRate.price) / rate.bestRate.weight).toFixed(2)}/kg</span>
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              <Card>
                <CardContent className="p-3 sm:p-4">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-3 sm:mb-4">
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                      {(["express", "standard", "economy", "all"] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setPublicResultsTab(tab)}
                          className={`rounded-full px-3 sm:px-4 py-1 sm:py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${
                            publicResultsTab === tab
                              ? tab === "express"
                                ? "bg-sky-400 text-white border-sky-400 shadow-sm"
                                : tab === "standard"
                                  ? "bg-indigo-500 text-white border-indigo-500 shadow-sm"
                                  : tab === "economy"
                                    ? "bg-emerald-500 text-white border-emerald-500 shadow-sm"
                                    : "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-sm"
                              : "bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-slate-700"
                          }`}
                        >
                          {tab.charAt(0).toUpperCase() + tab.slice(1)}
                        </button>
                      ))}
                    </div>
                    {results.fixedCharge && (
                      <div className="flex items-center space-x-2">
                        <Switch
                          checked={showFixedCharges}
                          onCheckedChange={(checked) => setShowFixedCharges(!!checked)}
                          className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                        />
                        <Label className="text-xs sm:text-sm text-gray-700 dark:text-gray-300">Show Charges</Label>
                      </div>
                    )}
                  </div>
                  {(() => {
                    const EXPRESS_SERVICES = ["ups_pk", "dhl_pk", "fedex_pk"];
                    const STANDARD_SERVICES = ["skynet", "dpex"];
                    const allRates = results.allRates || [];
                    const filteredRates =
                      publicResultsTab === "express"
                        ? allRates.filter((r) => r.service && EXPRESS_SERVICES.includes(r.service.toLowerCase()))
                        : publicResultsTab === "standard"
                          ? allRates.filter((r) => r.service && STANDARD_SERVICES.includes(r.service.toLowerCase()))
                          : publicResultsTab === "economy"
                            ? allRates.filter((r) => {
                                const origin = getOriginFromService(r.service).toUpperCase();
                                return origin === "DUBAI" || origin === "LONDON" || origin === "UK" || origin === "SINGAPORE" || origin === "USA";
                              })
                            : allRates;
                    const displayRates = filteredRates;

                    return (
                      <div className="overflow-x-auto">
                        {displayRates.length === 0 && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                            No {publicResultsTab} rates found.
                          </p>
                        )}
                        <table className="w-full text-xs sm:text-sm border-separate border-spacing-y-1 sm:border-spacing-y-2">
                          <thead>
                            <tr className="border-b">
                              <th className="text-left py-2 px-2 sm:px-4">Vendor</th>
                              <th className="text-left py-2 px-2 sm:px-4">Zone</th>
                              <th className="text-left py-2 px-2 sm:px-4">Service</th>
                              <th className="text-left py-2 px-2 sm:px-4">Weight (kg)</th>
                              {results.fixedCharge && !showFixedCharges && (
                                <th className="text-left py-2 px-2 sm:px-4">Fixed Charge (Rs.)</th>
                              )}
                              <th className="text-left py-2 px-2 sm:px-4">Original Price (Rs.)</th>
                              <th className="text-left py-2 px-2 sm:px-4">Final Price (Rs.)</th>
                              <th className="text-left py-2 px-2 sm:px-4">Price per kg (Rs.)</th>
                              <th className="text-left py-2 px-2 sm:px-4">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {displayRates.map((rate, index) => {
                              const topRate = results.top3Rates.find(topRate => 
                                rate.zone === topRate.zone && rate.weight === topRate.bestRate.weight && rate.price === topRate.bestRate.price
                              );
                              let rowBgColor = '';
                              if (topRate) {
                                if (topRate.rank === 1) rowBgColor = 'bg-green-50 dark:bg-green-950';
                                else if (topRate.rank === 2) rowBgColor = 'bg-blue-50 dark:bg-blue-950';
                                else if (topRate.rank === 3) rowBgColor = 'bg-orange-50 dark:bg-orange-950';
                              }
                              return (
                                <tr key={index} className={`border-b hover:bg-gray-50 dark:hover:bg-gray-800 ${rowBgColor}`}>
                                  <td className="py-2 px-2 sm:px-4 font-medium">{rate.vendor}</td>
                                  <td className="py-2 px-2 sm:px-4">{rate.zone}</td>
                                  <td className="py-2 sm:px-4">{rate.service}</td>
                                  <td className="py-2 px-2 sm:px-4">{rate.weight}</td>
                                  {results.fixedCharge && !showFixedCharges && (
                                    <td className="py-2 px-2 sm:px-4 text-purple-600 dark:text-purple-400">{results.fixedCharge.amount}</td>
                                  )}
                                  <td className="py-2 px-2 sm:px-4 text-gray-600 dark:text-gray-400">{rate.originalPrice}</td>
                                  <td className="py-2 px-2 sm:px-4 font-medium">{rate.price}</td>
                                  <td className="py-2 px-2 sm:px-4 text-blue-600 dark:text-blue-400">{((rate.price)/ rate.weight).toFixed(2)}</td>
                                  <td className="py-2 px-2 sm:px-4">
                                    {topRate ? (
                                      <span className={`font-medium ${topRate.rank === 1 ? 'text-green-600 dark:text-green-400' : topRate.rank === 2 ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'}`}>
                                        {topRate.rank === 1 ? '🥇 Best' : topRate.rank === 2 ? '🥈 2nd' : '🥉 3rd'}
                                      </span>
                                    ) : (
                                      <span className="text-gray-500">Available</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            </motion.div>
          )}
        </div>
      )}

      {/* Information modal (public rate calculator) */}
      {publicView && (
        <Dialog open={infoModalOpen} onOpenChange={setInfoModalOpen}>
          <DialogContent
            size="5xl"
            className="max-h-[90vh] overflow-y-auto border-0 bg-[#1e3a5f] text-white p-0 gap-0 [&_button]:text-white [&_button:hover]:text-white/90"
            showCloseButton={true}
          >
            <DialogTitle className="sr-only">Service information</DialogTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-6 sm:p-8">
              <div className="space-y-6">
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <Truck className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Delivery term</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">
                    Please note that the delivery times given in the calculator are not very precise, please refer to the timescales below.
                    When sending a shipment outside the EU, the consignee is responsible for customs formalities. The customs brokers of the chosen carrier will contact the consignee directly, and <strong>PSS Worldwide is not involved in customs procedures.</strong>
                    When sending more than one package, the boxes may be separated during transit and delivered at different times.
                  </p>
                </section>
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <Home className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Collection address</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">
                    Parcels are collected from home/work addresses on weekdays 09:00 to 17:00 hrs., depending on the sender&apos;s location.
                    Courier call may not be available in all areas. If the courier cannot arrive, the package must be delivered to the nearest collection point. You can find the nearest location by clicking here.
                  </p>
                </section>
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <PackageSearch className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Parcel tracking</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">Trackable service.</p>
                </section>
              </div>
              <div className="space-y-6">
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Cover</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">
                    Free standard cover of up to 100 EUR per parcel.
                    Neither the Standard nor the Supplementary insurance is valid for Forbidden Items and Non-Refundable Items. Prohibited items
                  </p>
                </section>
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Features and restrictions</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">
                    Max. weight - 68 kg.
                    Max. length - 240 cm.
                    This service uses the greater of actual weight and volumetric weight when calculating price. If the dimensions and weight of the shipment provided during the order do not correspond to the exact data - the price of the service may be recalculated after the order is submitted.
                  </p>
                </section>
                <section>
                  <div className="flex items-center gap-2 mb-2">
                    <Printer className="w-5 h-5 shrink-0" />
                    <h3 className="font-bold text-sm uppercase tracking-wide">Printer</h3>
                  </div>
                  <p className="text-sm text-white/95 leading-relaxed">
                    Print and attach the shipping documents in a clearly visible place of the packaging (documents will be sent within 15-20 min. after successful payment).
                  </p>
                </section>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </motion.div>
  );
}
