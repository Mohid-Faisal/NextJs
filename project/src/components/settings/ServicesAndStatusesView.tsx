"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Box,
  Briefcase,
  Building,
  CheckCircle2,
  Clock,
  Download,
  Edit,
  Globe,
  Layers,
  MapPin,
  Package,
  Plane,
  PlusCircle,
  RefreshCw,
  Search,
  Ship,
  Sliders,
  Trash2,
  Truck,
  XCircle,
  type LucideIcon,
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
import {
  escapeCsvCell,
  formatExactNumber,
  groupVendorServices,
  toSlugCode,
  validateServiceInput,
  validateStatusInput,
  type DeliveryStatusItem,
  type ServiceModeItem,
  type SimpleCatalogItem,
  type VendorServiceMapping,
} from "@/lib/settings/servicesStatusesUtils";
import type { ServicesStatusesStatsPayload } from "./servicesStatusesTypes";

const ChartFallback = () => (
  <div className="h-[260px] rounded-xl bg-slate-100/60 dark:bg-slate-800/40 animate-pulse" />
);

const ServicesByModeChart = dynamic(
  () => import("./ServicesAndStatusesCharts").then((m) => m.ServicesByModeChart),
  { ssr: false, loading: ChartFallback }
);
const ShipmentsByStatusChart = dynamic(
  () => import("./ServicesAndStatusesCharts").then((m) => m.ShipmentsByStatusChart),
  { ssr: false, loading: ChartFallback }
);
const VendorServiceCoverageChart = dynamic(
  () => import("./ServicesAndStatusesCharts").then((m) => m.VendorServiceCoverageChart),
  { ssr: false, loading: ChartFallback }
);

type TabId = "overview" | "statuses" | "services" | "catalogs";
type ServicesSubTab = "services" | "vendorServices";
type CatalogKind = "shippingMode" | "deliveryTime" | "packagingType" | "agency" | "office";

const ICON_OPTIONS: Array<{ name: string; Icon: LucideIcon }> = [
  { name: "Clock", Icon: Clock },
  { name: "Package", Icon: Package },
  { name: "Truck", Icon: Truck },
  { name: "Plane", Icon: Plane },
  { name: "Ship", Icon: Ship },
  { name: "Globe", Icon: Globe },
  { name: "MapPin", Icon: MapPin },
  { name: "CheckCircle2", Icon: CheckCircle2 },
  { name: "AlertTriangle", Icon: AlertTriangle },
  { name: "XCircle", Icon: XCircle },
  { name: "Box", Icon: Box },
];

const ICON_MAP = new Map<string, LucideIcon>(ICON_OPTIONS.map((i) => [i.name, i.Icon]));

const COLOR_SWATCHES = [
  "#4F46E5",
  "#0057FF",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#8B5CF6",
  "#64748B",
];

const SERVICE_MODES = ["Air", "Sea", "Land", "Express", "Rail", "Courier"];
const CURRENCIES = ["USD", "PKR", "EUR", "GBP", "AED", "SAR", "INR"];

const CATALOG_META: Record<
  CatalogKind,
  {
    title: string;
    subtitle: string;
    endpoint: string;
    addLabel: string;
    hasCode: boolean;
    Icon: LucideIcon;
  }
> = {
  shippingMode: {
    title: "Shipping Modes",
    subtitle: "Transport types (Air, Sea, Road, Courier)",
    endpoint: "/api/settings/shippingMode",
    addLabel: "Add Mode",
    hasCode: false,
    Icon: Layers,
  },
  deliveryTime: {
    title: "Delivery Times",
    subtitle: "Standard transit windows for quotes",
    endpoint: "/api/settings/deliveryTime",
    addLabel: "Add Window",
    hasCode: false,
    Icon: Clock,
  },
  packagingType: {
    title: "Packaging Types",
    subtitle: "Box, Flyer, Pallet, Crate, Envelope",
    endpoint: "/api/settings/packagingType",
    addLabel: "Add Packaging",
    hasCode: false,
    Icon: Package,
  },
  agency: {
    title: "Branches",
    subtitle: "Regional branches and agent agencies",
    endpoint: "/api/agencies",
    addLabel: "Add Branch",
    hasCode: true,
    Icon: Building,
  },
  office: {
    title: "Offices",
    subtitle: "Pickup and drop-off hubs",
    endpoint: "/api/offices",
    addLabel: "Add Office",
    hasCode: true,
    Icon: MapPin,
  },
};

function StatusActivePill({ status }: { status?: string | null }) {
  const active = !status || status === "Active";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
        active
          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
          : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
      }`}
    >
      {active ? "Active" : "Inactive"}
    </span>
  );
}

type DeleteState =
  | { kind: "status"; item: DeliveryStatusItem }
  | { kind: "service"; item: ServiceModeItem }
  | { kind: "vendorService"; item: VendorServiceMapping }
  | { kind: "catalog"; catalog: CatalogKind; item: SimpleCatalogItem }
  | null;

export function ServicesAndStatusesView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTab = useMemo<TabId>(() => {
    const t = searchParams.get("tab");
    if (t === "statuses" || t === "services" || t === "catalogs" || t === "overview") return t;
    return "overview";
  }, [searchParams]);

  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [servicesSubTab, setServicesSubTab] = useState<ServicesSubTab>("services");
  const [data, setData] = useState<ServicesStatusesStatsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [statusSearch, setStatusSearch] = useState("");
  const [statusStateFilter, setStatusStateFilter] = useState<"all" | "Active" | "Inactive">("all");
  const [serviceSearch, setServiceSearch] = useState("");
  const [serviceModeFilter, setServiceModeFilter] = useState("all");
  const [serviceStateFilter, setServiceStateFilter] = useState<"all" | "Active" | "Inactive">("all");
  const [vendorSearch, setVendorSearch] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");

  // Dialogs
  const [statusDialog, setStatusDialog] = useState(false);
  const [editingStatus, setEditingStatus] = useState<DeliveryStatusItem | null>(null);
  const [statusForm, setStatusForm] = useState({
    name: "",
    code: "",
    icon: "Clock",
    color: "#4F46E5",
    order: 0,
    status: "Active" as "Active" | "Inactive",
  });
  const [statusSaving, setStatusSaving] = useState(false);

  const [serviceDialog, setServiceDialog] = useState(false);
  const [editingService, setEditingService] = useState<ServiceModeItem | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: "",
    code: "",
    mode: "Air",
    currency: "USD",
    status: "Active" as "Active" | "Inactive",
  });
  const [serviceSaving, setServiceSaving] = useState(false);

  const [vsDialog, setVsDialog] = useState(false);
  const [vsForm, setVsForm] = useState({ vendor: "", service: "" });
  const [vsSaving, setVsSaving] = useState(false);

  const [catalogDialog, setCatalogDialog] = useState<CatalogKind | null>(null);
  const [editingCatalogItem, setEditingCatalogItem] = useState<SimpleCatalogItem | null>(null);
  const [catalogForm, setCatalogForm] = useState({ name: "", code: "" });
  const [catalogSaving, setCatalogSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DeleteState>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/services-statuses/stats", { cache: "no-store" });
      const json = (await res.json()) as ServicesStatusesStatsPayload;
      if (json?.success) setData(json);
    } catch {
      toast.error("Failed to load services & statuses");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Derived filtered lists
  const filteredStatuses = useMemo(() => {
    const q = statusSearch.trim().toLowerCase();
    return (data?.statuses ?? []).filter((s) => {
      if (statusStateFilter !== "all" && (s.status || "Active") !== statusStateFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !(s.code || "").toLowerCase().includes(q) &&
        !(s.icon || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.statuses, statusSearch, statusStateFilter]);

  const filteredServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    return (data?.services ?? []).filter((sv) => {
      if (serviceModeFilter !== "all" && (sv.mode || "Air") !== serviceModeFilter) return false;
      if (serviceStateFilter !== "all" && (sv.status || "Active") !== serviceStateFilter) return false;
      if (
        q &&
        !sv.name.toLowerCase().includes(q) &&
        !(sv.code || "").toLowerCase().includes(q) &&
        !(sv.mode || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.services, serviceSearch, serviceModeFilter, serviceStateFilter]);

  const groupedVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    const filtered = (data?.vendorServices ?? []).filter(
      (vs) =>
        !q ||
        vs.vendor.toLowerCase().includes(q) ||
        vs.service.toLowerCase().includes(q)
    );
    return groupVendorServices(filtered);
  }, [data?.vendorServices, vendorSearch]);

  const availableModes = useMemo(() => {
    const set = new Set<string>(SERVICE_MODES);
    for (const sv of data?.services ?? []) if (sv.mode) set.add(sv.mode);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data?.services]);

  // CRUD handlers
  const openAddStatus = () => {
    setEditingStatus(null);
    setStatusForm({
      name: "",
      code: "",
      icon: "Clock",
      color: "#4F46E5",
      order: (data?.statuses.length ?? 0) + 1,
      status: "Active",
    });
    setStatusDialog(true);
  };

  const openEditStatus = (item: DeliveryStatusItem) => {
    setEditingStatus(item);
    setStatusForm({
      name: item.name,
      code: item.code || toSlugCode(item.name),
      icon: item.icon || "Clock",
      color: item.color || "#4F46E5",
      order: item.order ?? 0,
      status: item.status === "Inactive" ? "Inactive" : "Active",
    });
    setStatusDialog(true);
  };

  const handleSaveStatus = async () => {
    const validated = validateStatusInput(statusForm);
    if (!validated.ok) return void toast.error(validated.error);
    setStatusSaving(true);
    try {
      const res = await fetch("/api/settings/deliveryStatus", {
        method: editingStatus ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingStatus ? { id: editingStatus.id, ...validated.data } : validated.data),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save status");
        return;
      }
      toast.success(editingStatus ? "Status updated" : "Status created");
      setStatusDialog(false);
      await loadData();
    } finally {
      setStatusSaving(false);
    }
  };

  const handleToggleStatusActive = async (item: DeliveryStatusItem) => {
    const next = (item.status || "Active") === "Active" ? "Inactive" : "Active";
    const res = await fetch("/api/settings/deliveryStatus", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: next }),
    });
    if (res.ok) {
      toast.success(`"${item.name}" marked ${next}`);
      await loadData();
    } else {
      toast.error("Failed to update status");
    }
  };

  const handleMoveStatus = async (item: DeliveryStatusItem, dir: -1 | 1) => {
    const list = data?.statuses ?? [];
    const idx = list.findIndex((s) => s.id === item.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
    const neighbor = list[swapIdx];
    const orderA = item.order ?? idx;
    const orderB = neighbor.order ?? swapIdx;
    const nextOrderA = orderA === orderB ? swapIdx : orderB;
    const nextOrderB = orderA === orderB ? idx : orderA;

    const [r1, r2] = await Promise.all([
      fetch("/api/settings/deliveryStatus", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, order: nextOrderA }),
      }),
      fetch("/api/settings/deliveryStatus", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: neighbor.id, order: nextOrderB }),
      }),
    ]);
    if (r1.ok && r2.ok) {
      await loadData();
    } else {
      toast.error("Failed to reorder statuses");
    }
  };

  const openAddService = () => {
    setEditingService(null);
    setServiceForm({ name: "", code: "", mode: "Air", currency: "USD", status: "Active" });
    setServiceDialog(true);
  };

  const openEditService = (item: ServiceModeItem) => {
    setEditingService(item);
    setServiceForm({
      name: item.name,
      code: item.code || toSlugCode(item.name),
      mode: item.mode || "Air",
      currency: item.currency || "USD",
      status: item.status === "Inactive" ? "Inactive" : "Active",
    });
    setServiceDialog(true);
  };

  const handleSaveService = async () => {
    const validated = validateServiceInput(serviceForm);
    if (!validated.ok) return void toast.error(validated.error);
    setServiceSaving(true);
    try {
      const res = await fetch("/api/settings/serviceMode", {
        method: editingService ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingService ? { id: editingService.id, ...validated.data } : validated.data),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save service");
        return;
      }
      toast.success(editingService ? "Service updated" : "Service created");
      setServiceDialog(false);
      await loadData();
    } finally {
      setServiceSaving(false);
    }
  };

  const handleToggleServiceActive = async (item: ServiceModeItem) => {
    const next = (item.status || "Active") === "Active" ? "Inactive" : "Active";
    const res = await fetch("/api/settings/serviceMode", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: next }),
    });
    if (res.ok) {
      toast.success(`"${item.name}" marked ${next}`);
      await loadData();
    } else {
      toast.error("Failed to update service");
    }
  };

  const handleSaveVendorService = async () => {
    if (!vsForm.vendor || !vsForm.service) {
      toast.error("Select both a vendor and a service.");
      return;
    }
    setVsSaving(true);
    try {
      const res = await fetch("/api/settings/vendorService", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vsForm),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to map vendor service");
        return;
      }
      toast.success(`Mapped ${vsForm.vendor} → ${vsForm.service}`);
      setVsDialog(false);
      await loadData();
    } finally {
      setVsSaving(false);
    }
  };

  const openAddCatalog = (kind: CatalogKind) => {
    setEditingCatalogItem(null);
    setCatalogForm({ name: "", code: "" });
    setCatalogDialog(kind);
  };

  const openEditCatalog = (kind: CatalogKind, item: SimpleCatalogItem) => {
    setEditingCatalogItem(item);
    setCatalogForm({ name: item.name, code: item.code || "" });
    setCatalogDialog(kind);
  };

  const handleSaveCatalog = async () => {
    if (!catalogDialog) return;
    const meta = CATALOG_META[catalogDialog];
    if (!catalogForm.name.trim()) return void toast.error("Name is required.");
    if (meta.hasCode && !catalogForm.code.trim()) return void toast.error("Short code is required.");
    setCatalogSaving(true);
    try {
      const url = editingCatalogItem && meta.hasCode
        ? `${meta.endpoint}/${editingCatalogItem.id}`
        : meta.endpoint;
      const method = editingCatalogItem ? "PUT" : "POST";
      const body = editingCatalogItem
        ? meta.hasCode
          ? { name: catalogForm.name.trim(), code: catalogForm.code.trim() }
          : { id: editingCatalogItem.id, name: catalogForm.name.trim() }
        : meta.hasCode
          ? { name: catalogForm.name.trim(), code: catalogForm.code.trim() }
          : { name: catalogForm.name.trim() };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save item");
        return;
      }
      toast.success(editingCatalogItem ? "Updated successfully" : "Added successfully");
      setCatalogDialog(null);
      await loadData();
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      let url = "";
      if (deleteTarget.kind === "status") {
        url = `/api/settings/deliveryStatus?id=${deleteTarget.item.id}`;
      } else if (deleteTarget.kind === "service") {
        url = `/api/settings/serviceMode?id=${deleteTarget.item.id}`;
      } else if (deleteTarget.kind === "vendorService") {
        url = `/api/settings/vendorService?id=${deleteTarget.item.id}`;
      } else {
        const meta = CATALOG_META[deleteTarget.catalog];
        url = meta.hasCode
          ? `${meta.endpoint}/${deleteTarget.item.id}`
          : `${meta.endpoint}?id=${deleteTarget.item.id}`;
      }
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Delete failed");
        return;
      }
      toast.success("Deleted successfully");
      setDeleteTarget(null);
      await loadData();
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const isStatuses = activeTab === "statuses";
    const csv = isStatuses
      ? [
          ["Order", "Name", "Code", "Icon", "Color", "Status", "Shipments"].join(","),
          ...data.statuses.map((s) =>
            [s.order ?? 0, s.name, s.code ?? "", s.icon ?? "", s.color ?? "", s.status ?? "Active", s.shipmentCount ?? 0]
              .map(escapeCsvCell)
              .join(",")
          ),
        ].join("\n")
      : [
          ["Service", "Code", "Mode", "Status", "Shipments", "Zones", "Rates", "Vendors"].join(","),
          ...data.services.map((sv) =>
            [sv.name, sv.code ?? "", sv.mode ?? "", sv.status ?? "Active", sv.shipmentCount ?? 0, sv.zoneCount ?? 0, sv.rateCount ?? 0, sv.vendorCount ?? 0]
              .map(escapeCsvCell)
              .join(",")
          ),
        ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isStatuses ? "shipment-statuses.csv" : "shipping-services.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported CSV");
  };

  const sm = data?.summary;
  const PreviewIcon = ICON_MAP.get(statusForm.icon) ?? Clock;

  const catalogLists: Record<CatalogKind, SimpleCatalogItem[]> = {
    shippingMode: data?.shippingModes ?? [],
    deliveryTime: data?.deliveryTimes ?? [],
    packagingType: data?.packagingTypes ?? [],
    agency: data?.agencies ?? [],
    office: data?.offices ?? [],
  };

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
              <Sliders className="w-5 h-5 text-[#0057FF] shrink-0" />
              Services &amp; Shipment Statuses
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              Unified workspace for shipment lifecycle statuses, services, vendor mappings, modes, and hubs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            disabled={loading}
            className="h-8 px-2.5 text-xs rounded-lg"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={!data}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={openAddStatus}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Add Status
          </Button>
          <Button
            size="sm"
            onClick={openAddService}
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Add Service
          </Button>
        </div>
      </div>

      {/* 5-Card Exact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Sliders className="w-3 h-3 text-[#0057FF]" /> Statuses
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {loading ? "…" : `${formatExactNumber(sm?.activeStatuses)} / ${formatExactNumber(sm?.totalStatuses)}`}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatExactNumber(sm?.totalShipmentsTracked)} tracked shipments
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Truck className="w-3 h-3 text-emerald-600" /> Services
            </p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {loading ? "…" : `${formatExactNumber(sm?.activeServices)} / ${formatExactNumber(sm?.totalServices)}`}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Active shipping services</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Briefcase className="w-3 h-3 text-indigo-600" /> Vendor Maps
            </p>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
              {loading ? "…" : formatExactNumber(sm?.totalVendorMappings)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {formatExactNumber(sm?.vendorsWithMappings)} active vendors
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Layers className="w-3 h-3 text-amber-600" /> Attributes
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {loading
                ? "…"
                : formatExactNumber(
                    (sm?.totalShippingModes ?? 0) +
                      (sm?.totalDeliveryTimes ?? 0) +
                      (sm?.totalPackagingTypes ?? 0)
                  )}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {sm?.totalShippingModes ?? 0} modes · {sm?.totalDeliveryTimes ?? 0} times · {sm?.totalPackagingTypes ?? 0} pkg
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs col-span-2 lg:col-span-1">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Building className="w-3 h-3 text-slate-500" /> Hubs
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {loading ? "…" : formatExactNumber((sm?.totalBranches ?? 0) + (sm?.totalOffices ?? 0))}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {sm?.totalBranches ?? 0} branches · {sm?.totalOffices ?? 0} offices
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Full-Width Equal Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabId)} className="space-y-3">
        <TabsList className="grid w-full h-10 grid-cols-2 sm:grid-cols-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-1 shadow-xs">
          {[
            { id: "overview" as const, label: "Overview & BI", Icon: BarChart3 },
            { id: "statuses" as const, label: "Shipment Statuses", Icon: Sliders, count: sm?.totalStatuses },
            { id: "services" as const, label: "Services & Vendors", Icon: Truck, count: sm?.totalServices },
            { id: "catalogs" as const, label: "Catalogs & Hubs", Icon: Building },
          ].map(({ id, label, Icon, count }) => (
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
            <ShipmentsByStatusChart data={data?.charts.shipmentsByStatus ?? []} />
            <ServicesByModeChart data={data?.charts.servicesByMode ?? []} />
            <VendorServiceCoverageChart data={data?.charts.vendorCoverage ?? []} />
          </div>

          {/* Visual Status Pipeline */}
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
            <CardContent className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Shipment Status Lifecycle Pipeline
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Ordered progression used across booking, tracking, and dispatch screens
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setActiveTab("statuses")} className="h-7 px-2.5 text-[11px]">
                  Manage Order
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(data?.statuses ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">No statuses configured yet.</p>
                ) : (
                  (data?.statuses ?? []).map((st, i) => {
                    const color = st.color || "#4F46E5";
                    const StIcon = ICON_MAP.get(st.icon || "Clock") ?? Clock;
                    return (
                      <div key={st.id} className="inline-flex items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border"
                          style={{ backgroundColor: `${color}15`, color, borderColor: `${color}40` }}
                        >
                          <StIcon className="w-3 h-3" />
                          {st.name}
                          <span className="text-[10px] opacity-80 tabular-nums">
                            ({formatExactNumber(st.shipmentCount)})
                          </span>
                        </span>
                        {i < (data?.statuses.length ?? 0) - 1 && (
                          <span className="text-slate-300 text-xs">→</span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          {/* Service Health Table */}
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                Service Readiness Matrix
              </h3>
              <Button variant="outline" size="sm" onClick={() => setActiveTab("services")} className="h-7 px-2.5 text-[11px]">
                Open Services
              </Button>
            </div>
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2">Service</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2 text-right">Shipments</th>
                    <th className="px-3 py-2 text-right">Zones</th>
                    <th className="px-3 py-2 text-right">Rates</th>
                    <th className="px-3 py-2 text-right">Vendors</th>
                    <th className="px-3.5 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {(data?.services ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                        No services configured yet.
                      </td>
                    </tr>
                  ) : (
                    (data?.services ?? []).map((sv) => (
                      <tr key={sv.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50">
                        <td className="px-3.5 py-2 font-semibold text-slate-900 dark:text-white">{sv.name}</td>
                        <td className="px-3 py-2">{sv.mode || "Air"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.shipmentCount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.zoneCount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.rateCount)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.vendorCount)}</td>
                        <td className="px-3.5 py-2"><StatusActivePill status={sv.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* TAB 2: SHIPMENT STATUSES */}
        <TabsContent value="statuses" className="space-y-3 mt-0">
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={statusSearch}
                    onChange={(e) => setStatusSearch(e.target.value)}
                    placeholder="Search name, code, icon..."
                    className="h-8 pl-8 text-xs rounded-lg"
                  />
                </div>
                {(["all", "Active", "Inactive"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusStateFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      statusStateFilter === st
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                        : "bg-white text-slate-600 border-slate-200 dark:bg-zinc-900 dark:text-slate-300 dark:border-zinc-700"
                    }`}
                  >
                    {st === "all" ? "All" : st}
                  </button>
                ))}
              </div>
              <Button size="sm" onClick={openAddStatus} className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1">
                <PlusCircle className="w-3.5 h-3.5" /> Add Status
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2 w-20">Order</th>
                    <th className="px-3 py-2">Badge Preview</th>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Color</th>
                    <th className="px-3 py-2 text-right">Shipments</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredStatuses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-muted-foreground">
                        No shipment statuses match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStatuses.map((item) => {
                      const color = item.color || "#4F46E5";
                      const StIcon = ICON_MAP.get(item.icon || "Clock") ?? Clock;
                      const fullIdx = (data?.statuses ?? []).findIndex((x) => x.id === item.id);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50">
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-mono font-bold w-6">{item.order ?? 0}</span>
                              <button
                                type="button"
                                disabled={fullIdx <= 0}
                                onClick={() => void handleMoveStatus(item, -1)}
                                className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                title="Move up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={fullIdx < 0 || fullIdx >= (data?.statuses.length ?? 0) - 1}
                                onClick={() => void handleMoveStatus(item, 1)}
                                className="p-0.5 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                title="Move down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border"
                              style={{ backgroundColor: `${color}15`, color, borderColor: `${color}40` }}
                            >
                              <StIcon className="w-3 h-3" />
                              {item.name}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-muted-foreground">
                            {item.code || toSlugCode(item.name)}
                          </td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                              <span className="w-3.5 h-3.5 rounded border" style={{ backgroundColor: color }} />
                              {color}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">
                            {formatExactNumber(item.shipmentCount)}
                          </td>
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleStatusActive(item)}
                              className="cursor-pointer"
                              title="Click to toggle Active/Inactive"
                            >
                              <StatusActivePill status={item.status} />
                            </button>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button variant="ghost" size="icon" onClick={() => openEditStatus(item)} className="h-7 w-7 text-slate-500 hover:text-[#0057FF]">
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => setDeleteTarget({ kind: "status", item })} className="h-7 w-7 text-slate-500 hover:text-rose-600">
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
          </Card>
        </TabsContent>

        {/* TAB 3: SERVICES & VENDORS */}
        <TabsContent value="services" className="space-y-3 mt-0">
          <div className="inline-flex rounded-lg border border-border bg-white dark:bg-zinc-900 p-0.5 shadow-xs">
            <button
              type="button"
              onClick={() => setServicesSubTab("services")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                servicesSubTab === "services"
                  ? "bg-[#0057FF] text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Shipping Services ({sm?.totalServices ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setServicesSubTab("vendorServices")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                servicesSubTab === "vendorServices"
                  ? "bg-[#0057FF] text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Vendor Service Matrix ({sm?.totalVendorMappings ?? 0})
            </button>
          </div>

          {servicesSubTab === "services" ? (
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-52">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Search service or code..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                  <Select value={serviceModeFilter} onValueChange={setServiceModeFilter}>
                    <SelectTrigger className="h-8 w-32 text-xs rounded-lg">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Modes</SelectItem>
                      {availableModes.map((m) => (
                        <SelectItem key={m} value={m}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(["all", "Active", "Inactive"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setServiceStateFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        serviceStateFilter === st
                          ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                          : "bg-white text-slate-600 border-slate-200 dark:bg-zinc-900 dark:text-slate-300 dark:border-zinc-700"
                      }`}
                    >
                      {st === "all" ? "All" : st}
                    </button>
                  ))}
                </div>
                <Button size="sm" onClick={openAddService} className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1">
                  <PlusCircle className="w-3.5 h-3.5" /> Add Service
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2">Service Name</th>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2 text-right">Shipments</th>
                      <th className="px-3 py-2 text-right">Zones</th>
                      <th className="px-3 py-2 text-right">Rates</th>
                      <th className="px-3 py-2 text-right">Vendors</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3.5 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredServices.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                          No shipping services match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredServices.map((sv) => (
                        <tr key={sv.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/50">
                          <td className="px-3.5 py-2 font-bold text-[#0057FF] dark:text-sky-400">{sv.name}</td>
                          <td className="px-3 py-2 font-mono text-muted-foreground">{sv.code || toSlugCode(sv.name)}</td>
                          <td className="px-3 py-2"><Badge variant="outline" className="text-[10px]">{sv.mode || "Air"}</Badge></td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.shipmentCount)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.zoneCount)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.rateCount)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatExactNumber(sv.vendorCount)}</td>
                          <td className="px-3 py-2">
                            <button type="button" onClick={() => void handleToggleServiceActive(sv)} className="cursor-pointer">
                              <StatusActivePill status={sv.status} />
                            </button>
                          </td>
                          <td className="px-3.5 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button variant="ghost" size="icon" onClick={() => openEditService(sv)} className="h-7 w-7 text-slate-500 hover:text-[#0057FF]">
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => setDeleteTarget({ kind: "service", item: sv })} className="h-7 w-7 text-slate-500 hover:text-rose-600">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : (
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative w-60">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={vendorSearch}
                      onChange={(e) => setVendorSearch(e.target.value)}
                      placeholder="Filter vendor or service..."
                      className="h-8 pl-8 text-xs rounded-lg"
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setVsForm({
                        vendor: data?.vendors[0]?.CompanyName || "",
                        service: data?.services[0]?.name || "",
                      });
                      setVsDialog(true);
                    }}
                    className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" /> Map Vendor Service
                  </Button>
                </div>

                {groupedVendors.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    No vendor-service mappings found.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {groupedVendors.map(({ vendor, items }) => (
                      <div key={vendor} className="rounded-xl border border-border/80 bg-slate-50/50 dark:bg-zinc-900/30 p-3 space-y-2">
                        <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{vendor}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {items.length} {items.length === 1 ? "service" : "services"}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {items.map((vs) => (
                            <span
                              key={vs.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900 text-[11px] font-semibold"
                            >
                              {vs.service}
                              <span className="text-[9px] opacity-70 tabular-nums">
                                ({formatExactNumber(vs.rateCount)}r)
                              </span>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: "vendorService", item: vs })}
                                className="text-rose-500 hover:text-rose-700 font-bold leading-none cursor-pointer"
                                title="Remove mapping"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 4: CATALOGS & HUBS */}
        <TabsContent value="catalogs" className="space-y-3 mt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter across all catalogs..."
                className="h-8 pl-8 text-xs rounded-lg bg-white dark:bg-zinc-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(Object.keys(CATALOG_META) as CatalogKind[]).map((kind) => {
              const meta = CATALOG_META[kind];
              const q = catalogSearch.trim().toLowerCase();
              const list = catalogLists[kind].filter(
                (i) => !q || i.name.toLowerCase().includes(q) || (i.code || "").toLowerCase().includes(q)
              );
              const CatIcon = meta.Icon;
              return (
                <Card key={kind} className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <CatIcon className="w-3.5 h-3.5 text-[#0057FF]" />
                        {meta.title}
                        <Badge variant="outline" className="text-[10px] ml-1">{list.length}</Badge>
                      </h3>
                      <p className="text-[11px] text-muted-foreground truncate">{meta.subtitle}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => openAddCatalog(kind)} className="h-7 px-2.5 text-[11px] font-semibold gap-1 shrink-0">
                      <PlusCircle className="w-3 h-3" /> {meta.addLabel}
                    </Button>
                  </div>
                  <div className="max-h-[240px] overflow-y-auto divide-y divide-border/50">
                    {list.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">No items found.</p>
                    ) : (
                      list.map((item) => (
                        <div key={item.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                          <div className="flex items-center gap-2 min-w-0">
                            {meta.hasCode && item.code && (
                              <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 font-mono text-[10px] font-bold shrink-0">
                                {item.code}
                              </code>
                            )}
                            <span className="font-medium text-slate-900 dark:text-white truncate">{item.name}</span>
                            <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                              ({formatExactNumber(item.shipmentCount)})
                            </span>
                          </div>
                          <div className="inline-flex items-center gap-0.5 shrink-0">
                            <Button variant="ghost" size="icon" onClick={() => openEditCatalog(kind, item)} className="h-6 w-6 text-slate-500 hover:text-[#0057FF]">
                              <Edit className="w-3 h-3" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => setDeleteTarget({ kind: "catalog", catalog: kind, item })} className="h-6 w-6 text-slate-500 hover:text-rose-600">
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>

      {/* Add / Edit Status Dialog */}
      <Dialog open={statusDialog} onOpenChange={setStatusDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingStatus ? "Edit Shipment Status" : "Add Shipment Status"}</DialogTitle>
            <DialogDescription>Configure status label, badge styling, icon, and workflow order.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border bg-slate-50 dark:bg-zinc-900 p-3 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-muted-foreground">Live Preview</span>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
                style={{ backgroundColor: `${statusForm.color}15`, color: statusForm.color, borderColor: `${statusForm.color}40` }}
              >
                <PreviewIcon className="w-3.5 h-3.5" />
                {statusForm.name || "Status Preview"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Status Name</Label>
                <Input
                  value={statusForm.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setStatusForm((p) => ({
                      ...p,
                      name,
                      code: editingStatus ? p.code : toSlugCode(name),
                    }));
                  }}
                  placeholder="e.g. In Transit"
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Code</Label>
                <Input
                  value={statusForm.code}
                  onChange={(e) => setStatusForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="in_transit"
                  className="font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Icon</Label>
                <Select value={statusForm.icon} onValueChange={(icon) => setStatusForm((p) => ({ ...p, icon }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ICON_OPTIONS.map((i) => (
                      <SelectItem key={i.name} value={i.name}>{i.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Order</Label>
                <Input
                  type="number"
                  min="0"
                  value={statusForm.order}
                  onChange={(e) => setStatusForm((p) => ({ ...p, order: Number(e.target.value) || 0 }))}
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Status</Label>
                <Select value={statusForm.status} onValueChange={(v) => setStatusForm((p) => ({ ...p, status: v as "Active" | "Inactive" }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs mb-1.5 block">Color Swatch</Label>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setStatusForm((p) => ({ ...p, color: c }))}
                    className={`w-6 h-6 rounded-full cursor-pointer border-2 ${statusForm.color === c ? "border-slate-900 dark:border-white scale-110" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <Input
                  value={statusForm.color}
                  onChange={(e) => setStatusForm((p) => ({ ...p, color: e.target.value }))}
                  className="h-7 w-24 text-[11px] font-mono ml-auto"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusDialog(false)}>Cancel</Button>
            <Button disabled={statusSaving} onClick={() => void handleSaveStatus()} className="bg-[#0057FF] hover:bg-[#0046CC] text-white">
              {statusSaving ? "Saving…" : editingStatus ? "Save Changes" : "Add Status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Service Dialog */}
      <Dialog open={serviceDialog} onOpenChange={setServiceDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingService ? "Edit Service" : "Add Service"}</DialogTitle>
            <DialogDescription>Configure shipping service details, transport mode, and default currency.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Service Name</Label>
                <Input
                  value={serviceForm.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setServiceForm((p) => ({
                      ...p,
                      name,
                      code: editingService ? p.code : toSlugCode(name),
                    }));
                  }}
                  placeholder="e.g. DHL Express"
                />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Code</Label>
                <Input
                  value={serviceForm.code}
                  onChange={(e) => setServiceForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="dhl_express"
                  className="font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs mb-1 block">Mode</Label>
                <Select value={serviceForm.mode} onValueChange={(mode) => setServiceForm((p) => ({ ...p, mode }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {availableModes.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Currency</Label>
                <Select value={serviceForm.currency} onValueChange={(currency) => setServiceForm((p) => ({ ...p, currency }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Status</Label>
                <Select value={serviceForm.status} onValueChange={(v) => setServiceForm((p) => ({ ...p, status: v as "Active" | "Inactive" }))}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setServiceDialog(false)}>Cancel</Button>
            <Button disabled={serviceSaving} onClick={() => void handleSaveService()} className="bg-[#0057FF] hover:bg-[#0046CC] text-white">
              {serviceSaving ? "Saving…" : editingService ? "Save Changes" : "Add Service"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Map Vendor Service Dialog */}
      <Dialog open={vsDialog} onOpenChange={setVsDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Map Vendor Service</DialogTitle>
            <DialogDescription>Assign a shipping service to a vendor partner for rate uploads and quoting.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs mb-1 block">Vendor</Label>
              <Select value={vsForm.vendor} onValueChange={(vendor) => setVsForm((p) => ({ ...p, vendor }))}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Choose Vendor" /></SelectTrigger>
                <SelectContent>
                  {(data?.vendors ?? []).map((v) => (
                    <SelectItem key={v.id} value={v.CompanyName}>{v.CompanyName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Service</Label>
              <Select value={vsForm.service} onValueChange={(service) => setVsForm((p) => ({ ...p, service }))}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Choose Service" /></SelectTrigger>
                <SelectContent>
                  {(data?.services ?? []).map((sv) => (
                    <SelectItem key={sv.id} value={sv.name}>{sv.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVsDialog(false)}>Cancel</Button>
            <Button disabled={vsSaving} onClick={() => void handleSaveVendorService()} className="bg-[#0057FF] hover:bg-[#0046CC] text-white">
              {vsSaving ? "Mapping…" : "Save Mapping"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Catalog Item Dialog */}
      <Dialog open={catalogDialog !== null} onOpenChange={(o) => !o && setCatalogDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingCatalogItem ? "Edit" : "Add"} {catalogDialog ? CATALOG_META[catalogDialog].title.replace(/s$/, "") : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {catalogDialog && CATALOG_META[catalogDialog].hasCode && (
              <div>
                <Label className="text-xs mb-1 block">Short Code</Label>
                <Input
                  value={catalogForm.code}
                  onChange={(e) => setCatalogForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="e.g. KHI"
                  className="font-mono"
                />
              </div>
            )}
            <div>
              <Label className="text-xs mb-1 block">Name</Label>
              <Input
                value={catalogForm.name}
                onChange={(e) => setCatalogForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Enter name..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCatalogDialog(null)}>Cancel</Button>
            <Button disabled={catalogSaving} onClick={() => void handleSaveCatalog()} className="bg-[#0057FF] hover:bg-[#0046CC] text-white">
              {catalogSaving ? "Saving…" : editingCatalogItem ? "Save Changes" : "Add Item"}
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
              {deleteTarget?.kind === "status" &&
                `Delete shipment status "${deleteTarget.item.name}"? (${formatExactNumber(deleteTarget.item.shipmentCount)} shipments currently use it.)`}
              {deleteTarget?.kind === "service" &&
                `Delete service "${deleteTarget.item.name}"? Any linked zones, vendor mappings, and rate files for this service may also be removed.`}
              {deleteTarget?.kind === "vendorService" &&
                `Remove mapping "${deleteTarget.item.vendor} → ${deleteTarget.item.service}"? This also deletes ${formatExactNumber(deleteTarget.item.rateCount)} linked rate rows for this pair.`}
              {deleteTarget?.kind === "catalog" &&
                `Delete "${deleteTarget.item.name}" from ${CATALOG_META[deleteTarget.catalog].title}?`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
