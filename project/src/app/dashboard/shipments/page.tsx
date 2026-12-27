"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import type { Shipment } from "@prisma/client";
import {
  CheckCircle, Columns3, Edit, Eye, FileText, List, PackageCheck, PlusCircle, Printer, Trash2, Truck, XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { ColumnOption } from "@/components/TableViewOptions";
import {
  DashboardLoading, DataTable, FilterBar, PageHeader,
  type BulkImportTemplate, type DataTableAction,
} from "@/components/dashboard";
import {
  buildShipmentColumns, DomesticComingSoon, formatShipmentDateParts,
} from "@/components/dashboard/shipments/ShipmentColumns";
import type { ShipmentCardsViewProps } from "@/components/dashboard/shipments/ShipmentCardsView";
import {
  STANDARD_PERIOD_OPTIONS, useApiMutation, useApiQuery, usePeriodFilter, useTableState, type DashboardPeriod,
} from "@/hooks";
import { resolveCountryName } from "@/lib/core/format";

const DeleteDialog = dynamic(() => import("@/components/DeleteDialog"), { ssr: false });
const BulkImportDialog = dynamic(
  () => import("@/components/dashboard/BulkImportDialog").then((m) => m.BulkImportDialog),
  { ssr: false }
);
const ManageTrackingDialog = dynamic(
  () => import("@/components/dashboard/shipments/ShipmentColumns").then((m) => m.ManageTrackingDialog),
  { ssr: false }
);
const ShipmentCardsView = dynamic<ShipmentCardsViewProps<ShipmentWithInvoices>>(
  () => import("@/components/dashboard/shipments/ShipmentCardsView").then((m) => m.ShipmentCardsView),
  { ssr: false, loading: () => <DashboardLoading variant="table" cards={0} rows={4} /> }
);

type ShipmentWithInvoices = Shipment & {
  invoices: { id: number; status: string }[];
  originCity?: string | null;
  originCountry?: string | null;
  destinationCity?: string | null;
  destinationCountry?: string | null;
};

interface ShipmentsResponse {
  shipments?: ShipmentWithInvoices[];
  total?: number;
  grandTotal?: number;
  bookedCount?: number;
  inTransitCount?: number;
  deliveredCount?: number;
  cancelledCount?: number;
  totalValue?: number;
}

const COLUMN_OPTIONS: ColumnOption[] = [
  { id: "bookingNumber", label: "Booking & Date" },
  { id: "parties", label: "Sender / Recipient" },
  { id: "country", label: "Route" },
  { id: "modeTerm", label: "Mode & Term" },
  { id: "weight", label: "Weight / CBM" },
  { id: "tracking", label: "Tracking" },
  { id: "totalValue", label: "Total Value" },
  { id: "actions", label: "Actions" },
];

const INITIAL_COLUMNS = Object.fromEntries(COLUMN_OPTIONS.map((c) => [c.id, true]));

const IMPORT_TEMPLATE: BulkImportTemplate = {
  filename: "shipments_template.csv",
  headers: [
    "invoiceNumber", "referenceNumber", "agency", "office", "senderName", "senderAddress",
    "recipientName", "recipientAddress", "destination", "deliveryTime", "invoiceStatus",
    "deliveryStatus", "trackingStatus", "shippingMode", "packaging", "vendor", "serviceMode",
    "weight", "length", "width", "height", "price",
  ],
  sampleRows: [[
    "618720", "REF12345", "Agency A", "Office B", "Najam Alavi", "123 Sender St",
    "Najam Alavi", "123 Receiver St", "United States", "Next Day", "Paid", "Delivered",
    "Delivered", "Air", "Box", "DHL", "Express", "10", "12", "12", "12", "66370",
  ]],
};

function ShipmentsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get("type") || "";
  const isFromDashboardRef = useRef(false);

  const pf = usePeriodFilter({ initialPeriod: "month", dateParamFormat: "iso" });
  const table = useTableState<string, number>({
    initialPageSize: 10,
    initialSortField: "shipmentDate",
    initialSortOrder: "desc",
    initialColumns: INITIAL_COLUMNS,
  });

  const [selectedBranch, setSelectedBranch] = useState("All");
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState("All");
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ShipmentWithInvoices | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [manageTrackingFor, setManageTrackingFor] = useState<ShipmentWithInvoices | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "list">("list");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("shipments_view_mode");
      if (saved === "cards" || saved === "list") setViewMode(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleViewModeChange = (mode: "cards" | "list") => {
    setViewMode(mode);
    try {
      window.localStorage.setItem("shipments_view_mode", mode);
    } catch {
      // ignore storage errors
    }
  };

  const { data: orgRes } = useApiQuery<{ success?: boolean; organization?: { id: number } }>(
    "/api/org/current",
    undefined,
    { staleTimeMs: 30_000 }
  );
  const { data: branchesRaw } = useApiQuery<Array<{ id: number; code?: string; name?: string }>>(
    "/api/agencies",
    undefined,
    { staleTimeMs: 60_000 }
  );
  const orgId = orgRes?.success ? (orgRes.organization?.id ?? null) : null;
  const branches = useMemo(() => (Array.isArray(branchesRaw) ? branchesRaw : []), [branchesRaw]);

  useEffect(() => {
    if (!isFromDashboardRef.current && searchParams.get("status") === "All") {
      isFromDashboardRef.current = true;
      setDeliveryStatusFilter("All");
      router.replace("/dashboard/shipments", { scroll: false });
    }
  }, [searchParams, router]);

  useEffect(() => {
    table.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeParam]);

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      search: table.debouncedSearch || undefined,
      status: deliveryStatusFilter !== "All" ? deliveryStatusFilter : undefined,
      fromDate: pf.queryParams.fromDate,
      toDate: pf.queryParams.toDate,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
      type: typeParam || undefined,
      agency: selectedBranch !== "All" ? selectedBranch : undefined,
    }),
    [table.page, table.pageSize, table.debouncedSearch, deliveryStatusFilter, pf.queryParams, table.sortField, table.sortOrder, typeParam, selectedBranch]
  );

  const { data: shipmentsRes, loading, refreshing, refetch } = useApiQuery<ShipmentsResponse>(
    "/api/shipments",
    queryParams,
    { enabled: pf.isReady, toastError: "Failed to fetch shipments" }
  );

  const shipments = useMemo(() => shipmentsRes?.shipments ?? [], [shipmentsRes]);
  const total = Number(shipmentsRes?.total ?? 0);

  const statusMutation = useApiMutation<{ id: number; deliveryStatus: string }, { success?: boolean; message?: string }>(
    "/api/update-shipment",
    {
      method: "PATCH",
      errorMessage: "Failed to update delivery status",
      onSuccess: (res, ) => {
        if (res.success) void refetch();
        else toast.error(res.message || "Failed to update delivery status");
      },
    }
  );

  const markStatus = useCallback(async (s: ShipmentWithInvoices, deliveryStatus: string) => {
    const res = await statusMutation.mutate({ id: s.id, deliveryStatus });
    if (res?.success) toast.success(`Shipment marked as ${deliveryStatus.toLowerCase()}!`);
  }, [statusMutation]);

  const columns = useMemo(
    () =>
      buildShipmentColumns<ShipmentWithInvoices>({
        onOpenShipment: (id) => router.push(`/dashboard/shipments/${id}`),
        sortable: true,
        showDeliveryStatus: deliveryStatusFilter === "All",
      }),
    [router, deliveryStatusFilter]
  );

  const rowActions = useMemo<DataTableAction<ShipmentWithInvoices>[]>(
    () => [
      { label: "Edit", icon: <Edit className="w-4 h-4" />, onClick: (s) => router.push(`/dashboard/add-shipment?id=${s.id}`) },
      { label: "View 360° Profile", icon: <Eye className="w-4 h-4 text-indigo-600" />, onClick: (s) => router.push(`/dashboard/shipments/${s.id}`) },
      { label: "Shipment Invoice", icon: <FileText className="w-4 h-4" />, onClick: (s) => router.push(`/dashboard/shipment-invoice/${s.id}`) },
      { label: "Print Receipt", icon: <Printer className="w-4 h-4" />, hidden: (s) => !s.invoices?.[0]?.id, onClick: (s) => router.push(`/dashboard/receipt/${s.invoices[0].id}`) },
      { label: "Tracking Status", icon: <Edit className="w-4 h-4" />, onClick: (s) => setManageTrackingFor(s) },
      { label: "Mark as Booked", icon: <PackageCheck className="w-4 h-4 text-purple-600" />, onClick: (s) => void markStatus(s, "Booked") },
      { label: "Mark as In Transit", icon: <Truck className="w-4 h-4 text-blue-600" />, onClick: (s) => void markStatus(s, "In Transit") },
      { label: "Mark as Delivered", icon: <CheckCircle className="w-4 h-4 text-green-600" />, onClick: (s) => void markStatus(s, "Delivered") },
      { label: "Mark as Cancelled", icon: <XCircle className="w-4 h-4 text-red-500" />, onClick: (s) => void markStatus(s, "Cancelled") },
      { label: "Delete", icon: <Trash2 className="w-4 h-4" />, variant: "destructive", onClick: (s) => setDeleteTarget(s) },
    ],
    [router, markStatus]
  );

  const branchFilters = useMemo(
    () => [
      {
        id: "branch",
        value: selectedBranch,
        onChange: (v: string) => { setSelectedBranch(v); table.setPage(1); },
        placeholder: "Branch",
        options: [{ value: "All", label: "All Branches" }, ...branches.map((b) => ({ value: b.code || String(b.id), label: b.code || b.name || String(b.id) }))],
      },
    ],
    [selectedBranch, branches, table]
  );

  const selectedTotal = useMemo(
    () => shipments.filter((s) => table.selectedIds.includes(s.id)).reduce((sum, s) => sum + Number(s.totalCost || 0), 0),
    [shipments, table.selectedIds]
  );

  if (typeParam === "domestic" && orgId !== null && orgId !== 1) {
    return <DomesticComingSoon onBack={() => router.push("/dashboard")} />;
  }

  const statusTabs = [
    { key: "All", label: "Total", count: Number(shipmentsRes?.grandTotal ?? 0), active: "bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-xs", num: "text-blue-600 dark:text-blue-300" },
    { key: "Booked", label: "Booked", count: Number(shipmentsRes?.bookedCount ?? 0), active: "bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 shadow-xs", num: "text-purple-600 dark:text-purple-300" },
    { key: "In Transit", label: "In Transit", count: Number(shipmentsRes?.inTransitCount ?? 0), active: "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 shadow-xs", num: "text-amber-600 dark:text-amber-300" },
    { key: "Delivered", label: "Delivered", count: Number(shipmentsRes?.deliveredCount ?? 0), active: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 shadow-xs", num: "text-emerald-600 dark:text-emerald-300" },
    { key: "Cancelled", label: "Cancelled", count: Number(shipmentsRes?.cancelledCount ?? 0), active: "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 shadow-xs", num: "text-red-600 dark:text-red-300" },
  ];

  const title = typeParam === "domestic" ? "Domestic Shipments" : typeParam === "international" ? "International Shipments" : "Shipments";
  const scopeDesc = deliveryStatusFilter === "All"
    ? `Showing all ${typeParam ? `${typeParam} ` : ""}shipments`
    : `Showing only ${typeParam ? `${typeParam} ` : ""}${deliveryStatusFilter} shipments`;

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full min-w-0 max-w-full overflow-x-hidden bg-white dark:bg-zinc-900 min-h-[calc(100vh-64px)] space-y-3">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
        <PageHeader
          title={title}
          description={`Manage your ${typeParam ? `${typeParam} ` : ""}shipments and track delivery status — ${scopeDesc}`}
          icon={<Truck className="w-8 h-8 text-blue-600" />}
          className="mb-0"
        />
        <div className="flex flex-wrap items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
          {statusTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => { setDeliveryStatusFilter(t.key); table.setPage(1); }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md flex flex-col items-center min-w-[96px] transition-all cursor-pointer ${
                deliveryStatusFilter === t.key ? t.active : "text-gray-600 dark:text-gray-300 hover:bg-white/50 dark:hover:bg-zinc-700/40"
              }`}
            >
              <span className={`text-lg font-bold tabular-nums ${t.num}`}>{t.count}</span>
              <span className="text-[11px] text-muted-foreground">{t.label}</span>
            </button>
          ))}
          <div className="px-3.5 py-1.5 text-xs font-medium rounded-md flex flex-col items-center min-w-[110px] bg-slate-200/50 dark:bg-slate-700/50 border border-slate-300/30 select-none">
            <span className="text-lg font-bold font-mono tabular-nums">{Math.round(Number(shipmentsRes?.totalValue ?? 0)).toLocaleString()}</span>
            <span className="text-[11px] text-muted-foreground">Total Value</span>
          </div>
        </div>
      </div>

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search by invoice #, sender, receiver..."
        columns={viewMode === "list" ? COLUMN_OPTIONS : undefined}
        visibleColumns={viewMode === "list" ? table.visibleColumns : undefined}
        onToggleColumn={viewMode === "list" ? table.toggleColumn : undefined}
        extraRight={
          <div
            role="group"
            aria-label="Shipments view mode"
            className="inline-flex h-9 items-center rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-0.5 shadow-sm shrink-0"
          >
            <button
              type="button"
              onClick={() => handleViewModeChange("cards")}
              title="Cards view"
              aria-label="Cards view"
              aria-pressed={viewMode === "cards"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                viewMode === "cards"
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm"
                  : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              <Columns3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange("list")}
              title="List view"
              aria-label="List view"
              aria-pressed={viewMode === "list"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm"
                  : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        }
        onRefresh={() => void refetch()}
        refreshing={loading || refreshing}
        onImport={() => setImportOpen(true)}
        filters={branchFilters}
        period={{
          value: pf.period,
          onChange: (v) => { pf.setPeriod(v as DashboardPeriod); table.setPage(1); },
          options: STANDARD_PERIOD_OPTIONS,
          customStartDate: pf.customStartDate,
          onCustomStartChange: (v) => { pf.setCustomStartDate(v); table.setPage(1); },
          customEndDate: pf.customEndDate,
          onCustomEndChange: (v) => { pf.setCustomEndDate(v); table.setPage(1); },
        }}
        getExportOptions={() => {
          const baseHeaders = ["Date", "Receipt #", "Sender Name", "Receiver Name", "Destination", "Package", "Pcs", "Weight", "Tracking"];
          const headers = deliveryStatusFilter === "All" ? [...baseHeaders, "Status", "Total Cost", "Invoice Status"] : [...baseHeaders, "Total Cost", "Invoice Status"];
          return {
            title: "Shipments Report",
            filename: "shipments",
            total,
            landscape: true,
            headers,
            rows: shipments.map((s) => {
              const base = [
                formatShipmentDateParts(s.shipmentDate || s.createdAt).date,
                s.invoiceNumber, s.senderName || "", s.recipientName || "",
                resolveCountryName(s.destination || "") || s.destination || "N/A",
                s.packaging || "N/A", s.amount || 1, `${s.totalWeight || s.weight || 0}`, s.trackingId,
              ];
              const tail = [Number(s.totalCost || 0).toLocaleString(), s.invoices?.[0]?.status || s.invoiceStatus || "N/A"];
              return deliveryStatusFilter === "All" ? [...base, s.deliveryStatus || "N/A", ...tail] : [...base, ...tail];
            }),
          };
        }}
        primaryAction={
          <Button size="sm" onClick={() => router.push("/dashboard/add-shipment")} className="h-9 bg-blue-500 text-white hover:bg-blue-600 gap-1.5 shrink-0">
            <PlusCircle className="w-4 h-4" /> Add New
          </Button>
        }
      />

      {viewMode === "cards" ? (
        <ShipmentCardsView
          data={shipments}
          loading={loading && shipments.length === 0}
          showDeliveryStatus={deliveryStatusFilter === "All"}
          onOpenShipment={(id) => router.push(`/dashboard/shipments/${id}`)}
          rowActions={rowActions}
          selectable
          selectedIds={table.selectedIds}
          onToggleSelect={table.toggleSelect}
          onToggleSelectAll={table.toggleSelectAll}
          onClearSelection={table.clearSelection}
          bulkSummary={
            <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
              ${selectedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </span>
          }
          bulkActions={
            <button type="button" onClick={() => setBulkDeleteOpen(true)} className="flex items-center gap-1.5 text-sm font-bold text-rose-400 hover:text-rose-300 cursor-pointer bg-transparent border-0">
              <Trash2 className="w-4 h-4" /> Delete selected
            </button>
          }
          emptyTitle="No shipments found"
          emptyDescription="Create a new shipment or adjust your period, branch, or status filters."
          pagination={{
            page: table.page,
            totalPages: table.getTotalPages(total),
            total,
            pageSize: table.pageSize,
            onPageChange: table.setPage,
            onPageSizeChange: table.setPageSize,
            entityName: "shipments",
          }}
        />
      ) : (
        <DataTable
          data={shipments}
          columns={columns}
          getRowId={(r) => r.id}
          loading={loading && shipments.length === 0}
          sortField={table.sortField}
          sortOrder={table.sortOrder}
          onSort={table.handleSort}
          visibleColumns={table.visibleColumns}
          selectable
          selectedIds={table.selectedIds}
          onToggleSelect={table.toggleSelect}
          onToggleSelectAll={table.toggleSelectAll}
          onClearSelection={table.clearSelection}
          bulkSummary={
            <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
              ${selectedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
            </span>
          }
          bulkActions={
            <button type="button" onClick={() => setBulkDeleteOpen(true)} className="flex items-center gap-1.5 text-sm font-bold text-rose-400 hover:text-rose-300 cursor-pointer bg-transparent border-0">
              <Trash2 className="w-4 h-4" /> Delete selected
            </button>
          }
          rowActions={rowActions}
          emptyTitle="No shipments found"
          emptyDescription="Create a new shipment or adjust your period, branch, or status filters."
          pagination={{
            page: table.page,
            totalPages: table.getTotalPages(total),
            total,
            pageSize: table.pageSize,
            onPageChange: table.setPage,
            onPageSizeChange: table.setPageSize,
            entityName: "shipments",
          }}
        />
      )}

      {manageTrackingFor && (
        <ManageTrackingDialog shipment={manageTrackingFor} onClose={() => setManageTrackingFor(null)} />
      )}

      {deleteTarget && (
        <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <DialogContent className="max-w-md w-full">
            <DeleteDialog
              entityType="shipment"
              entityId={deleteTarget?.id || 0}
              onDelete={async () => { await refetch(); setDeleteTarget(null); }}
              onClose={() => setDeleteTarget(null)}
            />
          </DialogContent>
        </Dialog>
      )}

      {bulkDeleteOpen && (
        <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
          <DialogContent className="max-w-md w-full">
            <DeleteDialog
              entityType="shipment"
              entityId={table.selectedIds[0] || 0}
              entityIds={table.selectedIds}
              onDelete={async () => { table.clearSelection(); await refetch(); }}
              onClose={() => setBulkDeleteOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}

      {importOpen && (
        <BulkImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          title="Import Shipments"
          description="Bulk upload shipments from CSV or Excel file"
          uploadUrl="/api/bulk-upload-shipments"
          fileFieldName="file"
          accept=".csv,.xlsx,.xls"
          template={IMPORT_TEMPLATE}
          onSuccess={() => void refetch()}
        />
      )}
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense fallback={<DashboardLoading variant="table" cards={4} rows={7} />}>
      <ShipmentsPageContent />
    </Suspense>
  );
}
