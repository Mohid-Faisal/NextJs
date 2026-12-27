"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CheckCircle2,
  Database,
  Download,
  Edit,
  FileSpreadsheet,
  Globe,
  MapPin,
  Plane,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { CountryFlagImg } from "@/components/ui/country-flag-img";
import { findCountryByName } from "@/components/ui/location-pickers";
import { useDebouncedValue } from "@/lib/DebounceSearch";
import {
  classifyEntryType,
  entryTypeLabel,
  escapeCsvCell,
} from "@/lib/remoteAreas/remoteAreaUtils";
import {
  type RemoteAreaCheckResult,
  type RemoteAreaEntry,
  type RemoteAreaStatsPayload,
  formatNumber,
  formatUploadedAt,
} from "./remoteAreaTypes";

const ChartSkeleton = ({ heightClass = "h-[210px]" }: { heightClass?: string }) => (
  <div className={`w-full ${heightClass} rounded-lg bg-slate-100/80 dark:bg-zinc-800/50 animate-pulse`} />
);

const CarrierDistributionChart = dynamic(
  () => import("./RemoteAreaCharts").then((m) => m.CarrierDistributionChart),
  { ssr: false, loading: () => <ChartSkeleton heightClass="h-[250px]" /> }
);
const TopCountriesChart = dynamic(
  () => import("./RemoteAreaCharts").then((m) => m.TopCountriesChart),
  { ssr: false, loading: () => <ChartSkeleton heightClass="h-[250px]" /> }
);
const EntryTypeDonut = dynamic(
  () => import("./RemoteAreaCharts").then((m) => m.EntryTypeDonut),
  { ssr: false, loading: () => <ChartSkeleton heightClass="h-[200px]" /> }
);
const CountryFlagSelect = dynamic(
  () => import("@/components/ui/location-pickers").then((m) => m.CountryFlagSelect),
  {
    ssr: false,
    loading: () => (
      <div className="h-9 w-full rounded-md border border-input bg-background animate-pulse" />
    ),
  }
);

type SortField = "company" | "country" | "iataCode" | "low" | "high" | "city" | "uploadedAt";

export default function RemoteAreaConfigView() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("catalog");

  // Server stats & carrier overview
  const [statsPayload, setStatsPayload] = useState<RemoteAreaStatsPayload | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // Server-paginated catalog state
  const [rows, setRows] = useState<RemoteAreaEntry[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [rowsLoading, setRowsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(25);

  const [carrierFilter, setCarrierFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [entryTypeFilter, setEntryTypeFilter] = useState<"all" | "postal" | "city">("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortField, setSortField] = useState<SortField>("uploadedAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Add / Edit modal state
  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RemoteAreaEntry | null>(null);
  const [ruleForm, setRuleForm] = useState({
    company: "",
    country: "",
    iataCode: "",
    low: "",
    high: "",
    city: "",
  });
  const [savingRule, setSavingRule] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "entry"; entry: RemoteAreaEntry }
    | { kind: "company"; company: string }
    | { kind: "all" }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  // Import center state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [companyOverride, setCompanyOverride] = useState("");
  const [uploadMode, setUploadMode] = useState<"replace" | "append">("replace");
  const [uploading, setUploading] = useState(false);
  const [lastImportResult, setLastImportResult] = useState<{
    message: string;
    count: number;
    filename: string;
    companies: string[];
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Live tester state
  const [testCountry, setTestCountry] = useState("");
  const [testCity, setTestCity] = useState("");
  const [testPostal, setTestPostal] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<RemoteAreaCheckResult | null>(null);

  const statsAbortRef = useRef<AbortController | null>(null);
  const rowsAbortRef = useRef<AbortController | null>(null);
  const statsGenRef = useRef(0);
  const rowsGenRef = useRef(0);

  const fetchStats = useCallback(async () => {
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    const gen = ++statsGenRef.current;
    setStatsLoading(true);
    try {
      const res = await fetch("/api/remote-areas/stats", {
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await res.json();
      if (gen !== statsGenRef.current) return;
      if (json.success) {
        setStatsPayload(json as RemoteAreaStatsPayload);
      } else {
        setStatsPayload(null);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (gen === statsGenRef.current) setStatsPayload(null);
    } finally {
      if (gen === statsGenRef.current) setStatsLoading(false);
    }
  }, []);

  const fetchRows = useCallback(async () => {
    rowsAbortRef.current?.abort();
    const controller = new AbortController();
    rowsAbortRef.current = controller;
    const gen = ++rowsGenRef.current;
    setRowsLoading(true);
    try {
      const numericLimit = pageSize === "all" ? 200 : pageSize;
      const params = new URLSearchParams({
        paginated: "true",
        page: String(page),
        limit: String(numericLimit),
        sortField,
        sortOrder,
      });
      if (carrierFilter !== "all") params.set("company", carrierFilter);
      if (countryFilter !== "all") params.set("country", countryFilter);
      if (entryTypeFilter !== "all") params.set("entryType", entryTypeFilter);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(`/api/remote-areas?${params}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await res.json();
      if (gen !== rowsGenRef.current) return;
      if (json.success) {
        setRows(json.data || []);
        setTotalRows(Number(json.total || 0));
        setTotalPages(Math.max(1, Number(json.totalPages || 1)));
      } else {
        setRows([]);
        setTotalRows(0);
        setTotalPages(1);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (gen === rowsGenRef.current) {
        setRows([]);
        setTotalRows(0);
        setTotalPages(1);
      }
    } finally {
      if (gen === rowsGenRef.current) setRowsLoading(false);
    }
  }, [page, pageSize, carrierFilter, countryFilter, entryTypeFilter, debouncedSearch, sortField, sortOrder]);

  useEffect(() => {
    return () => {
      statsAbortRef.current?.abort();
      rowsAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    setPage(1);
  }, [carrierFilter, countryFilter, entryTypeFilter, debouncedSearch, sortField, sortOrder]);

  const handleRefreshAll = () => {
    fetchStats();
    fetchRows();
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortOrder === "asc" ? (
      <ArrowUp className="w-3 h-3 text-indigo-600" />
    ) : (
      <ArrowDown className="w-3 h-3 text-indigo-600" />
    );
  };

  const openAddDialog = () => {
    setEditingRule(null);
    setRuleForm({
      company: carrierFilter !== "all" ? carrierFilter : "",
      country: countryFilter !== "all" ? countryFilter : "",
      iataCode: "",
      low: "",
      high: "",
      city: "",
    });
    setRuleDialogOpen(true);
  };

  const openEditDialog = (entry: RemoteAreaEntry) => {
    setEditingRule(entry);
    setRuleForm({
      company: entry.company || "",
      country: entry.country || "",
      iataCode: entry.iataCode || "",
      low: entry.low === "0" ? "" : entry.low || "",
      high: entry.high === "0" ? "" : entry.high || "",
      city: entry.city || "",
    });
    setRuleDialogOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRule(true);
    try {
      const url = editingRule
        ? `/api/remote-areas/entries/${editingRule.id}`
        : "/api/remote-areas/entries";
      const method = editingRule ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ruleForm),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Failed to save rule");
        return;
      }
      toast.success(editingRule ? "Remote area rule updated" : "Remote area rule added");
      setRuleDialogOpen(false);
      handleRefreshAll();
    } catch {
      toast.error("Failed to save rule");
    } finally {
      setSavingRule(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      let url = "/api/remote-areas";
      if (deleteTarget.kind === "entry") {
        url = `/api/remote-areas/entries/${deleteTarget.entry.id}`;
      } else if (deleteTarget.kind === "company") {
        url = `/api/remote-areas?company=${encodeURIComponent(deleteTarget.company)}`;
      }
      const res = await fetch(url, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Delete failed");
        return;
      }
      toast.success(json.message || "Deleted successfully");
      if (deleteTarget.kind === "company" && carrierFilter === deleteTarget.company) {
        setCarrierFilter("all");
      } else if (deleteTarget.kind === "all") {
        setCarrierFilter("all");
        setCountryFilter("all");
        setSearch("");
      }
      setDeleteTarget(null);
      handleRefreshAll();
    } catch {
      toast.error("Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = (overrideCompany?: string) => {
    const params = new URLSearchParams();
    const targetCompany = overrideCompany ?? (carrierFilter !== "all" ? carrierFilter : "");
    if (targetCompany) params.set("company", targetCompany);
    if (!overrideCompany && countryFilter !== "all") params.set("country", countryFilter);
    if (!overrideCompany && entryTypeFilter !== "all") params.set("entryType", entryTypeFilter);
    if (!overrideCompany && debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    window.location.href = `/api/remote-areas/export?${params}`;
    toast.success("Preparing CSV export...");
  };

  const handleDownloadTemplate = () => {
    const headers = ["Company", "Country", "IATA Code", "Low", "High", "City"];
    const sample = [
      ["DHL", "United States", "US", "99501", "99950", ""],
      ["FedEx", "United Kingdom", "GB", "HS1 2AA", "HS9 5ZZ", ""],
      ["UPS", "Pakistan", "PK", "0", "0", "Skardu"],
    ];
    const csv = [headers, ...sample]
      .map((r) => r.map(escapeCsvCell).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "remote_areas_template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Template downloaded");
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) {
      toast.error("Please select an Excel, CSV, or PDF file first.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      if (companyOverride.trim()) fd.append("companyOverride", companyOverride.trim());
      fd.append("mode", uploadMode);

      const res = await fetch("/api/remote-areas", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Upload failed");
        return;
      }
      toast.success(json.message || "Remote area catalog updated");
      setLastImportResult({
        message: json.message,
        count: Number(json.count || 0),
        filename: json.filename || selectedFile.name,
        companies: Array.isArray(json.companies) ? json.companies : [],
      });
      setSelectedFile(null);
      setCompanyOverride("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      handleRefreshAll();
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testCountry) {
      toast.error("Please select a country");
      return;
    }
    if (!testCity.trim() && !testPostal.trim()) {
      toast.error("Enter a city or postal code");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const params = new URLSearchParams({ country: testCountry });
      if (testCity.trim()) params.set("city", testCity.trim());
      if (testPostal.trim()) params.set("postalCode", testPostal.trim());
      const res = await fetch(`/api/remote-areas/check?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Check failed");
        return;
      }
      setTestResult(json as RemoteAreaCheckResult);
    } catch {
      toast.error("Failed to check remote area");
    } finally {
      setTesting(false);
    }
  };

  const s = statsPayload?.stats;
  const carriers = statsPayload?.carriers ?? [];
  const countriesList = statsPayload?.countriesList ?? [];

  return (
    <div className="p-2 sm:p-3 lg:p-4 w-full max-w-[1600px] mx-auto space-y-2.5 bg-white dark:bg-zinc-900 min-h-screen">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.back()}
            className="h-8 w-8 rounded-lg shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2 leading-tight">
              <MapPin className="w-5 h-5 text-blue-600" />
              Remote Area Configuration
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage carrier postal ranges, city rules, imports, and live destination verification.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {s?.lastUploadedAt && (
            <Badge variant="secondary" className="h-8 px-2.5 text-[11px] font-medium gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              Updated {formatUploadedAt(s.lastUploadedAt)}
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={statsLoading || rowsLoading}
            className="h-8 w-8 p-0 rounded-lg"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statsLoading || rowsLoading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleExportCsv()}
            disabled={!s || s.totalEntries === 0}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <Upload className="w-3.5 h-3.5 mr-1" />
            Export CSV
          </Button>
          <Button
            size="sm"
            onClick={openAddDialog}
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white"
          >
            <PlusCircle className="w-3.5 h-3.5 mr-1" />
            Add Rule
          </Button>
        </div>
      </div>

      {/* 5-Card Compact KPI Strip (exact full numbers) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Database className="w-3 h-3 text-indigo-600" /> Total Rules
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {statsLoading ? "…" : formatNumber(s?.totalEntries ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatNumber(s?.withPostal ?? 0)} postal · {formatNumber(s?.withCities ?? 0)} city
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Active Carriers
            </p>
            <p className="text-lg font-black text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
              {statsLoading ? "…" : formatNumber(s?.totalCarriers ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {carriers.slice(0, 3).map((c) => c.company).join(", ") || "None uploaded"}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Globe className="w-3 h-3 text-emerald-600" /> Countries
            </p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {statsLoading ? "…" : formatNumber(s?.totalCountries ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500">Covered territories</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Plane className="w-3 h-3 text-sky-600" /> IATA / Codes
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {statsLoading ? "…" : formatNumber(s?.totalIataCodes ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500">Unique zone codes</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs col-span-2 lg:col-span-1">
          <CardContent className="p-2.5 sm:px-3 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <FileSpreadsheet className="w-3 h-3 text-amber-600" /> Latest File
            </p>
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate mt-1.5" title={s?.latestFilename || "—"}>
              {s?.latestFilename || "—"}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {s?.lastUploadedAt ? formatUploadedAt(s.lastUploadedAt) : "No upload yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Full-Width Equal 4-Tab Workspace */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-2.5">
        <TabsList className="w-full h-auto grid grid-cols-2 sm:grid-cols-4 bg-slate-100 dark:bg-zinc-800/80 p-1 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 gap-1">
          <TabsTrigger value="catalog" className="w-full h-8 px-2 text-xs font-bold rounded-md">
            <Database className="w-3.5 h-3.5 mr-1.5 shrink-0" />
            <span className="truncate">Catalog ({formatNumber(s?.totalEntries ?? 0)})</span>
          </TabsTrigger>
          <TabsTrigger value="carriers" className="w-full h-8 px-2 text-xs font-bold rounded-md">
            <BarChart3 className="w-3.5 h-3.5 mr-1.5 shrink-0" />
            <span className="truncate">Carriers &amp; Coverage ({carriers.length})</span>
          </TabsTrigger>
          <TabsTrigger value="tester" className="w-full h-8 px-2 text-xs font-bold rounded-md">
            <Search className="w-3.5 h-3.5 mr-1.5 shrink-0" />
            <span className="truncate">Live Tester</span>
          </TabsTrigger>
          <TabsTrigger value="import" className="w-full h-8 px-2 text-xs font-bold rounded-md">
            <Download className="w-3.5 h-3.5 mr-1.5 shrink-0" />
            <span className="truncate">Import Center</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: SCALABLE SERVER-PAGINATED CATALOG */}
        <TabsContent value="catalog" className="space-y-2.5 mt-0">
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            {/* Toolbar */}
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search carrier, country, IATA, zip, city..."
                    className="h-8 pl-8 text-xs rounded-lg"
                  />
                </div>

                <Select value={carrierFilter} onValueChange={setCarrierFilter}>
                  <SelectTrigger className="w-40 h-8 text-xs rounded-lg">
                    <SelectValue placeholder="All Carriers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Carriers</SelectItem>
                    {carriers.map((c) => (
                      <SelectItem key={c.company} value={c.company}>
                        {c.company} ({formatNumber(c.count)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={countryFilter} onValueChange={setCountryFilter}>
                  <SelectTrigger className="w-44 h-8 text-xs rounded-lg">
                    <SelectValue placeholder="All Countries" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="all">All Countries</SelectItem>
                    {countriesList.map((c) => {
                      const iso = findCountryByName(c)?.isoCode;
                      return (
                        <SelectItem key={c} value={c}>
                          <span className="inline-flex items-center gap-2">
                            {iso && (
                              <CountryFlagImg
                                isoCode={iso}
                                name={c}
                                className="w-4 h-2.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
                              />
                            )}
                            <span>{c}</span>
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>

                <Select
                  value={entryTypeFilter}
                  onValueChange={(v) => setEntryTypeFilter(v as "all" | "postal" | "city")}
                >
                  <SelectTrigger className="w-36 h-8 text-xs rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Rule Types</SelectItem>
                    <SelectItem value="postal">Postal Ranges</SelectItem>
                    <SelectItem value="city">City Rules</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-medium text-slate-500 mr-1 tabular-nums">
                  {formatNumber(totalRows)} matching
                </span>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!s || s.totalEntries === 0}
                  onClick={() =>
                    setDeleteTarget(
                      carrierFilter !== "all"
                        ? { kind: "company", company: carrierFilter }
                        : { kind: "all" }
                    )
                  }
                  className="h-8 px-2.5 text-xs rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  {carrierFilter !== "all" ? `Delete ${carrierFilter}` : "Delete All"}
                </Button>
              </div>
            </div>

            {/* Data Table */}
            <div className="overflow-x-auto">
              {rowsLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading remote area rules...
                </div>
              ) : rows.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <MapPin className="w-8 h-8 mx-auto text-slate-300 dark:text-zinc-600" />
                  <p className="text-xs text-slate-500">
                    {(s?.totalEntries ?? 0) > 0
                      ? "No remote area rules match your current filters."
                      : "No remote area data yet. Add a rule manually or import an Excel, CSV, or PDF file."}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Button size="sm" variant="outline" onClick={openAddDialog} className="h-8 text-xs">
                      <PlusCircle className="w-3.5 h-3.5 mr-1" /> Add Rule
                    </Button>
                    <Button size="sm" onClick={() => setActiveTab("import")} className="h-8 text-xs">
                      <Download className="w-3.5 h-3.5 mr-1" /> Import File
                    </Button>
                  </div>
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      {(
                        [
                          ["company", "Carrier"],
                          ["country", "Country"],
                          ["iataCode", "IATA"],
                          ["low", "Low"],
                          ["high", "High"],
                          ["city", "City"],
                        ] as Array<[SortField, string]>
                      ).map(([field, label]) => (
                        <th key={field} className="py-2 px-2.5 font-bold whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSort(field)}
                            className="inline-flex items-center gap-1 hover:text-indigo-600 cursor-pointer"
                          >
                            {label} {renderSortIcon(field)}
                          </button>
                        </th>
                      ))}
                      <th className="py-2 px-2.5 font-bold whitespace-nowrap">Type</th>
                      <th className="py-2 px-2.5 font-bold whitespace-nowrap">Source</th>
                      <th className="py-2 px-2.5 font-bold text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {rows.map((row) => {
                      const type = classifyEntryType(row);
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40">
                          <td className="py-1.5 px-2.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {row.company}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{row.country}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            {row.iataCode ? (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {row.iataCode}
                              </Badge>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                            {row.low && row.low !== "0" ? row.low : "—"}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                            {row.high && row.high !== "0" ? row.high : "—"}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                            {row.city || "—"}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <Badge variant="secondary" className="text-[10px] font-semibold">
                              {entryTypeLabel(type)}
                            </Badge>
                          </td>
                          <td className="py-1.5 px-2.5 text-[11px] text-slate-500 max-w-[160px] truncate" title={row.filename || ""}>
                            {row.filename || "Manual"}
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-slate-600 hover:text-indigo-600"
                                onClick={() => openEditDialog(row)}
                                title="Edit rule"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-slate-600 hover:text-rose-600"
                                onClick={() => setDeleteTarget({ kind: "entry", entry: row })}
                                title="Delete rule"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {totalRows > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={page}
                  totalPages={totalPages}
                  total={totalRows}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setPage(1);
                  }}
                  showAllOption={false}
                  pageSizeOptions={[10, 25, 50, 100]}
                  entityName="rules"
                />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 2: CARRIERS & COVERAGE ANALYTICS */}
        <TabsContent value="carriers" className="space-y-2.5 mt-0">
          {/* Equal 3-column analytics charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <CarrierDistributionChart carriers={carriers} />
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <TopCountriesChart countries={statsPayload?.topCountries ?? []} />
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <EntryTypeDonut entryTypes={statsPayload?.entryTypes ?? []} />
              </CardContent>
            </Card>
          </div>

          {/* Carrier Breakdown Cards */}
          {carriers.length === 0 ? (
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="py-10 text-center text-xs text-slate-400">
                No carrier remote-area catalogs uploaded yet.
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 items-stretch">
              {carriers.map((c) => (
                <Card key={c.company} className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
                  <CardContent className="p-3 flex flex-col justify-between gap-2.5 h-full">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {c.logo ? (
                          <div className="h-8 px-2 rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={c.logo} alt={c.company} className="h-4 w-auto object-contain" />
                          </div>
                        ) : (
                          <div className="h-8 w-8 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 font-black text-xs flex items-center justify-center shrink-0">
                            {c.company.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {c.company}
                          </h4>
                          <p className="text-[11px] text-slate-500 truncate" title={c.filename}>
                            {c.filename}
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="text-[10px] font-bold tabular-nums shrink-0">
                        {c.sharePct}% share
                      </Badge>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      {[
                        ["Rules", formatNumber(c.count)],
                        ["Countries", formatNumber(c.countries)],
                        ["Postal", formatNumber(c.postalRules)],
                        ["City", formatNumber(c.cityRules)],
                      ].map(([lbl, val]) => (
                        <div key={lbl} className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 py-1.5 px-1">
                          <p className="text-[9px] font-bold uppercase text-slate-400">{lbl}</p>
                          <p className="text-xs font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                            {val}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
                      <span className="text-[10px] text-slate-500 truncate">
                        {c.uploadedAt ? formatUploadedAt(c.uploadedAt) : "—"}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => {
                            setCarrierFilter(c.company);
                            setActiveTab("catalog");
                          }}
                        >
                          Filter
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => handleExportCsv(c.company)}
                        >
                          <Upload className="w-3 h-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          onClick={() => setDeleteTarget({ kind: "company", company: c.company })}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: LIVE SERVER-SIDE TESTER */}
        <TabsContent value="tester" className="space-y-2.5 mt-0">
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
            <CardContent className="p-3 sm:p-4 space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Instant Remote Area Verifier
                </h4>
                <p className="text-xs text-slate-500">
                  Server-side lookup scoped strictly to the selected country — validates ranges across all uploaded carriers in real time.
                </p>
              </div>

              <form onSubmit={handleRunTest} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className="md:col-span-4 space-y-1">
                  <Label className="text-xs">Country</Label>
                  <CountryFlagSelect
                    value={testCountry}
                    onValueChange={(v) => {
                      setTestCountry(v);
                      setTestResult(null);
                    }}
                    valueType="isoCode"
                    placeholder="Select country..."
                    triggerClassName="h-9 text-xs"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <Label className="text-xs">City (optional)</Label>
                  <Input
                    value={testCity}
                    onChange={(e) => { setTestCity(e.target.value); setTestResult(null); }}
                    placeholder="e.g. Skardu"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <Label className="text-xs">Postal / ZIP Code</Label>
                  <Input
                    value={testPostal}
                    onChange={(e) => { setTestPostal(e.target.value); setTestResult(null); }}
                    placeholder="e.g. 99501 or HS1 2AA"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button type="submit" disabled={testing} className="w-full h-9 text-xs font-bold bg-[#0057FF] hover:bg-[#0046CC] text-white">
                    {testing ? "Checking..." : "Check Now"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {testResult && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {testResult.carriers.map((c) => (
                  <Card
                    key={c.key}
                    className={`py-0 gap-0 rounded-xl border shadow-xs ${
                      c.isRemote
                        ? "border-amber-400 bg-amber-50/40 dark:bg-amber-950/20"
                        : "border-emerald-300 bg-emerald-50/30 dark:bg-emerald-950/15"
                    }`}
                  >
                    <CardContent className="p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-8 px-2 rounded-md border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex items-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={c.logo} alt={c.name} className="h-4 w-auto object-contain" />
                        </div>
                        {c.isRemote ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3 mr-1" /> Remote Area
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Standard
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs">
                        <p className="font-bold text-slate-900 dark:text-white">{c.name}</p>
                        {c.isRemote && c.sampleMatch ? (
                          <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                            Matched {c.matchCount} rule(s):{" "}
                            {c.sampleMatch.city
                              ? `City "${c.sampleMatch.city}"`
                              : `Range ${c.sampleMatch.low} – ${c.sampleMatch.high}`}
                          </p>
                        ) : (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                            No remote area surcharge matched.
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {testResult.extraCarriers.length > 0 && (
                <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                  <CardContent className="p-3 text-xs flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-white">
                      Additional matched carriers:
                    </span>
                    {testResult.extraCarriers.map((ec) => (
                      <Badge key={ec.company} variant="outline" className="text-[11px] font-semibold">
                        {ec.company} ({ec.count})
                      </Badge>
                    ))}
                  </CardContent>
                </Card>
              )}

              <p className="text-[11px] text-slate-500 text-right">
                Scanned {formatNumber(testResult.scannedRows)} rules for {testResult.query.countryName} · {formatNumber(testResult.matchCount)} total matches
              </p>
            </div>
          )}
        </TabsContent>

        {/* TAB 4: IMPORT CENTER */}
        <TabsContent value="import" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 lg:col-span-8 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Bulk Import Remote Areas
                    </h4>
                    <p className="text-xs text-slate-500">
                      Upload Excel (.xlsx / .xls), CSV (.csv), or DHL-style PDF lists.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleDownloadTemplate} className="h-8 text-xs font-semibold">
                    <Download className="w-3.5 h-3.5 mr-1" />
                    CSV Template
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Carrier Name Override (optional)</Label>
                    <Input
                      value={companyOverride}
                      onChange={(e) => setCompanyOverride(e.target.value)}
                      placeholder="e.g. DHL, FedEx, UPS (auto-detected if blank)"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Import Mode</Label>
                    <Select
                      value={uploadMode}
                      onValueChange={(v) => setUploadMode(v as "replace" | "append")}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="replace">Replace existing rows for carrier</SelectItem>
                        <SelectItem value="append">Append / merge with existing rows</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Drop zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) setSelectedFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                    dragging
                      ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20"
                      : "border-slate-300 dark:border-zinc-700 hover:border-indigo-400 bg-slate-50/60 dark:bg-zinc-900/50"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setSelectedFile(f);
                    }}
                  />
                  <Download className="w-8 h-8 mx-auto text-indigo-500 mb-2" />
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {selectedFile
                      ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)`
                      : "Click to choose or drag & drop your file here"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Supports .xlsx, .xls, .csv, and DHL-style .pdf
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2">
                  {selectedFile && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="h-9 text-xs"
                    >
                      Clear
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={handleUploadSubmit}
                    disabled={!selectedFile || uploading}
                    className="h-9 px-4 text-xs font-bold bg-[#0057FF] hover:bg-[#0046CC] text-white"
                  >
                    {uploading ? "Importing..." : "Start Import"}
                  </Button>
                </div>

                {lastImportResult && (
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 p-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">{lastImportResult.message}</p>
                      <p className="text-[11px] opacity-90">
                        File: {lastImportResult.filename} · {formatNumber(lastImportResult.count)} rows processed
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 lg:col-span-4 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-4 space-y-2.5 text-xs">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Supported Formats
                </h4>
                <div className="space-y-2">
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2.5">
                    <p className="font-bold text-slate-900 dark:text-white">1. Standard Table (Excel / CSV)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Columns: <code className="font-mono">Company, Country, IATA Code, Low, High, City</code>
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2.5">
                    <p className="font-bold text-slate-900 dark:text-white">2. DHL Multi-Sheet Excel</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Vertical lists per column: Country heading followed by postal codes, ranges (<code className="font-mono">1000-1999</code>), or city names.
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2.5">
                    <p className="font-bold text-slate-900 dark:text-white">3. DHL-Style PDF</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Official carrier PDF remote-area lists. Use Carrier Override to guarantee exact naming.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add / Edit Single Rule Modal */}
      <Dialog open={ruleDialogOpen} onOpenChange={setRuleDialogOpen}>
        <DialogContent className="max-w-lg p-5 rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingRule ? "Edit Remote Area Rule" : "Add Remote Area Rule"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provide a postal code range (Low / High) and/or a City name.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveRule} className="space-y-3 mt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Carrier / Company *</Label>
                <Input
                  value={ruleForm.company}
                  onChange={(e) => setRuleForm((p) => ({ ...p, company: e.target.value }))}
                  placeholder="e.g. DHL"
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Country *</Label>
                <Input
                  value={ruleForm.country}
                  onChange={(e) => setRuleForm((p) => ({ ...p, country: e.target.value }))}
                  placeholder="e.g. United States"
                  required
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">IATA / Code</Label>
                <Input
                  value={ruleForm.iataCode}
                  onChange={(e) => setRuleForm((p) => ({ ...p, iataCode: e.target.value }))}
                  placeholder="e.g. US"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Low Postal</Label>
                <Input
                  value={ruleForm.low}
                  onChange={(e) => setRuleForm((p) => ({ ...p, low: e.target.value }))}
                  placeholder="e.g. 99501"
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">High Postal</Label>
                <Input
                  value={ruleForm.high}
                  onChange={(e) => setRuleForm((p) => ({ ...p, high: e.target.value }))}
                  placeholder="e.g. 99950"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">City (optional)</Label>
              <Input
                value={ruleForm.city}
                onChange={(e) => setRuleForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="e.g. Skardu"
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRuleDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingRule} className="bg-[#0057FF] hover:bg-[#0046CC] text-white">
                {savingRule ? "Saving..." : editingRule ? "Save Changes" : "Add Rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="max-w-md p-5 rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600">
              Confirm Deletion
            </DialogTitle>
            <DialogDescription className="text-xs">
              {deleteTarget?.kind === "entry"
                ? `Delete rule for "${deleteTarget.entry.company}" — ${deleteTarget.entry.country} (${deleteTarget.entry.city || `${deleteTarget.entry.low}–${deleteTarget.entry.high}`})?`
                : deleteTarget?.kind === "company"
                ? `Delete ALL remote area rules for "${deleteTarget.company}"? This action cannot be undone.`
                : "Delete ALL remote area rules for your entire organization? This action cannot be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" disabled={deleting} onClick={handleConfirmDelete}>
              {deleting ? "Deleting..." : "Confirm Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
