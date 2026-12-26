"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Edit,
  FileText,
  Plus,
  ShoppingCart,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import DeleteDialog from "@/components/DeleteDialog";
import { usePermissions } from "@/components/PermissionContext";
import type { ColumnOption } from "@/components/TableViewOptions";
import {
  DataTable,
  FilterBar,
  FormDialog,
  PageHeader,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/dashboard";
import {
  useApiMutation,
  useApiQuery,
  usePeriodFilter,
  useTableState,
} from "@/hooks";
import { readCachedBranding } from "@/lib/branding";
import { getStatusBadgeClass } from "@/lib/core/format";
import {
  parseDateInputAsLocalDate,
  toDatetimeLocalValue,
} from "@/lib/noteFormats";
import { getCountryNameFromCode } from "@/lib/utils";

export type InvoiceProfileMode = "Customer" | "Vendor" | "All";

export interface LedgerInvoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  receiptNumber?: string;
  trackingNumber?: string;
  destination: string;
  dayWeek?: string;
  weight: number;
  profile: string;
  fscCharges: number;
  lineItems?: unknown[];
  status: string;
  totalAmount: number;
  currency: string;
  customer?: { CompanyName: string; PersonName: string } | null;
  vendor?: { CompanyName: string; PersonName: string } | null;
  shipment?: { id?: number; trackingId?: string; awbNumber?: string } | null;
  createdAt: string;
}

interface InvoicesResponse {
  invoices?: LedgerInvoice[];
  total?: number;
  totalAmount?: number;
  statusCounts?: Record<string, number>;
  allStatusCount?: number;
}

interface AgencyOption {
  id: number;
  code?: string;
  name?: string;
}

const STATUS_TABS = ["All", "Unpaid", "Paid", "Partial", "Overdue", "Pending Cost"] as const;
const STATUS_TAB_STYLES: Record<(typeof STATUS_TABS)[number], { active: string; hover: string; num: string }> = {
  All: { active: "bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-sm", hover: "hover:bg-blue-50/60 dark:hover:bg-blue-900/20", num: "text-blue-600 dark:text-blue-300" },
  Unpaid: { active: "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 shadow-sm", hover: "hover:bg-red-50/60 dark:hover:bg-red-900/20", num: "text-red-600 dark:text-red-300" },
  Paid: { active: "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 shadow-sm", hover: "hover:bg-emerald-50/60 dark:hover:bg-emerald-900/20", num: "text-emerald-600 dark:text-emerald-300" },
  Partial: { active: "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 shadow-sm", hover: "hover:bg-blue-50/60 dark:hover:bg-blue-900/20", num: "text-blue-600 dark:text-blue-300" },
  Overdue: { active: "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 shadow-sm", hover: "hover:bg-amber-50/60 dark:hover:bg-amber-900/20", num: "text-amber-600 dark:text-amber-300" },
  "Pending Cost": { active: "bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 shadow-sm", hover: "hover:bg-orange-50/60 dark:hover:bg-orange-900/20", num: "text-orange-600 dark:text-orange-300" },
};

const STATUS_CHOICES = ["Unpaid", "Paid", "Overdue", "Partial", "Pending Cost", "Cancelled"] as const;

function formatInvoiceDateTime(value: string): string {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "-";
  const d = dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
  const t = dt.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${d} · ${t}`;
}

export function InvoicesLedgerView({ profile }: { profile: InvoiceProfileMode }) {
  const { currency: orgCurrency } = usePermissions();
  const isAll = profile === "All";
  const isVendor = profile === "Vendor";

  const columnOptions = useMemo<ColumnOption[]>(() => {
    const base: ColumnOption[] = [
      { id: "id", label: "ID" },
      { id: "invoiceNumber", label: "Invoice & Date" },
      { id: "trackingNumber", label: "Tracking" },
      ...(isAll
        ? [
            { id: "profile", label: "Profile" },
            { id: "party", label: "Customer / Vendor" },
          ]
        : [{ id: "party", label: isVendor ? "Vendor" : "Customer" }]),
      { id: "destination", label: "Destination" },
      { id: "totalAmount", label: "Total" },
      { id: "actions", label: "Actions" },
    ];
    return base;
  }, [isAll, isVendor]);

  const table = useTableState<string, number>({
    initialSortField: isAll ? "createdAt" : "invoiceDate",
    initialSortOrder: "desc",
    initialColumns: Object.fromEntries(columnOptions.map((c) => [c.id, true])),
  });

  const period = usePeriodFilter({
    initialPeriod: isAll ? "last3month" : "month",
    endOfMonth: !isAll,
    dateParamFormat: isAll ? "iso" : "ymd",
  });

  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedBranch, setSelectedBranch] = useState("All");
  const [invoiceToDelete, setInvoiceToDelete] = useState<LedgerInvoice | null>(null);
  const [openBulkDelete, setOpenBulkDelete] = useState(false);
  const [invoiceToEdit, setInvoiceToEdit] = useState<LedgerInvoice | null>(null);
  const [editForm, setEditForm] = useState({
    invoiceNumber: "",
    invoiceDate: "",
    trackingNumber: "",
    destination: "",
    weight: 0,
    fscCharges: 0,
    status: "Unpaid",
    totalAmount: 0,
    currency: "USD",
  });
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data: branches = [] } = useApiQuery<AgencyOption[]>(
    isAll ? null : "/api/agencies",
    undefined,
    {
      initialData: [],
      select: (raw) => (Array.isArray(raw) ? raw : []),
    }
  );

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      ...(profile !== "All" ? { profile } : {}),
      ...(statusFilter !== "All" ? { status: statusFilter } : {}),
      ...(table.debouncedSearch ? { search: table.debouncedSearch } : {}),
      ...period.queryParams,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
      ...(!isAll && selectedBranch !== "All" ? { agency: selectedBranch } : {}),
    }),
    [
      table.page,
      table.pageSize,
      table.debouncedSearch,
      table.sortField,
      table.sortOrder,
      profile,
      statusFilter,
      period.queryParams,
      isAll,
      selectedBranch,
    ]
  );

  const { data, loading, refreshing, refetch } = useApiQuery<InvoicesResponse>(
    "/api/accounts/invoices",
    queryParams,
    { enabled: period.isReady, toastError: "Failed to load invoices" }
  );

  const invoices = useMemo(() => {
    const list = data?.invoices ?? [];
    return profile === "All" ? list : list.filter((i) => i.profile === profile);
  }, [data?.invoices, profile]);

  const total = data?.total ?? 0;
  const totalAmount = useMemo(() => {
    if (data?.totalAmount !== undefined) return Number(data.totalAmount || 0);
    return invoices.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
  }, [data?.totalAmount, invoices]);

  const statusCounts = data?.statusCounts ?? {};
  const allStatusCount = data?.allStatusCount ?? total;

  const updateMutation = useApiMutation<Record<string, unknown>, { success?: boolean }>(
    "/api/accounts/invoices",
    { method: "PUT", toastError: true }
  );

  const handleStatusChange = async (invoiceId: number, newStatus: string) => {
    const res = await updateMutation.mutate(
      { status: newStatus },
      { url: `/api/accounts/invoices/${invoiceId}`, method: "PUT" }
    );
    if (res) {
      toast.success(`Marked as ${newStatus}`);
      void refetch();
    }
  };

  const handleBulkStatusChange = async (newStatus: string) => {
    if (table.selectedIds.length === 0) return;
    setBulkBusy(true);
    const toastId = toast.loading(
      `Updating status of ${table.selectedIds.length} record(s)...`
    );
    let ok = 0;
    let fail = 0;
    for (const id of table.selectedIds) {
      try {
        const res = await fetch(`/api/accounts/invoices/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus }),
        });
        if (res.ok) ok++;
        else fail++;
      } catch {
        fail++;
      }
    }
    setBulkBusy(false);
    toast.dismiss(toastId);
    if (ok > 0) {
      toast.success(
        `Updated ${ok} record(s) to ${newStatus}${fail > 0 ? ` (${fail} failed)` : ""}`
      );
      table.clearSelection();
      void refetch();
    } else {
      toast.error("Failed to update status");
    }
  };

  const openQuickEdit = (inv: LedgerInvoice) => {
    setInvoiceToEdit(inv);
    setEditForm({
      invoiceNumber: inv.invoiceNumber || "",
      invoiceDate: inv.invoiceDate ? toDatetimeLocalValue(inv.invoiceDate) : "",
      trackingNumber: inv.trackingNumber || "",
      destination: inv.destination || "",
      weight: inv.weight || 0,
      fscCharges: inv.fscCharges || 0,
      status: inv.status || "Unpaid",
      totalAmount: inv.totalAmount || 0,
      currency: inv.currency || "USD",
    });
  };

  const handleEditSubmit = async () => {
    if (!invoiceToEdit) return;
    const res = await updateMutation.mutate(
      {
        ...editForm,
        invoiceDate: editForm.invoiceDate
          ? parseDateInputAsLocalDate(editForm.invoiceDate).toISOString()
          : editForm.invoiceDate,
      },
      { url: `/api/accounts/invoices/${invoiceToEdit.id}`, method: "PUT" }
    );
    if (res) {
      toast.success("Invoice updated successfully!");
      setInvoiceToEdit(null);
      void refetch();
    }
  };

  const getPartyName = (inv: LedgerInvoice) => {
    if (isVendor) {
      return inv.vendor?.CompanyName || inv.vendor?.PersonName || "-";
    }
    if (profile === "Customer") {
      return inv.customer?.CompanyName || inv.customer?.PersonName || "-";
    }
    return (
      inv.vendor?.CompanyName ||
      inv.vendor?.PersonName ||
      inv.customer?.CompanyName ||
      inv.customer?.PersonName ||
      "-"
    );
  };

  const getExportOptions = () => ({
    title: isVendor ? "Vendor Bills" : isAll ? "Invoices" : "Customer Invoices",
    filename: isVendor
      ? "vendor_bills"
      : isAll
        ? "invoices"
        : "customer_invoices",
    headers: [
      "ID",
      "Invoice #",
      "Date",
      "Receipt #",
      "Tracking #",
      "Destination",
      "Status",
      "Total Amount",
      isVendor ? "Vendor" : isAll ? "Customer/Vendor" : "Customer",
    ],
    rows: invoices.map((i) => [
      i.id,
      i.invoiceNumber,
      formatInvoiceDateTime(i.invoiceDate),
      i.receiptNumber || "",
      i.trackingNumber || "",
      getCountryNameFromCode(i.destination),
      i.status,
      Number(i.totalAmount ?? 0).toLocaleString(),
      getPartyName(i),
    ]),
    summaryItems: [
      { label: "Total Amount", value: Math.round(totalAmount).toLocaleString() },
      { label: "Records", value: invoices.length },
    ],
    rightAlignColumns: [7],
  });

  const columns: DataTableColumn<LedgerInvoice>[] = [
    {
      id: "id",
      header: "ID",
      sortKey: "id",
      cell: (i) => <span className="font-medium">{i.id}</span>,
    },
    {
      id: "invoiceNumber",
      header: "Invoice & Date",
      sortKey: "invoiceNumber",
      cell: (i) => (
        <div className="whitespace-nowrap">
          <div className="font-semibold text-foreground">{i.invoiceNumber}</div>
          <div className="text-[11px] text-muted-foreground tabular-nums">
            {formatInvoiceDateTime(i.invoiceDate)}
          </div>
        </div>
      ),
    },
    {
      id: "trackingNumber",
      header: "Tracking",
      sortKey: "trackingNumber",
      cell: (i) => i.trackingNumber || "-",
    },
    ...(isAll
      ? [
          {
            id: "profile",
            header: "Profile",
            cell: (i: LedgerInvoice) => (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                  i.profile === "Customer"
                    ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                    : "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200"
                }`}
              >
                {i.profile}
              </span>
            ),
          },
        ]
      : []),
    {
      id: "party",
      header: isVendor ? "Vendor" : isAll ? "Customer / Vendor" : "Customer",
      cell: (i) => getPartyName(i),
    },
    {
      id: "destination",
      header: "Destination",
      sortKey: "destination",
      cell: (i) => getCountryNameFromCode(i.destination),
    },
    {
      id: "totalAmount",
      header: "Total",
      sortKey: "totalAmount",
      align: "right",
      cell: (i) => (
        <div className="text-right">
          <div className="font-semibold tabular-nums">
            {isAll ? `${i.currency || orgCurrency} ` : ""}
            {Number(i.totalAmount ?? 0).toLocaleString()}
          </div>
          <span
            className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(i.status)}`}
          >
            {i.status}
          </span>
        </div>
      ),
    },
  ];

  const rowActions: DataTableAction<LedgerInvoice>[] = [
    ...(!isAll
      ? [
          {
            label: isVendor ? "Process Payment" : "Charge Payment",
            onClick: (i: LedgerInvoice) => {
              const party = encodeURIComponent(getPartyName(i));
              window.location.href = isVendor
                ? `/dashboard/expense/payments?bill=${i.invoiceNumber}&billId=${i.id}&amount=${i.totalAmount}&vendor=${party}&status=${i.status}`
                : `/dashboard/income/revenue?invoice=${i.invoiceNumber}&invoiceId=${i.id}&amount=${i.totalAmount}&customer=${party}&status=${i.status}`;
            },
          },
        ]
      : [
          {
            label: "Edit Invoice",
            icon: <Edit className="h-4 w-4" />,
            onClick: (i: LedgerInvoice) => {
              window.location.href = `/dashboard/accounts/invoices/add?id=${i.id}`;
            },
          },
        ]),
    ...(isVendor || isAll
      ? [
          {
            label: "Download Receipt",
            icon: <FileText className="h-4 w-4" />,
            onClick: (i: LedgerInvoice) => {
              window.location.href = `/api/accounts/invoices/${i.id}/receipt`;
            },
          },
        ]
      : []),
    {
      label: isAll ? "Download Invoice PDF" : "Edit & Download Invoice",
      icon: <FileText className="h-4 w-4" />,
      onClick: (i) => {
        const shipmentId = i.shipment?.id;
        if (!shipmentId) {
          toast.error("No shipment associated with this invoice");
          return;
        }
        if (isAll) {
          const b = readCachedBranding();
          window.open(
            `/api/accounts/invoices/${shipmentId}/invoice?invID=${i.id}&support_email=${encodeURIComponent(b.supportEmail)}&support_phone=${encodeURIComponent(b.supportPhone)}&support_address=${encodeURIComponent(b.supportAddress)}&disclaimer=${encodeURIComponent(b.invoiceDisclaimer)}`,
            "_blank"
          );
        } else {
          window.location.href = `/dashboard/invoices/edit/${shipmentId}?invID=${i.id}`;
        }
      },
    },
    ...(!isAll
      ? [
          {
            label: "Quick Edit",
            icon: <Edit className="h-4 w-4" />,
            onClick: openQuickEdit,
          },
        ]
      : []),
    ...(["Unpaid", "Paid", "Overdue", "Cancelled"] as const).map((st) => ({
      label: `Mark as ${st}`,
      onClick: (i: LedgerInvoice) => void handleStatusChange(i.id, st),
    })),
    {
      label: "Delete",
      icon: <Trash2 className="h-4 w-4" />,
      variant: "destructive",
      onClick: (i) => setInvoiceToDelete(i),
    },
  ];

  const selectedTotal = invoices
    .filter((i) => table.selectedIds.includes(i.id))
    .reduce((s, i) => s + Number(i.totalAmount || 0), 0);

  const entityPlural = isVendor ? "bills" : "invoices";

  return (
    <div className="p-4 sm:p-6 w-full bg-white dark:bg-zinc-900 min-h-full">
      <PageHeader
        title={isVendor ? "Vendor Bills" : isAll ? "Invoices" : "Customer Invoices"}
        description={
          isVendor
            ? "Manage your vendor bills and track expenses"
            : isAll
              ? "View and manage all customer & vendor invoices"
              : "Manage your customer invoices and track revenue"
        }
        icon={
          isVendor ? (
            <ShoppingCart className="w-8 h-8 text-orange-600" />
          ) : isAll ? (
            <FileText className="w-8 h-8 text-indigo-600" />
          ) : (
            <TrendingUp className="w-8 h-8 text-green-600" />
          )
        }
        actions={
          !isAll ? (
            <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 flex-wrap">
              {STATUS_TABS.map((tab) => {
                const count =
                  tab === "All" ? allStatusCount : (statusCounts[tab] ?? 0);
                const active = statusFilter === tab;
                const st = STATUS_TAB_STYLES[tab];
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab);
                      table.setPage(1);
                    }}
                    className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] cursor-pointer ${
                      active
                        ? st.active
                        : `bg-transparent text-gray-600 dark:text-gray-300 ${st.hover}`
                    }`}
                  >
                    <span className={`text-lg sm:text-xl font-bold tabular-nums ${st.num}`}>{count}</span>
                    <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">{tab}</span>
                  </button>
                );
              })}
              <div className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 min-w-[120px] select-none">
                <span className="text-lg sm:text-xl font-bold text-green-700 dark:text-green-300 tabular-nums">
                  {Math.round(totalAmount).toLocaleString()}
                </span>
                <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">Total Amount</span>
              </div>
            </div>
          ) : (
            <Button asChild size="sm" className="h-9 gap-1.5">
              <Link href="/dashboard/accounts/invoices/add">
                <Plus className="h-4 w-4" />
                <span>Add Invoice</span>
              </Link>
            </Button>
          )
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder={
          isVendor
            ? "Search by bill #, tracking #, vendor..."
            : "Search by invoice #, tracking #, customer..."
        }
        filters={[
          ...(isAll
            ? [
                {
                  id: "status",
                  value: statusFilter,
                  onChange: (v: string) => {
                    setStatusFilter(v);
                    table.setPage(1);
                  },
                  placeholder: "Status",
                  options: ["All", "Unpaid", "Paid", "Overdue", "Partial"].map(
                    (s) => ({ value: s, label: s === "All" ? "All Statuses" : s })
                  ),
                },
              ]
            : [
                {
                  id: "branch",
                  value: selectedBranch,
                  onChange: (v: string) => {
                    setSelectedBranch(v);
                    table.setPage(1);
                  },
                  placeholder: "Branch",
                  options: [
                    { value: "All", label: "All Branches" },
                    ...branches.map((b) => ({
                      value: b.code || String(b.id),
                      label: b.code || b.name || String(b.id),
                    })),
                  ],
                },
              ]),
        ]}
        period={{
          value: period.period,
          onChange: (v) => {
            period.setPeriod(v as typeof period.period);
            table.setPage(1);
          },
          customStartDate: period.customStartDate,
          onCustomStartChange: (v) => {
            period.setCustomStartDate(v);
            table.setPage(1);
          },
          customEndDate: period.customEndDate,
          onCustomEndChange: (v) => {
            period.setCustomEndDate(v);
            table.setPage(1);
          },
        }}
        columns={columnOptions}
        visibleColumns={table.visibleColumns}
        onToggleColumn={table.toggleColumn}
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        getExportOptions={getExportOptions}
        exportFormats={["csv", "print"]}
      />

      <DataTable
        data={invoices}
        columns={columns}
        getRowId={(i) => i.id}
        loading={loading}
        emptyTitle={`No ${entityPlural} found`}
        sortField={table.sortField}
        sortOrder={table.sortOrder}
        onSort={table.handleSort}
        visibleColumns={table.visibleColumns}
        selectable={!isAll}
        selectedIds={table.selectedIds}
        onToggleSelect={table.toggleSelect}
        onToggleSelectAll={table.toggleSelectAll}
        onClearSelection={table.clearSelection}
        bulkSummary={
          <span className="font-bold text-emerald-400 tabular-nums">
            {selectedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        }
        bulkActions={
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => void handleBulkStatusChange("Paid")}
              className="h-7 px-2 text-xs text-emerald-400 hover:text-emerald-300 hover:bg-slate-800 gap-1"
            >
              <Check className="h-3.5 w-3.5" />
              Mark Paid
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setOpenBulkDelete(true)}
              className="h-7 px-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-slate-800 gap-1"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete selected
            </Button>
          </>
        }
        rowActions={rowActions}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(total),
          total,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: entityPlural,
        }}
      />

      <Dialog
        open={Boolean(invoiceToDelete)}
        onOpenChange={(open) => !open && setInvoiceToDelete(null)}
      >
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="invoice"
            entityId={invoiceToDelete?.id || 0}
            onDelete={() => {
              setInvoiceToDelete(null);
              void refetch();
            }}
            onClose={() => setInvoiceToDelete(null)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={openBulkDelete} onOpenChange={setOpenBulkDelete}>
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="invoice"
            entityId={table.selectedIds[0] || 0}
            entityIds={table.selectedIds}
            onDelete={() => {
              table.clearSelection();
              setOpenBulkDelete(false);
              void refetch();
            }}
            onClose={() => setOpenBulkDelete(false)}
          />
        </DialogContent>
      </Dialog>

      <FormDialog
        open={Boolean(invoiceToEdit)}
        onOpenChange={(open) => !open && setInvoiceToEdit(null)}
        title="Edit Invoice"
        onSubmit={handleEditSubmit}
        submitLabel="Update Invoice"
        submitting={updateMutation.loading}
        maxWidthClass="sm:max-w-2xl"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-num">Invoice Number</Label>
            <Input
              id="edit-inv-num"
              value={editForm.invoiceNumber}
              readOnly
              className="bg-muted"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-date">Invoice Date &amp; Time</Label>
            <Input
              id="edit-inv-date"
              type="datetime-local"
              value={editForm.invoiceDate}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, invoiceDate: e.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-track">Tracking Number</Label>
            <Input
              id="edit-inv-track"
              value={editForm.trackingNumber}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, trackingNumber: e.target.value }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select
              value={editForm.status}
              onValueChange={(v) => setEditForm((p) => ({ ...p, status: v }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_CHOICES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-dest">Destination</Label>
            <Input
              id="edit-inv-dest"
              value={editForm.destination}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, destination: e.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-weight">Weight</Label>
            <Input
              id="edit-inv-weight"
              type="number"
              step="0.01"
              value={editForm.weight}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, weight: Number(e.target.value) }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-fsc">FSC Charges</Label>
            <Input
              id="edit-inv-fsc"
              type="number"
              step="0.01"
              value={editForm.fscCharges}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, fscCharges: Number(e.target.value) }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-inv-total">Total Amount</Label>
            <Input
              id="edit-inv-total"
              type="number"
              step="0.01"
              value={editForm.totalAmount}
              onChange={(e) =>
                setEditForm((p) => ({
                  ...p,
                  totalAmount: Number(e.target.value),
                }))
              }
              required
            />
          </div>
        </div>
      </FormDialog>
    </div>
  );
}
