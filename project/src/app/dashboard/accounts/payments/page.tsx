"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { Coins, Edit, Eye, FileText, PlusCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import DeleteDialog from "@/components/DeleteDialog";
import { usePermissions } from "@/components/PermissionContext";
import type { ColumnOption } from "@/components/TableViewOptions";
import {
  BulkImportDialog,
  DataTable,
  FilterBar,
  PageHeader,
  type DataTableColumn,
} from "@/components/dashboard";
import { useApiQuery, usePeriodFilter, useTableState } from "@/hooks";

interface PaymentRecord {
  id: number;
  transactionType: string;
  category: string;
  date: string;
  amount: number;
  currency?: string;
  fromAccount: string;
  toAccount: string;
  mode: string;
  reference?: string;
  invoice?: string;
  description?: string;
  journalEntryNumber?: string;
}

interface PaymentsResponse {
  payments?: PaymentRecord[];
  total?: number;
  totalAmount?: number;
  counts?: {
    total: number;
    income: number;
    expense: number;
    transfer: number;
    return: number;
  };
}

const PAYMENT_COLUMNS: ColumnOption[] = [
  { id: "id", label: "ID" },
  { id: "type", label: "Type" },
  { id: "category", label: "Category" },
  { id: "date", label: "Date" },
  { id: "amount", label: "Amount" },
  { id: "fromAccount", label: "From" },
  { id: "toAccount", label: "To" },
  { id: "mode", label: "Mode" },
  { id: "reference", label: "Ref / TID" },
  { id: "invoice", label: "Invoice" },
  { id: "journal", label: "Journal Entry" },
  { id: "actions", label: "Actions" },
];

const PAYMENT_TEMPLATE = {
  label: "Payments",
  filename: "payments_template.csv",
  headers: [
    "Transaction Type",
    "Category",
    "Date",
    "Amount",
    "Payment Method",
    "Reference",
    "Description",
  ],
  sampleRows: [
    [
      "Income",
      "Sales",
      "2026-07-18",
      1500,
      "Bank Transfer",
      "REF789",
      "Payment for services",
    ],
  ],
};

function formatPaymentDate(
  dateVal?: string | Date | null,
  pattern = "dd/MM/yy HH:mm"
): string {
  if (!dateVal) return "-";
  try {
    const d = typeof dateVal === "string" ? parseISO(dateVal) : new Date(dateVal);
    if (Number.isNaN(d.getTime())) {
      const fb = new Date(dateVal);
      return Number.isNaN(fb.getTime()) ? String(dateVal) : format(fb, pattern);
    }
    return format(d, pattern);
  } catch {
    return String(dateVal || "-");
  }
}

export default function PaymentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currency } = usePermissions();

  const [typeFilter, setTypeFilter] = useState("All");
  const [modeFilter, setModeFilter] = useState("All");
  const [importOpen, setImportOpen] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState<PaymentRecord | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [detailsPayment, setDetailsPayment] = useState<PaymentRecord | null>(null);

  const table = useTableState<string, number>({
    initialSortField: "date",
    initialSortOrder: "desc",
    initialColumns: Object.fromEntries(PAYMENT_COLUMNS.map((c) => [c.id, true])),
  });

  const period = usePeriodFilter({
    initialPeriod: "month",
    endOfMonth: false,
    dateParamFormat: "iso",
  });

  useEffect(() => {
    if (searchParams.get("type") === "All") {
      setTypeFilter("All");
      router.replace("/dashboard/accounts/payments", { scroll: false });
    }
  }, [searchParams, router]);

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      ...(typeFilter !== "All" ? { type: typeFilter } : {}),
      ...(modeFilter !== "All" ? { mode: modeFilter } : {}),
      ...(table.debouncedSearch ? { search: table.debouncedSearch } : {}),
      ...period.queryParams,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
    }),
    [
      table.page,
      table.pageSize,
      table.debouncedSearch,
      table.sortField,
      table.sortOrder,
      typeFilter,
      modeFilter,
      period.queryParams,
    ]
  );

  const { data, loading, refreshing, refetch } = useApiQuery<PaymentsResponse>(
    "/api/accounts/payments",
    queryParams,
    { enabled: period.isReady, toastError: "Failed to load transactions" }
  );

  const payments = useMemo(() => data?.payments ?? [], [data?.payments]);
  const total = data?.total ?? 0;
  const totalAmount = Number(data?.totalAmount ?? 0);
  const counts = data?.counts ?? {
    total: 0,
    income: 0,
    expense: 0,
    transfer: 0,
    return: 0,
  };

  const selectedTotal = useMemo(
    () =>
      payments
        .filter((p) => table.selectedIds.includes(p.id))
        .reduce((s, p) => s + Number(p.amount || 0), 0),
    [payments, table.selectedIds]
  );

  const handleEdit = (p: PaymentRecord) => {
    const qs = new URLSearchParams({ mode: "edit", id: String(p.id) });
    window.location.href = `/dashboard/accounts/payments/add?${qs.toString()}`;
  };

  const handleViewJournal = (entryNo: string) => {
    window.location.href = `/dashboard/journal-entries?search=${encodeURIComponent(entryNo)}`;
  };

  const getExportOptions = () => ({
    title: "Transactions Report",
    filename: "payments_report",
    headers: [
      "ID",
      "Type",
      "Category",
      "Date",
      "Amount",
      "From",
      "To",
      "Mode",
      "Reference",
      "Invoice",
      "Journal Entry",
    ],
    rows: payments.map((p) => [
      p.id,
      p.transactionType,
      p.category || "-",
      formatPaymentDate(p.date),
      Number(p.amount || 0).toLocaleString(),
      p.fromAccount || "-",
      p.toAccount || "-",
      p.mode || "-",
      p.reference || "-",
      p.invoice || "-",
      p.journalEntryNumber || "-",
    ]),
    rightAlignColumns: [4],
    landscape: true,
    summaryItems: [
      { label: "Total Records", value: total },
      { label: "Total Amount", value: Math.round(totalAmount).toLocaleString() },
    ],
  });

  const columns: DataTableColumn<PaymentRecord>[] = [
    { id: "id", header: "ID", sortKey: "id", cell: (p) => p.id },
    { id: "type", header: "Type", sortKey: "transactionType", cell: (p) => p.transactionType },
    { id: "category", header: "Category", sortKey: "category", cell: (p) => p.category || "-" },
    {
      id: "date",
      header: "Date",
      sortKey: "date",
      cell: (p) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatPaymentDate(p.date)}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      sortKey: "amount",
      align: "right",
      cell: (p) => (
        <span className="font-medium whitespace-nowrap tabular-nums">
          {p.currency || currency || "PKR"} {Number(p.amount || 0).toLocaleString()}
        </span>
      ),
    },
    { id: "fromAccount", header: "From", sortKey: "fromAccount", cell: (p) => p.fromAccount || "-" },
    { id: "toAccount", header: "To", sortKey: "toAccount", cell: (p) => p.toAccount || "-" },
    { id: "mode", header: "Mode", sortKey: "mode", cell: (p) => p.mode || "-" },
    { id: "reference", header: "Ref / TID", sortKey: "reference", cell: (p) => p.reference || "-" },
    { id: "invoice", header: "Invoice", sortKey: "invoice", cell: (p) => p.invoice || "-" },
    {
      id: "journal",
      header: "Journal Entry",
      cell: (p) =>
        p.journalEntryNumber ? (
          <button
            type="button"
            onClick={() => handleViewJournal(p.journalEntryNumber!)}
            className="text-blue-600 hover:underline text-xs cursor-pointer"
          >
            {p.journalEntryNumber}
          </button>
        ) : (
          <span className="text-muted-foreground text-xs">N/A</span>
        ),
    },
  ];

  const typeTabs = [
    { key: "All", label: "Total Records", val: counts.total, color: "text-blue-600" },
    { key: "Income", label: "Income", val: counts.income, color: "text-emerald-600" },
    { key: "Expense", label: "Expense", val: counts.expense, color: "text-rose-600" },
    { key: "Transfer", label: "Transfer", val: counts.transfer, color: "text-blue-600" },
    { key: "Return", label: "Return", val: counts.return, color: "text-orange-600" },
  ];

  return (
    <div className="p-4 sm:p-6 w-full bg-white dark:bg-zinc-900 min-h-full">
      <PageHeader
        title="Transactions"
        description={
          typeFilter === "All"
            ? "Showing all transaction records"
            : `Showing only ${typeFilter.toLowerCase()} transaction records`
        }
        icon={<Coins className="w-8 h-8 text-blue-600" />}
        actions={
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-800 rounded-lg p-1 flex-wrap">
            {typeTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setTypeFilter(t.key);
                  table.setPage(1);
                }}
                className={`px-3 py-1.5 rounded-md flex flex-col items-center min-w-[78px] text-xs cursor-pointer transition-colors ${
                  typeFilter === t.key
                    ? "bg-white dark:bg-zinc-900 shadow-xs font-semibold text-indigo-600"
                    : "text-muted-foreground hover:bg-white/60 dark:hover:bg-zinc-700/50"
                }`}
              >
                <span className={`text-base font-bold tabular-nums ${t.color}`}>
                  {t.val}
                </span>
                <span className="text-[11px]">{t.label}</span>
              </button>
            ))}
            <div className="px-3 py-1.5 rounded-md bg-white dark:bg-zinc-900 flex flex-col items-center min-w-[110px] shadow-xs">
              <span className="text-base font-bold text-emerald-600 tabular-nums">
                {Math.round(totalAmount).toLocaleString()}
              </span>
              <span className="text-[11px] text-muted-foreground">Total Amount</span>
            </div>
          </div>
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search by description, category, amount, reference..."
        filters={[
          {
            id: "mode",
            value: modeFilter,
            onChange: (v) => {
              setModeFilter(v);
              table.setPage(1);
            },
            placeholder: "Mode",
            className: "w-[130px]",
            options: ["All", "Cash", "Bank Transfer", "Card", "Cheque"].map((m) => ({
              value: m,
              label: m === "All" ? "All Modes" : m,
            })),
          },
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
        columns={PAYMENT_COLUMNS}
        visibleColumns={table.visibleColumns}
        onToggleColumn={table.toggleColumn}
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        onImport={() => setImportOpen(true)}
        getExportOptions={getExportOptions}
        primaryAction={
          <Button asChild size="sm" className="h-9 gap-1.5">
            <Link href="/dashboard/accounts/payments/add">
              <PlusCircle className="h-4 w-4" />
              <span>Add New</span>
            </Link>
          </Button>
        }
      />

      <DataTable
        data={payments}
        columns={columns}
        getRowId={(p) => p.id}
        loading={loading}
        emptyTitle="No transactions found"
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
          <span className="font-bold text-emerald-400 tabular-nums">
            {currency} {selectedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        }
        bulkActions={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setBulkDeleteOpen(true)}
            className="h-7 px-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-slate-800 gap-1"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete selected
          </Button>
        }
        rowActions={(p) => (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDetailsPayment(p)}
            title="View transaction details"
            className="h-8 w-8 text-indigo-600"
          >
            <Eye className="h-4 w-4" />
          </Button>
        )}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(total),
          total,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: "payments",
        }}
      />

      <BulkImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        title="Import Transactions"
        description="Upload an .xlsx or .csv file with columns: Transaction Type, Category, Date, Amount, Payment Method, Reference, Description."
        uploadUrl="/api/accounts/payments/bulk-import"
        template={PAYMENT_TEMPLATE}
        onSuccess={() => void refetch()}
      />

      <Dialog
        open={Boolean(paymentToDelete)}
        onOpenChange={(open) => !open && setPaymentToDelete(null)}
      >
        <DialogContent>
          {paymentToDelete && (
            <DeleteDialog
              entityType="payment"
              entityId={paymentToDelete.id}
              onDelete={() => {
                setPaymentToDelete(null);
                void refetch();
              }}
              onClose={() => setPaymentToDelete(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="payment"
            entityId={table.selectedIds[0] || 0}
            entityIds={table.selectedIds}
            onDelete={() => {
              table.clearSelection();
              setBulkDeleteOpen(false);
              void refetch();
            }}
            onClose={() => setBulkDeleteOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(detailsPayment)}
        onOpenChange={(open) => !open && setDetailsPayment(null)}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detailsPayment && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 border-b pb-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">
                    Transaction #{detailsPayment.id} ({detailsPayment.transactionType})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {formatPaymentDate(detailsPayment.date, "dd MMMM yyyy, hh:mm a")}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-800/60 rounded-xl p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] uppercase text-muted-foreground font-semibold">
                    Amount
                  </div>
                  <div className="text-xl font-bold tabular-nums">
                    {detailsPayment.currency || currency || "PKR"}{" "}
                    {Number(detailsPayment.amount || 0).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase text-muted-foreground font-semibold">
                    Mode
                  </div>
                  <div className="text-xs font-semibold mt-0.5">{detailsPayment.mode}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  ["Category", detailsPayment.category || "—"],
                  ["Journal Entry", detailsPayment.journalEntryNumber || "—"],
                  ["From Account", detailsPayment.fromAccount || "—"],
                  ["To Account", detailsPayment.toAccount || "—"],
                  ["Ref / TID", detailsPayment.reference || "—"],
                  ["Invoice", detailsPayment.invoice || "—"],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="p-2.5 rounded-lg bg-slate-50/70 dark:bg-zinc-800/40 border border-slate-100 dark:border-zinc-800"
                  >
                    <div className="text-muted-foreground mb-0.5">{label}</div>
                    {label === "Journal Entry" && detailsPayment.journalEntryNumber ? (
                      <button
                        type="button"
                        onClick={() => handleViewJournal(detailsPayment.journalEntryNumber!)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {val}
                      </button>
                    ) : (
                      <div className="font-semibold break-words">{val}</div>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  Description / Notes
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 border p-3 text-sm whitespace-pre-wrap break-words min-h-[56px]">
                  {detailsPayment.description?.trim() || "No description provided."}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = detailsPayment;
                    setDetailsPayment(null);
                    setPaymentToDelete(target);
                  }}
                  className="text-rose-600 border-rose-200 gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDetailsPayment(null)}
                  >
                    Close
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const target = detailsPayment;
                      setDetailsPayment(null);
                      handleEdit(target);
                    }}
                    className="gap-1.5"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    Edit Transaction
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
