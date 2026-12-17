"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  ArrowLeft,
  CheckCircle2,
  DollarSign,
  Download,
  FileSpreadsheet,
  Globe,
  Layers,
  Paperclip,
  PlusCircle,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { TablePagination } from "@/components/TablePagination";
import { usePermissions } from "@/components/PermissionContext";

type ZoneRow = {
  code?: string;
  country?: string;
  zone?: string;
  phoneCode?: string;
  uploadedAt?: string;
  filename?: string;
};

type RateRow = {
  zone?: string;
  weight?: number | string;
  price?: number | string;
  service?: string;
  docType?: string;
};

type UploadedRateFile = {
  fileName: string;
  vendor: string;
  service: string;
};

export function ZonesAndRatesManager({
  defaultTab = "zones",
}: {
  defaultTab?: "zones" | "rates";
}) {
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
    if (canManageZones) return "zones";
    return "rates";
  }, [searchParams, defaultTab, canManageZones, canManageRates]);

  const [activeTab, setActiveTab] = useState<"zones" | "rates">(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // ================= ZONES STATE =================
  const [zoneServiceId, setZoneServiceId] = useState<string>("");
  const [zoneServiceName, setZoneServiceName] = useState<string>("");
  const [zones, setZones] = useState<ZoneRow[] | null>(null);
  const [zoneSearch, setZoneSearch] = useState("");
  const [zoneServiceFilter, setZoneServiceFilter] = useState<"all" | "uploaded" | "pending">("all");
  const [zoneServiceSearch, setZoneServiceSearch] = useState("");
  const [zoneFormattedTime, setZoneFormattedTime] = useState<string>("");
  const [zoneSort, setZoneSort] = useState<{ key: keyof ZoneRow; direction: "asc" | "desc" } | null>(null);
  const [serviceModes, setServiceModes] = useState<{ id: string; name: string }[]>([]);
  const [availableZones, setAvailableZones] = useState<
    Record<string, { filename: string; uploadedAt: string }>
  >({});
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zonePage, setZonePage] = useState(1);
  const [zonePageSize, setZonePageSize] = useState(25);

  // ================= RATES STATE =================
  const [rateVendorId, setRateVendorId] = useState<string>("");
  const [rateVendorName, setRateVendorName] = useState<string>("");
  const [rateServiceId, setRateServiceId] = useState<string>("");
  const [rateServiceName, setRateServiceName] = useState<string>("");
  const [rates, setRates] = useState<RateRow[] | null>(null);
  const [rateSearch, setRateSearch] = useState("");
  const [rateListSearch, setRateListSearch] = useState("");
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [allVendorServices, setAllVendorServices] = useState<any[]>([]);
  const [rateServices, setRateServices] = useState<{ id: string; name: string }[]>([]);
  const [uploadedRateFiles, setUploadedRateFiles] = useState<Record<string, UploadedRateFile>>({});
  const [ratePage, setRatePage] = useState(1);
  const [rateTotalPages, setRateTotalPages] = useState(0);
  const [rateTotal, setRateTotal] = useState(0);
  const [ratesLoading, setRatesLoading] = useState(false);

  // ================= INITIAL LOAD =================
  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [servicesRes, zonesAvailRes, vendorRes, vendorServiceRes, filenamesRes] =
          await Promise.all([
            fetch("/api/settings/serviceMode"),
            fetch("/api/zones/available"),
            fetch("/api/rate-vendor"),
            fetch("/api/settings/vendorService"),
            fetch("/api/filenames"),
          ]);

        const servicesData = await servicesRes.json().catch(() => []);
        if (Array.isArray(servicesData)) {
          setServiceModes(
            [...servicesData].sort((a, b) =>
              (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" })
            )
          );
        }

        const zonesAvailData = await zonesAvailRes.json().catch(() => null);
        if (zonesAvailData?.success && Array.isArray(zonesAvailData.data)) {
          const map: Record<string, { filename: string; uploadedAt: string }> = {};
          for (const z of zonesAvailData.data) {
            if (z?.service) {
              map[String(z.service).toLowerCase()] = {
                filename: z.filename,
                uploadedAt: z.uploadedAt,
              };
            }
          }
          setAvailableZones(map);
        }

        const vendorData = await vendorRes.json().catch(() => []);
        if (Array.isArray(vendorData)) {
          setVendors(
            vendorData
              .map((v: any) => ({ id: String(v.id), name: v.CompanyName }))
              .sort((a, b) =>
                (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" })
              )
          );
        }

        const vsData = await vendorServiceRes.json().catch(() => []);
        if (Array.isArray(vsData)) {
          setAllVendorServices(vsData);
          const unique = new Map<string, { id: string; name: string }>();
          for (const item of vsData) {
            if (item?.service && !unique.has(item.service)) {
              unique.set(item.service, { id: item.service, name: item.service });
            }
          }
          setRateServices(
            Array.from(unique.values()).sort((a, b) =>
              (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" })
            )
          );
        }

        const fnData = await filenamesRes.json().catch(() => null);
        if (fnData?.success && Array.isArray(fnData.data)) {
          const filesMap: Record<string, UploadedRateFile> = {};
          for (const f of fnData.data) {
            const key = `${f.vendor}-${f.service}`;
            filesMap[key] = {
              fileName: f.filename,
              vendor: f.vendor,
              service: f.service,
            };
          }
          setUploadedRateFiles(filesMap);
        }
      } catch (err) {
        console.error("Failed to load zones & rate lists data", err);
      }
    };
    loadInitial();
  }, []);

  // ================= ZONES LOGIC =================
  const fetchZones = async (serviceName: string) => {
    setZonesLoading(true);
    try {
      const res = await fetch(`/api/zones?service=${encodeURIComponent(serviceName)}`);
      const result = await res.json();
      if (result.success && Array.isArray(result.data) && result.data.length > 0) {
        const rawTime = String(result.data[0].uploadedAt || "").replace(/Z$/, "");
        const formatted = rawTime
          ? new Date(rawTime).toLocaleString("en-PK", {
              timeZone: "Asia/Karachi",
              hour12: true,
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "";
        setZones(result.data);
        setZoneFormattedTime(formatted);
      } else {
        setZones([]);
        setZoneFormattedTime("");
      }
    } catch {
      setZones([]);
      setZoneFormattedTime("");
    } finally {
      setZonesLoading(false);
    }
  };

  useEffect(() => {
    if (zoneServiceName) {
      setZonePage(1);
      fetchZones(zoneServiceName);
    }
  }, [zoneServiceName]);

  const handleZoneUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !zoneServiceName) {
      toast.error("Please select a service and upload an Excel file.");
      return;
    }
    const formData = new FormData();
    formData.append("file", file);
    formData.append("service", zoneServiceName);

    const res = await fetch("/api/zones", { method: "POST", body: formData });
    const result = await res.json();
    if (result.success) {
      toast.success(`Zone list uploaded for ${zoneServiceName}!`);
      fetchZones(zoneServiceName);
      setAvailableZones((prev) => ({
        ...prev,
        [zoneServiceName.toLowerCase()]: {
          filename: result.filename || file.name,
          uploadedAt: new Date().toISOString(),
        },
      }));
    } else {
      toast.error(result.message || "Zone upload failed");
    }
  };

  const handleDeleteZones = async () => {
    if (!zoneServiceName) {
      toast.error("Please select a service first");
      return;
    }
    if (
      !window.confirm(
        `Delete all zone data for "${zoneServiceName}"? This action cannot be undone.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/zones?service=${encodeURIComponent(zoneServiceName)}`, {
        method: "DELETE",
      });
      const result = await res.json();
      if (result.success) {
        toast.success(`Deleted all zones for "${zoneServiceName}"`);
        setZones([]);
        setZoneFormattedTime("");
        setZoneSearch("");
        setAvailableZones((prev) => {
          const next = { ...prev };
          delete next[zoneServiceName.toLowerCase()];
          return next;
        });
      } else {
        toast.error(result.message || "Failed to delete zones");
      }
    } catch {
      toast.error("Failed to delete zones");
    }
  };

  const handleDownloadZoneFile = async (filename: string) => {
    if (!filename || filename === "Unknown") {
      toast.error("No file available for download");
      return;
    }
    try {
      const res = await fetch(
        `/api/download-file?filename=${encodeURIComponent(filename)}&service=${encodeURIComponent(zoneServiceName)}`
      );
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("File downloaded");
    } catch {
      toast.error("Failed to download file");
    }
  };

  const filteredZones = useMemo(() => {
    const base = zones || [];
    const term = zoneSearch.trim().toLowerCase();
    const matched = term
      ? base.filter(
          (z) =>
            z.zone?.toLowerCase().includes(term) ||
            z.country?.toLowerCase().includes(term) ||
            z.code?.toLowerCase().includes(term) ||
            z.phoneCode?.toLowerCase().includes(term)
        )
      : base;

    if (!zoneSort) return matched;
    return [...matched].sort((a, b) => {
      const av = String(a[zoneSort.key] ?? "");
      const bv = String(b[zoneSort.key] ?? "");
      return zoneSort.direction === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [zones, zoneSearch, zoneSort]);

  useEffect(() => {
    setZonePage(1);
  }, [zoneSearch, zoneSort]);

  const zoneTotalPages = Math.max(1, Math.ceil(filteredZones.length / zonePageSize));
  const safeZonePage = Math.min(zonePage, zoneTotalPages);
  const paginatedZones = filteredZones.slice(
    (safeZonePage - 1) * zonePageSize,
    safeZonePage * zonePageSize
  );

  const filteredServiceCards = useMemo(() => {
    const q = zoneServiceSearch.trim().toLowerCase();
    return serviceModes.filter((s) => {
      const hasZones = Boolean(availableZones[s.name.toLowerCase()]);
      if (zoneServiceFilter === "uploaded" && !hasZones) return false;
      if (zoneServiceFilter === "pending" && hasZones) return false;
      if (q && !s.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [serviceModes, availableZones, zoneServiceFilter, zoneServiceSearch]);

  const uploadedZoneCount = useMemo(
    () => serviceModes.filter((s) => Boolean(availableZones[s.name.toLowerCase()])).length,
    [serviceModes, availableZones]
  );

  // ================= RATES LOGIC =================
  const filterRateServicesByVendor = (vendorName: string) => {
    const rows = vendorName
      ? allVendorServices.filter((item) => item.vendor === vendorName)
      : allVendorServices;
    const unique = new Map<string, { id: string; name: string }>();
    for (const item of rows) {
      if (item?.service && !unique.has(item.service)) {
        unique.set(item.service, { id: item.service, name: item.service });
      }
    }
    setRateServices(
      Array.from(unique.values()).sort((a, b) =>
        (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" })
      )
    );
  };

  const fetchRates = async (
    vendorName: string,
    serviceName: string,
    page: number = 1,
    searchTerm: string = ""
  ) => {
    setRatesLoading(true);
    try {
      const params = new URLSearchParams({
        service: serviceName,
        page: page.toString(),
        limit: "10",
        ...(searchTerm ? { search: searchTerm } : {}),
        ...(vendorName ? { vendor: vendorName } : {}),
      });
      const res = await fetch(`/api/rates?${params}`);
      const result = await res.json();
      if (result.success) {
        setRates(result.data);
        setRateTotal(result.total);
        setRateTotalPages(result.totalPages);
        setRatePage(result.page);
      } else {
        setRates([]);
        setRateTotal(0);
        setRateTotalPages(0);
      }
    } catch {
      setRates([]);
      setRateTotal(0);
      setRateTotalPages(0);
    } finally {
      setRatesLoading(false);
    }
  };

  useEffect(() => {
    if (rateServiceName) {
      fetchRates(rateVendorName, rateServiceName, 1, rateSearch);
    }
  }, [rateVendorName, rateServiceName]);

  const handleRateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !rateServiceName) {
      toast.error("Please select a service and upload a file.");
      return;
    }
    if (!rateVendorName) {
      toast.error("Please select a vendor to upload rates for.");
      return;
    }
    const formData = new FormData();
    formData.append("file", file);
    formData.append("vendor", rateVendorName);
    formData.append("service", rateServiceName);

    const res = await fetch("/api/rates", { method: "POST", body: formData });
    const result = await res.json();
    if (result.success) {
      toast.success(`Rate list uploaded for ${rateVendorName} - ${rateServiceName}!`);
      const fileKey = `${rateVendorName}-${rateServiceName}`;
      setUploadedRateFiles((prev) => ({
        ...prev,
        [fileKey]: {
          fileName: file.name,
          vendor: rateVendorName,
          service: rateServiceName,
        },
      }));
      fetchRates(rateVendorName, rateServiceName, 1, rateSearch);
    } else {
      toast.error(result.message || "Rate upload failed");
    }
  };

  const handleDeleteRates = async () => {
    if (!rateServiceName || !rateVendorName) {
      toast.error("Please select both a vendor and a service.");
      return;
    }
    if (
      !window.confirm(
        `Delete all rates for ${rateVendorName} - ${rateServiceName}? This action cannot be undone.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch("/api/rates", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendor: rateVendorName, service: rateServiceName }),
      });
      const result = await res.json();
      if (result.success) {
        toast.success(`Deleted rates for ${rateVendorName} - ${rateServiceName}`);
        setRates([]);
        setRateTotal(0);
        setRateTotalPages(0);
        setRatePage(1);
        const fileKey = `${rateVendorName}-${rateServiceName}`;
        setUploadedRateFiles((prev) => {
          const next = { ...prev };
          delete next[fileKey];
          return next;
        });
      } else {
        toast.error(result.message || "Failed to delete rates");
      }
    } catch {
      toast.error("Failed to delete rates");
    }
  };

  const groupedRateLists = useMemo(() => {
    const q = rateListSearch.trim().toLowerCase();
    const byVendor: Record<string, Array<{ fileKey: string; fileInfo: UploadedRateFile }>> = {};
    for (const [fileKey, fileInfo] of Object.entries(uploadedRateFiles)) {
      if (
        q &&
        !fileInfo.vendor.toLowerCase().includes(q) &&
        !fileInfo.service.toLowerCase().includes(q) &&
        !fileInfo.fileName.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!byVendor[fileInfo.vendor]) byVendor[fileInfo.vendor] = [];
      byVendor[fileInfo.vendor].push({ fileKey, fileInfo });
    }
    return Object.keys(byVendor)
      .sort((a, b) => a.localeCompare(b))
      .map((vendor) => ({
        vendor,
        items: byVendor[vendor].sort((a, b) =>
          (a.fileInfo.service || "").localeCompare(b.fileInfo.service || "", undefined, {
            sensitivity: "base",
          })
        ),
      }));
  }, [uploadedRateFiles, rateListSearch]);

  const totalRateListsCount = Object.keys(uploadedRateFiles).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full min-w-0 max-w-full bg-gray-50/60 dark:bg-zinc-950 min-h-[calc(100vh-64px)]">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header + Summary Badges */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => router.back()}
              className="h-9 w-9 rounded-lg shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-600" />
                Zones &amp; Rate Lists
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Manage carrier service zones and vendor pricing tables in one scalable workspace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="px-3 py-1 text-xs font-semibold gap-1.5">
              <Globe className="w-3.5 h-3.5 text-emerald-600" />
              Zones: {uploadedZoneCount} / {serviceModes.length} Services
            </Badge>
            <Badge variant="secondary" className="px-3 py-1 text-xs font-semibold gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-blue-600" />
              Rate Lists: {totalRateListsCount} Uploaded
            </Badge>
          </div>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="inline-flex items-center rounded-xl border border-border bg-card p-1 shadow-xs">
          {canManageZones && (
            <button
              type="button"
              onClick={() => setActiveTab("zones")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "zones"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>Company Zones</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  activeTab === "zones" ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {uploadedZoneCount}
              </span>
            </button>
          )}
          {canManageRates && (
            <button
              type="button"
              onClick={() => setActiveTab("rates")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === "rates"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <DollarSign className="w-4 h-4" />
              <span>Vendor Rate Lists</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  activeTab === "rates" ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {totalRateListsCount}
              </span>
            </button>
          )}
        </div>

        {/* ================= TAB 1: ZONES ================= */}
        {activeTab === "zones" && canManageZones && (
          <div className="space-y-5">
            {/* Controls Card */}
            <Card className="border border-border shadow-xs rounded-2xl">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-semibold">Zone Controls</CardTitle>
                    <CardDescription className="text-xs">
                      Select a service below or from the grid to view, search, upload, or delete zone mappings.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={zoneServiceId}
                      onValueChange={(val) => {
                        setZoneServiceId(val);
                        const found = serviceModes.find((s) => s.id === val);
                        if (found) setZoneServiceName(found.name);
                        setZoneSearch("");
                      }}
                    >
                      <SelectTrigger className="w-48 h-9 text-xs">
                        <SelectValue placeholder="Choose a Service" />
                      </SelectTrigger>
                      <SelectContent>
                        {serviceModes.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <div className="relative w-56">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={zoneSearch}
                        onChange={(e) => setZoneSearch(e.target.value)}
                        placeholder="Search zone, country, code..."
                        className="pl-8 h-9 text-xs"
                      />
                    </div>

                    <label className="cursor-pointer inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 h-9 rounded-lg text-xs font-semibold shadow-xs transition-colors">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Upload Excel</span>
                      <input type="file" accept=".xlsx,.xls" onChange={handleZoneUpload} hidden />
                    </label>

                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={handleDeleteZones}
                      disabled={!zoneServiceName || !zones || zones.length === 0}
                      className="h-9 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Delete All
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4">
                {/* Selected Service Banner + Stats */}
                {zoneServiceName && zones && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-blue-950 dark:text-blue-100">
                            {zoneServiceName}
                          </span>
                          {zones[0]?.filename && (
                            <button
                              type="button"
                              onClick={() => handleDownloadZoneFile(zones[0].filename || "")}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              {zones[0].filename}
                            </button>
                          )}
                        </div>
                        {zoneFormattedTime && (
                          <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                            Uploaded: {zoneFormattedTime}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <div className="text-center">
                          <div className="font-bold text-sm text-blue-950 dark:text-blue-100 tabular-nums">
                            {zones.length}
                          </div>
                          <div className="text-[11px] text-blue-700 dark:text-blue-300">Countries</div>
                        </div>
                        <div className="text-center">
                          <div className="font-bold text-sm text-blue-950 dark:text-blue-100 tabular-nums">
                            {new Set(zones.map((z) => z.zone)).size}
                          </div>
                          <div className="text-[11px] text-blue-700 dark:text-blue-300">Unique Zones</div>
                        </div>
                        <div className="text-center">
                          <div className="font-bold text-sm text-blue-950 dark:text-blue-100 tabular-nums">
                            {zones.filter((z) => z.phoneCode && z.phoneCode !== "").length}
                          </div>
                          <div className="text-[11px] text-blue-700 dark:text-blue-300">Phone Codes</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Paginated Zones Table */}
                {zonesLoading && (
                  <p className="text-center text-xs text-muted-foreground py-6">Loading zones...</p>
                )}

                {!zonesLoading && filteredZones.length > 0 && (
                  <div className="space-y-3">
                    <div className="overflow-x-auto border border-border rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-muted/60 text-muted-foreground">
                          <tr>
                            {(
                              [
                                { key: "code", label: "Code" },
                                { key: "country", label: "Country" },
                                { key: "zone", label: "Zone" },
                                { key: "phoneCode", label: "Phone Code" },
                              ] as const
                            ).map((col) => (
                              <th
                                key={col.key}
                                onClick={() =>
                                  setZoneSort((prev) =>
                                    prev && prev.key === col.key && prev.direction === "asc"
                                      ? { key: col.key, direction: "desc" }
                                      : { key: col.key, direction: "asc" }
                                  )
                                }
                                className="px-4 py-2.5 font-semibold border-b border-border cursor-pointer select-none hover:bg-muted"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {col.label}
                                  <span className="text-[10px] opacity-60">
                                    {zoneSort?.key === col.key
                                      ? zoneSort.direction === "asc"
                                        ? "▲"
                                        : "▼"
                                      : "⇅"}
                                  </span>
                                </span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {paginatedZones.map((z, idx) => (
                            <tr key={`${z.code}-${idx}`} className="hover:bg-muted/40">
                              <td className="px-4 py-2 font-mono font-semibold">{z.code}</td>
                              <td className="px-4 py-2">{z.country}</td>
                              <td className="px-4 py-2">
                                <Badge variant="outline" className="text-[11px]">
                                  {z.zone}
                                </Badge>
                              </td>
                              <td className="px-4 py-2 text-muted-foreground">
                                {z.phoneCode || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2.5">
                        <span>
                          Showing {(safeZonePage - 1) * zonePageSize + 1} to{" "}
                          {Math.min(safeZonePage * zonePageSize, filteredZones.length)} of{" "}
                          {filteredZones.length} countries
                        </span>
                        <Select
                          value={String(zonePageSize)}
                          onValueChange={(v) => {
                            setZonePageSize(Number(v));
                            setZonePage(1);
                          }}
                        >
                          <SelectTrigger className="h-8 w-24 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="10">10 / page</SelectItem>
                            <SelectItem value="25">25 / page</SelectItem>
                            <SelectItem value="50">50 / page</SelectItem>
                            <SelectItem value="100">100 / page</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={safeZonePage <= 1}
                          onClick={() => setZonePage((p) => Math.max(1, p - 1))}
                          className="h-8 px-2.5 text-xs"
                        >
                          <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                          Prev
                        </Button>
                        <span className="px-2 font-medium text-foreground tabular-nums">
                          Page {safeZonePage} of {zoneTotalPages}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={safeZonePage >= zoneTotalPages}
                          onClick={() => setZonePage((p) => Math.min(zoneTotalPages, p + 1))}
                          className="h-8 px-2.5 text-xs"
                        >
                          Next
                          <ChevronRight className="w-3.5 h-3.5 ml-1" />
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {!zonesLoading && zoneServiceName && zones?.length === 0 && (
                  <p className="text-center text-xs text-muted-foreground py-4">
                    No zones uploaded yet for {zoneServiceName}.
                  </p>
                )}

                {/* Scalable Available Services Grid */}
                <div className="pt-4 border-t border-border space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Available Services ({filteredServiceCards.length})
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-48">
                        <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <Input
                          value={zoneServiceSearch}
                          onChange={(e) => setZoneServiceSearch(e.target.value)}
                          placeholder="Filter services..."
                          className="pl-8 h-8 text-xs"
                        />
                      </div>
                      <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40 text-xs">
                        {(["all", "uploaded", "pending"] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setZoneServiceFilter(f)}
                            className={`px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer transition-colors ${
                              zoneServiceFilter === f
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                    {filteredServiceCards.map((service) => {
                      const hasZones = availableZones[service.name.toLowerCase()];
                      const isSelected = zoneServiceName === service.name;
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() => {
                            setZoneServiceId(service.id);
                            setZoneServiceName(service.name);
                            setZoneSearch("");
                          }}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                            hasZones
                              ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50"
                              : "bg-muted/30 border-border hover:bg-muted/60"
                          } ${isSelected ? "ring-2 ring-blue-600" : ""}`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-xs sm:text-sm text-foreground truncate">
                              {service.name}
                            </p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                hasZones
                                  ? "text-emerald-700 dark:text-emerald-400 font-medium"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {hasZones ? "Zones uploaded" : "No zones uploaded"}
                            </p>
                            {hasZones && (
                              <p className="text-[11px] text-emerald-600/90 dark:text-emerald-400/80 truncate mt-0.5">
                                {hasZones.filename}
                              </p>
                            )}
                          </div>
                          {hasZones ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <PlusCircle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ================= TAB 2: RATE LISTS ================= */}
        {activeTab === "rates" && canManageRates && (
          <div className="space-y-5">
            <Card className="border border-border shadow-xs rounded-2xl">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-semibold">Rate List Controls</CardTitle>
                    <CardDescription className="text-xs">
                      Select a vendor and service to browse, search, upload, or remove rate slabs.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={rateVendorId}
                      onValueChange={(val) => {
                        setRateVendorId(val);
                        const found = vendors.find((v) => v.id === val);
                        const vName = found?.name || "";
                        setRateVendorName(vName);
                        filterRateServicesByVendor(vName);
                        setRateSearch("");
                      }}
                    >
                      <SelectTrigger className="w-44 h-9 text-xs">
                        <SelectValue placeholder="Select Vendor" />
                      </SelectTrigger>
                      <SelectContent>
                        {vendors.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={rateServiceId}
                      onValueChange={(val) => {
                        setRateServiceId(val);
                        const found = rateServices.find((s) => s.id === val);
                        setRateServiceName(found?.name || val);
                        setRateSearch("");
                      }}
                    >
                      <SelectTrigger className="w-44 h-9 text-xs">
                        <SelectValue placeholder="Select Service" />
                      </SelectTrigger>
                      <SelectContent>
                        {rateServices.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <div className="relative w-52">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={rateSearch}
                        onChange={(e) => setRateSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && rateServiceName) {
                            fetchRates(rateVendorName, rateServiceName, 1, rateSearch);
                          }
                        }}
                        placeholder="Weight, Zone, Price..."
                        className="pl-8 h-9 text-xs"
                      />
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        rateServiceName && fetchRates(rateVendorName, rateServiceName, 1, rateSearch)
                      }
                      disabled={!rateServiceName}
                      className="h-9 text-xs"
                    >
                      Search
                    </Button>

                    <label className="cursor-pointer inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 h-9 rounded-lg text-xs font-semibold shadow-xs transition-colors">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Upload Excel</span>
                      <input type="file" accept=".xlsx,.xls" onChange={handleRateUpload} hidden />
                    </label>

                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={handleDeleteRates}
                      disabled={!rateServiceName || !rateVendorName || !rates || rates.length === 0}
                      className="h-9 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Delete All
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-4">
                {ratesLoading && (
                  <p className="text-center text-xs text-muted-foreground py-6">Loading rates...</p>
                )}

                {!ratesLoading && rates && rates.length > 0 && (
                  <div className="space-y-3">
                    <div className="overflow-x-auto border border-border rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-muted/60 text-muted-foreground">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold border-b border-border">Zone</th>
                            <th className="px-4 py-2.5 font-semibold border-b border-border">Weight (kg)</th>
                            <th className="px-4 py-2.5 font-semibold border-b border-border">Price</th>
                            <th className="px-4 py-2.5 font-semibold border-b border-border">Service</th>
                            <th className="px-4 py-2.5 font-semibold border-b border-border">Doc Type</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {rates.map((r, idx) => (
                            <tr key={idx} className="hover:bg-muted/40">
                              <td className="px-4 py-2 font-semibold">{r.zone}</td>
                              <td className="px-4 py-2 tabular-nums">{r.weight}</td>
                              <td className="px-4 py-2 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                {r.price}
                              </td>
                              <td className="px-4 py-2">{r.service}</td>
                              <td className="px-4 py-2 text-muted-foreground">{r.docType}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <TablePagination
                      page={ratePage}
                      totalPages={rateTotalPages}
                      total={rateTotal}
                      pageSize={10}
                      onPageChange={(p) =>
                        rateServiceName && fetchRates(rateVendorName, rateServiceName, p, rateSearch)
                      }
                      showPageSize={false}
                      entityName="entries"
                    />
                  </div>
                )}

                {!ratesLoading && rateServiceName && rateVendorName && rates?.length === 0 && (
                  <p className="text-center text-xs text-muted-foreground py-4">
                    No rates found for {rateVendorName} - {rateServiceName}.
                  </p>
                )}

                {/* Scalable Available Rate Lists Grouped by Vendor */}
                <div className="pt-4 border-t border-border space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Available Rate Lists ({totalRateListsCount})
                    </h3>
                    <div className="relative w-56">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <Input
                        value={rateListSearch}
                        onChange={(e) => setRateListSearch(e.target.value)}
                        placeholder="Filter vendor, service, file..."
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                  </div>

                  {groupedRateLists.length === 0 ? (
                    <p className="text-center text-xs text-muted-foreground py-4">
                      No matching rate lists found.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {groupedRateLists.map(({ vendor, items }) => (
                        <div
                          key={vendor}
                          className="border border-border rounded-xl p-3 bg-muted/20 space-y-2.5"
                        >
                          <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                            <h4 className="text-xs sm:text-sm font-semibold text-foreground">
                              {vendor}
                            </h4>
                            <Badge variant="outline" className="text-[11px]">
                              {items.length} {items.length === 1 ? "service" : "services"}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                            {items.map(({ fileKey, fileInfo }) => {
                              const isSelected =
                                rateVendorName === fileInfo.vendor &&
                                rateServiceName === fileInfo.service;
                              return (
                                <button
                                  key={fileKey}
                                  type="button"
                                  onClick={() => {
                                    setRateVendorName(fileInfo.vendor);
                                    setRateServiceName(fileInfo.service);
                                    const vObj = vendors.find((v) => v.name === fileInfo.vendor);
                                    if (vObj) setRateVendorId(vObj.id);
                                    filterRateServicesByVendor(fileInfo.vendor);
                                    setRateServiceId(fileInfo.service);
                                  }}
                                  className={`w-full text-left p-2.5 rounded-xl border bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 transition-all cursor-pointer flex items-start justify-between gap-2 ${
                                    isSelected ? "ring-2 ring-blue-600" : ""
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-xs text-foreground truncate">
                                      {fileInfo.service}
                                    </p>
                                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate mt-0.5 inline-flex items-center gap-1 max-w-full">
                                      <FileSpreadsheet className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{fileInfo.fileName}</span>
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
          </div>
        )}
      </div>
    </div>
  );
}
