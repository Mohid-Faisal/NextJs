"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Eye, GitCompare, Heart, MapPin, MessageSquare, Search, ShieldCheck, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  PROVIDER_TYPES, SERVICE_MODES, getProviderTypeLabel, getServiceModeLabel,
  type MarketplaceSnapshot, type PublicVendor,
} from "@/lib/marketplace/types";
import { MKT_BTN_PRIMARY, MKT_CARD, MktPagination, MktSelect, ProviderProfileModal } from "./shared";

const FAVOURITES_STORAGE_KEY = "pss_mkt_favourite_vendors";

const COMPARE_ROWS: Array<{ label: string; bold?: boolean; render: (v: PublicVendor) => string }> = [
  { label: "Category", render: (v) => getProviderTypeLabel(v.providerType) },
  { label: "Headquarters", render: (v) => v.headquarters },
  { label: "Verification & Rating", render: (v) => `★ ${v.rating.toFixed(1)} · ${v.verified ? "Verified ✓" : "Standard"}` },
  { label: "Completed Shipments", bold: true, render: (v) => v.completedShipments.toLocaleString() },
  { label: "Response Rate & Time", render: (v) => `${v.responseRatePct}% (~${v.avgResponseHours}h)` },
  { label: "Years & Availability", render: (v) => `${v.yearsInOperation} yrs · ${v.serviceAvailability}` },
  { label: "Price Tier & Delivery", render: (v) => `${v.priceRangeTier} · ${v.typicalDeliveryDays}` },
  { label: "Capabilities", render: (v) => v.serviceModes.map(getServiceModeLabel).join(", ") },
];

export default function MarketplaceProviderDirectory({
  vendors, externalSearch, onExternalSearchChange, onDirectInquiry, onSnapshotUpdated,
}: {
  vendors: PublicVendor[]; externalSearch: string;
  onExternalSearchChange: (val: string) => void;
  onDirectInquiry: (vendor: PublicVendor) => void;
  onSnapshotUpdated: (snapshot: MarketplaceSnapshot) => void;
}) {
  const [filters, setFilters] = useState({ country: "ALL", mode: "ALL", type: "ALL", verifiedOnly: false, favouritesOnly: false });
  const [favouriteIds, setFavouriteIds] = useState<number[]>([]);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedVendorId, setSelectedVendorId] = useState<number | null>(null);

  const selectedVendor = useMemo(() => vendors.find((v) => v.id === selectedVendorId) ?? null, [vendors, selectedVendorId]);

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(FAVOURITES_STORAGE_KEY) || "null");
      if (Array.isArray(parsed)) setFavouriteIds(parsed.filter((n) => typeof n === "number"));
    } catch { /* ignore storage errors */ }
  }, []);

  const toggleFavourite = (id: number) =>
    setFavouriteIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });

  const toggleCompare = (id: number) =>
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) { toast.info("You can compare up to 4 providers side-by-side."); return prev; }
      return [...prev, id];
    });

  const uniqueCountries = useMemo(() => Array.from(new Set(vendors.map((v) => v.country).filter(Boolean))).sort(), [vendors]);

  const filteredVendors = useMemo(() => {
    const q = externalSearch.trim().toLowerCase();
    return vendors.filter((v) => {
      if (filters.country !== "ALL" && v.country !== filters.country) return false;
      if (filters.mode !== "ALL" && !v.serviceModes.includes(filters.mode)) return false;
      if (filters.type !== "ALL" && v.providerType !== filters.type) return false;
      if (filters.verifiedOnly && !v.verified) return false;
      if (filters.favouritesOnly && !favouriteIds.includes(v.id)) return false;
      return !q || [v.companyName, v.city, v.country, v.headquarters, v.description, ...v.operatingCountries].some((s) => s.toLowerCase().includes(q));
    });
  }, [vendors, externalSearch, filters, favouriteIds]);

  useEffect(() => { setPage(1); }, [externalSearch, filters, pageSize]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredVendors.length / pageSize)));
  const pagedVendors = useMemo(() => filteredVendors.slice((safePage - 1) * pageSize, safePage * pageSize), [filteredVendors, safePage, pageSize]);
  const comparedVendors = useMemo(() => vendors.filter((v) => compareIds.includes(v.id)), [vendors, compareIds]);

  const selectConfigs = [
    { key: "country" as const, ph: "All Countries", opts: [{ value: "ALL", label: "All Countries" }, ...uniqueCountries.map((c) => ({ value: c, label: c }))] },
    { key: "mode" as const, ph: "All Shipping Modes", opts: [{ value: "ALL", label: "All Shipping Modes" }, ...SERVICE_MODES] },
    { key: "type" as const, ph: "All Categories", opts: [{ value: "ALL", label: "All Categories" }, ...PROVIDER_TYPES] },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[380px_repeat(3,minmax(0,1fr))_auto] gap-2.5 items-center">
        <div className="sm:col-span-2 lg:col-span-1 relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input value={externalSearch} onChange={(e) => onExternalSearchChange(e.target.value)} placeholder="Search providers, countries, cities, or modes..." className="w-full pl-9 h-9 rounded-lg text-xs bg-white dark:bg-zinc-900 border border-blue-200 dark:border-zinc-700" />
        </div>
        {selectConfigs.map((cfg) => (
          <MktSelect key={cfg.key} value={filters[cfg.key]} onValueChange={(val) => setFilters((f) => ({ ...f, [cfg.key]: val }))} options={cfg.opts} placeholder={cfg.ph} triggerClassName="w-full h-9 text-xs" />
        ))}
        <div className="sm:col-span-2 lg:col-span-1 grid grid-cols-2 gap-2">
          {([
            ["verifiedOnly", "Verified Only", ShieldCheck, "bg-[#0057FF] text-white border-[#0057FF]"],
            ["favouritesOnly", `Favourites (${favouriteIds.length})`, Heart, "bg-rose-600 text-white border-rose-600"],
          ] as const).map(([key, label, Icon, activeCls]) => (
            <button key={key} type="button" onClick={() => setFilters((f) => ({ ...f, [key]: !f[key] }))} className={`w-full h-9 rounded-lg border px-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${filters[key] ? activeCls : "bg-[#F8FBFF] dark:bg-zinc-950 border-blue-200 dark:border-zinc-700 text-[#0B1F3A] dark:text-slate-200"}`}>
              <Icon className="w-3.5 h-3.5 shrink-0" />{label}
            </button>
          ))}
        </div>
      </div>

      {compareIds.length > 0 && (
        <div className="rounded-xl border border-[#0057FF]/30 bg-blue-50/90 dark:bg-blue-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[#0B1F3A] dark:text-white flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-[#0057FF]" /><span>{compareIds.length} provider(s) selected for side-by-side comparison</span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCompareIds([])} className="h-7 text-xs cursor-pointer">Clear</Button>
            <Button type="button" size="sm" onClick={() => setCompareOpen(true)} className={`h-7 rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>Compare Providers ({compareIds.length})</Button>
          </div>
        </div>
      )}

      {pagedVendors.length === 0 ? (
        <div className={`${MKT_CARD} p-10 text-center text-sm text-slate-500`}>No logistics providers match your current filters.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
          {pagedVendors.map((v) => {
            const isFav = favouriteIds.includes(v.id);
            const isCompared = compareIds.includes(v.id);
            return (
              <div key={v.id} className={`${MKT_CARD} p-4 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-3`}>
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {v.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.logoUrl} alt={v.companyName} className="w-8 h-8 rounded-lg object-contain border border-blue-100 bg-white shrink-0" />
                      ) : v.countryCode ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`https://flagcdn.com/w40/${v.countryCode.toLowerCase()}.png`} alt={v.country} className="w-6 h-4 rounded-[2px] object-cover border border-slate-200 shrink-0" />
                      ) : <Building2 className="w-5 h-5 text-[#0057FF] shrink-0" />}
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-[#0B1F3A] dark:text-white truncate">{v.companyName}</h3>
                        <p className="text-[11px] text-slate-500 truncate">{getProviderTypeLabel(v.providerType)}</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => toggleFavourite(v.id)} aria-label="Toggle favourite" className="p-1 rounded-full hover:bg-rose-50 dark:hover:bg-zinc-800 cursor-pointer shrink-0">
                      <Heart className={`w-4 h-4 ${isFav ? "fill-rose-500 text-rose-500" : "text-slate-400"}`} />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-0.5 font-bold text-amber-600"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{v.rating.toFixed(1)}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-600 dark:text-slate-300">{v.completedShipments.toLocaleString()} jobs</span>
                    {v.isFeatured && <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">Featured</span>}
                    {v.verified && <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 text-[10px] font-bold text-[#0057FF] dark:text-sky-400"><ShieldCheck className="w-2.5 h-2.5" />Verified</span>}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate"><MapPin className="w-3 h-3 text-[#0057FF] shrink-0" />HQ: {v.headquarters}</p>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px] bg-[#F8FBFF] dark:bg-zinc-950 rounded-lg p-2 border border-blue-100/70 dark:border-zinc-800">
                    <div><span className="text-slate-400">Response</span><p className="font-bold text-[#0B1F3A] dark:text-slate-200">{v.responseRatePct}% (~{v.avgResponseHours}h)</p></div>
                    <div><span className="text-slate-400">Experience</span><p className="font-bold text-[#0B1F3A] dark:text-slate-200">{v.yearsInOperation} yrs · {v.typicalDeliveryDays}</p></div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-blue-100/70 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-1.5">
                    <button type="button" onClick={() => toggleCompare(v.id)} className={`text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${isCompared ? "text-[#0057FF]" : "text-slate-500 hover:text-[#0B1F3A]"}`}>
                      <GitCompare className="w-3 h-3" />{isCompared ? "Compared ✓" : "Compare"}
                    </button>
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">{v.serviceAvailability}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setSelectedVendorId(v.id)} className="h-7 rounded-lg text-[11px] font-semibold cursor-pointer"><Eye className="w-3 h-3 mr-1" />View Profile</Button>
                    <Button type="button" size="sm" onClick={() => onDirectInquiry(v)} className={`h-7 rounded-lg text-[11px] ${MKT_BTN_PRIMARY}`}><MessageSquare className="w-3 h-3 mr-1" />Inquiry</Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MktPagination totalItems={filteredVendors.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} noun="providers" />
      <ProviderProfileModal vendor={selectedVendor} onClose={() => setSelectedVendorId(null)} onDirectInquiry={onDirectInquiry} onSnapshotUpdated={onSnapshotUpdated} />

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto bg-white dark:bg-zinc-900">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><GitCompare className="w-5 h-5 text-[#0057FF]" />Side-by-Side Provider Comparison ({comparedVendors.length})</DialogTitle>
            <DialogDescription>Compare ratings, capabilities, response times, pricing tiers, and completed shipments.</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b bg-[#F8FBFF] dark:bg-zinc-950">
                  <th className="p-2.5 font-bold">Attribute</th>
                  {comparedVendors.map((v) => (
                    <th key={v.id} className="p-2.5 font-bold text-[#0057FF]">
                      <div className="flex items-center justify-between gap-1">
                        <span>{v.companyName}</span>
                        <button type="button" onClick={() => toggleCompare(v.id)} className="text-slate-400 hover:text-rose-500 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {COMPARE_ROWS.map((row) => (
                  <tr key={row.label}>
                    <td className="p-2.5 font-semibold">{row.label}</td>
                    {comparedVendors.map((v) => <td key={v.id} className={row.bold ? "p-2.5 font-bold" : "p-2.5"}>{row.render(v)}</td>)}
                  </tr>
                ))}
                <tr>
                  <td className="p-2.5 font-semibold">Action</td>
                  {comparedVendors.map((v) => (
                    <td key={v.id} className="p-2.5">
                      <Button type="button" size="sm" onClick={() => { setCompareOpen(false); onDirectInquiry(v); }} className={`h-7 rounded-md text-[11px] ${MKT_BTN_PRIMARY}`}>Direct Inquiry</Button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
