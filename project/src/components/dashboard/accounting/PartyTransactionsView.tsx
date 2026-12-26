"use client";

import { useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { format, parseISO } from "date-fns";
import { CheckCheck, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  FilterBar,
  PageHeader,
  type DataTableColumn,
} from "@/components/dashboard";
import { useApiQuery, usePeriodFilter, useTableState } from "@/hooks";
import {
  formatAdjustmentLedgerDescription,
  isCustomerCreditNoteReference,
  isVendorDebitNoteReference,
} from "@/lib/noteFormats";

export type PartyLedgerType = "customer" | "vendor";

interface PartyRecord {
  id: number;
  CompanyName: string;
  PersonName: string;
  currentBalance: number;
  creditLimit: number;
  Address?: string;
  City?: string;
  Country?: string;
}

interface PartyTransaction {
  id: number;
  type: string;
  amount: number;
  description: string;
  reference?: string;
  invoice?: string;
  previousBalance: number;
  newBalance: number;
  createdAt: string;
  shipmentDate?: string;
  paymentDate?: string;
  creditNoteDate?: string;
  debitNoteDate?: string;
  consigneeName?: string;
  trackingId?: string;
  ledgerVoucherDate?: string;
}

interface CustomerMetrics {
  grossProfit: number;
  totalShipments: number;
  avgOrderValue: number;
  totalSpent: number;
}

interface PartyTransactionsResponse {
  customer?: PartyRecord;
  vendor?: PartyRecord;
  transactions?: PartyTransaction[];
  total?: number;
  metrics?: CustomerMetrics;
}

function getVoucherDateKey(t: PartyTransaction, partyType: PartyLedgerType): string {
  if (t.ledgerVoucherDate) return t.ledgerVoucherDate;
  if (partyType === "vendor" && isVendorDebitNoteReference(t.reference) && t.debitNoteDate) {
    return t.debitNoteDate;
  }
  if (partyType === "customer" && isCustomerCreditNoteReference(t.reference) && t.creditNoteDate) {
    return t.creditNoteDate;
  }
  if (t.type === "DEBIT" && t.invoice) return t.shipmentDate || t.createdAt;
  if (t.type === "CREDIT" && t.invoice) return t.paymentDate || t.createdAt;
  return t.createdAt;
}

function formatVoucherTimestamp(iso: string): string {
  try {
    return format(parseISO(iso), "dd/MM/yy HH:mm");
  } catch {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "-";
    return dt.toLocaleString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
}

function formatLedgerDescription(t: PartyTransaction, partyType: PartyLedgerType): string {
  const isAdjustment =
    partyType === "vendor"
      ? isVendorDebitNoteReference(t.reference)
      : isCustomerCreditNoteReference(t.reference);

  if (isAdjustment) {
    return formatAdjustmentLedgerDescription({
      description: t.description,
      consigneeName: t.consigneeName,
      trackingId: t.trackingId,
      shipmentDate: t.shipmentDate,
    });
  }
  if (t.type === "DEBIT" && t.consigneeName) {
    return `Consignee: ${t.consigneeName} | ${t.description}`;
  }
  return t.description;
}

function sortByVoucherDate(
  rows: PartyTransaction[],
  partyType: PartyLedgerType,
  order: "asc" | "desc"
): PartyTransaction[] {
  return [...rows].sort((a, b) => {
    const aStart = Boolean(a.reference?.startsWith("STARTING-BALANCE"));
    const bStart = Boolean(b.reference?.startsWith("STARTING-BALANCE"));
    let cmp = 0;
    if (aStart && !bStart) cmp = -1;
    else if (!aStart && bStart) cmp = 1;
    else {
      const dateA = new Date(getVoucherDateKey(a, partyType)).getTime();
      const dateB = new Date(getVoucherDateKey(b, partyType)).getTime();
      cmp = dateA - dateB;

      // Exact mirror of backend compareVoucherChronological:
      // DEBIT before CREDIT on same day, then createdAt, invoice, id.
      if (cmp === 0 && a.type !== b.type) {
        if (a.type === "DEBIT" && b.type === "CREDIT") cmp = -1;
        else if (a.type === "CREDIT" && b.type === "DEBIT") cmp = 1;
      }

      if (cmp === 0) {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }

      if (cmp === 0 && a.invoice && b.invoice) {
        const invA = parseInt(a.invoice, 10);
        const invB = parseInt(b.invoice, 10);
        if (!Number.isNaN(invA) && !Number.isNaN(invB)) cmp = invA - invB;
        else cmp = a.invoice.localeCompare(b.invoice);
      }

      if (cmp === 0) cmp = a.id - b.id;
    }
    return order === "desc" ? -cmp : cmp;
  });
}

export function PartyTransactionsView({ partyType }: { partyType: PartyLedgerType }) {
  const params = useParams();
  const partyId = typeof params.id === "string" ? params.id : String(params.id?.[0] || "");
  const isVendor = partyType === "vendor";

  const table = useTableState<string, number>({
    initialSortField: "voucherDate",
    initialSortOrder: "desc",
  });

  const period = usePeriodFilter({
    initialPeriod: "month",
    endOfMonth: false,
    dateParamFormat: "iso",
  });

  const [recalcTick, setRecalcTick] = useState(0);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [syncingInvoices, setSyncingInvoices] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const bulkInputRef = useRef<HTMLInputElement | null>(null);

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      ...(table.debouncedSearch ? { search: table.debouncedSearch } : {}),
      ...period.queryParams,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
      ...(recalcTick > 0 ? { recalc: "true" } : {}),
    }),
    [
      table.page,
      table.pageSize,
      table.debouncedSearch,
      period.queryParams,
      table.sortField,
      table.sortOrder,
      recalcTick,
    ]
  );

  const { data, loading, refetch } = useApiQuery<PartyTransactionsResponse>(
    partyId ? `/api/accounts/transactions/${partyType}/${partyId}` : null,
    queryParams,
    { enabled: Boolean(partyId) && period.isReady }
  );

  const party = isVendor ? data?.vendor : data?.customer;
  const metrics = data?.metrics;
  const rawTransactions = useMemo(() => data?.transactions ?? [], [data?.transactions]);
  const total = data?.total ?? rawTransactions.length;

  const sortedTransactions = useMemo(() => {
    if (table.sortField === "voucherDate") {
      return sortByVoucherDate(rawTransactions, partyType, table.sortOrder);
    }
    return rawTransactions;
  }, [rawTransactions, partyType, table.sortField, table.sortOrder]);

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    table.setPage(1);
    setRecalcTick((n) => n + 1);
    try {
      await refetch();
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleSyncInvoices = async () => {
    if (!partyId) return;
    setSyncingInvoices(true);
    try {
      const res = await fetch("/api/accounts/sync-invoice-statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partyType, partyId: Number(partyId) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to sync invoice statuses");
        return;
      }
      toast.success(
        `Synced ${json.invoicesEvaluated ?? 0} invoices (${json.statusChangedCount ?? 0} updated: ${json.paidCount ?? 0} Paid, ${json.partialCount ?? 0} Partial, ${json.unpaidCount ?? 0} Unpaid)`
      );
      window.dispatchEvent(new Event("accounting-health-updated"));
      await refetch();
    } catch {
      toast.error("Failed to sync invoice statuses");
    } finally {
      setSyncingInvoices(false);
    }
  };

  const handleBulkVendorPayments = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBulkUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("vendorId", partyId);

      const res = await fetch("/api/accounts/payments/vendor-excel", {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Import failed");
        return;
      }

      const imported = json.summary?.imported ?? json.summary?.success ?? 0;
      const skipped = json.summary?.skipped ?? 0;
      const failed = json.summary?.failed ?? 0;
      toast.success(
        `Imported ${imported} payment${imported === 1 ? "" : "s"}${
          skipped > 0 ? `, skipped ${skipped} already recorded` : ""
        }${failed > 0 ? `, ${failed} failed` : ""}`
      );
      void refetch();
    } catch {
      toast.error("Failed to import payments from Excel");
    } finally {
      setBulkUploading(false);
    }
  };

  const getExportOptions = () => {
    const chrono = sortByVoucherDate(rawTransactions, partyType, "asc");
    const startingBalance = chrono.length > 0 ? Number(chrono[0].previousBalance ?? 0) : 0;
    const totalDebit = chrono
      .filter((t) => t.type === "DEBIT")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalCredit = chrono
      .filter((t) => t.type === "CREDIT")
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const finalBalance =
      chrono.length > 0
        ? Number(chrono[chrono.length - 1].newBalance ?? 0)
        : startingBalance;

    return {
      title: `${isVendor ? "Vendor" : "Customer"} Statement — ${party?.CompanyName || ""}`.trim(),
      filename: `${partyType}_transactions_${partyId}`,
      headers: [
        "Date",
        "Invoice",
        "Description",
        "Reference",
        "Debit",
        "Credit",
        "Balance",
      ],
      rows: chrono.map((t) => [
        formatVoucherTimestamp(getVoucherDateKey(t, partyType)),
        t.invoice || "-",
        formatLedgerDescription(t, partyType),
        t.reference || "-",
        t.type === "DEBIT" ? Number(t.amount || 0).toLocaleString() : "-",
        t.type === "CREDIT" ? Number(t.amount || 0).toLocaleString() : "-",
        Number(t.newBalance ?? 0).toLocaleString(),
      ]),
      rightAlignColumns: [4, 5, 6],
      landscape: true,
      summaryItems: [
        { label: isVendor ? "Vendor" : "Customer", value: party?.CompanyName || "-" },
        { label: "Opening Balance", value: Math.round(startingBalance).toLocaleString() },
        { label: "Total Debit", value: Math.round(totalDebit).toLocaleString() },
        { label: "Total Credit", value: Math.round(totalCredit).toLocaleString() },
        { label: "Closing Balance", value: Math.round(finalBalance).toLocaleString() },
      ],
      footerRow: [
        "",
        "",
        "Totals",
        "",
        Math.round(totalDebit).toLocaleString(),
        Math.round(totalCredit).toLocaleString(),
        Math.round(finalBalance).toLocaleString(),
      ],
    };
  };

  const columns: DataTableColumn<PartyTransaction>[] = [
    {
      id: "voucherDate",
      header: "Date",
      sortKey: "voucherDate",
      cell: (t) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatVoucherTimestamp(getVoucherDateKey(t, partyType))}
        </span>
      ),
    },
    {
      id: "invoice",
      header: "Invoice",
      cell: (t) => t.invoice || "-",
    },
    {
      id: "description",
      header: "Description",
      sortKey: "description",
      cell: (t) => formatLedgerDescription(t, partyType),
    },
    {
      id: "reference",
      header: "Reference",
      sortKey: "reference",
      cell: (t) => t.reference || "-",
    },
    {
      id: "debit",
      header: "Debit",
      sortKey: "amount",
      align: "right",
      cell: (t) =>
        t.type === "DEBIT" ? (
          <span className="font-medium text-red-600 dark:text-red-400 tabular-nums">
            {Number(t.amount || 0).toLocaleString()}
          </span>
        ) : (
          "-"
        ),
    },
    {
      id: "credit",
      header: "Credit",
      sortKey: "amount",
      align: "right",
      cell: (t) =>
        t.type === "CREDIT" ? (
          <span className="font-medium text-green-600 dark:text-green-400 tabular-nums">
            {Number(t.amount || 0).toLocaleString()}
          </span>
        ) : (
          "-"
        ),
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      cell: (t) => {
        const bal = Number(t.newBalance ?? 0);
        return (
          <span
            className={`font-medium tabular-nums ${
              bal > 0
                ? "text-red-600 dark:text-red-400"
                : bal < 0
                  ? "text-green-600 dark:text-green-400"
                  : "text-muted-foreground"
            }`}
          >
            {bal.toLocaleString()}
          </span>
        );
      },
    },
  ];

  const currentBal = Number(party?.currentBalance || 0);

  return (
    <div className="w-full min-h-full p-4 sm:p-6 lg:p-8 bg-white dark:bg-zinc-900">
      <PageHeader
        showBackButton
        backHref={
          isVendor
            ? "/dashboard/accounts/vendor-balances"
            : "/dashboard/accounts/customer-balances"
        }
        title={isVendor ? "Vendor Transactions" : "Customer Transactions"}
        description={
          party
            ? `${party.CompanyName}${party.PersonName ? ` — ${party.PersonName}` : ""}`
            : loading
              ? "Loading account..."
              : `${isVendor ? "Vendor" : "Customer"} not found`
        }
        actions={
          party ? (
            isVendor ? (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">Current Balance</div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    currentBal > 0
                      ? "text-red-600 dark:text-red-400"
                      : currentBal < 0
                        ? "text-green-600 dark:text-green-400"
                        : "text-muted-foreground"
                  }`}
                >
                  {Math.round(currentBal).toLocaleString()}
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  Credit Limit: {Math.round(Number(party.creditLimit || 0)).toLocaleString()}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {currentBal > 0
                    ? "Payable (we owe vendor)"
                    : currentBal < 0
                      ? "Advance / Credit (vendor owes us)"
                      : "Settled"}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  {
                    label: "Total Shipments",
                    val: Number(metrics?.totalShipments || 0).toLocaleString(),
                    cls: "bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200",
                  },
                  {
                    label: "Total Spent",
                    val: Math.round(Number(metrics?.totalSpent || 0)).toLocaleString(),
                    cls: "bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200",
                  },
                  {
                    label: "Gross Profit",
                    val: Math.round(Number(metrics?.grossProfit || 0)).toLocaleString(),
                    cls: "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200",
                  },
                  {
                    label: "Current Balance",
                    val: Math.round(currentBal).toLocaleString(),
                    cls: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200",
                  },
                ].map((tile) => (
                  <div
                    key={tile.label}
                    className={`min-w-[120px] px-3 py-2 rounded-lg text-center ${tile.cls}`}
                  >
                    <div className="text-[11px] font-medium opacity-80">{tile.label}</div>
                    <div className="text-base font-bold font-mono tabular-nums mt-0.5">
                      {tile.val}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search by reference, amount, description..."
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
        getExportOptions={getExportOptions}
        extraRight={
          <>
            {isVendor && (
              <>
                <input
                  ref={bulkInputRef}
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  onChange={handleBulkVendorPayments}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => bulkInputRef.current?.click()}
                  disabled={bulkUploading || loading}
                  className="h-9 gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{bulkUploading ? "Importing…" : "Import Excel"}</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleSyncInvoices()}
              disabled={loading || syncingInvoices || !partyId}
              className="h-9 gap-1.5"
            >
              <CheckCheck className={`h-3.5 w-3.5 ${syncingInvoices ? "animate-pulse" : ""}`} />
              <span>{syncingInvoices ? "Syncing..." : "Sync Invoices"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRecalculate()}
              disabled={loading || isRecalculating}
              className="h-9 gap-1.5"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRecalculating ? "animate-spin" : ""}`}
              />
              <span>{isRecalculating ? "Recalculating..." : "Recalculate"}</span>
            </Button>
          </>
        }
      />

      <DataTable
        data={sortedTransactions}
        columns={columns}
        getRowId={(t) => t.id}
        loading={loading}
        emptyTitle="No transactions found"
        sortField={table.sortField}
        sortOrder={table.sortOrder}
        onSort={table.handleSort}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(total),
          total,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: "transactions",
        }}
      />
    </div>
  );
}
