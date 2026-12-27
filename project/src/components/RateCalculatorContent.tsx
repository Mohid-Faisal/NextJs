"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CountryCityPostalGroup } from "@/components/ui/location-pickers";
import { motion } from "framer-motion";
import {
  Plane, Info, Printer, Clock, Home, Truck, PackageSearch, Shield,
  AlertTriangle, ArrowRight, Mail, Package, FileText, RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { asyncError, asyncIdle, asyncLoading, asyncSuccess, type AsyncState } from "@/lib/stateMachines";

type RateEntry = { zone: number; weight: number; price: number; vendor: string; service: string; originalPrice: number };
type TopRate = { rank: number; zone: number; country: string; service: string; bestRate: { weight: number; price: number; vendor: string; originalPrice: number } };
type RateResults = { profitPercentage: number; fixedCharge: { weight: number; amount: number } | null; top3Rates: TopRate[]; zones: Omit<TopRate, "rank">[]; bestOverallRate: Omit<TopRate, "rank">; allRates: RateEntry[] };
type ServiceTier = "express" | "standard" | "economy" | "all";

const SERVICE_LOGOS: Array<[string[], string]> = [
  [["UPS"], "/logo/UPS.png"], [["DHL"], "/logo/DHL.png"], [["FEDEX"], "/logo/FedEx.png"],
  [["SNWWE", "SKYNET"], "/logo/Skynet.png"], [["PARCEL", "PARCELFORCE"], "/logo/Parcelforce.png"], [["DPD"], "/logo/DPD.png"],
];
const SERVICE_LABELS: Array<[string[], string]> = [
  [["DHL"], "Express Worldwide"], [["UPS"], "Express Saver\u00AE"], [["FEDEX"], "International Priority"],
  [["SNWWE", "SKYNET"], "International Export Express"], [["PARCEL", "PARCELFORCE"], "Express 48"],
];
const SERVICE_ORIGINS: Array<[string[], string]> = [
  [["LHE", "SNWWE", "SKYNET"], "Lahore"], [["DXB"], "Dubai"], [["KHI"], "Karachi"], [["ISB"], "Islamabad"],
  [["LHR"], "London"], [["EU"], "Germany"], [["SIN"], "Singapore"], [["NY", "USA", "US"], "USA"], [["KUL"], "Kuala Lumpur"],
];
const PKG_TYPES = [
  { value: "Document", label: "Document", Icon: Mail },
  { value: "Non Document", label: "Non Document", Icon: Package },
  { value: "FedEx Pak", label: "FedEx Pak", Icon: FileText },
  { value: "Envelope", label: "Envelope", Icon: Mail },
] as const;
const TIER_TABS: Array<{ id: ServiceTier; label: string; activeCls: string }> = [
  { id: "express", label: "Express", activeCls: "bg-sky-400 text-white border-sky-400 shadow-sm" },
  { id: "standard", label: "Standard", activeCls: "bg-indigo-500 text-white border-indigo-500 shadow-sm" },
  { id: "economy", label: "Economy", activeCls: "bg-emerald-500 text-white border-emerald-500 shadow-sm" },
  { id: "all", label: "All", activeCls: "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-sm" },
];
const TOP_TONES = [
  { card: "bg-green-50 dark:bg-green-950 border-green-300 dark:border-green-700", head: "text-green-800 dark:text-green-200", badge: "bg-green-200 text-green-800 dark:bg-green-800 dark:text-green-200", sub: "text-green-600 dark:text-green-300", meta: "text-green-500 dark:text-green-400", medal: "🥇", title: "Best", short: "🥇 Best", rowBg: "bg-green-50 dark:bg-green-950", rowTxt: "text-green-600 dark:text-green-400" },
  { card: "bg-blue-50 dark:bg-blue-950 border-blue-300 dark:border-blue-700", head: "text-blue-800 dark:text-blue-200", badge: "bg-blue-200 text-blue-800 dark:bg-blue-800 dark:text-blue-200", sub: "text-blue-600 dark:text-blue-300", meta: "text-blue-500 dark:text-blue-400", medal: "🥈", title: "2nd Best", short: "🥈 2nd", rowBg: "bg-blue-50 dark:bg-blue-950", rowTxt: "text-blue-600 dark:text-blue-400" },
  { card: "bg-orange-50 dark:bg-orange-950 border-orange-300 dark:border-orange-700", head: "text-orange-800 dark:text-orange-200", badge: "bg-orange-200 text-orange-800 dark:bg-orange-800 dark:text-orange-200", sub: "text-orange-600 dark:text-orange-300", meta: "text-orange-500 dark:text-orange-400", medal: "🥉", title: "3rd Best", short: "🥉 3rd", rowBg: "bg-orange-50 dark:bg-orange-950", rowTxt: "text-orange-600 dark:text-orange-400" },
] as const;

const INFO_SECTIONS = [
  [
    { Icon: Truck, title: "Delivery term", body: <>Please note that the delivery times given in the calculator are not very precise, please refer to the timescales below. When sending a shipment outside the EU, the consignee is responsible for customs formalities. The customs brokers of the chosen carrier will contact the consignee directly, and <strong>PSS Worldwide is not involved in customs procedures.</strong> When sending more than one package, the boxes may be separated during transit and delivered at different times.</> },
    { Icon: Home, title: "Collection address", body: "Parcels are collected from home/work addresses on weekdays 09:00 to 17:00 hrs., depending on the sender's location. Courier call may not be available in all areas. If the courier cannot arrive, the package must be delivered to the nearest collection point. You can find the nearest location by clicking here." },
    { Icon: PackageSearch, title: "Parcel tracking", body: "Trackable service." },
  ],
  [
    { Icon: Shield, title: "Cover", body: "Free standard cover of up to 100 EUR per parcel. Neither the Standard nor the Supplementary insurance is valid for Forbidden Items and Non-Refundable Items. Prohibited items" },
    { Icon: AlertTriangle, title: "Features and restrictions", body: "Max. weight - 68 kg. Max. length - 240 cm. This service uses the greater of actual weight and volumetric weight when calculating price. If the dimensions and weight of the shipment provided during the order do not correspond to the exact data - the price of the service may be recalculated after the order is submitted." },
    { Icon: Printer, title: "Printer", body: "Print and attach the shipping documents in a clearly visible place of the packaging (documents will be sent within 15-20 min. after successful payment)." },
  ],
];

function matchTable<T>(service: string | undefined, table: Array<[string[], T]>, fallback: T): T {
  if (!service) return fallback;
  const s = service.toUpperCase();
  return table.find(([keys]) => keys.some((k) => s.includes(k)))?.[1] ?? fallback;
}
const getLogoForService = (s?: string) => matchTable(s, SERVICE_LOGOS, null);
const getServiceTypeLabel = (s?: string) => matchTable(s, SERVICE_LABELS, "International Priority");
const getOriginFromService = (s?: string) => matchTable(s, SERVICE_ORIGINS, "Pakistan");
function getDeliveryDays(service: string | undefined, isExpress: boolean) {
  if (isExpress) return "4-5 BD";
  const o = getOriginFromService(service).toUpperCase();
  return o === "DUBAI" || o === "UK" || o === "LONDON" ? "8-10 BD" : "1-6 BD";
}

function filterRatesByTier(allRates: RateEntry[], tab: ServiceTier): RateEntry[] {
  if (tab === "express") return allRates.filter((r) => r.service && ["ups_pk", "dhl_pk", "fedex_pk"].includes(r.service.toLowerCase()));
  if (tab === "standard") return allRates.filter((r) => r.service && ["skynet", "dpex"].includes(r.service.toLowerCase()));
  if (tab === "economy") return allRates.filter((r) => ["DUBAI", "LONDON", "UK", "SINGAPORE", "USA"].includes(getOriginFromService(r.service).toUpperCase()));
  return allRates;
}

const makeInitialForm = (publicView: boolean) => ({
  weight: "", length: "", width: "", height: "", origin: "Pakistan", originCity: "",
  destination: "", destinationCity: "", originZip: "", destinationZip: "",
  docType: "", profitPercentage: publicView ? "5" : "",
});

export default function RateCalculatorContent({ publicView = false }: { publicView?: boolean }) {
  const [form, setForm] = useState(() => makeInitialForm(publicView));
  const [calcState, setCalcState] = useState<AsyncState<RateResults, string>>(asyncIdle);
  const [showFixedCharges, setShowFixedCharges] = useState(true);
  const [tierTab, setTierTab] = useState<ServiceTier>("express");
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const results = calcState.status === "success" ? calcState.data : null;
  const error = calcState.status === "error" ? calcState.error : null;
  const loading = calcState.status === "loading";

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Math.max(0, Number(e.target.value)).toString();
    setForm((prev) => ({ ...prev, [e.target.name]: val }));
  };

  const handleReset = () => {
    abortRef.current?.abort();
    reqSeqRef.current += 1;
    setForm(makeInitialForm(publicView));
    setCalcState(asyncIdle());
  };

  const handleCalculate = async () => {
    const { weight, length, width, height, origin, destination, originZip, destinationZip, docType, profitPercentage } = form;
    const w = parseFloat(weight), l = parseFloat(length || "0"), wd = parseFloat(width || "0"), h = parseFloat(height || "0");
    const profit = publicView ? 5 : parseFloat(profitPercentage || "0");
    const fail = (msg: string) => {
      abortRef.current?.abort();
      reqSeqRef.current += 1;
      setCalcState(asyncError(msg));
      toast.error(msg);
    };
    if ([w, l, wd, h].some((v) => isNaN(v) || v < 0)) return fail("Please enter valid non-negative numbers for all dimensions and weight.");
    if (!origin || !destination || !docType) return fail("Please fill in all required fields: Origin, Destination, and Document Type.");
    if (!publicView && (isNaN(profit) || profit < 0)) return fail("Please enter a valid profit percentage (0 or greater).");

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    setCalcState(asyncLoading());
    try {
      const res = await fetch("/api/rate-calc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ origin, destination, originZip, destinationZip, weight: w, docType, height: h, width: wd, length: l, profitPercentage: publicView ? 5 : profit }),
      });
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) setCalcState(asyncError(data.error || "No matching rate found."));
      else setCalcState(asyncSuccess(data as RateResults));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== reqSeqRef.current) return;
      setCalcState(asyncError("Something went wrong while fetching rates."));
    }
  };

  const onEnterCalc = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") { e.preventDefault(); void handleCalculate(); } };

  const dimFields = [
    { name: "weight" as const, ph: "Weight", unit: "kg", step: "0.1" },
    { name: "length" as const, ph: "Length", unit: "cm" },
    { name: "width" as const, ph: "Width", unit: "cm" },
    { name: "height" as const, ph: "Height", unit: "cm" },
    ...(!publicView ? [{ name: "profitPercentage" as const, ph: "Profit", unit: "%", step: "0.1" }] : []),
  ];

  const tierTabsBar = (
    <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
      {TIER_TABS.map((tab) => (
        <button key={tab.id} type="button" onClick={() => setTierTab(tab.id)} className={`rounded-full px-3 sm:px-4 py-1 sm:py-1.5 text-xs sm:text-sm font-semibold border transition-colors ${tierTab === tab.id ? tab.activeCls : "bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-slate-700"}`}>
          {tab.label}
        </button>
      ))}
    </div>
  );

  const filteredRates = results ? filterRatesByTier(results.allRates || [], tierTab) : [];
  const publicDisplayRates = (() => {
    if (!publicView || !results) return [];
    const byService = new Map<string, RateEntry>();
    for (const rate of filteredRates) {
      const key = rate.service ?? rate.vendor ?? String(rate.zone);
      const prev = byService.get(key);
      if (!prev || rate.price > prev.price) byService.set(key, rate);
    }
    return Array.from(byService.values()).sort((a, b) => a.price - b.price);
  })();

  return (
    <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-none mx-auto space-y-6">
      <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-center leading-snug">
        {publicView ? (
          <><span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">One platform —</span><br /><span className="text-slate-800">for all your shipping needs</span></>
        ) : (
          <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">Rate Calculator</span>
        )}
      </h1>

      <div className="space-y-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.12)] p-5 sm:p-7">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-5 items-start">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">From</h2>
              <CountryCityPostalGroup
                country={form.origin} city={form.originCity} postalCode={form.originZip}
                onCountryChange={(v) => setForm((p) => ({ ...p, origin: v, originCity: "", originZip: "" }))}
                onCityChange={(v) => setForm((p) => ({ ...p, originCity: v }))}
                onPostalChange={(v) => setForm((p) => ({ ...p, originZip: v }))}
                onSelectSuggestion={(e) => setForm((p) => ({ ...p, originCity: e.city, ...(e.postalCode ? { originZip: e.postalCode } : {}) }))}
                onKeyDown={onEnterCalc}
              />
            </div>

            <div className="flex items-center justify-center md:self-center md:mt-3">
              <ArrowRight className="w-6 h-6 text-slate-900 dark:text-white stroke-[3] rotate-90 md:rotate-0" />
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">To</h2>
              <CountryCityPostalGroup
                country={form.destination} city={form.destinationCity} postalCode={form.destinationZip} disableWhenNoCountry
                onCountryChange={(v) => setForm((p) => ({ ...p, destination: v, destinationCity: "", destinationZip: "" }))}
                onCityChange={(v) => setForm((p) => ({ ...p, destinationCity: v }))}
                onPostalChange={(v) => setForm((p) => ({ ...p, destinationZip: v }))}
                onSelectSuggestion={(e) => setForm((p) => ({ ...p, destinationCity: e.city, ...(e.postalCode ? { destinationZip: e.postalCode } : {}) }))}
                onKeyDown={onEnterCalc}
              />
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-gray-200 dark:border-slate-700/80 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Describe your Shipment</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              {PKG_TYPES.map(({ value, label, Icon }) => (
                <button key={value} type="button" onClick={() => setForm((p) => ({ ...p, docType: value }))} className={`flex items-center justify-center gap-2 rounded-lg h-[54px] text-sm font-medium transition-all border cursor-pointer ${form.docType === value ? "bg-sky-50/70 dark:bg-sky-950/30 border-blue-500 text-blue-600 dark:text-sky-400 shadow-sm ring-1 ring-blue-500" : "bg-slate-50 dark:bg-slate-800/60 border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"}`}>
                  <Icon className="w-4 h-4" /><span>{label}</span>
                </button>
              ))}
            </div>
            <div className={`grid grid-cols-2 ${publicView ? "sm:grid-cols-4" : "sm:grid-cols-5"} gap-2 sm:gap-3`}>
              {dimFields.map((f) => (
                <div key={f.name} className="relative">
                  <Input id={f.name} name={f.name} type="number" min="0" step={f.step} value={form[f.name]} onChange={handleNumberChange} onKeyDown={onEnterCalc} placeholder={f.ph} className="h-[54px] bg-white dark:bg-slate-950 border-gray-300 dark:border-slate-600 rounded-lg text-sm pr-9" />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">{f.unit}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            {publicView && (
              <p className="text-xs sm:text-sm text-slate-500">
                Delivery price is based on the greater of actual or volumetric weight.{" "}
                <a href="/tools/volumetric-calculator" className="underline text-sky-500 hover:text-sky-600 font-medium">Calculate volumetric weight</a>.
              </p>
            )}
          </div>
          <div className="flex items-center justify-end gap-3">
            <Button type="button" variant="outline" onClick={handleReset} title="Reset" className="h-11 px-4 rounded-lg border-gray-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-semibold text-sm cursor-pointer">
              <RotateCcw className="w-4 h-4 mr-1.5" />Reset
            </Button>
            <Button type="button" onClick={handleCalculate} disabled={loading} className="h-11 px-7 rounded-lg bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 text-white font-bold text-sm shadow-sm cursor-pointer transition-all">
              {loading ? "Calculating..." : publicView ? "Calculate the Price" : "Calculate Rate"}{!loading && <ArrowRight className="w-4 h-4 ml-2" />}
            </Button>
          </div>
        </div>
      </div>

      {error && <div className="text-red-500 text-center font-medium text-xs sm:text-sm">{error}</div>}

      {results && publicView && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-4 sm:mt-6 space-y-3 sm:space-y-4">
          {tierTabsBar}
          <div className="space-y-3">
            {publicDisplayRates.map((rate, index) => {
              const logoSrc = getLogoForService(rate.service);
              const rank = index < 3 ? index + 1 : null;
              return (
                <div key={`${rate.vendor}-${rate.service}-${rate.weight}-${index}`} className="rounded-xl border border-slate-200 bg-white shadow-sm px-3 sm:px-5 py-2.5 sm:py-3 relative">
                  {rank !== null && (
                    <span className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${rank === 1 ? "bg-amber-500" : rank === 2 ? "bg-slate-400" : "bg-amber-700"}`} aria-label={`Rank ${rank}`}>{rank}</span>
                  )}
                  <div className="flex items-center justify-between w-full flex-wrap gap-y-2">
                    <div className="flex items-center justify-center rounded-md bg-white border border-slate-200 px-2 py-1.5 shadow-sm shrink-0 w-[72px] h-[40px] sm:w-[90px] sm:h-[46px]">
                      {logoSrc ? <Image src={logoSrc} alt={rate.service || rate.vendor || "Carrier"} width={80} height={36} className="h-6 w-auto object-contain sm:h-8" /> : <span className="text-[11px] sm:text-xs font-bold text-slate-900 text-center leading-tight">{rate.vendor || "Carrier"}</span>}
                    </div>
                    {[
                      { Icon: Plane, title: getServiceTypeLabel(rate.service), sub: `Origin: ${getOriginFromService(rate.service)}`, bold: true },
                      { Icon: Home, title: "Collection", sub: "Sender address" },
                      { Icon: Clock, title: "Delivery", sub: `on average ${getDeliveryDays(rate.service, tierTab === "express")}` },
                    ].map(({ Icon, title, sub, bold }) => (
                      <div key={title} className="flex flex-col items-center gap-px shrink-0">
                        <Icon className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                        <span className={`text-[10px] sm:text-xs ${bold ? "font-semibold text-slate-800" : "font-medium text-slate-700"} text-center leading-tight`}>{title}</span>
                        <span className="text-[9px] sm:text-[10px] text-slate-500 text-center leading-tight">{sub}</span>
                      </div>
                    ))}
                    <button type="button" onClick={() => setInfoModalOpen(true)} className="flex flex-col items-center gap-px shrink-0 cursor-pointer hover:opacity-80 transition-opacity">
                      <Info className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-slate-700" />
                      <span className="text-[10px] sm:text-xs font-medium text-slate-700 text-center leading-tight">Information</span>
                    </button>
                    <div className="text-right shrink-0">
                      <p className="text-base sm:text-lg font-bold text-slate-900 whitespace-nowrap">Rs. {rate.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                      <p className="text-[10px] sm:text-xs text-slate-500 mt-0.5">Rs. {(rate.price / rate.weight).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per kg</p>
                    </div>
                    <Link href="/auth/login" className="inline-flex items-center justify-center gap-1 rounded-full border-2 border-sky-400 bg-white px-3.5 py-1.5 text-xs sm:text-sm font-bold text-sky-500 hover:bg-sky-50 transition-colors shrink-0 whitespace-nowrap">BOOK <span>&#10145;</span></Link>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {results && !publicView && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
            {results.top3Rates.map((rate, index) => {
              const tone = TOP_TONES[Math.min(index, 2)];
              return (
                <Card key={index} className={`${tone.card} border`}>
                  <CardContent className="p-3 sm:p-4 flex flex-col justify-between items-start gap-3 h-full">
                    <div className="w-full">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className={`font-semibold text-sm sm:text-base lg:text-lg ${tone.head}`}>{tone.medal} {tone.title} Rate</h3>
                        <span className={`text-xs px-2 py-1 rounded-full font-medium ${tone.badge}`}>#{rate.rank}</span>
                      </div>
                      <p className={`text-xs sm:text-sm mb-2 ${tone.sub}`}>
                        <span className="hidden sm:inline">Country: {rate.country} | Zone: {rate.zone} | Service: {rate.service}</span>
                        <span className="sm:hidden">{rate.country} | Z{rate.zone} | {rate.service}</span>
                      </p>
                      {results.profitPercentage > 0 && (
                        <p className={`text-xs mb-1 ${tone.meta}`}>
                          <span className="hidden sm:inline">Profit: +{results.profitPercentage}% | Original: Rs. {rate.bestRate.originalPrice}</span>
                          <span className="sm:hidden">+{results.profitPercentage}% | Orig: Rs. {rate.bestRate.originalPrice}</span>
                        </p>
                      )}
                      {results.fixedCharge && <p className={`text-xs ${tone.meta}`}>Total: Rs. {rate.bestRate.price}</p>}
                    </div>
                    <div className="w-full text-left">
                      <p className={`text-sm sm:text-base lg:text-lg font-bold ${tone.head}`}>Rs. {rate.bestRate.price}</p>
                      <p className={`text-xs sm:text-sm ${tone.sub}`}>
                        <span className="hidden sm:inline">Weight: {rate.bestRate.weight}kg | Vendor: {rate.bestRate.vendor}</span>
                        <span className="sm:hidden">{rate.bestRate.weight}kg | {rate.bestRate.vendor}</span>
                      </p>
                      <p className={`text-xs ${tone.meta}`}>
                        <span className="hidden sm:inline">Price per kg: Rs. {(rate.bestRate.price / rate.bestRate.weight).toFixed(2)}</span>
                        <span className="sm:hidden">Rs. {(rate.bestRate.price / rate.bestRate.weight).toFixed(2)}/kg</span>
                      </p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-3 sm:mb-4">
                {tierTabsBar}
                {results.fixedCharge && (
                  <div className="flex items-center space-x-2">
                    <Switch checked={showFixedCharges} onCheckedChange={(c) => setShowFixedCharges(Boolean(c))} className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600" />
                    <Label className="text-xs sm:text-sm text-gray-700 dark:text-gray-300">Show Charges</Label>
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                {filteredRates.length === 0 && <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">No {tierTab} rates found.</p>}
                <table className="w-full text-xs sm:text-sm border-separate border-spacing-y-1 sm:border-spacing-y-2">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 px-2 sm:px-4">Vendor</th>
                      <th className="text-left py-2 px-2 sm:px-4">Zone</th>
                      <th className="text-left py-2 px-2 sm:px-4">Service</th>
                      <th className="text-left py-2 px-2 sm:px-4">Weight (kg)</th>
                      {results.fixedCharge && !showFixedCharges && <th className="text-left py-2 px-2 sm:px-4">Fixed Charge (Rs.)</th>}
                      <th className="text-left py-2 px-2 sm:px-4">Original Price (Rs.)</th>
                      <th className="text-left py-2 px-2 sm:px-4">Final Price (Rs.)</th>
                      <th className="text-left py-2 px-2 sm:px-4">Price per kg (Rs.)</th>
                      <th className="text-left py-2 px-2 sm:px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRates.map((rate, index) => {
                      const top = results.top3Rates.find((t) => rate.zone === t.zone && rate.weight === t.bestRate.weight && rate.price === t.bestRate.price);
                      const tone = top ? TOP_TONES[Math.min(top.rank - 1, 2)] : null;
                      return (
                        <tr key={index} className={`border-b hover:bg-gray-50 dark:hover:bg-gray-800 ${tone?.rowBg ?? ""}`}>
                          <td className="py-2 px-2 sm:px-4 font-medium">{rate.vendor}</td>
                          <td className="py-2 px-2 sm:px-4">{rate.zone}</td>
                          <td className="py-2 sm:px-4">{rate.service}</td>
                          <td className="py-2 px-2 sm:px-4">{rate.weight}</td>
                          {results.fixedCharge && !showFixedCharges && <td className="py-2 px-2 sm:px-4 text-purple-600 dark:text-purple-400">{results.fixedCharge.amount}</td>}
                          <td className="py-2 px-2 sm:px-4 text-gray-600 dark:text-gray-400">{rate.originalPrice}</td>
                          <td className="py-2 px-2 sm:px-4 font-medium">{rate.price}</td>
                          <td className="py-2 px-2 sm:px-4 text-blue-600 dark:text-blue-400">{(rate.price / rate.weight).toFixed(2)}</td>
                          <td className="py-2 px-2 sm:px-4">
                            {tone ? <span className={`font-medium ${tone.rowTxt}`}>{tone.short}</span> : <span className="text-gray-500">Available</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {publicView && (
        <Dialog open={infoModalOpen} onOpenChange={setInfoModalOpen}>
          <DialogContent size="5xl" className="max-h-[90vh] overflow-y-auto border-0 bg-[#1e3a5f] text-white p-0 gap-0 [&_button]:text-white [&_button:hover]:text-white/90" showCloseButton>
            <DialogTitle className="sr-only">Service information</DialogTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-6 sm:p-8">
              {INFO_SECTIONS.map((col, idx) => (
                <div key={idx} className="space-y-6">
                  {col.map(({ Icon, title, body }) => (
                    <section key={title}>
                      <div className="flex items-center gap-2 mb-2"><Icon className="w-5 h-5 shrink-0" /><h3 className="font-bold text-sm uppercase tracking-wide">{title}</h3></div>
                      <p className="text-sm text-white/95 leading-relaxed">{body}</p>
                    </section>
                  ))}
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </motion.div>
  );
}
