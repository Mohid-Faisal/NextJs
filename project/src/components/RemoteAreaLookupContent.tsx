"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CountryCityPostalGroup, findCountryByCode } from "@/components/ui/location-pickers";
import { Search, AlertTriangle, CheckCircle2, MapPin, RotateCcw, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { useTopLoader } from "@/hooks/useTopLoader";

const TARGET_CARRIERS = [
  { key: "DHL", name: "DHL Express", logo: "/logo/DHL.png" },
  { key: "FEDEX", name: "FedEx", logo: "/logo/FedEx.png" },
  { key: "UPS", name: "UPS", logo: "/logo/UPS.png" },
] as const;

type RemoteAreaRow = { id?: number | string; company: string; country?: string; iataCode?: string; low?: string | number; high?: string | number; city?: string };
type CarrierResult = { key: string; name: string; logo: string; isRemote: boolean; area?: RemoteAreaRow | null };

export default function RemoteAreaLookupContent({ publicView = false, onBack }: { publicView?: boolean; onBack?: () => void }) {
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [result, setResult] = useState<{ isRemote: boolean; carriers: CarrierResult[]; extraMatches: Array<{ company: string; area: RemoteAreaRow }> } | null>(null);

  useTopLoader(!publicView && isSearching);

  const handleSearch = async () => {
    if (!country) { toast.error("Please select a country or territory"); return; }
    if (!zipCode.trim() && !city.trim()) { toast.error("Please enter a city or postal code"); return; }

    setIsSearching(true);
    setResult(null);
    try {
      if (publicView) {
        const params = new URLSearchParams({
          country,
          ...(city.trim() ? { city: city.trim() } : {}),
          ...(zipCode.trim() ? { postalCode: zipCode.trim() } : {}),
        });
        const response = await fetch(`/api/public/remote-area-check?${params}`, { cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
          toast.error(data.error || "Failed to check remote area status");
          return;
        }
        setResult({
          isRemote: Boolean(data.isRemote),
          carriers: Array.isArray(data.carriers) ? data.carriers : [],
          extraMatches: Array.isArray(data.extraMatches) ? data.extraMatches : [],
        });
        return;
      }

      const response = await fetch("/api/remote-areas");
      const data = await response.json();
      if (!data.success || !Array.isArray(data.data)) { toast.error(data.error || "Failed to fetch remote areas"); return; }

      const allAreas = data.data as RemoteAreaRow[];
      const searchCountryName = (findCountryByCode(country)?.name || country).toLowerCase();
      const searchCountryCode = country.toLowerCase();

      let matchingAreas = allAreas.filter((area) => {
        const ac = (area.country?.toLowerCase() || "").trim();
        const iata = (area.iataCode?.toLowerCase() || "").trim();
        return ac === searchCountryCode || ac === searchCountryName || iata === searchCountryCode || ac.includes(searchCountryName) || searchCountryName.includes(ac);
      });
      if (matchingAreas.length === 0) {
        matchingAreas = allAreas.filter((area) => (area.iataCode?.toLowerCase() || "").trim() === searchCountryCode);
      }

      const matchedAreas: Array<{ company: string; area: RemoteAreaRow }> = [];
      const addMatch = (area: RemoteAreaRow) => {
        if (!matchedAreas.some((m) => m.company === area.company && m.area.id === area.id)) matchedAreas.push({ company: area.company, area });
      };

      const zipTrimmed = zipCode.trim();
      if (zipTrimmed) {
        const zipNum = parseFloat(zipTrimmed);
        const q = zipTrimmed.toLowerCase();
        for (const area of matchingAreas) {
          const lowStr = String(area.low || "").trim();
          const highStr = String(area.high || "").trim();
          if (!isNaN(zipNum)) {
            const low = parseFloat(lowStr), high = parseFloat(highStr);
            const inRange = !isNaN(low) && !isNaN(high) ? zipNum >= low && zipNum <= high : !isNaN(low) ? zipNum === low : !isNaN(high) ? zipNum === high : false;
            if (inRange) addMatch(area);
          }
          if (lowStr.toLowerCase().includes(q) || highStr.toLowerCase().includes(q)) addMatch(area);
        }
      }

      const cityTrimmed = city.trim().toLowerCase();
      if (cityTrimmed) {
        for (const area of matchingAreas) {
          const ac = (area.city?.toLowerCase() || "").trim();
          if (ac && (ac.includes(cityTrimmed) || cityTrimmed.includes(ac))) addMatch(area);
        }
      }

      const carriers: CarrierResult[] = TARGET_CARRIERS.map((c) => {
        const match = matchedAreas.find((m) => (m.company || "").toUpperCase().includes(c.key));
        return { ...c, isRemote: Boolean(match), area: match?.area };
      });
      const extraMatches = Array.from(
        new Map(
          matchedAreas
            .filter((m) => !TARGET_CARRIERS.some((c) => (m.company || "").toUpperCase().includes(c.key)))
            .map((m) => [m.company, m])
        ).values()
      );
      setResult({ isRemote: carriers.some((c) => c.isRemote) || extraMatches.length > 0, carriers, extraMatches });
    } catch (error) {
      console.error("Error searching remote areas:", error);
      toast.error("An error occurred while searching");
    } finally {
      setIsSearching(false);
    }
  };

  const handleReset = () => { setCountry(""); setZipCode(""); setCity(""); setResult(null); };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") { e.preventDefault(); void handleSearch(); } };
  const hasInputs = Boolean(country || city || zipCode || result !== null);

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.12)] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-600 shrink-0"><MapPin className="w-5 h-5" /></div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">Destination Verification</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Check remote area status across DHL, FedEx, and UPS.</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {TARGET_CARRIERS.map((c) => (
              <div key={c.key} className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.logo} alt={c.name} className="h-4 w-auto object-contain" />
              </div>
            ))}
          </div>
        </div>

        <CountryCityPostalGroup
          valueType="isoCode" layout="inline" disableWhenNoCountry
          country={country} city={city} postalCode={zipCode}
          onCountryChange={(v) => { setCountry(v); setCity(""); setZipCode(""); setResult(null); }}
          onCityChange={(v) => { setCity(v); setResult(null); }}
          onPostalChange={(v) => { setZipCode(v); setResult(null); }}
          onSelectSuggestion={(e) => { setCity(e.city); if (e.postalCode) setZipCode(e.postalCode); setResult(null); }}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          {onBack && (
            <Button type="button" variant="outline" onClick={onBack} className="h-11 px-4 rounded-lg border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer">
              <ArrowLeft className="w-4 h-4 mr-1.5" />Back
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {hasInputs && (
            <Button type="button" variant="outline" onClick={handleReset} className="h-11 px-5 rounded-lg border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer">
              <RotateCcw className="w-4 h-4 mr-1.5" />Reset
            </Button>
          )}
          <Button type="button" onClick={handleSearch} disabled={isSearching || !country || (!zipCode.trim() && !city.trim())} className="h-11 px-7 rounded-lg bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 disabled:opacity-50 text-white font-bold text-sm shadow-sm cursor-pointer transition-all">
            {isSearching ? "Checking..." : <><Search className="w-4 h-4 mr-2" />Check Remote Area</>}
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {result !== null && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {result.carriers.map((carrier) => (
                <div key={carrier.key} className={`rounded-xl border p-4 sm:p-5 bg-white dark:bg-slate-900 shadow-sm flex flex-col justify-between gap-3 ${carrier.isRemote ? "border-amber-400 dark:border-amber-500 animate-remote-area-blink" : "border-emerald-300 dark:border-emerald-700/70"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-10 px-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={carrier.logo} alt={carrier.name} className="h-6 w-auto object-contain" />
                    </div>
                    {carrier.isRemote ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300 animate-pulse"><AlertTriangle className="w-3.5 h-3.5" />Remote Area</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"><CheckCircle2 className="w-3.5 h-3.5" />Standard Area</span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{carrier.name}</h3>
                    {carrier.isRemote ? (
                      <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                        <p className="text-amber-700 dark:text-amber-400 font-medium">Remote area surcharge applies</p>
                        {carrier.area?.low != null && carrier.area?.high != null && <p>Zip range: <span className="font-semibold">{carrier.area.low} – {carrier.area.high}</span></p>}
                        {carrier.area?.city && <p>Matched city: <span className="font-semibold">{carrier.area.city}</span></p>}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400">No remote area surcharge. Standard delivery applies.</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {result.extraMatches.length > 0 && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-800 dark:text-white mr-2">Other matching carriers:</span>
                {result.extraMatches.map((m) => m.company).join(", ")}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
