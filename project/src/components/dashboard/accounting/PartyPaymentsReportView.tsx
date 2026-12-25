"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { ArrowDownCircle, ArrowUpCircle } from "lucide-react";
import {
  DataTable,
  FilterBar,
  PageHeader,
  type DataTableColumn,
} from "@/components/dashboard";
import {
  REPORT_PERIOD_OPTIONS,
  useApiQuery,
  usePeriodFilter,
  useTableState,
} from "@/hooks";
import { cleanAllocationDescription } from "@/lib/reportPrint";

export type PartyPaymentReportMode = "vendor-payments" | "payments-received";

interface PaymentReportRow {
  id: number;
  transactionType: string;
  category: string;
  date: string;
  amount: number;
  fromAccount: string;
  toAccount: string;
  mode: string;
  reference?: string;
  invoice?: string;
  description?: string;
}

function formatRowDate(iso: string): string {
  try {
    return format(parseISO(iso), "dd/MM/yyyy");
  } catch {
    return iso || "-";
  }
}

export function PartyPaymentsReportView({
  mode,
}: {
  mode: PartyPaymentReportMode;
}) {
  const isVendor = mode === "vendor-payments";
  const partyField = isVendor ? "toAccount" : "fromAccount";
  const partyLabel = isVendor ? "Vendor" : "Customer";

  const [partyFilter, setPartyFilter] = useState("All");
  const [modeFilter, setModeFilter] = useState("All");

  const period = usePeriodFilter({
    initialPeriod: "all",
    endOfMonth: false,
    dateParamFormat: "iso",
  });

  const table = useTableState<string, number>({
    initialSortField: "date",
    initialSortOrder: "desc",
  });

  const queryParams = useMemo(
    () => ({
      type: isVendor ? "Expense" : "Income",
      ...(isVendor ? { toPartyType: "VENDOR" } : {}),
      limit: "all",
      ...period.queryParams,
    }),
    [isVendor, period.queryParams]
  );

  const { data: payments = [], loading, refreshing, refetch } = useApiQuery<
    PaymentReportRow[]
  >("/api/accounts/payments", queryParams, {
    enabled: period.isReady,
    initialData: [],
    select: (raw: unknown) => {
      const obj = raw as { payments?: PaymentReportRow[] };
      return Array.isArray(obj?.payments) ? obj.payments : [];
    },
    toastError: "Failed to load payments report",
  });

  const partyOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        payments
          .map((p) => p[partyField])
          .filter((name) => Boolean(name) && name !== "Us")
      )
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "All", label: `All ${partyLabel}s` },
      ...names.map((n) => ({ value: n, label: n })),
    ];
  }, [payments, partyField, partyLabel]);

  const modeOptions = useMemo(() => {
    const modes = Array.from(
      new Set(payments.map((p) => p.mode).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    return [
      { value: "All", label: "All Modes" },
      ...modes.map((m) => ({ value: m, label: m })),
    ];
  }, [payments]);

  const filtered = useMemo(() => {
    let list = [...payments];
    if (partyFilter !== "All") {
      list = list.filter((p) => p[partyField] === partyFilter);
    }
    if (modeFilter !== "All") {
      list = list.filter((p) => p.mode === modeFilter);
    }
    if (table.debouncedSearch) {
      const q = table.debouncedSearch.toLowerCase();
      list = list.filter(
        (p) =>
          p[partyField]?.toLowerCase().includes(q) ||
          p.invoice?.toLowerCase().includes(q) ||
          p.reference?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          String(p.amount).includes(q)
      );
    }

    list.sort((a, b) => {
      let av: string | number = 0;
      let bv: string | number = 0;
      if (table.sortField === "date") {
        av = new Date(a.date).getTime();
        bv = new Date(b.date).getTime();
      } else if (table.sortField === "amount") {
        av = Number(a.amount || 0);
        bv = Number(b.amount || 0);
      } else if (table.sortField === partyField) {
        av = (a[partyField] || "").toLowerCase();
        bv = (b[partyField] || "").toLowerCase();
      } else if (table.sortField === "mode") {
        av = (a.mode || "").toLowerCase();
        bv = (b.mode || "").toLowerCase();
      }
      if (av < bv) return table.sortOrder === "asc" ? -1 : 1;
      if (av > bv) return table.sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    return list;
  }, [
    payments,
    partyFilter,
    modeFilter,
    partyField,
    table.debouncedSearch,
    table.sortField,
    table.sortOrder,
  ]);

  const totalAmount = useMemo(
    () => filtered.reduce((s, p) => s + Number(p.amount || 0), 0),
    [filtered]
  );

  const paginated = table.paginate(filtered);

  const reportTitle = isVendor
    ? "Vendor Payments Report"
    : "Payments Received Report";

  const getExportOptions = () => ({
    title: reportTitle,
    filename: isVendor ? "vendor_payments" : "payments_received",
    headers: [
      "Date",
      partyLabel,
      "Category",
      "Amount",
      "Mode",
      "Reference",
      "Description",
    ],
    rows: filtered.map((p) => [
      formatRowDate(p.date),
      p[partyField] || "-",
      p.category || "-",
      Number(p.amount || 0).toLocaleString(),
      p.mode || "-",
      p.reference || "-",
      cleanAllocationDescription(p.description),
    ]),
    rightAlignColumns: [3],
    summaryItems: [
      { label: "Payments Count", value: filtered.length },
      {
        label: isVendor ? "Total Vendor Payments" : "Total Received",
        value: totalAmount.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      },
    ],
    footerRow: ["", "", "Total", totalAmount.toLocaleString(), "", "", ""],
  });

  const columns: DataTableColumn<PaymentReportRow>[] = [
    {
      id: "date",
      header: "Date",
      sortKey: "date",
      cell: (p) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatRowDate(p.date)}
        </span>
      ),
    },
    {
      id: partyField,
      header: partyLabel,
      sortKey: partyField,
      cell: (p) => <span className="font-medium">{p[partyField] || "-"}</span>,
    },
    { id: "category", header: "Category", cell: (p) => p.category || "-" },
    {
      id: "amount",
      header: "Amount",
      sortKey: "amount",
      align: "right",
      cell: (p) => (
        <span
          className={`font-semibold tabular-nums ${
            isVendor
              ? "text-rose-600 dark:text-rose-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {Number(p.amount || 0).toLocaleString()}
        </span>
      ),
      footer: (
        <span className="tabular-nums">{totalAmount.toLocaleString()}</span>
      ),
    },
    {
      id: "mode",
      header: "Mode",
      sortKey: "mode",
      cell: (p) => p.mode || "-",
    },
    { id: "reference", header: "Reference", cell: (p) => p.reference || "-" },
    {
      id: "description",
      header: "Description",
      cell: (p) => cleanAllocationDescription(p.description),
    },
  ];

  return (
    <div className="w-full min-h-full p-4 sm:p-6 bg-white dark:bg-zinc-900">
      <PageHeader
        showBackButton
        title={reportTitle}
        description={
          isVendor
            ? "Track all outgoing payments made to vendors"
            : "Track all incoming payments received from customers"
        }
        icon={
          isVendor ? (
            <ArrowUpCircle className="w-8 h-8 text-rose-600" />
          ) : (
            <ArrowDownCircle className="w-8 h-8 text-emerald-600" />
          )
        }
        actions={
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-zinc-800 rounded-lg p-1">
            <div className="px-3.5 py-1.5 rounded-md bg-white dark:bg-zinc-900 flex flex-col items-center min-w-[100px]">
              <span className="text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {filtered.length}
              </span>
              <span className="text-[11px] text-muted-foreground">Payments</span>
            </div>
            <div className="px-3.5 py-1.5 rounded-md bg-white dark:bg-zinc-900 flex flex-col items-center min-w-[130px]">
              <span
                className={`text-lg font-bold tabular-nums ${
                  isVendor
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {totalAmount.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {isVendor ? "Total Paid" : "Total Received"}
              </span>
            </div>
          </div>
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder={`Search ${partyLabel.toLowerCase()}, reference, invoice...`}
        filters={[
          {
            id: "party",
            value: partyFilter,
            onChange: (v) => {
              setPartyFilter(v);
              table.setPage(1);
            },
            placeholder: partyLabel,
            className: "w-[175px]",
            options: partyOptions,
          },
          {
            id: "mode",
            value: modeFilter,
            onChange: (v) => {
              setModeFilter(v);
              table.setPage(1);
            },
            placeholder: "Payment Mode",
            className: "w-[150px]",
            options: modeOptions,
          },
        ]}
        period={{
          value: period.period,
          onChange: (v) => {
            period.setPeriod(v as typeof period.period);
            table.setPage(1);
          },
          options: REPORT_PERIOD_OPTIONS,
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
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        getExportOptions={getExportOptions}
      />

      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(p) => p.id}
        loading={loading}
        emptyTitle="No payments found"
        sortField={table.sortField}
        sortOrder={table.sortOrder}
        onSort={table.handleSort}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(filtered.length),
          total: filtered.length,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: "payments",
        }}
      />
    </div>
  );
}
