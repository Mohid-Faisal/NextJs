"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  FilterBar,
  PageHeader,
  type DataTableColumn,
} from "@/components/dashboard";
import { useApiQuery, useTableState } from "@/hooks";

export type PartyBalanceType = "customer" | "vendor";
export type PartyBalanceVariant = "balances" | "outstanding";

interface PartyBalanceRecord {
  id: number;
  CompanyName: string;
  PersonName?: string;
  currentBalance: number;
  creditLimit: number;
}

type BalanceFilter = "withBalance" | "positive" | "negative" | "zero" | "all";

const BALANCE_FILTER_OPTIONS = [
  { value: "withBalance", label: "With Balance" },
  { value: "positive", label: "Positive (> 0)" },
  { value: "negative", label: "Negative (< 0)" },
  { value: "zero", label: "Zero (0)" },
  { value: "all", label: "All" },
];

export function PartyBalancesView({
  partyType,
  variant = "balances",
}: {
  partyType: PartyBalanceType;
  variant?: PartyBalanceVariant;
}) {
  const router = useRouter();
  const isVendor = partyType === "vendor";
  const isOutstanding = variant === "outstanding";
  const singular = isVendor ? "Vendor" : "Customer";
  const plural = isVendor ? "vendors" : "customers";

  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>(
    isOutstanding ? (isVendor ? "positive" : "negative") : "withBalance"
  );

  const table = useTableState<"id" | "companyName" | "balance", number>({
    initialSortField: "balance",
    initialSortOrder: "desc",
  });

  const { data: records = [], loading, refreshing, refetch } = useApiQuery<
    PartyBalanceRecord[]
  >(`/api/${plural}`, { limit: "all" }, {
    initialData: [],
    select: (raw: unknown) => {
      if (Array.isArray(raw)) return raw as PartyBalanceRecord[];
      const obj = raw as Record<string, unknown>;
      const list = obj?.[plural];
      return Array.isArray(list) ? (list as PartyBalanceRecord[]) : [];
    },
    toastError: `Failed to load ${plural}`,
  });

  const filtered = useMemo(() => {
    let list = [...records];

    if (isOutstanding) {
      // Accounts Payable: vendor balance > 0 (we owe them)
      // Accounts Receivable: customer balance < 0 (they owe us)
      list = list.filter((r) => {
        const b = Number(r.currentBalance || 0);
        return isVendor ? b > 0 : b < 0;
      });
    } else if (balanceFilter === "withBalance") {
      list = list.filter((r) => Number(r.currentBalance || 0) !== 0);
    } else if (balanceFilter === "positive") {
      list = list.filter((r) => Number(r.currentBalance || 0) > 0);
    } else if (balanceFilter === "negative") {
      list = list.filter((r) => Number(r.currentBalance || 0) < 0);
    } else if (balanceFilter === "zero") {
      list = list.filter((r) => Number(r.currentBalance || 0) === 0);
    }

    if (table.debouncedSearch) {
      const q = table.debouncedSearch.toLowerCase();
      list = list.filter(
        (r) =>
          (r.CompanyName || "").toLowerCase().includes(q) ||
          (r.PersonName || "").toLowerCase().includes(q) ||
          String(r.id).includes(q)
      );
    }

    list.sort((a, b) => {
      let av: string | number = 0;
      let bv: string | number = 0;
      if (table.sortField === "id") {
        av = a.id;
        bv = b.id;
      } else if (table.sortField === "companyName") {
        av = (a.CompanyName || "").toLowerCase();
        bv = (b.CompanyName || "").toLowerCase();
      } else {
        av = Number(a.currentBalance || 0);
        bv = Number(b.currentBalance || 0);
      }
      if (av < bv) return table.sortOrder === "asc" ? -1 : 1;
      if (av > bv) return table.sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    return list;
  }, [
    records,
    isOutstanding,
    isVendor,
    balanceFilter,
    table.debouncedSearch,
    table.sortField,
    table.sortOrder,
  ]);

  const rawSum = useMemo(
    () => filtered.reduce((s, r) => s + Number(r.currentBalance || 0), 0),
    [filtered]
  );
  const displayTotal = isOutstanding ? Math.abs(rawSum) : rawSum;
  const paginated = table.paginate(filtered);

  const reportTitle = isOutstanding
    ? isVendor
      ? "Accounts Payable"
      : "Accounts Receivable"
    : `${singular} Balances Report`;

  const getExportOptions = () => ({
    title: reportTitle,
    filename: isOutstanding
      ? isVendor
        ? "accounts_payable"
        : "accounts_receivable"
      : `${partyType}_balances`,
    headers: [
      `${singular} ID`,
      "Company Name",
      "Contact Person",
      isOutstanding ? (isVendor ? "Payable Amount" : "Receivable Amount") : "Balance",
      "Credit Limit",
    ],
    rows: filtered.map((r) => [
      r.id,
      r.CompanyName,
      r.PersonName || "-",
      (isOutstanding
        ? Math.abs(Number(r.currentBalance || 0))
        : Number(r.currentBalance || 0)
      ).toLocaleString("en-US"),
      Number(r.creditLimit || 0).toLocaleString("en-US"),
    ]),
    rightAlignColumns: [3, 4],
    summaryItems: [
      { label: `Total ${singular}s`, value: filtered.length },
      {
        label: isOutstanding
          ? isVendor
            ? "Total Payable"
            : "Total Receivable"
          : "Total Balance",
        value: displayTotal.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
      },
    ],
  });

  const columns: DataTableColumn<PartyBalanceRecord>[] = [
    { id: "id", header: `${singular} ID`, sortKey: "id", cell: (r) => r.id },
    {
      id: "companyName",
      header: "Company Name",
      sortKey: "companyName",
      cell: (r) => <span className="font-medium">{r.CompanyName}</span>,
    },
    { id: "personName", header: "Contact Person", cell: (r) => r.PersonName || "-" },
    {
      id: "balance",
      header: isOutstanding
        ? isVendor
          ? "Amount Payable"
          : "Amount Receivable"
        : "Balance",
      sortKey: "balance",
      align: "right",
      cell: (r) => {
        const val = Number(r.currentBalance || 0);
        const shown = isOutstanding ? Math.abs(val) : val;
        return (
          <span
            className={`font-medium tabular-nums ${
              val > 0
                ? "text-red-600 dark:text-red-400"
                : val < 0
                  ? "text-green-600 dark:text-green-400"
                  : "text-muted-foreground"
            }`}
          >
            {shown.toLocaleString("en-US")}
          </span>
        );
      },
    },
    {
      id: "creditLimit",
      header: "Credit Limit",
      align: "right",
      cell: (r) => (
        <span className="tabular-nums">
          {Number(r.creditLimit || 0).toLocaleString("en-US")}
        </span>
      ),
    },
  ];

  return (
    <div className="w-full min-h-full p-4 sm:p-6 bg-white dark:bg-zinc-900">
      <PageHeader
        showBackButton={!isOutstanding}
        title={reportTitle}
        description={
          isOutstanding
            ? isVendor
              ? "Vendors with outstanding payable balances"
              : "Customers with outstanding receivable balances"
            : `View ${plural} with current account balances`
        }
        icon={
          isOutstanding ? (
            isVendor ? (
              <TrendingDown className="w-8 h-8 text-rose-600" />
            ) : (
              <TrendingUp className="w-8 h-8 text-emerald-600" />
            )
          ) : isVendor ? (
            <Briefcase className="w-8 h-8 text-blue-600" />
          ) : (
            <Wallet className="w-8 h-8 text-blue-600" />
          )
        }
        actions={
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-zinc-800 rounded-lg p-1">
            <div className="px-3.5 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 flex flex-col items-center min-w-[110px]">
              <span className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {filtered.length}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Total {singular}s
              </span>
            </div>
            <div className="px-3.5 py-1.5 rounded-md bg-blue-50 dark:bg-blue-950/40 flex flex-col items-center min-w-[130px]">
              <span className="text-lg font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                {displayTotal.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {isOutstanding
                  ? isVendor
                    ? "Total Payable"
                    : "Total Receivable"
                  : "Total Balance"}
              </span>
            </div>
          </div>
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder={`Search ${plural}...`}
        filters={
          isOutstanding
            ? []
            : [
                {
                  id: "balanceFilter",
                  value: balanceFilter,
                  onChange: (v) => {
                    setBalanceFilter(v as BalanceFilter);
                    table.setPage(1);
                  },
                  placeholder: "Filter by balance",
                  className: "w-[180px]",
                  options: BALANCE_FILTER_OPTIONS,
                },
              ]
        }
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        getExportOptions={getExportOptions}
      />

      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(r) => r.id}
        loading={loading}
        emptyTitle={`No ${plural} found`}
        sortField={table.sortField}
        sortOrder={table.sortOrder}
        onSort={(f) => table.handleSort(f as "id" | "companyName" | "balance")}
        rowActions={(r) => (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() =>
              router.push(`/dashboard/accounts/transactions/${partyType}/${r.id}`)
            }
          >
            View Transactions
          </Button>
        )}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(filtered.length),
          total: filtered.length,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: plural,
        }}
      />
    </div>
  );
}
