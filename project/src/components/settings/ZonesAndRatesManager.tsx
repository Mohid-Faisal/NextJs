"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Edit,
  FileSpreadsheet,
  Globe,
  Grid3X3,
  Layers,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { usePermissions } from "@/components/PermissionContext";
import { useDebouncedValue } from "@/lib/DebounceSearch";
import {
  buildRateMatrix,
  buildZoneMatrix,
  computeCoveragePct,
  findDuplicateZoneEntry,
  findMissingZoneCountries,
  formatDuplicateZoneMessage,
  formatExactCurrency,
  formatExactNumber,
  naturalZoneCompare,
} from "@/lib/rates/zonesAndRatesUtils";
import { CountryFlagImg } from "@/components/ui/country-flag-img";
import type {
  RateRow,
  ZoneLookupPayload,
  ZoneRow,
  ZonesAndRatesStatsPayload,
} from "./zonesAndRatesTypes";

const ZrChartSkeleton = () => (
  <div className="rounded-xl border border-slate-200/80 dark:border-zinc-800 bg-card h-[240px] animate-pulse" />
);

const ZoneCoverageChart = dynamic(
  () => import("./ZonesAndRatesCharts").then((m) => m.ZoneCoverageChart),
  { ssr: false, loading: ZrChartSkeleton }
);
const VendorRateDepthChart = dynamic(
  () => import("./ZonesAndRatesCharts").then((m) => m.VendorRateDepthChart),
  { ssr: false, loading: ZrChartSkeleton }
);
const DocTypeDonutChart = dynamic(
  () => import("./ZonesAndRatesCharts").then((m) => m.DocTypeDonutChart),
  { ssr: false, loading: ZrChartSkeleton }
);
const ZoneCountryAutofillFields = dynamic(
  () => import("./ZoneCountryAutofillFields").then((m) => m.ZoneCountryAutofillFields),
  { ssr: false, loading: () => <div className="h-24 rounded-lg bg-slate-100/80 dark:bg-zinc-800/50 animate-pulse" /> }
);
const RenameZoneDialog = dynamic(
  () => import("./RenameZoneDialog").then((m) => m.RenameZoneDialog),
  { ssr: false }
);
const ShiftCountriesDialog = dynamic(
  () => import("./ShiftCountriesDialog").then((m) => m.ShiftCountriesDialog),
  { ssr: false }
);
const RestoreZonesDialog = dynamic(
  () => import("./RestoreZonesDialog").then((m) => m.RestoreZonesDialog),
  { ssr: false }
);

type TabId = "overview" | "zones" | "rates" | "lookup";
type NamedOption = { id: string; name: string };
type VendorServiceRow = { vendor?: string; service?: string };

const byName = (a: NamedOption, b: NamedOption) =>
  (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" });

const fmtDateTime = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const ZONE_BADGE_COLORS = [
  "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900",
  "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
  "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900",
  "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
  "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900",
  "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-300 dark:border-cyan-900",
  "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900",
];

function zoneBadgeClass(zone: string): string {
  let hash = 0;
  for (let i = 0; i < zone.length; i++) hash = (hash * 31 + zone.charCodeAt(i)) >>> 0;
  return ZONE_BADGE_COLORS[hash % ZONE_BADGE_COLORS.length];
}

function SortIcon({
  field,
  activeField,
  order,
}: {
  field: string;
  activeField: string;
  order: "asc" | "desc";
}) {
  if (field !== activeField) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
  return order === "asc" ? (
    <ArrowUp className="w-3 h-3 text-[#0057FF]" />
  ) : (
    <ArrowDown className="w-3 h-3 text-[#0057FF]" />
  );
}

type DeleteTarget =
  | { kind: "zoneEntry"; row: ZoneRow }
  | { kind: "zoneBucket"; service: string; displayName: string; zone: string; count: number }
  | { kind: "zoneService"; service: string; displayName: string }
  | { kind: "rateEntry"; row: RateRow }
  | { kind: "rateList"; vendor: string; service: string }
  | null;

export function ZonesAndRatesManager({ defaultTab = "zones" }: { defaultTab?: "zones" | "rates" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = usePermissions();
  const canManageZones = hasPermission("manage_statuses");
  const canManageRates = hasPermission("manage_billing");

  const initialTab = useMemo<TabId>(() => {
    const param = searchParams.get("tab");
    if (param === "overview") return "overview";
    if (param === "lookup") return "lookup";
    if (param === "rates" && canManageRates) return "rates";
    if (param === "zones" && canManageZones) return "zones";
    if (defaultTab === "rates" && canManageRates) return "rates";
    if (canManageZones) return "zones";
    if (canManageRates) return "rates";
    return "overview";
  }, [searchParams, defaultTab, canManageZones, canManageRates]);

  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Global stats & catalogs
  const [statsData, setStatsData] = useState<ZonesAndRatesStatsPayload | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [serviceModes, setServiceModes] = useState<NamedOption[]>([]);
  const [vendors, setVendors] = useState<NamedOption[]>([]);
  const [allVendorServices, setAllVendorServices] = useState<VendorServiceRow[]>([]);

  // Zones tab state
  const [zoneService, setZoneService] = useState("");
  const [zoneServiceDisplay, setZoneServiceDisplay] = useState("");
  const [zoneServiceFilter, setZoneServiceFilter] = useState<"all" | "uploaded" | "pending">("all");
  const [zoneServiceSearch, setZoneServiceSearch] = useState("");
  const [zoneRows, setZoneRows] = useState<ZoneRow[]>([]);
  const [zoneTotal, setZoneTotal] = useState(0);
  const [zoneTotalPages, setZoneTotalPages] = useState(1);
  const [zonePage, setZonePage] = useState(1);
  const [zonePageSize, setZonePageSize] = useState<TablePageSize>(25);
  const [zoneSortField, setZoneSortField] = useState<"code" | "country" | "zone" | "phoneCode" | "isActive">("country");
  const [zoneSortOrder, setZoneSortOrder] = useState<"asc" | "desc">("asc");
  const [zoneFilterBucket, setZoneFilterBucket] = useState("all");
  const [zoneFilterStatus, setZoneFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [zoneBuckets, setZoneBuckets] = useState<string[]>([]);
  const [zoneTogglingId, setZoneTogglingId] = useState<number | null>(null);
  const [zoneSearch, setZoneSearch] = useState("");
  const debouncedZoneSearch = useDebouncedValue(zoneSearch, 280);
  const [zoneViewMode, setZoneViewMode] = useState<"table" | "matrix">("table");
  const [renameZoneTarget, setRenameZoneTarget] = useState<{ zone: string; count: number } | null>(null);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [shiftInitialZone, setShiftInitialZone] = useState<string>("all");
  const [missingZoneRecovery, setMissingZoneRecovery] = useState<{
    service: string;
    targetZone: string;
    sourceService: string;
    sourceDisplay: string;
    entries: ZoneRow[];
  } | null>(null);
  const [quickRestoring, setQuickRestoring] = useState(false);
  const [dismissedRecoveryKey, setDismissedRecoveryKey] = useState<string | null>(null);
  const [draggedZoneEntry, setDraggedZoneEntry] = useState<ZoneRow | null>(null);
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);
  const [shiftingEntryId, setShiftingEntryId] = useState<number | null>(null);
  const [zoneMeta, setZoneMeta] = useState<{ filename: string | null; uploadedAt: string | null }>({
    filename: null,
    uploadedAt: null,
  });
  const [zonesLoading, setZonesLoading] = useState(false);

  // Rates tab state
  const [rateVendor, setRateVendor] = useState("");
  const [rateService, setRateService] = useState("");
  const [rateDocType, setRateDocType] = useState("all");
  const [rateZoneFilter, setRateZoneFilter] = useState("all");
  const [rateDocTypes, setRateDocTypes] = useState<string[]>([]);
  const [rateZoneBuckets, setRateZoneBuckets] = useState<string[]>([]);
  const [rateSearch, setRateSearch] = useState("");
  const debouncedRateSearch = useDebouncedValue(rateSearch, 280);
  const [rateViewMode, setRateViewMode] = useState<"table" | "matrix">("table");
  const [rateRows, setRateRows] = useState<RateRow[]>([]);
  const [rateTotal, setRateTotal] = useState(0);
  const [rateTotalPages, setRateTotalPages] = useState(1);
  const [ratePage, setRatePage] = useState(1);
  const [ratePageSize, setRatePageSize] = useState<TablePageSize>(25);
  const [rateSortField, setRateSortField] = useState<"vendor" | "zone" | "weight" | "price" | "docType">("weight");
  const [rateSortOrder, setRateSortOrder] = useState<"asc" | "desc">("asc");
  const [rateListSearch, setRateListSearch] = useState("");
  const [ratesLoading, setRatesLoading] = useState(false);

  // Lookup tab state
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupService, setLookupService] = useState("all");
  const [lookupVendor, setLookupVendor] = useState("all");
  const [lookupDocType, setLookupDocType] = useState("Non Document");
  const [lookupWeight, setLookupWeight] = useState("1");
  const [lookupResult, setLookupResult] = useState<ZoneLookupPayload | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Modals
  const [zoneDialogOpen, setZoneDialogOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<ZoneRow | null>(null);
  const [zoneForm, setZoneForm] = useState({
    service: "",
    code: "",
    country: "",
    zone: "",
    phoneCode: "",
    isActive: true,
  });
  const [zoneSaving, setZoneSaving] = useState(false);
  const [dialogServiceZones, setDialogServiceZones] = useState<ZoneRow[]>([]);
  const debouncedDialogService = useDebouncedValue(zoneForm.service, 220);

  const [rateDialogOpen, setRateDialogOpen] = useState(false);
  const [editingRate, setEditingRate] = useState<RateRow | null>(null);
  const [rateForm, setRateForm] = useState({
    vendor: "",
    service: "",
    docType: "Non Document",
    zone: "",
    weight: "",
    price: "",
  });
  const [rateSaving, setRateSaving] = useState(false);

  const [uploadDialog, setUploadDialog] = useState<"zones" | "rates" | null>(null);
  const [uploadService, setUploadService] = useState("");
  const [uploadVendor, setUploadVendor] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deleting, setDeleting] = useState(false);

  // Load stats & reference catalogs
  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await fetch("/api/zones/stats", { cache: "no-store" });
      const data = (await res.json()) as ZonesAndRatesStatsPayload;
      if (data?.success) setStatsData(data);
    } catch {
      toast.error("Failed to load zones & rates overview");
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadCatalogs = useCallback(async () => {
    try {
      const [sRes, vRes, vsRes] = await Promise.all([
        fetch("/api/settings/serviceMode", { cache: "no-store" }),
        fetch("/api/rate-vendor", { cache: "no-store" }),
        fetch("/api/settings/vendorService", { cache: "no-store" }),
      ]);
      const [sData, vData, vsData] = await Promise.all([
        sRes.json().catch(() => []),
        vRes.json().catch(() => []),
        vsRes.json().catch(() => []),
      ]);
      if (Array.isArray(sData)) {
        setServiceModes(
          sData
            .map((s: { id: string | number; name: string }) => ({ id: String(s.id), name: s.name }))
            .sort(byName)
        );
      }
      if (Array.isArray(vData)) {
        setVendors(
          vData
            .map((v: { id: string | number; CompanyName: string }) => ({
              id: String(v.id),
              name: v.CompanyName,
            }))
            .sort(byName)
        );
      }
      if (Array.isArray(vsData)) setAllVendorServices(vsData);
    } catch {
      toast.error("Failed to load service & vendor catalogs");
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadStats(), loadCatalogs()]);
  }, [loadStats, loadCatalogs]);

  // Fetch paginated zones
  const zonesAbortRef = useRef<AbortController | null>(null);
  const zonesGenRef = useRef(0);
  const fetchZones = useCallback(async () => {
    if (!zoneService) {
      setZoneRows([]);
      setZoneTotal(0);
      setZoneTotalPages(1);
      setZoneBuckets([]);
      setZoneMeta({ filename: null, uploadedAt: null });
      return;
    }
    zonesAbortRef.current?.abort();
    const controller = new AbortController();
    zonesAbortRef.current = controller;
    const gen = ++zonesGenRef.current;
    setZonesLoading(true);
    try {
      const limit = zonePageSize === "all" ? "200" : String(zonePageSize);
      const params = new URLSearchParams({
        service: zoneService,
        ...(zoneFilterBucket !== "all" ? { zone: zoneFilterBucket } : {}),
        ...(zoneFilterStatus !== "all" ? { status: zoneFilterStatus } : {}),
        ...(debouncedZoneSearch.trim() ? { search: debouncedZoneSearch.trim() } : {}),
        ...(zoneViewMode === "matrix"
          ? {}
          : {
              paginated: "true",
              page: String(zonePage),
              limit,
              sortField: zoneSortField,
              sortOrder: zoneSortOrder,
            }),
      });
      const res = await fetch(`/api/zones?${params}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (gen !== zonesGenRef.current) return;
      if (res.ok && data.success) {
        const fetchedRows: ZoneRow[] = Array.isArray(data.data) ? data.data : [];
        setZoneRows(fetchedRows);
        setZoneTotal(
          zoneViewMode === "matrix" ? fetchedRows.length : Number(data.total) || 0
        );
        setZoneTotalPages(
          zoneViewMode === "matrix" ? 1 : Math.max(1, Number(data.totalPages) || 1)
        );
        setZoneBuckets(
          Array.isArray(data.availableZones)
            ? [...data.availableZones].sort(naturalZoneCompare)
            : []
        );
        setZoneMeta({
          filename: data.filename ?? null,
          uploadedAt: data.uploadedAt ?? null,
        });
      } else {
        setZoneRows([]);
        setZoneTotal(0);
        setZoneTotalPages(1);
        if (Array.isArray(data.availableZones)) {
          setZoneBuckets([...data.availableZones].sort(naturalZoneCompare));
        }
        if (!res.ok) {
          toast.error(data.message || data.error || "Failed to load zone mappings");
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (gen === zonesGenRef.current) toast.error("Failed to load zone mappings");
    } finally {
      if (gen === zonesGenRef.current) setZonesLoading(false);
    }
  }, [
    zoneService,
    zoneViewMode,
    zonePage,
    zonePageSize,
    zoneSortField,
    zoneSortOrder,
    zoneFilterBucket,
    zoneFilterStatus,
    debouncedZoneSearch,
  ]);

  useEffect(() => {
    if (activeTab === "zones" && zoneService) {
      void fetchZones();
    }
  }, [activeTab, zoneService, fetchZones]);

  // Fetch paginated or matrix rates
  const ratesAbortRef = useRef<AbortController | null>(null);
  const ratesGenRef = useRef(0);
  const fetchRates = useCallback(async () => {
    if (!rateService) {
      setRateRows([]);
      setRateTotal(0);
      setRateTotalPages(1);
      setRateDocTypes([]);
      setRateZoneBuckets([]);
      return;
    }
    ratesAbortRef.current?.abort();
    const controller = new AbortController();
    ratesAbortRef.current = controller;
    const gen = ++ratesGenRef.current;
    setRatesLoading(true);
    try {
      const limit = ratePageSize === "all" ? "200" : String(ratePageSize);
      const params = new URLSearchParams({
        service: rateService,
        ...(rateVendor && rateVendor !== "all" ? { vendor: rateVendor } : {}),
        ...(rateDocType !== "all" ? { docType: rateDocType } : {}),
        ...(rateZoneFilter !== "all" ? { zone: rateZoneFilter } : {}),
        ...(debouncedRateSearch.trim() ? { search: debouncedRateSearch.trim() } : {}),
        ...(rateViewMode === "matrix"
          ? { matrix: "true" }
          : {
              page: String(ratePage),
              limit,
              sortField: rateSortField,
              sortOrder: rateSortOrder,
            }),
      });
      const res = await fetch(`/api/rates?${params}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await res.json();
      if (gen !== ratesGenRef.current) return;
      setRateRows(Array.isArray(data.data) ? data.data : []);
      setRateTotal(Number(data.total) || 0);
      setRateTotalPages(Math.max(1, Number(data.totalPages) || 1));
      setRateDocTypes(
        Array.isArray(data.docTypes)
          ? [...data.docTypes].sort((a, b) => a.localeCompare(b))
          : []
      );
      setRateZoneBuckets(
        Array.isArray(data.zones) ? [...data.zones].sort(naturalZoneCompare) : []
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (gen === ratesGenRef.current) toast.error("Failed to load rate entries");
    } finally {
      if (gen === ratesGenRef.current) setRatesLoading(false);
    }
  }, [
    rateService,
    rateVendor,
    rateDocType,
    rateZoneFilter,
    debouncedRateSearch,
    rateViewMode,
    ratePage,
    ratePageSize,
    rateSortField,
    rateSortOrder,
  ]);

  useEffect(() => {
    return () => {
      zonesAbortRef.current?.abort();
      ratesAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (activeTab === "rates" && rateService) {
      void fetchRates();
    }
  }, [activeTab, rateService, fetchRates]);

  // Derived data
  const s = statsData?.stats;
  const coveragePct = computeCoveragePct(
    s?.configuredZoneServices ?? 0,
    s?.totalZoneServices ?? 0
  );

  const filteredZoneServiceCards = useMemo(() => {
    const q = zoneServiceSearch.trim().toLowerCase();
    return (statsData?.zoneServices ?? []).filter((svc) => {
      if (zoneServiceFilter === "uploaded" && !svc.uploaded) return false;
      if (zoneServiceFilter === "pending" && svc.uploaded) return false;
      if (q && !svc.displayName.toLowerCase().includes(q) && !svc.service.includes(q)) return false;
      return true;
    });
  }, [statsData?.zoneServices, zoneServiceFilter, zoneServiceSearch]);

  const availableRateServicesForVendor = useMemo(() => {
    const map = new Map<string, NamedOption>();
    const source =
      rateVendor && rateVendor !== "all"
        ? allVendorServices.filter((vs) => vs.vendor === rateVendor)
        : allVendorServices;
    for (const item of source) {
      if (item.service && !map.has(item.service)) {
        map.set(item.service, { id: item.service, name: item.service });
      }
    }
    // Include any services already present in uploaded rate lists
    for (const rl of statsData?.rateLists ?? []) {
      if ((!rateVendor || rateVendor === "all" || rl.vendor === rateVendor) && !map.has(rl.service)) {
        map.set(rl.service, { id: rl.service, name: rl.service });
      }
    }
    return Array.from(map.values()).sort(byName);
  }, [allVendorServices, rateVendor, statsData?.rateLists]);

  const groupedRateLists = useMemo(() => {
    const q = rateListSearch.trim().toLowerCase();
    const map = new Map<string, NonNullable<ZonesAndRatesStatsPayload["rateLists"]>>();
    for (const rl of statsData?.rateLists ?? []) {
      if (
        q &&
        ![rl.vendor, rl.service, rl.filename ?? ""].some((x) => x.toLowerCase().includes(q))
      ) {
        continue;
      }
      const list = map.get(rl.vendor) ?? [];
      list.push(rl);
      map.set(rl.vendor, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([vendor, items]) => ({ vendor, items }));
  }, [statsData?.rateLists, rateListSearch]);

  const zoneMatrix = useMemo(() => {
    if (zoneViewMode !== "matrix" || zoneRows.length === 0) {
      return { columns: [], maxRows: 0, totalCountries: 0 };
    }
    return buildZoneMatrix(zoneRows);
  }, [zoneViewMode, zoneRows]);

  const matrixGroups = useMemo(() => {
    if (rateViewMode !== "matrix" || rateRows.length === 0) return [];
    return buildRateMatrix(rateRows);
  }, [rateViewMode, rateRows]);

  const allServiceNames = useMemo(() => {
    const set = new Set<string>();
    for (const sm of serviceModes) set.add(sm.name);
    for (const zs of statsData?.zoneServices ?? []) set.add(zs.displayName);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [serviceModes, statsData?.zoneServices]);

  const selectZoneService = (serviceKey: string, displayName: string) => {
    setZoneService(serviceKey);
    setZoneServiceDisplay(displayName);
    setZoneFilterBucket("all");
    setZoneSearch("");
    setZonePage(1);
  };

  const selectRatePair = (vendor: string, service: string) => {
    setRateVendor(vendor);
    setRateService(service);
    setRateDocType("all");
    setRateZoneFilter("all");
    setRateSearch("");
    setRatePage(1);
  };

  const handleZoneSort = (field: "code" | "country" | "zone" | "phoneCode" | "isActive") => {
    if (zoneSortField === field) {
      setZoneSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setZoneSortField(field);
      setZoneSortOrder("asc");
    }
    setZonePage(1);
  };

  const handleRateSort = (field: "vendor" | "zone" | "weight" | "price" | "docType") => {
    if (rateSortField === field) {
      setRateSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setRateSortField(field);
      setRateSortOrder("asc");
    }
    setRatePage(1);
  };

  // Actions
  const handleRefreshAll = async () => {
    await Promise.all([
      loadStats(),
      loadCatalogs(),
      activeTab === "zones" && zoneService ? fetchZones() : Promise.resolve(),
      activeTab === "rates" && rateService ? fetchRates() : Promise.resolve(),
    ]);
    toast.success("Zones & rate lists refreshed");
  };

  const handleExportZones = () => {
    const params = new URLSearchParams({
      ...(zoneService ? { service: zoneService } : {}),
      ...(zoneFilterBucket !== "all" ? { zone: zoneFilterBucket } : {}),
      ...(zoneFilterStatus !== "all" ? { status: zoneFilterStatus } : {}),
      ...(debouncedZoneSearch.trim() ? { search: debouncedZoneSearch.trim() } : {}),
    });
    window.location.href = `/api/zones/export?${params}`;
  };

  const handleExportRates = () => {
    const params = new URLSearchParams({
      ...(rateVendor && rateVendor !== "all" ? { vendor: rateVendor } : {}),
      ...(rateService ? { service: rateService } : {}),
      ...(rateDocType !== "all" ? { docType: rateDocType } : {}),
      ...(rateZoneFilter !== "all" ? { zone: rateZoneFilter } : {}),
      ...(debouncedRateSearch.trim() ? { search: debouncedRateSearch.trim() } : {}),
    });
    window.location.href = `/api/rates/export?${params}`;
  };

  const handleDownloadSourceZoneFile = async (filename: string | null, service: string) => {
    if (!filename) {
      toast.error("No original Excel file available for download");
      return;
    }
    try {
      const res = await fetch(
        `/api/download-file?filename=${encodeURIComponent(filename)}&service=${encodeURIComponent(service)}`
      );
      if (!res.ok) throw new Error("Download failed");
      const url = window.URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: filename });
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("Original Excel downloaded");
    } catch {
      toast.error("Failed to download original file");
    }
  };

  // Load all existing mappings (active + inactive) for the service selected in the Add/Edit dialog
  useEffect(() => {
    if (!zoneDialogOpen) {
      setDialogServiceZones([]);
      return;
    }
    const svc = debouncedDialogService.trim().toLowerCase();
    if (!svc) {
      setDialogServiceZones([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/zones?service=${encodeURIComponent(svc)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          setDialogServiceZones(Array.isArray(json?.data) ? json.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) setDialogServiceZones([]);
      });
    return () => {
      cancelled = true;
    };
  }, [zoneDialogOpen, debouncedDialogService]);

  const otherServiceZones = useMemo(() => {
    if (!editingZone) return dialogServiceZones;
    return dialogServiceZones.filter((z) => z.id !== editingZone.id);
  }, [dialogServiceZones, editingZone]);

  const zoneDuplicateConflict = useMemo(
    () =>
      findDuplicateZoneEntry(
        otherServiceZones,
        {
          code: zoneForm.code,
          country: zoneForm.country,
          service: zoneForm.service,
        },
        editingZone?.id
      ),
    [otherServiceZones, zoneForm.code, zoneForm.country, zoneForm.service, editingZone?.id]
  );

  // Detect a missing "A" split zone (e.g. Zone 10A when Zone 10B exists) with a sibling service backup
  useEffect(() => {
    if (activeTab !== "zones" || !zoneService || zoneBuckets.length === 0) {
      setMissingZoneRecovery(null);
      return;
    }
    const lowerSet = new Set(zoneBuckets.map((z) => z.trim().toLowerCase()));
    let missingName = "";
    for (const z of zoneBuckets) {
      const m = z.trim().match(/^(.*?\d+)B$/i);
      if (m) {
        const candidate = `${m[1]}A`;
        if (!lowerSet.has(candidate.toLowerCase())) {
          missingName = candidate;
          break;
        }
      }
    }
    if (!missingName) {
      setMissingZoneRecovery(null);
      return;
    }
    const svcLower = zoneService.toLowerCase();
    const prefix = svcLower.split("_")[0];
    const currentStat = (statsData?.zoneServices ?? []).find(
      (s) => s.service.toLowerCase() === svcLower
    );
    const sibling = (statsData?.zoneServices ?? [])
      .filter(
        (s) =>
          s.uploaded &&
          s.count > 0 &&
          s.service.toLowerCase() !== svcLower &&
          s.service.toLowerCase().startsWith(prefix) &&
          (!currentStat || s.countries > currentStat.countries)
      )
      .sort((a, b) => b.countries - a.countries)[0];
    if (!sibling) {
      setMissingZoneRecovery(null);
      return;
    }

    let cancelled = false;
    Promise.all([
      fetch(`/api/zones?service=${encodeURIComponent(zoneService)}`, { cache: "no-store" }).then((r) =>
        r.json()
      ),
      fetch(`/api/zones?service=${encodeURIComponent(sibling.service)}`, { cache: "no-store" }).then((r) =>
        r.json()
      ),
    ])
      .then(([targetJson, sourceJson]) => {
        if (cancelled) return;
        const tRows: ZoneRow[] = Array.isArray(targetJson?.data) ? targetJson.data : [];
        const sRows: ZoneRow[] = Array.isArray(sourceJson?.data) ? sourceJson.data : [];
        const missing = findMissingZoneCountries(tRows, sRows);
        if (missing.length === 0) {
          setMissingZoneRecovery(null);
          return;
        }
        setMissingZoneRecovery({
          service: zoneService,
          targetZone: missingName,
          sourceService: sibling.service,
          sourceDisplay: sibling.displayName,
          entries: missing,
        });
      })
      .catch(() => {
        if (!cancelled) setMissingZoneRecovery(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, zoneService, zoneBuckets, statsData?.zoneServices]);

  const handleQuickRestoreMissingZone = async () => {
    if (!missingZoneRecovery) return;
    setQuickRestoring(true);
    try {
      const res = await fetch("/api/zones/entries/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: missingZoneRecovery.service,
          targetZone: missingZoneRecovery.targetZone,
          entries: missingZoneRecovery.entries.map((e) => ({
            code: e.code,
            country: e.country,
            phoneCode: e.phoneCode ?? "",
            zone: missingZoneRecovery.targetZone,
            isActive: true,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to restore missing zone");
        return;
      }
      toast.success(
        json.message ||
          `Restored ${missingZoneRecovery.entries.length} countries to ${missingZoneRecovery.targetZone}`
      );
      setMissingZoneRecovery(null);
      await Promise.all([loadStats(), fetchZones()]);
    } catch {
      toast.error("Failed to restore missing zone");
    } finally {
      setQuickRestoring(false);
    }
  };

  // Add / Edit Zone
  const openAddZone = (prefillZone?: string) => {
    setEditingZone(null);
    setZoneForm({
      service: zoneServiceDisplay || zoneService || serviceModes[0]?.name || "",
      code: "",
      country: "",
      zone: prefillZone ?? (zoneFilterBucket !== "all" ? zoneFilterBucket : ""),
      phoneCode: "",
      isActive: true,
    });
    setZoneDialogOpen(true);
  };

  const openEditZone = (row: ZoneRow) => {
    setEditingZone(row);
    setZoneForm({
      service: row.service,
      code: row.code,
      country: row.country,
      zone: row.zone,
      phoneCode: row.phoneCode ?? "",
      isActive: row.isActive !== false,
    });
    setZoneDialogOpen(true);
  };

  const handleDropCountryOnZone = async (entry: ZoneRow, targetZone: string) => {
    setDragOverZone(null);
    setDraggedZoneEntry(null);
    if (!entry || entry.zone === targetZone) return;
    setShiftingEntryId(entry.id);
    try {
      const res = await fetch(`/api/zones/entries/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zone: targetZone }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to shift country");
        return;
      }
      toast.success(`Moved ${entry.country} (${entry.code}) from ${entry.zone} to ${targetZone}`);
      await Promise.all([loadStats(), fetchZones()]);
    } catch {
      toast.error("Failed to shift country");
    } finally {
      setShiftingEntryId(null);
    }
  };

  const handleToggleZoneStatus = async (row: ZoneRow) => {
    const nextActive = row.isActive === false;
    setZoneTogglingId(row.id);
    try {
      const res = await fetch(`/api/zones/entries/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to update zone status");
        return;
      }
      toast.success(
        `${row.country} (${row.code}) marked as ${nextActive ? "Active" : "Inactive"}`
      );
      await fetchZones();
    } finally {
      setZoneTogglingId(null);
    }
  };

  const handleSaveZone = async () => {
    if (zoneDuplicateConflict) {
      toast.error(formatDuplicateZoneMessage(zoneDuplicateConflict, zoneForm.service));
      return;
    }
    setZoneSaving(true);
    try {
      const url = editingZone ? `/api/zones/entries/${editingZone.id}` : "/api/zones/entries";
      const method = editingZone ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(zoneForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to save zone mapping");
        return;
      }
      toast.success(editingZone ? "Zone mapping updated" : "Zone mapping added");
      setZoneDialogOpen(false);
      await Promise.all([loadStats(), zoneService ? fetchZones() : Promise.resolve()]);
    } finally {
      setZoneSaving(false);
    }
  };

  // Add / Edit Rate
  const openAddRate = () => {
    setEditingRate(null);
    setRateForm({
      vendor: rateVendor && rateVendor !== "all" ? rateVendor : vendors[0]?.name || "",
      service: rateService || allServiceNames[0] || "",
      docType: rateDocType !== "all" ? rateDocType : "Non Document",
      zone: rateZoneFilter !== "all" ? rateZoneFilter : "",
      weight: "",
      price: "",
    });
    setRateDialogOpen(true);
  };

  const openEditRate = (row: RateRow) => {
    setEditingRate(row);
    setRateForm({
      vendor: row.vendor,
      service: row.service,
      docType: row.docType || "Non Document",
      zone: row.zone,
      weight: String(row.weight),
      price: String(row.price),
    });
    setRateDialogOpen(true);
  };

  const handleSaveRate = async () => {
    setRateSaving(true);
    try {
      const url = editingRate ? `/api/rates/entries/${editingRate.id}` : "/api/rates/entries";
      const method = editingRate ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rateForm,
          weight: Number(rateForm.weight),
          price: Number(rateForm.price),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to save rate entry");
        return;
      }
      toast.success(editingRate ? "Rate entry updated" : "Rate entry added");
      setRateDialogOpen(false);
      await Promise.all([loadStats(), rateService ? fetchRates() : Promise.resolve()]);
    } finally {
      setRateSaving(false);
    }
  };

  // Upload Excel dialog
  const openUpload = (mode: "zones" | "rates") => {
    setUploadDialog(mode);
    setUploadFile(null);
    setUploadService(
      mode === "zones" ? zoneServiceDisplay || zoneService || serviceModes[0]?.name || "" : rateService || ""
    );
    setUploadVendor(rateVendor && rateVendor !== "all" ? rateVendor : vendors[0]?.name || "");
  };

  const handleUploadSubmit = async () => {
    if (!uploadDialog || !uploadFile) {
      toast.error("Please choose an Excel (.xlsx / .xls) file.");
      return;
    }
    if (!uploadService.trim()) {
      toast.error("Please select a service.");
      return;
    }
    if (uploadDialog === "rates" && !uploadVendor.trim()) {
      toast.error("Please select a vendor.");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("service", uploadService);
      if (uploadDialog === "rates") fd.append("vendor", uploadVendor);
      const res = await fetch(uploadDialog === "zones" ? "/api/zones" : "/api/rates", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Upload failed");
        return;
      }
      toast.success(json.message || "Excel uploaded successfully!");
      setUploadDialog(null);
      if (uploadDialog === "zones") {
        selectZoneService(uploadService.toLowerCase(), uploadService);
        setActiveTab("zones");
      } else {
        selectRatePair(uploadVendor, uploadService);
        setActiveTab("rates");
      }
      await loadStats();
    } finally {
      setUploading(false);
    }
  };

  // Confirm delete
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      let res: Response;
      let pendingBackup: {
        service: string;
        serviceDisplay: string;
        label: string;
        entries: Array<{ code: string; country: string; zone: string; phoneCode?: string | null; isActive?: boolean }>;
      } | null = null;
      if (deleteTarget.kind === "zoneEntry") {
        pendingBackup = {
          service: deleteTarget.row.service,
          serviceDisplay: zoneServiceDisplay || deleteTarget.row.service,
          label: `${deleteTarget.row.country} (${deleteTarget.row.code} → ${deleteTarget.row.zone})`,
          entries: [
            {
              code: deleteTarget.row.code,
              country: deleteTarget.row.country,
              zone: deleteTarget.row.zone,
              phoneCode: deleteTarget.row.phoneCode ?? "",
              isActive: deleteTarget.row.isActive !== false,
            },
          ],
        };
        res = await fetch(`/api/zones/entries/${deleteTarget.row.id}`, { method: "DELETE" });
      } else if (deleteTarget.kind === "zoneBucket") {
        const snapshotRows = await fetch(
          `/api/zones?service=${encodeURIComponent(deleteTarget.service)}&zone=${encodeURIComponent(deleteTarget.zone)}`,
          { cache: "no-store" }
        )
          .then((r) => r.json())
          .then((j) => (Array.isArray(j?.data) ? (j.data as ZoneRow[]) : []))
          .catch(() => zoneRows.filter((r) => r.zone === deleteTarget.zone));
        if (snapshotRows.length > 0) {
          pendingBackup = {
            service: deleteTarget.service,
            serviceDisplay: deleteTarget.displayName,
            label: `${deleteTarget.zone} (${deleteTarget.displayName})`,
            entries: snapshotRows.map((r) => ({
              code: r.code,
              country: r.country,
              zone: r.zone,
              phoneCode: r.phoneCode ?? "",
              isActive: r.isActive !== false,
            })),
          };
        }
        res = await fetch(
          `/api/zones?service=${encodeURIComponent(deleteTarget.service)}&zone=${encodeURIComponent(deleteTarget.zone)}`,
          { method: "DELETE" }
        );
      } else if (deleteTarget.kind === "zoneService") {
        const snapshotRows = await fetch(
          `/api/zones?service=${encodeURIComponent(deleteTarget.service)}`,
          { cache: "no-store" }
        )
          .then((r) => r.json())
          .then((j) => (Array.isArray(j?.data) ? (j.data as ZoneRow[]) : []))
          .catch(() => []);
        if (snapshotRows.length > 0) {
          pendingBackup = {
            service: deleteTarget.service,
            serviceDisplay: deleteTarget.displayName,
            label: `All zones (${deleteTarget.displayName})`,
            entries: snapshotRows.map((r) => ({
              code: r.code,
              country: r.country,
              zone: r.zone,
              phoneCode: r.phoneCode ?? "",
              isActive: r.isActive !== false,
            })),
          };
        }
        res = await fetch(`/api/zones?service=${encodeURIComponent(deleteTarget.service)}`, {
          method: "DELETE",
        });
      } else if (deleteTarget.kind === "rateEntry") {
        res = await fetch(`/api/rates/entries/${deleteTarget.row.id}`, { method: "DELETE" });
      } else {
        res = await fetch("/api/rates", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vendor: deleteTarget.vendor, service: deleteTarget.service }),
        });
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Delete failed");
        return;
      }
      if (pendingBackup) {
        const { saveZoneDeleteBackup } = await import("./RestoreZonesDialog");
        saveZoneDeleteBackup(pendingBackup);
        toast.success(`${json.message || "Deleted successfully"} Saved to Restore → Recent Deletes.`);
      } else {
        toast.success(json.message || "Deleted successfully");
      }
      const kind = deleteTarget.kind;
      const deletedBucket = deleteTarget.kind === "zoneBucket" ? deleteTarget.zone : null;
      setDeleteTarget(null);
      if (deletedBucket && zoneFilterBucket === deletedBucket) {
        setZoneFilterBucket("all");
      }
      if (kind === "zoneService") {
        setZoneRows([]);
        setZoneTotal(0);
      }
      if (kind === "rateList") {
        setRateRows([]);
        setRateTotal(0);
      }
      await Promise.all([
        loadStats(),
        kind.startsWith("zone") && zoneService ? fetchZones() : Promise.resolve(),
        kind.startsWith("rate") && rateService ? fetchRates() : Promise.resolve(),
      ]);
    } finally {
      setDeleting(false);
    }
  };

  // Live lookup
  const handleRunLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!lookupQuery.trim()) {
      toast.error("Enter a country name, ISO code, or phone code.");
      return;
    }
    setLookupLoading(true);
    try {
      const params = new URLSearchParams({
        q: lookupQuery.trim(),
        ...(lookupService !== "all" ? { service: lookupService } : {}),
        ...(lookupVendor !== "all" ? { vendor: lookupVendor } : {}),
        ...(lookupDocType ? { docType: lookupDocType } : {}),
        ...(lookupWeight.trim() ? { weight: lookupWeight.trim() } : {}),
      });
      const res = await fetch(`/api/zones/lookup?${params}`, { cache: "no-store" });
      const data = (await res.json()) as ZoneLookupPayload;
      if (!res.ok || !data.success) {
        toast.error("Lookup failed");
        return;
      }
      setLookupResult(data);
    } finally {
      setLookupLoading(false);
    }
  };

  const tabItems: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { id: "overview", label: "Overview & BI", icon: BarChart3 },
    ...(canManageZones
      ? [{ id: "zones" as const, label: "Company Zones", icon: Globe, count: s?.configuredZoneServices ?? 0 }]
      : []),
    ...(canManageRates
      ? [{ id: "rates" as const, label: "Vendor Rate Lists", icon: DollarSign, count: s?.totalRateLists ?? 0 }]
      : []),
    { id: "lookup", label: "Quick Lookup", icon: Search },
  ];

  const tabColsClass =
    tabItems.length === 4
      ? "grid-cols-2 sm:grid-cols-4"
      : tabItems.length === 3
        ? "grid-cols-3"
        : "grid-cols-2";

  return (
    <div className="p-3 sm:p-5 w-full min-w-0 max-w-full bg-slate-50/70 dark:bg-zinc-950 min-h-[calc(100vh-64px)] space-y-3.5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.back()}
            className="h-8 w-8 rounded-lg shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 truncate">
              <Layers className="w-5 h-5 text-[#0057FF] shrink-0" />
              Zones &amp; Rate Lists
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              Dynamic carrier zone mappings, vendor pricing matrices, analytics, and live rate lookup.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleRefreshAll()}
            disabled={statsLoading}
            className="h-8 px-2.5 text-xs rounded-lg"
            title="Refresh all data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statsLoading ? "animate-spin" : ""}`} />
          </Button>
          {canManageZones && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openUpload("zones")}
              className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Zones
            </Button>
          )}
          {canManageRates && (
            <Button
              size="sm"
              onClick={() => openUpload("rates")}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Rates
            </Button>
          )}
        </div>
      </div>

      {/* 5-Card Exact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Globe className="w-3 h-3 text-[#0057FF]" /> Zone Services
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {statsLoading ? "…" : `${formatExactNumber(s?.configuredZoneServices)} / ${formatExactNumber(s?.totalZoneServices)}`}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{coveragePct}% service coverage</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Zone Mappings
            </p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {statsLoading ? "…" : formatExactNumber(s?.totalZoneMappings)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatExactNumber(s?.totalCountries)} unique countries
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <FileSpreadsheet className="w-3 h-3 text-indigo-600" /> Rate Lists
            </p>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
              {statsLoading ? "…" : formatExactNumber(s?.totalRateLists)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatExactNumber(s?.totalVendorsWithRates)} active vendors
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <DollarSign className="w-3 h-3 text-amber-600" /> Rate Entries
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {statsLoading ? "…" : formatExactNumber(s?.totalRateEntries)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatExactNumber(statsData?.docTypeBreakdown.length ?? 0)} doc categories
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs col-span-2 lg:col-span-1">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-500" /> Last Upload
            </p>
            <p className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
              {statsLoading
                ? "…"
                : fmtDateTime(
                    s?.lastRateUploadAt && (!s.lastZoneUploadAt || s.lastRateUploadAt >= s.lastZoneUploadAt)
                      ? s.lastRateUploadAt
                      : s?.lastZoneUploadAt
                  )}
            </p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {s?.latestFilename || "No files uploaded yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Full-Width Equal Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabId)} className="space-y-3">
        <TabsList className={`grid w-full h-10 ${tabColsClass} rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-1 shadow-xs`}>
          {tabItems.map(({ id, label, icon: Icon, count }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="group rounded-lg text-xs font-semibold gap-1.5 data-[state=active]:bg-[#0057FF] data-[state=active]:text-white data-[state=active]:shadow-xs cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
              {typeof count === "number" && (
                <span className="hidden sm:inline-flex text-[10px] px-1.5 py-0 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-200 group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white">
                  {formatExactNumber(count)}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* TAB 1: OVERVIEW & BI */}
        <TabsContent value="overview" className="space-y-3 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <ZoneCoverageChart services={statsData?.zoneServices ?? []} />
            <VendorRateDepthChart vendors={statsData?.vendorCoverage ?? []} />
            <DocTypeDonutChart items={statsData?.docTypeBreakdown ?? []} />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {/* Service Zone Health Table */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Service Zone Coverage Matrix
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Click any service to manage its country-to-zone mappings
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  {formatExactNumber(statsData?.zoneServices.length ?? 0)} services
                </Badge>
              </div>
              <div className="overflow-x-auto max-h-[340px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Service</th>
                      <th className="px-3 py-2 text-right">Countries</th>
                      <th className="px-3 py-2 text-right">Zones</th>
                      <th className="px-3 py-2 text-right">Vendors</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(statsData?.zoneServices ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-xs text-muted-foreground">
                          No services configured yet.
                        </td>
                      </tr>
                    ) : (
                      (statsData?.zoneServices ?? []).map((svc) => (
                        <tr
                          key={svc.service}
                          onClick={() => {
                            if (canManageZones) {
                              selectZoneService(svc.service, svc.displayName);
                              setActiveTab("zones");
                            }
                          }}
                          className={`hover:bg-slate-50 dark:hover:bg-zinc-900/60 transition-colors ${canManageZones ? "cursor-pointer" : ""}`}
                        >
                          <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">
                            {svc.displayName}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(svc.countries)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(svc.zones)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(svc.linkedVendors.length)}</td>
                          <td className="px-3 py-2">
                            {svc.uploaded ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900">
                                <CheckCircle2 className="w-3 h-3" /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
                                Pending
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Vendor Rate Lists Summary Table */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Vendor Rate Card Summary
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Click any row to open its pricing table or weight × zone matrix
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  {formatExactNumber(statsData?.rateLists.length ?? 0)} lists
                </Badge>
              </div>
              <div className="overflow-x-auto max-h-[340px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Vendor</th>
                      <th className="px-3 py-2">Service</th>
                      <th className="px-3 py-2 text-right">Rows</th>
                      <th className="px-3 py-2 text-right">Weight (kg)</th>
                      <th className="px-3 py-2 text-right">Price Range</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(statsData?.rateLists ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-xs text-muted-foreground">
                          No vendor rate lists uploaded yet.
                        </td>
                      </tr>
                    ) : (
                      (statsData?.rateLists ?? []).map((rl) => (
                        <tr
                          key={rl.key}
                          onClick={() => {
                            if (canManageRates) {
                              selectRatePair(rl.vendor, rl.service);
                              setActiveTab("rates");
                            }
                          }}
                          className={`hover:bg-slate-50 dark:hover:bg-zinc-900/60 transition-colors ${canManageRates ? "cursor-pointer" : ""}`}
                        >
                          <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">{rl.vendor}</td>
                          <td className="px-3 py-2">{rl.service}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(rl.count)}</td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                            {rl.minWeight}–{rl.maxWeight}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatExactNumber(rl.minPrice)}–{formatExactNumber(rl.maxPrice)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: COMPANY ZONES */}
        {canManageZones && (
          <TabsContent value="zones" className="space-y-3 mt-0">
            {/* Service Selector Grid */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(["all", "uploaded", "pending"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setZoneServiceFilter(f)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize border transition-colors cursor-pointer ${
                          zoneServiceFilter === f
                            ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-zinc-900 dark:text-slate-300 dark:border-zinc-700"
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={zoneServiceSearch}
                      onChange={(e) => setZoneServiceSearch(e.target.value)}
                      placeholder="Filter services..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                  {filteredZoneServiceCards.map((svc) => {
                    const selected = zoneService === svc.service;
                    return (
                      <button
                        key={svc.service}
                        type="button"
                        onClick={() => selectZoneService(svc.service, svc.displayName)}
                        className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1 ${
                          svc.uploaded
                            ? "bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/25 dark:border-emerald-800/70 hover:bg-emerald-100/70"
                            : "bg-slate-50/70 border-slate-200 dark:bg-zinc-900 dark:border-zinc-800 hover:bg-slate-100/70"
                        } ${selected ? "ring-2 ring-[#0057FF]" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {svc.displayName}
                          </span>
                          {svc.uploaded && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </div>
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {svc.uploaded
                            ? `${formatExactNumber(svc.countries)} countries · ${formatExactNumber(svc.zones)} zones`
                            : "No zone list yet"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Zone Table Card */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-border/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={zoneSearch}
                      onChange={(e) => {
                        setZoneSearch(e.target.value);
                        setZonePage(1);
                      }}
                      placeholder="Search country, code, zone..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                  <Select
                    value={zoneFilterBucket}
                    onValueChange={(v) => {
                      setZoneFilterBucket(v);
                      setZonePage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs rounded-lg">
                      <SelectValue placeholder="All Zones" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Zones</SelectItem>
                      {zoneBuckets.map((zb) => (
                        <SelectItem key={zb} value={zb}>
                          {zb}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={zoneFilterStatus}
                    onValueChange={(v) => {
                      setZoneFilterStatus(v as "all" | "active" | "inactive");
                      setZonePage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-32 text-xs rounded-lg">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                  {zoneMeta.filename && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadSourceZoneFile(zoneMeta.filename, zoneService)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0057FF] hover:underline cursor-pointer"
                      title="Download original uploaded Excel"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span className="max-w-[160px] truncate">{zoneMeta.filename}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-border p-0.5 bg-slate-50 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setZoneViewMode("table")}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        zoneViewMode === "table"
                          ? "bg-white dark:bg-zinc-800 shadow-xs text-slate-900 dark:text-white"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Table2 className="w-3 h-3" /> Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoneViewMode("matrix")}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        zoneViewMode === "matrix"
                          ? "bg-white dark:bg-zinc-800 shadow-xs text-slate-900 dark:text-white"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Grid3X3 className="w-3 h-3" /> Matrix
                    </button>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportZones}
                    className="h-8 px-2.5 text-xs rounded-lg gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </Button>
                  {zoneService && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setRestoreDialogOpen(true)}
                      className="h-8 px-2.5 text-xs rounded-lg gap-1"
                      title="Restore deleted zone countries from another service or recent deletes"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </Button>
                  )}
                  {zoneService && zoneTotal > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setShiftInitialZone(zoneFilterBucket !== "all" ? zoneFilterBucket : "all");
                        setShiftDialogOpen(true);
                      }}
                      className="h-8 px-2.5 text-xs rounded-lg gap-1"
                      title="Shift one or more countries to another zone"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" /> Shift
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => openAddZone()}
                    className="h-8 px-2.5 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> Add Zone
                  </Button>
                  {zoneService && zoneTotal > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDeleteTarget({
                          kind: "zoneService",
                          service: zoneService,
                          displayName: zoneServiceDisplay || zoneService,
                        })
                      }
                      className="h-8 px-2.5 text-xs rounded-lg text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30 gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear Service
                    </Button>
                  )}
                </div>
              </div>

              {missingZoneRecovery &&
                missingZoneRecovery.service.toLowerCase() === zoneService.toLowerCase() &&
                dismissedRecoveryKey !==
                  `${missingZoneRecovery.service}::${missingZoneRecovery.targetZone}` && (
                  <div className="px-3.5 py-2.5 border-b border-amber-200 dark:border-amber-900 bg-amber-50/90 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-amber-900 dark:text-amber-200">
                      <span className="font-bold">{missingZoneRecovery.targetZone}</span> appears
                      missing from{" "}
                      <span className="font-semibold">{zoneServiceDisplay || zoneService}</span> —{" "}
                      <span className="font-semibold">
                        {missingZoneRecovery.entries.length}
                      </span>{" "}
                      missing {missingZoneRecovery.entries.length === 1 ? "country" : "countries"}{" "}
                      found in{" "}
                      <span className="font-semibold">{missingZoneRecovery.sourceDisplay}</span>.
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        disabled={quickRestoring}
                        onClick={() => void handleQuickRestoreMissingZone()}
                        className="h-7 px-2.5 text-[11px] font-semibold bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {quickRestoring
                          ? "Restoring…"
                          : `Restore ${missingZoneRecovery.entries.length} to ${missingZoneRecovery.targetZone}`}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRestoreDialogOpen(true)}
                        className="h-7 px-2.5 text-[11px]"
                      >
                        Review List
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDismissedRecoveryKey(
                            `${missingZoneRecovery.service}::${missingZoneRecovery.targetZone}`
                          )
                        }
                        className="h-7 px-2 text-[11px] text-amber-800 dark:text-amber-300"
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                )}

              {!zoneService ? (
                <div className="py-14 text-center text-xs text-muted-foreground">
                  Select a service from the grid above to inspect, edit, or export its zone mappings.
                </div>
              ) : zoneViewMode === "matrix" ? (
                zonesLoading ? (
                  <div className="py-14 text-center text-xs text-muted-foreground">
                    Loading zone matrix…
                  </div>
                ) : zoneMatrix.columns.length === 0 ? (
                  <div className="py-14 text-center text-xs text-muted-foreground">
                    No zone mappings found for {zoneServiceDisplay || zoneService}.
                  </div>
                ) : (
                  <div className="p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        {zoneServiceDisplay || zoneService}
                      </h4>
                      <span className="text-[11px] text-muted-foreground">
                        {formatExactNumber(zoneMatrix.totalCountries)} countries × {zoneMatrix.columns.length} zones · Drag to shift zone · Click a country to edit
                      </span>
                    </div>
                    <div className="overflow-x-auto border border-border rounded-xl max-h-[520px]">
                      <table className="w-full text-left text-[11px] border-separate border-spacing-0">
                        <thead className="sticky top-0 bg-slate-100 dark:bg-zinc-900 z-10">
                          <tr>
                            {zoneMatrix.columns.map((col) => {
                              const isDropTarget =
                                dragOverZone === col.zone &&
                                draggedZoneEntry !== null &&
                                draggedZoneEntry.zone !== col.zone;
                              return (
                              <th
                                key={col.zone}
                                onDragOver={(e) => {
                                  if (!draggedZoneEntry || draggedZoneEntry.zone === col.zone) return;
                                  e.preventDefault();
                                  setDragOverZone(col.zone);
                                }}
                                onDragLeave={() => {
                                  if (dragOverZone === col.zone) setDragOverZone(null);
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  if (draggedZoneEntry) {
                                    void handleDropCountryOnZone(draggedZoneEntry, col.zone);
                                  }
                                }}
                                className={`px-2.5 py-2 font-bold text-slate-700 dark:text-slate-200 border-b border-r last:border-r-0 border-border align-top min-w-[196px] whitespace-nowrap transition-colors ${
                                  isDropTarget ? "bg-blue-100 dark:bg-blue-950/60" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRenameZoneTarget({ zone: col.zone, count: col.rows.length })
                                    }
                                    title={`Click to rename or merge ${col.zone}`}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border hover:opacity-85 cursor-pointer ${zoneBadgeClass(col.zone)}`}
                                  >
                                    {col.zone}
                                  </button>
                                  <div className="inline-flex items-center gap-0.5">
                                    <span
                                      className="text-[10px] font-semibold text-muted-foreground tabular-nums mr-0.5"
                                      title={`${col.activeCount} active · ${col.inactiveCount} inactive`}
                                    >
                                      {col.rows.length}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRenameZoneTarget({ zone: col.zone, count: col.rows.length })
                                      }
                                      className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-500 hover:text-[#0057FF] cursor-pointer"
                                      title={`Rename ${col.zone}`}
                                    >
                                      <Edit className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openAddZone(col.zone)}
                                      className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-500 hover:text-[#0057FF] cursor-pointer"
                                      title={`Add country to ${col.zone}`}
                                    >
                                      <PlusCircle className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: "zoneBucket",
                                          service: zoneService,
                                          displayName: zoneServiceDisplay || zoneService,
                                          zone: col.zone,
                                          count: col.rows.length,
                                        })
                                      }
                                      className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 cursor-pointer"
                                      title={`Delete ${col.zone} (${col.rows.length} ${col.rows.length === 1 ? "country" : "countries"})`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from({ length: zoneMatrix.maxRows }).map((_, rowIdx) => (
                            <tr key={rowIdx}>
                              {zoneMatrix.columns.map((col) => {
                                const entry = col.rows[rowIdx];
                                const isDropTarget =
                                  dragOverZone === col.zone &&
                                  draggedZoneEntry !== null &&
                                  draggedZoneEntry.zone !== col.zone;
                                if (!entry) {
                                  return (
                                    <td
                                      key={col.zone}
                                      onDragOver={(e) => {
                                        if (!draggedZoneEntry || draggedZoneEntry.zone === col.zone) return;
                                        e.preventDefault();
                                        setDragOverZone(col.zone);
                                      }}
                                      onDragLeave={() => {
                                        if (dragOverZone === col.zone) setDragOverZone(null);
                                      }}
                                      onDrop={(e) => {
                                        e.preventDefault();
                                        if (draggedZoneEntry) {
                                          void handleDropCountryOnZone(draggedZoneEntry, col.zone);
                                        }
                                      }}
                                      className={`px-2.5 py-1.5 border-b border-r last:border-r-0 border-border/40 text-muted-foreground/30 text-center transition-colors ${
                                        isDropTarget ? "bg-blue-50/90 dark:bg-blue-950/35" : ""
                                      }`}
                                    >
                                      —
                                    </td>
                                  );
                                }
                                const entryActive = entry.isActive !== false;
                                const isBeingShifted = shiftingEntryId === entry.id;
                                return (
                                  <td
                                    key={col.zone}
                                    onDragOver={(e) => {
                                      if (!draggedZoneEntry || draggedZoneEntry.zone === col.zone) return;
                                      e.preventDefault();
                                      setDragOverZone(col.zone);
                                    }}
                                    onDragLeave={() => {
                                      if (dragOverZone === col.zone) setDragOverZone(null);
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault();
                                      if (draggedZoneEntry) {
                                        void handleDropCountryOnZone(draggedZoneEntry, col.zone);
                                      }
                                    }}
                                    className={`px-2 py-1 border-b border-r last:border-r-0 border-border/50 align-middle transition-colors ${
                                      isDropTarget ? "bg-blue-50/90 dark:bg-blue-950/35" : ""
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      draggable
                                      disabled={isBeingShifted}
                                      onDragStart={(e) => {
                                        setDraggedZoneEntry(entry);
                                        e.dataTransfer.effectAllowed = "move";
                                        e.dataTransfer.setData("text/plain", String(entry.id));
                                      }}
                                      onDragEnd={() => {
                                        setDraggedZoneEntry(null);
                                        setDragOverZone(null);
                                      }}
                                      onClick={() => openEditZone(entry)}
                                      title={`${entry.country} (${entry.code})${entry.phoneCode ? ` · ${entry.phoneCode}` : ""} · ${entryActive ? "Active" : "Inactive"} — Drag to shift zone or click to edit`}
                                      className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded-md text-left hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-grab active:cursor-grabbing ${
                                        !entryActive ? "opacity-60" : ""
                                      } ${isBeingShifted ? "opacity-40 animate-pulse" : ""}`}
                                    >
                                      <CountryFlagImg
                                        isoCode={entry.code}
                                        name={entry.country}
                                        className="w-4 h-2.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
                                      />
                                      <span className="flex-1 min-w-0 truncate font-medium text-slate-800 dark:text-slate-100">
                                        {entry.country}
                                      </span>
                                      <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                        {entry.code}
                                      </span>
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          entryActive ? "bg-emerald-500" : "bg-slate-400"
                                        }`}
                                        aria-label={entryActive ? "Active" : "Inactive"}
                                      />
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          {(
                            [
                              { key: "code", label: "Code" },
                              { key: "country", label: "Country" },
                              { key: "zone", label: "Zone" },
                              { key: "phoneCode", label: "Phone Code" },
                              { key: "isActive", label: "Status" },
                            ] as const
                          ).map((col) => (
                            <th key={col.key} className="px-3.5 py-2.5">
                              <button
                                type="button"
                                onClick={() => handleZoneSort(col.key)}
                                className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                              >
                                {col.label}
                                <SortIcon field={col.key} activeField={zoneSortField} order={zoneSortOrder} />
                              </button>
                            </th>
                          ))}
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {zonesLoading ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                              Loading zone mappings…
                            </td>
                          </tr>
                        ) : zoneRows.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                              No zone mappings found for {zoneServiceDisplay || zoneService}.
                            </td>
                          </tr>
                        ) : (
                          zoneRows.map((row) => {
                            const isActive = row.isActive !== false;
                            return (
                            <tr
                              key={row.id}
                              className={`hover:bg-slate-50/80 dark:hover:bg-zinc-900/50 ${
                                !isActive ? "opacity-65" : ""
                              }`}
                            >
                              <td className="px-3.5 py-2 font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {row.code}
                              </td>
                              <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-white">
                                {row.country}
                              </td>
                              <td className="px-3.5 py-2">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${zoneBadgeClass(row.zone)}`}
                                >
                                  {row.zone}
                                </span>
                              </td>
                              <td className="px-3.5 py-2 font-mono text-muted-foreground">
                                {row.phoneCode || "—"}
                              </td>
                              <td className="px-3.5 py-2">
                                <button
                                  type="button"
                                  disabled={zoneTogglingId === row.id}
                                  onClick={() => void handleToggleZoneStatus(row)}
                                  title={`Click to mark ${isActive ? "Inactive" : "Active"}`}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                    isActive
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                                      : "bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700"
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      isActive ? "bg-emerald-500" : "bg-slate-400"
                                    }`}
                                  />
                                  {zoneTogglingId === row.id
                                    ? "…"
                                    : isActive
                                      ? "Active"
                                      : "Inactive"}
                                </button>
                              </td>
                              <td className="px-3.5 py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => openEditZone(row)}
                                    className="h-7 w-7 text-slate-500 hover:text-[#0057FF]"
                                    title="Edit zone mapping"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => setDeleteTarget({ kind: "zoneEntry", row })}
                                    className="h-7 w-7 text-slate-500 hover:text-rose-600"
                                    title="Delete zone mapping"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3.5 py-2 border-t border-border/60">
                    <TablePagination
                      page={zonePage}
                      totalPages={zoneTotalPages}
                      total={zoneTotal}
                      pageSize={zonePageSize}
                      onPageChange={setZonePage}
                      onPageSizeChange={(sz) => {
                        setZonePageSize(sz);
                        setZonePage(1);
                      }}
                      showAllOption={false}
                      entityName="zones"
                    />
                  </div>
                </>
              )}
            </Card>
          </TabsContent>
        )}

        {/* TAB 3: VENDOR RATE LISTS */}
        {canManageRates && (
          <TabsContent value="rates" className="space-y-3 mt-0">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-border/70 flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={rateVendor || "all"}
                    onValueChange={(v) => {
                      setRateVendor(v === "all" ? "" : v);
                      setRatePage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs rounded-lg">
                      <SelectValue placeholder="All Vendors" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Vendors</SelectItem>
                      {vendors.map((v) => (
                        <SelectItem key={v.id} value={v.name}>
                          {v.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={rateService}
                    onValueChange={(v) => {
                      setRateService(v);
                      setRateDocType("all");
                      setRateZoneFilter("all");
                      setRatePage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-44 text-xs rounded-lg">
                      <SelectValue placeholder="Choose Service" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableRateServicesForVendor.map((sv) => (
                        <SelectItem key={sv.id} value={sv.name}>
                          {sv.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {rateDocTypes.length > 0 && (
                    <Select
                      value={rateDocType}
                      onValueChange={(v) => {
                        setRateDocType(v);
                        setRatePage(1);
                      }}
                    >
                      <SelectTrigger className="h-8 w-36 text-xs rounded-lg">
                        <SelectValue placeholder="All Doc Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Doc Types</SelectItem>
                        {rateDocTypes.map((dt) => (
                          <SelectItem key={dt} value={dt}>
                            {dt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  {rateZoneBuckets.length > 0 && (
                    <Select
                      value={rateZoneFilter}
                      onValueChange={(v) => {
                        setRateZoneFilter(v);
                        setRatePage(1);
                      }}
                    >
                      <SelectTrigger className="h-8 w-32 text-xs rounded-lg">
                        <SelectValue placeholder="All Zones" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Zones</SelectItem>
                        {rateZoneBuckets.map((zb) => (
                          <SelectItem key={zb} value={zb}>
                            {zb}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  <div className="relative w-44">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={rateSearch}
                      onChange={(e) => {
                        setRateSearch(e.target.value);
                        setRatePage(1);
                      }}
                      placeholder="Zone, weight, price..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-border p-0.5 bg-slate-50 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setRateViewMode("table")}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        rateViewMode === "table"
                          ? "bg-white dark:bg-zinc-800 shadow-xs text-slate-900 dark:text-white"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Table2 className="w-3 h-3" /> Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setRateViewMode("matrix")}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                        rateViewMode === "matrix"
                          ? "bg-white dark:bg-zinc-800 shadow-xs text-slate-900 dark:text-white"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Grid3X3 className="w-3 h-3" /> Matrix
                    </button>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportRates}
                    className="h-8 px-2.5 text-xs rounded-lg gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </Button>
                  <Button
                    size="sm"
                    onClick={openAddRate}
                    className="h-8 px-2.5 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> Add Rate
                  </Button>
                  {rateVendor && rateService && rateTotal > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDeleteTarget({ kind: "rateList", vendor: rateVendor, service: rateService })
                      }
                      className="h-8 px-2.5 text-xs rounded-lg text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30 gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete List
                    </Button>
                  )}
                </div>
              </div>

              {!rateService ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Choose a service above or pick an uploaded rate card from the vendor catalog below.
                </div>
              ) : ratesLoading ? (
                <div className="py-12 text-center text-xs text-muted-foreground">Loading rates…</div>
              ) : rateRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No rate entries match your current filter.
                </div>
              ) : rateViewMode === "table" ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          {(
                            [
                              { key: "vendor", label: "Vendor" },
                              { key: "zone", label: "Zone" },
                              { key: "weight", label: "Weight (kg)" },
                              { key: "price", label: "Price" },
                              { key: "docType", label: "Doc Type" },
                            ] as const
                          ).map((col) => (
                            <th key={col.key} className="px-3.5 py-2.5">
                              <button
                                type="button"
                                onClick={() => handleRateSort(col.key)}
                                className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                              >
                                {col.label}
                                <SortIcon field={col.key} activeField={rateSortField} order={rateSortOrder} />
                              </button>
                            </th>
                          ))}
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {rateRows.map((row) => (
                          <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-900/50">
                            <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-white">
                              {row.vendor}
                            </td>
                            <td className="px-3.5 py-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${zoneBadgeClass(row.zone)}`}
                              >
                                {row.zone}
                              </span>
                            </td>
                            <td className="px-3.5 py-2 tabular-nums font-semibold">{row.weight} kg</td>
                            <td className="px-3.5 py-2 tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {formatExactCurrency(row.price, "PKR")}
                            </td>
                            <td className="px-3.5 py-2 text-muted-foreground">{row.docType}</td>
                            <td className="px-3.5 py-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openEditRate(row)}
                                  className="h-7 w-7 text-slate-500 hover:text-[#0057FF]"
                                  title="Edit rate entry"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setDeleteTarget({ kind: "rateEntry", row })}
                                  className="h-7 w-7 text-slate-500 hover:text-rose-600"
                                  title="Delete rate entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3.5 py-2 border-t border-border/60">
                    <TablePagination
                      page={ratePage}
                      totalPages={rateTotalPages}
                      total={rateTotal}
                      pageSize={ratePageSize}
                      onPageChange={setRatePage}
                      onPageSizeChange={(sz) => {
                        setRatePageSize(sz);
                        setRatePage(1);
                      }}
                      showAllOption={false}
                      entityName="rates"
                    />
                  </div>
                </>
              ) : (
                <div className="p-3 space-y-4">
                  {matrixGroups.map((group) => (
                    <div key={group.docType} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          {group.docType}
                        </h4>
                        <span className="text-[11px] text-muted-foreground">
                          {group.rows.length} weight slabs × {group.zones.length} zones · Click a price to edit
                        </span>
                      </div>
                      <div className="overflow-x-auto border border-border rounded-xl max-h-[420px]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="sticky top-0 bg-slate-100 dark:bg-zinc-900 border-b z-10">
                            <tr>
                              <th className="sticky left-0 bg-slate-100 dark:bg-zinc-900 px-3 py-2 font-bold text-slate-600 dark:text-slate-300 z-20 border-r">
                                Weight (kg)
                              </th>
                              {group.zones.map((z) => (
                                <th
                                  key={z}
                                  className="px-2.5 py-2 text-right font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                                >
                                  {z}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {group.rows.map((mr) => (
                              <tr key={mr.weight} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                                <td className="sticky left-0 bg-white dark:bg-zinc-950 px-3 py-1.5 font-bold tabular-nums border-r whitespace-nowrap">
                                  {mr.weight}
                                </td>
                                {group.zones.map((z) => {
                                  const cell = mr.prices[z];
                                  return (
                                    <td key={z} className="px-2.5 py-1.5 text-right tabular-nums whitespace-nowrap">
                                      {cell ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openEditRate({
                                              id: cell.id,
                                              vendor: rateVendor || "",
                                              service: rateService,
                                              zone: z,
                                              weight: mr.weight,
                                              price: cell.price,
                                              docType: group.docType,
                                            })
                                          }
                                          className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                        >
                                          {formatExactNumber(cell.price)}
                                        </button>
                                      ) : (
                                        <span className="text-muted-foreground/40">—</span>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Uploaded Vendor Rate Catalog */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Vendor Rate Catalog ({formatExactNumber(statsData?.rateLists.length ?? 0)})
                  </h3>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={rateListSearch}
                      onChange={(e) => setRateListSearch(e.target.value)}
                      placeholder="Filter vendor, service, file..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                </div>

                {groupedRateLists.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No matching vendor rate lists found.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {groupedRateLists.map(({ vendor, items }) => (
                      <div key={vendor} className="rounded-xl border border-border/80 bg-slate-50/50 dark:bg-zinc-900/30 p-2.5 space-y-2">
                        <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{vendor}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {items.length} {items.length === 1 ? "service" : "services"}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                          {items.map((rl) => {
                            const selected = rateVendor === rl.vendor && rateService === rl.service;
                            return (
                              <button
                                key={rl.key}
                                type="button"
                                onClick={() => selectRatePair(rl.vendor, rl.service)}
                                className={`text-left p-2.5 rounded-xl border bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/25 dark:border-emerald-800/70 hover:bg-emerald-100/60 transition-all cursor-pointer space-y-1 ${
                                  selected ? "ring-2 ring-[#0057FF]" : ""
                                }`}
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {rl.service}
                                  </span>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                </div>
                                <p className="text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
                                  {formatExactNumber(rl.count)} rows · {formatExactNumber(rl.zones)} zones · {rl.minWeight}–{rl.maxWeight} kg
                                </p>
                                {rl.filename && (
                                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 truncate inline-flex items-center gap-1 max-w-full">
                                    <FileSpreadsheet className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{rl.filename}</span>
                                  </p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* TAB 4: QUICK LOOKUP */}
        <TabsContent value="lookup" className="space-y-3 mt-0">
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
            <CardContent className="p-4">
              <form onSubmit={(e) => void handleRunLookup(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <div className="lg:col-span-2">
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                    Country / ISO Code / Phone Code
                  </Label>
                  <Input
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    placeholder="e.g. United States, US, +44"
                    className="h-9 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                    Service
                  </Label>
                  <Select value={lookupService} onValueChange={setLookupService}>
                    <SelectTrigger className="h-9 text-xs rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Services</SelectItem>
                      {allServiceNames.map((n) => (
                        <SelectItem key={n} value={n.toLowerCase()}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                    Vendor
                  </Label>
                  <Select value={lookupVendor} onValueChange={setLookupVendor}>
                    <SelectTrigger className="h-9 text-xs rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Vendors</SelectItem>
                      {vendors.map((v) => (
                        <SelectItem key={v.id} value={v.name}>
                          {v.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                    Weight (kg)
                  </Label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={lookupWeight}
                    onChange={(e) => setLookupWeight(e.target.value)}
                    className="h-9 text-xs rounded-lg"
                  />
                </div>
                <div>
                  <Button
                    type="submit"
                    disabled={lookupLoading}
                    className="w-full h-9 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {lookupLoading ? "Checking…" : "Check Zone & Rate"}
                  </Button>
                </div>
                <div className="sm:col-span-2 lg:col-span-6 flex items-center gap-2 pt-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Doc Type:
                  </span>
                  {["Non Document", "Document", "Envelope", "FedEx Pak", "all"].map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setLookupDocType(dt)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                        lookupDocType === dt
                          ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                          : "bg-white text-slate-600 border-slate-200 dark:bg-zinc-900 dark:text-slate-300 dark:border-zinc-700"
                      }`}
                    >
                      {dt === "all" ? "All" : dt}
                    </button>
                  ))}
                </div>
              </form>
            </CardContent>
          </Card>

          {lookupResult && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Matched Zones ({formatExactNumber(lookupResult.zoneMatches.length)})
                  </h3>
                  <span className="text-[11px] text-muted-foreground">Query: {lookupResult.query}</span>
                </div>
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Service</th>
                        <th className="px-3 py-2">Country</th>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Zone</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {lookupResult.zoneMatches.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
                            No matching zones found.
                          </td>
                        </tr>
                      ) : (
                        lookupResult.zoneMatches.map((m) => {
                          const mActive = m.isActive !== false;
                          return (
                          <tr key={m.id} className={!mActive ? "opacity-65" : undefined}>
                            <td className="px-3 py-2 font-semibold">{m.service}</td>
                            <td className="px-3 py-2">{m.country}</td>
                            <td className="px-3 py-2 font-mono">{m.code}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${zoneBadgeClass(m.zone)}`}
                              >
                                {m.zone}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  mActive
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                                    : "bg-slate-100 text-slate-600 border-slate-300 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700"
                                }`}
                              >
                                {mActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Estimated Vendor Rates ({formatExactNumber(lookupResult.rateMatches.length)})
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    {lookupResult.weight ? `≥ ${lookupResult.weight} kg` : "Enter weight"}
                  </span>
                </div>
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Vendor</th>
                        <th className="px-3 py-2">Service</th>
                        <th className="px-3 py-2">Zone</th>
                        <th className="px-3 py-2 text-right">Slab</th>
                        <th className="px-3 py-2 text-right">Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {lookupResult.rateMatches.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
                            No matching vendor rates found for this query/weight.
                          </td>
                        </tr>
                      ) : (
                        lookupResult.rateMatches.map((rm) => (
                          <tr key={rm.id}>
                            <td className="px-3 py-2 font-semibold">{rm.vendor}</td>
                            <td className="px-3 py-2">{rm.service}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${zoneBadgeClass(rm.zone)}`}
                              >
                                {rm.zone}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{rm.weight} kg</td>
                            <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                              {formatExactCurrency(rm.price, "PKR")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Add / Edit Zone Dialog */}
      <Dialog open={zoneDialogOpen} onOpenChange={setZoneDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingZone ? "Edit Zone Mapping" : "Add Zone Mapping"}</DialogTitle>
            <DialogDescription>
              Map a destination country, ISO/IATA code, and phone code to a carrier zone. Select from any field to auto-fill all three.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs mb-1 block">Service</Label>
              <Input
                value={zoneForm.service}
                onChange={(e) => setZoneForm((p) => ({ ...p, service: e.target.value }))}
                placeholder="e.g. DHL_PK"
              />
            </div>
            <ZoneCountryAutofillFields
              values={{
                code: zoneForm.code,
                country: zoneForm.country,
                phoneCode: zoneForm.phoneCode,
              }}
              onChange={(next) => setZoneForm((p) => ({ ...p, ...next }))}
              existingMappings={otherServiceZones}
              zoneField={
                <div>
                  <Label className="text-xs mb-1 block">Zone</Label>
                  <Input
                    list="zone-name-suggestions"
                    value={zoneForm.zone}
                    onChange={(e) => setZoneForm((p) => ({ ...p, zone: e.target.value }))}
                    placeholder="Zone 4"
                  />
                  {zoneBuckets.length > 0 && (
                    <datalist id="zone-name-suggestions">
                      {zoneBuckets.map((zb) => (
                        <option key={zb} value={zb} />
                      ))}
                    </datalist>
                  )}
                </div>
              }
            />
            <div>
              <Label className="text-xs mb-1.5 block">Status</Label>
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setZoneForm((p) => ({ ...p, isActive: true }))}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    zoneForm.isActive
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => setZoneForm((p) => ({ ...p, isActive: false }))}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    !zoneForm.isActive
                      ? "bg-slate-600 text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Inactive
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">
                Each country can only be assigned to one zone per service, whether Active or Inactive.
              </p>
            </div>
            {zoneDuplicateConflict && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {formatDuplicateZoneMessage(zoneDuplicateConflict, zoneForm.service)} Edit that existing mapping to change its zone or status.
              </div>
            )}
          </div>
          <DialogFooter className={editingZone ? "sm:justify-between" : undefined}>
            {editingZone && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const rowToDelete = editingZone;
                  setZoneDialogOpen(false);
                  setDeleteTarget({ kind: "zoneEntry", row: rowToDelete });
                }}
                className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900 dark:hover:bg-rose-950/40 gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </Button>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setZoneDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={zoneSaving || Boolean(zoneDuplicateConflict)}
                onClick={() => void handleSaveZone()}
                className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
              >
                {zoneSaving ? "Saving…" : editingZone ? "Save Changes" : "Add Zone"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename / Merge Zone Dialog */}
      {renameZoneTarget !== null && (
        <RenameZoneDialog
          open={renameZoneTarget !== null}
          onOpenChange={(open) => {
            if (!open) setRenameZoneTarget(null);
          }}
          service={zoneService}
          serviceDisplay={zoneServiceDisplay || zoneService}
          fromZone={renameZoneTarget?.zone ?? ""}
          sourceCount={renameZoneTarget?.count ?? 0}
          existingZones={zoneMatrix.columns.map((c) => ({ zone: c.zone, count: c.rows.length }))}
          zoneBadgeClass={zoneBadgeClass}
          onRenamed={async () => {
            setZoneFilterBucket("all");
            await Promise.all([loadStats(), fetchZones()]);
          }}
        />
      )}

      {/* Bulk Shift Countries Dialog */}
      {shiftDialogOpen && (
        <ShiftCountriesDialog
          open={shiftDialogOpen}
          onOpenChange={setShiftDialogOpen}
          service={zoneService}
          serviceDisplay={zoneServiceDisplay || zoneService}
          initialFromZone={shiftInitialZone}
          zoneBadgeClass={zoneBadgeClass}
          onShifted={async () => {
            await Promise.all([loadStats(), fetchZones()]);
          }}
        />
      )}

      {/* Restore Missing / Deleted Zone Countries Dialog */}
      {restoreDialogOpen && (
        <RestoreZonesDialog
          open={restoreDialogOpen}
          onOpenChange={setRestoreDialogOpen}
          service={zoneService}
          serviceDisplay={zoneServiceDisplay || zoneService}
          availableServices={statsData?.zoneServices ?? []}
          zoneBadgeClass={zoneBadgeClass}
          onRestored={async () => {
            await Promise.all([loadStats(), fetchZones()]);
          }}
        />
      )}

      {/* Add / Edit Rate Dialog */}
      <Dialog open={rateDialogOpen} onOpenChange={setRateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingRate ? "Edit Rate Entry" : "Add Rate Entry"}</DialogTitle>
            <DialogDescription>
              Configure vendor pricing for a specific service, document type, zone, and weight slab.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Vendor</Label>
                <Input
                  value={rateForm.vendor}
                  onChange={(e) => setRateForm((p) => ({ ...p, vendor: e.target.value }))}
                  placeholder="Vendor name"
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Service</Label>
                <Input
                  value={rateForm.service}
                  onChange={(e) => setRateForm((p) => ({ ...p, service: e.target.value }))}
                  placeholder="Service name"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Doc Type</Label>
                <Input
                  value={rateForm.docType}
                  onChange={(e) => setRateForm((p) => ({ ...p, docType: e.target.value }))}
                  placeholder="Non Document"
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Zone</Label>
                <Input
                  value={rateForm.zone}
                  onChange={(e) => setRateForm((p) => ({ ...p, zone: e.target.value }))}
                  placeholder="Zone 1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Weight (kg)</Label>
                <Input
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={rateForm.weight}
                  onChange={(e) => setRateForm((p) => ({ ...p, weight: e.target.value }))}
                  placeholder="1.0"
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Price (PKR)</Label>
                <Input
                  type="number"
                  min="0"
                  value={rateForm.price}
                  onChange={(e) => setRateForm((p) => ({ ...p, price: e.target.value }))}
                  placeholder="5000"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRateDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={rateSaving}
              onClick={() => void handleSaveRate()}
              className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
            >
              {rateSaving ? "Saving…" : editingRate ? "Save Changes" : "Add Rate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Excel Dialog */}
      <Dialog open={uploadDialog !== null} onOpenChange={(o) => !o && setUploadDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {uploadDialog === "zones" ? "Upload Zone Excel Sheet" : "Upload Vendor Rate List"}
            </DialogTitle>
            <DialogDescription>
              {uploadDialog === "zones"
                ? "Replaces existing zone mappings for the selected service."
                : "Replaces existing rates for the selected vendor & service. Supports Document, Non Document, FedEx Pak, and Envelope sections."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {uploadDialog === "rates" && (
              <div>
                <Label className="text-xs mb-1 block">Vendor</Label>
                <Select value={uploadVendor} onValueChange={setUploadVendor}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Choose Vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.name}>
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label className="text-xs mb-1 block">Service</Label>
              <Select value={uploadService} onValueChange={setUploadService}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Choose Service" />
                </SelectTrigger>
                <SelectContent>
                  {allServiceNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) setUploadFile(dropped);
              }}
              className="border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-xl p-6 text-center cursor-pointer hover:border-[#0057FF] transition-colors bg-slate-50/50 dark:bg-zinc-900/40"
            >
              <FileSpreadsheet className="w-8 h-8 mx-auto text-[#0057FF] mb-2" />
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {uploadFile ? uploadFile.name : "Click to select or drag & drop Excel (.xlsx, .xls)"}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {uploadFile
                  ? `${Math.round(uploadFile.size / 1024)} KB`
                  : "Maximum clarity with standard carrier Excel templates"}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setUploadFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={uploading || !uploadFile}
              onClick={() => void handleUploadSubmit()}
              className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
            >
              {uploading ? "Uploading…" : "Upload & Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Dialog */}
      <Dialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Delete</DialogTitle>
            <DialogDescription>
              {deleteTarget?.kind === "zoneEntry" &&
                `Delete zone mapping for "${deleteTarget.row.country}" (${deleteTarget.row.code} → ${deleteTarget.row.zone})?`}
              {deleteTarget?.kind === "zoneBucket" &&
                `Delete ALL ${deleteTarget.count} ${deleteTarget.count === 1 ? "country" : "countries"} in "${deleteTarget.zone}" for "${deleteTarget.displayName}"? Other zones will not be affected. This action cannot be undone.`}
              {deleteTarget?.kind === "zoneService" &&
                `Delete ALL zone mappings for service "${deleteTarget.displayName}"? This action cannot be undone.`}
              {deleteTarget?.kind === "rateEntry" &&
                `Delete rate entry for ${deleteTarget.row.vendor} / ${deleteTarget.row.service} (${deleteTarget.row.zone}, ${deleteTarget.row.weight} kg)?`}
              {deleteTarget?.kind === "rateList" &&
                `Delete the entire rate list for ${deleteTarget.vendor} - ${deleteTarget.service}? This action cannot be undone.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
