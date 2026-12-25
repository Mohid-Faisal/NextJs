"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import {
  ArrowLeft, CheckCircle2, DollarSign, Download, FileSpreadsheet,
  Globe, Layers, Paperclip, PlusCircle, Search, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/TablePagination";
import { usePermissions } from "@/components/PermissionContext";

type ZoneRow = { code?: string; country?: string; zone?: string; phoneCode?: string; uploadedAt?: string; filename?: string };
type RateRow = { zone?: string; weight?: number | string; price?: number | string; service?: string; docType?: string };
type UploadedRateFile = { fileName: string; vendor: string; service: string };
type NamedOption = { id: string; name: string };
type VendorServiceRow = { vendor?: string; service?: string };

const byName = (a: NamedOption, b: NamedOption) => (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" });

const ZONE_COLS: Array<{ key: keyof ZoneRow; label: string }> = [
  { key: "code", label: "Code" }, { key: "country", label: "Country" },
  { key: "zone", label: "Zone" }, { key: "phoneCode", label: "Phone Code" },
];

function UploadExcelBtn({ onChange }: { onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="cursor-pointer inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 h-9 rounded-lg text-xs font-semibold shadow-xs transition-colors">
      <Paperclip className="w-3.5 h-3.5" /><span>Upload Excel</span>
      <input type="file" accept=".xlsx,.xls" onChange={onChange} hidden />
    </label>
  );
}

export function ZonesAndRatesManager({ defaultTab = "zones" }: { defaultTab?: "zones" | "rates" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = usePermissions();
  const canManageZones = hasPermission("manage_statuses");
  const canManageRates = hasPermission("manage_billing");

  const initialTab = useMemo<"zones" | "rates">(() => {
    const param = searchParams.get("tab");
    if (param === "rates" && canManageRates) return "rates";
    if (param === "zones" && canManageZones) return "zones";
    if (defaultTab === "rates" && canManageRates) return "rates";
    return canManageZones ? "zones" : "rates";
  }, [searchParams, defaultTab, canManageZones, canManageRates]);

  const [activeTab, setActiveTab] = useState<"zones" | "rates">(initialTab);
  useEffect(() => { setActiveTab(initialTab); }, [initialTab]);

  // Zones state
  const [zoneServiceId, setZoneServiceId] = useState("");
  const [zoneServiceName, setZoneServiceName] = useState("");
  const [zones, setZones] = useState<ZoneRow[] | null>(null);
  const [zoneSearch, setZoneSearch] = useState("");
  const [zoneServiceFilter, setZoneServiceFilter] = useState<"all" | "uploaded" | "pending">("all");
  const [zoneServiceSearch, setZoneServiceSearch] = useState("");
  const [zoneFormattedTime, setZoneFormattedTime] = useState("");
  const [zoneSort, setZoneSort] = useState<{ key: keyof ZoneRow; direction: "asc" | "desc" } | null>(null);
  const [serviceModes, setServiceModes] = useState<NamedOption[]>([]);
  const [availableZones, setAvailableZones] = useState<Record<string, { filename: string; uploadedAt: string }>>({});
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zonePage, setZonePage] = useState(1);
  const [zonePageSize, setZonePageSize] = useState(25);

  // Rates state
  const [rateVendorId, setRateVendorId] = useState("");
  const [rateVendorName, setRateVendorName] = useState("");
  const [rateServiceId, setRateServiceId] = useState("");
  const [rateServiceName, setRateServiceName] = useState("");
  const [rates, setRates] = useState<RateRow[] | null>(null);
  const [rateSearch, setRateSearch] = useState("");
  const [rateListSearch, setRateListSearch] = useState("");
  const [vendors, setVendors] = useState<NamedOption[]>([]);
  const [allVendorServices, setAllVendorServices] = useState<VendorServiceRow[]>([]);
  const [rateServices, setRateServices] = useState<NamedOption[]>([]);
  const [uploadedRateFiles, setUploadedRateFiles] = useState<Record<string, UploadedRateFile>>({});
  const [ratePage, setRatePage] = useState(1);
  const [rateTotalPages, setRateTotalPages] = useState(0);
  const [rateTotal, setRateTotal] = useState(0);
  const [ratesLoading, setRatesLoading] = useState(false);

  const uniqueServices = (rows: VendorServiceRow[]) => {
    const map = new Map<string, NamedOption>();
    for (const item of rows) if (item?.service && !map.has(item.service)) map.set(item.service, { id: item.service, name: item.service });
    return Array.from(map.values()).sort(byName);
  };

  useEffect(() => {
    (async () => {
      try {
        const [sRes, zRes, vRes, vsRes, fnRes] = await Promise.all([
          fetch("/api/settings/serviceMode"), fetch("/api/zones/available"),
          fetch("/api/rate-vendor"), fetch("/api/settings/vendorService"), fetch("/api/filenames"),
        ]);
        const sData = await sRes.json().catch(() => []);
        if (Array.isArray(sData)) setServiceModes([...sData].sort(byName));

        const zData = await zRes.json().catch(() => null);
        if (zData?.success && Array.isArray(zData.data)) {
          const map: Record<string, { filename: string; uploadedAt: string }> = {};
          for (const z of zData.data) if (z?.service) map[String(z.service).toLowerCase()] = { filename: z.filename, uploadedAt: z.uploadedAt };
          setAvailableZones(map);
        }

        const vData = await vRes.json().catch(() => []);
        if (Array.isArray(vData)) {
          setVendors(vData.map((v: { id: number | string; CompanyName: string }) => ({ id: String(v.id), name: v.CompanyName })).sort(byName));
        }

        const vsData = await vsRes.json().catch(() => []);
        if (Array.isArray(vsData)) { setAllVendorServices(vsData); setRateServices(uniqueServices(vsData)); }

        const fnData = await fnRes.json().catch(() => null);
        if (fnData?.success && Array.isArray(fnData.data)) {
          const filesMap: Record<string, UploadedRateFile> = {};
          for (const f of fnData.data) filesMap[`${f.vendor}-${f.service}`] = { fileName: f.filename, vendor: f.vendor, service: f.service };
          setUploadedRateFiles(filesMap);
        }
      } catch (err) { console.error("Failed to load zones & rate lists data", err); }
    })();
  }, []);

  const fetchZones = async (serviceName: string) => {
    setZonesLoading(true);
    try {
      const res = await fetch(`/api/zones?service=${encodeURIComponent(serviceName)}`);
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        const rawTime = String(result.data[0].uploadedAt || "").replace(/Z$/, "");
        setZones(result.data);
        setZoneFormattedTime(rawTime ? new Date(rawTime).toLocaleString("en-PK", { timeZone: "Asia/Karachi", hour12: true, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
      } else { setZones([]); setZoneFormattedTime(""); }
    } catch { setZones([]); setZoneFormattedTime(""); }
    finally { setZonesLoading(false); }
  };

  useEffect(() => { if (zoneServiceName) { setZonePage(1); void fetchZones(zoneServiceName); } }, [zoneServiceName]);

  const handleZoneUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !zoneServiceName) { toast.error("Please select a service and upload an Excel file."); return; }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("service", zoneServiceName);
    const result = await (await fetch("/api/zones", { method: "POST", body: fd })).json();
    if (result.success) {
      toast.success(`Zone list uploaded for ${zoneServiceName}!`);
      void fetchZones(zoneServiceName);
      setAvailableZones((p) => ({ ...p, [zoneServiceName.toLowerCase()]: { filename: result.filename || file.name, uploadedAt: new Date().toISOString() } }));
    } else toast.error(result.message || "Zone upload failed");
  };

  const handleDeleteZones = async () => {
    if (!zoneServiceName) { toast.error("Please select a service first"); return; }
    if (!window.confirm(`Delete all zone data for "${zoneServiceName}"? This action cannot be undone.`)) return;
    try {
      const result = await (await fetch(`/api/zones?service=${encodeURIComponent(zoneServiceName)}`, { method: "DELETE" })).json();
      if (result.success) {
        toast.success(`Deleted all zones for "${zoneServiceName}"`);
        setZones([]); setZoneFormattedTime(""); setZoneSearch("");
        setAvailableZones((p) => { const next = { ...p }; delete next[zoneServiceName.toLowerCase()]; return next; });
      } else toast.error(result.message || "Failed to delete zones");
    } catch { toast.error("Failed to delete zones"); }
  };

  const handleDownloadZoneFile = async (filename: string) => {
    if (!filename || filename === "Unknown") { toast.error("No file available for download"); return; }
    try {
      const res = await fetch(`/api/download-file?filename=${encodeURIComponent(filename)}&service=${encodeURIComponent(zoneServiceName)}`);
      if (!res.ok) throw new Error("Download failed");
      const url = window.URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: filename });
      document.body.appendChild(a); a.click(); window.URL.revokeObjectURL(url); document.body.removeChild(a);
      toast.success("File downloaded");
    } catch { toast.error("Failed to download file"); }
  };

  const filteredZones = useMemo(() => {
    const base = zones || [];
    const term = zoneSearch.trim().toLowerCase();
    const matched = term ? base.filter((z) => [z.zone, z.country, z.code, z.phoneCode].some((v) => v?.toLowerCase().includes(term))) : base;
    if (!zoneSort) return matched;
    return [...matched].sort((a, b) => {
      const diff = String(a[zoneSort.key] ?? "").localeCompare(String(b[zoneSort.key] ?? ""));
      return zoneSort.direction === "asc" ? diff : -diff;
    });
  }, [zones, zoneSearch, zoneSort]);

  useEffect(() => { setZonePage(1); }, [zoneSearch, zoneSort]);
  const zoneTotalPages = Math.max(1, Math.ceil(filteredZones.length / zonePageSize));
  const safeZonePage = Math.min(zonePage, zoneTotalPages);
  const paginatedZones = filteredZones.slice((safeZonePage - 1) * zonePageSize, safeZonePage * zonePageSize);

  const filteredServiceCards = useMemo(() => {
    const q = zoneServiceSearch.trim().toLowerCase();
    return serviceModes.filter((s) => {
      const has = Boolean(availableZones[s.name.toLowerCase()]);
      return (zoneServiceFilter !== "uploaded" || has) && (zoneServiceFilter !== "pending" || !has) && (!q || s.name.toLowerCase().includes(q));
    });
  }, [serviceModes, availableZones, zoneServiceFilter, zoneServiceSearch]);

  const uploadedZoneCount = useMemo(() => serviceModes.filter((s) => Boolean(availableZones[s.name.toLowerCase()])).length, [serviceModes, availableZones]);

  const filterRateServicesByVendor = (vendorName: string) =>
    setRateServices(uniqueServices(vendorName ? allVendorServices.filter((i) => i.vendor === vendorName) : allVendorServices));

  const fetchRates = async (vendorName: string, serviceName: string, page = 1, searchTerm = "") => {
    setRatesLoading(true);
    try {
      const params = new URLSearchParams({ service: serviceName, page: String(page), limit: "10", ...(searchTerm ? { search: searchTerm } : {}), ...(vendorName ? { vendor: vendorName } : {}) });
      const result = await (await fetch(`/api/rates?${params}`)).json();
      if (result.success) { setRates(result.data); setRateTotal(result.total); setRateTotalPages(result.totalPages); setRatePage(result.page); }
      else { setRates([]); setRateTotal(0); setRateTotalPages(0); }
    } catch { setRates([]); setRateTotal(0); setRateTotalPages(0); }
    finally { setRatesLoading(false); }
  };

  useEffect(() => {
    if (rateServiceName) void fetchRates(rateVendorName, rateServiceName, 1, rateSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateVendorName, rateServiceName]);

  const handleRateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !rateServiceName) { toast.error("Please select a service and upload a file."); return; }
    if (!rateVendorName) { toast.error("Please select a vendor to upload rates for."); return; }
    const fd = new FormData();
    fd.append("file", file); fd.append("vendor", rateVendorName); fd.append("service", rateServiceName);
    const result = await (await fetch("/api/rates", { method: "POST", body: fd })).json();
    if (result.success) {
      toast.success(`Rate list uploaded for ${rateVendorName} - ${rateServiceName}!`);
      setUploadedRateFiles((p) => ({ ...p, [`${rateVendorName}-${rateServiceName}`]: { fileName: file.name, vendor: rateVendorName, service: rateServiceName } }));
      void fetchRates(rateVendorName, rateServiceName, 1, rateSearch);
    } else toast.error(result.message || "Rate upload failed");
  };

  const handleDeleteRates = async () => {
    if (!rateServiceName || !rateVendorName) { toast.error("Please select both a vendor and a service."); return; }
    if (!window.confirm(`Delete all rates for ${rateVendorName} - ${rateServiceName}? This action cannot be undone.`)) return;
    try {
      const res = await fetch("/api/rates", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vendor: rateVendorName, service: rateServiceName }) });
      const result = await res.json();
      if (result.success) {
        toast.success(`Deleted rates for ${rateVendorName} - ${rateServiceName}`);
        setRates([]); setRateTotal(0); setRateTotalPages(0); setRatePage(1);
        setUploadedRateFiles((p) => { const next = { ...p }; delete next[`${rateVendorName}-${rateServiceName}`]; return next; });
      } else toast.error(result.message || "Failed to delete rates");
    } catch { toast.error("Failed to delete rates"); }
  };

  const groupedRateLists = useMemo(() => {
    const q = rateListSearch.trim().toLowerCase();
    const byVendor: Record<string, Array<{ fileKey: string; fileInfo: UploadedRateFile }>> = {};
    for (const [fileKey, fileInfo] of Object.entries(uploadedRateFiles)) {
      if (q && ![fileInfo.vendor, fileInfo.service, fileInfo.fileName].some((s) => s.toLowerCase().includes(q))) continue;
      (byVendor[fileInfo.vendor] ??= []).push({ fileKey, fileInfo });
    }
    return Object.keys(byVendor).sort((a, b) => a.localeCompare(b)).map((vendor) => ({
      vendor, items: byVendor[vendor].sort((a, b) => (a.fileInfo.service || "").localeCompare(b.fileInfo.service || "", undefined, { sensitivity: "base" })),
    }));
  }, [uploadedRateFiles, rateListSearch]);

  const totalRateListsCount = Object.keys(uploadedRateFiles).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full min-w-0 max-w-full bg-gray-50/60 dark:bg-zinc-950 min-h-[calc(100vh-64px)]">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="icon" onClick={() => router.back()} className="h-9 w-9 rounded-lg shrink-0" aria-label="Back"><ArrowLeft className="w-4 h-4" /></Button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2"><Layers className="w-5 h-5 text-blue-600" />Zones &amp; Rate Lists</h1>
              <p className="text-xs text-muted-foreground mt-0.5">Manage carrier service zones and vendor pricing tables in one scalable workspace.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="px-3 py-1 text-xs font-semibold gap-1.5"><Globe className="w-3.5 h-3.5 text-emerald-600" />Zones: {uploadedZoneCount} / {serviceModes.length} Services</Badge>
            <Badge variant="secondary" className="px-3 py-1 text-xs font-semibold gap-1.5"><DollarSign className="w-3.5 h-3.5 text-blue-600" />Rate Lists: {totalRateListsCount} Uploaded</Badge>
          </div>
        </div>

        <div className="inline-flex items-center rounded-xl border border-border bg-card p-1 shadow-xs">
          {([
            { id: "zones" as const, show: canManageZones, label: "Company Zones", count: uploadedZoneCount, Icon: Globe },
            { id: "rates" as const, show: canManageRates, label: "Vendor Rate Lists", count: totalRateListsCount, Icon: DollarSign },
          ]).filter((t) => t.show).map(({ id, label, count, Icon }) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)} className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${activeTab === id ? "bg-blue-600 text-white shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>
              <Icon className="w-4 h-4" /><span>{label}</span>
              <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${activeTab === id ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"}`}>{count}</span>
            </button>
          ))}
        </div>

        {activeTab === "zones" && canManageZones && (
          <Card className="border border-border shadow-xs rounded-2xl">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold">Zone Controls</CardTitle>
                  <CardDescription className="text-xs">Select a service below or from the grid to view, search, upload, or delete zone mappings.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={zoneServiceId} onValueChange={(val) => { setZoneServiceId(val); const f = serviceModes.find((s) => s.id === val); if (f) setZoneServiceName(f.name); setZoneSearch(""); }}>
                    <SelectTrigger className="w-48 h-9 text-xs"><SelectValue placeholder="Choose a Service" /></SelectTrigger>
                    <SelectContent>{serviceModes.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input value={zoneSearch} onChange={(e) => setZoneSearch(e.target.value)} placeholder="Search zone, country, code..." className="pl-8 h-9 text-xs" />
                  </div>
                  <UploadExcelBtn onChange={handleZoneUpload} />
                  <Button type="button" variant="destructive" size="sm" onClick={handleDeleteZones} disabled={!zoneServiceName || !zones || zones.length === 0} className="h-9 text-xs">
                    <Trash2 className="w-3.5 h-3.5 mr-1.5" />Delete All
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {zoneServiceName && zones && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-blue-950 dark:text-blue-100">{zoneServiceName}</span>
                      {zones[0]?.filename && (
                        <button type="button" onClick={() => void handleDownloadZoneFile(zones[0].filename || "")} className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer">
                          <Download className="w-3 h-3" />{zones[0].filename}
                        </button>
                      )}
                    </div>
                    {zoneFormattedTime && <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 mt-0.5">Uploaded: {zoneFormattedTime}</p>}
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    {[
                      ["Countries", zones.length],
                      ["Unique Zones", new Set(zones.map((z) => z.zone)).size],
                      ["Phone Codes", zones.filter((z) => z.phoneCode).length],
                    ].map(([lbl, val]) => (
                      <div key={String(lbl)} className="text-center">
                        <div className="font-bold text-sm text-blue-950 dark:text-blue-100 tabular-nums">{val}</div>
                        <div className="text-[11px] text-blue-700 dark:text-blue-300">{lbl}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {zonesLoading && <p className="text-center text-xs text-muted-foreground py-6">Loading zones...</p>}

              {!zonesLoading && filteredZones.length > 0 && (
                <div className="space-y-3">
                  <div className="overflow-x-auto border border-border rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>
                          {ZONE_COLS.map((col) => (
                            <th key={col.key} onClick={() => setZoneSort((p) => (p?.key === col.key && p.direction === "asc" ? { key: col.key, direction: "desc" } : { key: col.key, direction: "asc" }))} className="px-4 py-2.5 font-semibold border-b border-border cursor-pointer select-none hover:bg-muted">
                              <span className="inline-flex items-center gap-1.5">{col.label}<span className="text-[10px] opacity-60">{zoneSort?.key === col.key ? (zoneSort.direction === "asc" ? "▲" : "▼") : "⇅"}</span></span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {paginatedZones.map((z, idx) => (
                          <tr key={`${z.code}-${idx}`} className="hover:bg-muted/40">
                            <td className="px-4 py-2 font-mono font-semibold">{z.code}</td>
                            <td className="px-4 py-2">{z.country}</td>
                            <td className="px-4 py-2"><Badge variant="outline" className="text-[11px]">{z.zone}</Badge></td>
                            <td className="px-4 py-2 text-muted-foreground">{z.phoneCode || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <TablePagination
                    page={safeZonePage} totalPages={zoneTotalPages} total={filteredZones.length} pageSize={zonePageSize}
                    onPageChange={setZonePage} onPageSizeChange={(n) => { if (typeof n === "number") { setZonePageSize(n); setZonePage(1); } }}
                    pageSizeOptions={[10, 25, 50, 100]} showAllOption={false} entityName="countries"
                  />
                </div>
              )}

              {!zonesLoading && zoneServiceName && zones?.length === 0 && <p className="text-center text-xs text-muted-foreground py-4">No zones uploaded yet for {zoneServiceName}.</p>}

              <div className="pt-4 border-t border-border space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Available Services ({filteredServiceCards.length})</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-48">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <Input value={zoneServiceSearch} onChange={(e) => setZoneServiceSearch(e.target.value)} placeholder="Filter services..." className="pl-8 h-8 text-xs" />
                    </div>
                    <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40 text-xs">
                      {(["all", "uploaded", "pending"] as const).map((f) => (
                        <button key={f} type="button" onClick={() => setZoneServiceFilter(f)} className={`px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer transition-colors ${zoneServiceFilter === f ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>{f}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {filteredServiceCards.map((service) => {
                    const has = availableZones[service.name.toLowerCase()];
                    return (
                      <button key={service.id} type="button" onClick={() => { setZoneServiceId(service.id); setZoneServiceName(service.name); setZoneSearch(""); }} className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${has ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50" : "bg-muted/30 border-border hover:bg-muted/60"} ${zoneServiceName === service.name ? "ring-2 ring-blue-600" : ""}`}>
                        <div className="min-w-0">
                          <p className="font-semibold text-xs sm:text-sm text-foreground truncate">{service.name}</p>
                          <p className={`text-[11px] mt-0.5 ${has ? "text-emerald-700 dark:text-emerald-400 font-medium" : "text-muted-foreground"}`}>{has ? "Zones uploaded" : "No zones uploaded"}</p>
                          {has && <p className="text-[11px] text-emerald-600/90 dark:text-emerald-400/80 truncate mt-0.5">{has.filename}</p>}
                        </div>
                        {has ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <PlusCircle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === "rates" && canManageRates && (
          <Card className="border border-border shadow-xs rounded-2xl">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold">Rate List Controls</CardTitle>
                  <CardDescription className="text-xs">Select a vendor and service to browse, search, upload, or remove rate slabs.</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={rateVendorId} onValueChange={(val) => { setRateVendorId(val); const vName = vendors.find((v) => v.id === val)?.name || ""; setRateVendorName(vName); filterRateServicesByVendor(vName); setRateSearch(""); }}>
                    <SelectTrigger className="w-44 h-9 text-xs"><SelectValue placeholder="Select Vendor" /></SelectTrigger>
                    <SelectContent>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={rateServiceId} onValueChange={(val) => { setRateServiceId(val); setRateServiceName(rateServices.find((s) => s.id === val)?.name || val); setRateSearch(""); }}>
                    <SelectTrigger className="w-44 h-9 text-xs"><SelectValue placeholder="Select Service" /></SelectTrigger>
                    <SelectContent>{rateServices.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <div className="relative w-52">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input value={rateSearch} onChange={(e) => setRateSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && rateServiceName) void fetchRates(rateVendorName, rateServiceName, 1, rateSearch); }} placeholder="Weight, Zone, Price..." className="pl-8 h-9 text-xs" />
                  </div>
                  <Button type="button" variant="secondary" size="sm" onClick={() => rateServiceName && void fetchRates(rateVendorName, rateServiceName, 1, rateSearch)} disabled={!rateServiceName} className="h-9 text-xs">Search</Button>
                  <UploadExcelBtn onChange={handleRateUpload} />
                  <Button type="button" variant="destructive" size="sm" onClick={handleDeleteRates} disabled={!rateServiceName || !rateVendorName || !rates || rates.length === 0} className="h-9 text-xs">
                    <Trash2 className="w-3.5 h-3.5 mr-1.5" />Delete All
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {ratesLoading && <p className="text-center text-xs text-muted-foreground py-6">Loading rates...</p>}

              {!ratesLoading && rates && rates.length > 0 && (
                <div className="space-y-3">
                  <div className="overflow-x-auto border border-border rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>{["Zone", "Weight (kg)", "Price", "Service", "Doc Type"].map((h) => <th key={h} className="px-4 py-2.5 font-semibold border-b border-border">{h}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {rates.map((r, idx) => (
                          <tr key={idx} className="hover:bg-muted/40">
                            <td className="px-4 py-2 font-semibold">{r.zone}</td>
                            <td className="px-4 py-2 tabular-nums">{r.weight}</td>
                            <td className="px-4 py-2 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{r.price}</td>
                            <td className="px-4 py-2">{r.service}</td>
                            <td className="px-4 py-2 text-muted-foreground">{r.docType}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <TablePagination page={ratePage} totalPages={rateTotalPages} total={rateTotal} pageSize={10} onPageChange={(p) => rateServiceName && void fetchRates(rateVendorName, rateServiceName, p, rateSearch)} showPageSize={false} entityName="entries" />
                </div>
              )}

              {!ratesLoading && rateServiceName && rateVendorName && rates?.length === 0 && (
                <p className="text-center text-xs text-muted-foreground py-4">No rates found for {rateVendorName} - {rateServiceName}.</p>
              )}

              <div className="pt-4 border-t border-border space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Available Rate Lists ({totalRateListsCount})</h3>
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input value={rateListSearch} onChange={(e) => setRateListSearch(e.target.value)} placeholder="Filter vendor, service, file..." className="pl-8 h-8 text-xs" />
                  </div>
                </div>
                {groupedRateLists.length === 0 ? (
                  <p className="text-center text-xs text-muted-foreground py-4">No matching rate lists found.</p>
                ) : (
                  <div className="space-y-4">
                    {groupedRateLists.map(({ vendor, items }) => (
                      <div key={vendor} className="border border-border rounded-xl p-3 bg-muted/20 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                          <h4 className="text-xs sm:text-sm font-semibold text-foreground">{vendor}</h4>
                          <Badge variant="outline" className="text-[11px]">{items.length} {items.length === 1 ? "service" : "services"}</Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                          {items.map(({ fileKey, fileInfo }) => {
                            const isSelected = rateVendorName === fileInfo.vendor && rateServiceName === fileInfo.service;
                            return (
                              <button
                                key={fileKey} type="button"
                                onClick={() => {
                                  setRateVendorName(fileInfo.vendor); setRateServiceName(fileInfo.service);
                                  const vObj = vendors.find((v) => v.name === fileInfo.vendor);
                                  if (vObj) setRateVendorId(vObj.id);
                                  filterRateServicesByVendor(fileInfo.vendor);
                                  setRateServiceId(fileInfo.service);
                                }}
                                className={`w-full text-left p-2.5 rounded-xl border bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 transition-all cursor-pointer flex items-start justify-between gap-2 ${isSelected ? "ring-2 ring-blue-600" : ""}`}
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-xs text-foreground truncate">{fileInfo.service}</p>
                                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate mt-0.5 inline-flex items-center gap-1 max-w-full">
                                    <FileSpreadsheet className="w-3 h-3 shrink-0" /><span className="truncate">{fileInfo.fileName}</span>
                                  </p>
                                </div>
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
