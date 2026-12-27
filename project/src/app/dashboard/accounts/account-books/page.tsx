"use client";

import { useMemo, useState } from "react";
import { Filter, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, ExportMenu, PageHeader, type DataTableColumn } from "@/components/dashboard";
import { useApiQuery, useTableState } from "@/hooks";
import { formatDateTime24, type AccountBookEntry, type ChartOfAccount } from "@/components/dashboard/reports";

interface AccountBookSummary {
  totalBalance: number;
  selectedBalance: number;
  totalAmount: number;
  totalEntries: number;
  breakdown: { Asset: number; Liability: number; Equity: number; Revenue: number; Expense: number };
}

const EMPTY_SUMMARY: AccountBookSummary = {
  totalBalance: 0,
  selectedBalance: 0,
  totalAmount: 0,
  totalEntries: 0,
  breakdown: { Asset: 0, Liability: 0, Equity: 0, Revenue: 0, Expense: 0 },
};

export default function AccountBooksPage() {
  const table = useTableState({ initialPageSize: 50 });
  const [selectedAccount, setSelectedAccount] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState("all-categories");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data: accountsRes } = useApiQuery<{ data?: ChartOfAccount[] }>(
    "/api/chart-of-accounts",
    { limit: 1000 },
    { staleTimeMs: 5 * 60_000, toastError: "Failed to load chart of accounts" }
  );
  const accounts = useMemo(() => accountsRes?.data ?? [], [accountsRes]);
  const categories = useMemo(() => Array.from(new Set(accounts.map((a) => a.category))).sort(), [accounts]);

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: typeof table.pageSize === "number" ? table.pageSize : 50,
      includeSummary: "true",
      search: table.debouncedSearch || undefined,
      accountId: selectedAccount > 0 ? selectedAccount : undefined,
      category: selectedCategory !== "all-categories" ? selectedCategory : undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    [table.page, table.pageSize, table.debouncedSearch, selectedAccount, selectedCategory, dateFrom, dateTo]
  );

  const { data: entriesRes, loading } = useApiQuery<{
    payments?: AccountBookEntry[];
    total?: number;
    summary?: AccountBookSummary;
  }>("/api/account-books", queryParams, { toastError: "Failed to load payment entries" });

  const entries = useMemo(() => entriesRes?.payments ?? [], [entriesRes]);
  const totalEntries = entriesRes?.total ?? entries.length;
  const stats = entriesRes?.summary ?? EMPTY_SUMMARY;

  const fetchAllForExport = async (): Promise<AccountBookEntry[]> => {
    const sp = new URLSearchParams({ limit: "all" });
    if (selectedAccount > 0) sp.set("accountId", String(selectedAccount));
    if (selectedCategory !== "all-categories") sp.set("category", selectedCategory);
    if (dateFrom) sp.set("dateFrom", dateFrom);
    if (dateTo) sp.set("dateTo", dateTo);
    if (table.debouncedSearch) sp.set("search", table.debouncedSearch);
    const res = await fetch(`/api/account-books?${sp.toString()}`);
    const json = (await res.json()) as { payments?: AccountBookEntry[] };
    return Array.isArray(json.payments) ? json.payments : [];
  };

  const columns: DataTableColumn<AccountBookEntry>[] = [
    { id: "date", header: "Date", className: "whitespace-nowrap font-medium tabular-nums", cell: (e) => formatDateTime24(e.date) },
    {
      id: "type", header: "Type",
      cell: (e) => (
        <span className={`text-xs px-2 py-0.5 rounded font-medium ${e.transactionType === "DEBIT" ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" : "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200"}`}>
          {e.transactionType}
        </span>
      ),
    },
    {
      id: "account", header: "Account",
      cell: (e) => (
        <div className="min-w-[140px]">
          <div className="font-medium">{e.accountName || "-"}</div>
          {e.accountCode && <span className="text-[11px] font-mono text-blue-700 dark:text-blue-300">{e.accountCode}</span>}
        </div>
      ),
    },
    { id: "category", header: "Category", cell: (e) => e.category || "-" },
    { id: "journal", header: "Journal Entry", className: "font-mono text-xs whitespace-nowrap", cell: (e) => e.journalEntryNumber || "-" },
    {
      id: "description", header: "Description / Ref",
      cell: (e) => (
        <div className="max-w-[260px]">
          <div className="truncate">{e.description || "-"}</div>
          {e.reference && <div className="text-[11px] text-muted-foreground truncate">Ref: {e.reference}</div>}
        </div>
      ),
    },
    { id: "amount", header: "Amount", align: "right", className: "font-bold whitespace-nowrap tabular-nums", cell: (e) => `PKR ${Number(e.amount || 0).toLocaleString()}` },
  ];

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 space-y-4">
      <PageHeader
        title="Account Books"
        description="View journal entries and account transactions"
        actions={
          <ExportMenu
            disabled={totalEntries === 0}
            getExportOptions={async () => {
              const allRows = await fetchAllForExport();
              return {
                title: "Account Books",
                filename: `account_book_${selectedAccount || selectedCategory}`,
                total: allRows.length,
                headers: ["Date", "Description", "Account", "Account Code", "Type", "Amount", "Reference", "Category", "Journal Entry"],
                rightAlignColumns: [5],
                rows: allRows.map((e) => [formatDateTime24(e.date), e.description || "", e.accountName || "", e.accountCode || "", e.transactionType, e.amount, e.reference || "", e.category, e.journalEntryNumber || ""]),
              };
            }}
          />
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4 sm:gap-6">
        <Card className="xl:col-span-1 rounded-2xl border border-blue-200/80 dark:border-zinc-800 h-fit">
          <CardHeader><CardTitle className="text-lg font-bold flex items-center gap-2"><Filter className="w-4 h-4" /> Filters</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label htmlFor="ab-cat" className="text-xs font-semibold">Category</Label>
              <Select value={selectedCategory} onValueChange={(v) => { setSelectedCategory(v); table.setPage(1); }}>
                <SelectTrigger id="ab-cat" className="mt-1 w-full"><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all-categories">All Categories</SelectItem>
                  {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-acc" className="text-xs font-semibold">Account</Label>
              <Select value={String(selectedAccount)} onValueChange={(v) => { setSelectedAccount(parseInt(v, 10) || 0); table.setPage(1); }}>
                <SelectTrigger id="ab-acc" className="mt-1 w-full"><SelectValue placeholder="Select account" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">All Accounts</SelectItem>
                  {accounts.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.code} - {a.accountName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-from" className="text-xs font-semibold">Date From</Label>
              <Input id="ab-from" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); table.setPage(1); }} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="ab-to" className="text-xs font-semibold">Date To</Label>
              <Input id="ab-to" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); table.setPage(1); }} className="mt-1" />
            </div>
            <Button variant="outline" className="w-full" onClick={() => { setSelectedAccount(0); setSelectedCategory("all-categories"); setDateFrom(""); setDateTo(""); table.setSearchTerm(""); table.setPage(1); }}>
              Clear Filters
            </Button>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3 rounded-2xl border border-blue-200/80 dark:border-zinc-800">
          <CardHeader className="space-y-3">
            <CardTitle className="text-lg font-bold">Journal Entries &amp; Transactions</CardTitle>
            <div className="p-3 sm:p-4 bg-slate-50 dark:bg-zinc-800/60 rounded-xl space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-center">
                {selectedAccount > 0 ? (
                  <div className="md:col-span-3">
                    <div className="text-xs text-muted-foreground">Account Balance</div>
                    <div className={`text-lg font-bold tabular-nums ${stats.selectedBalance >= 0 ? "text-green-600" : "text-red-600"}`}>PKR {stats.selectedBalance.toLocaleString()}</div>
                    <div className="text-xs text-muted-foreground">{accounts.find((a) => a.id === selectedAccount)?.accountName}</div>
                  </div>
                ) : (
                  <>
                    <div><div className="text-xs text-muted-foreground">Total Balance</div><div className={`text-lg font-bold tabular-nums ${stats.totalBalance >= 0 ? "text-green-600" : "text-red-600"}`}>PKR {stats.totalBalance.toLocaleString()}</div></div>
                    <div><div className="text-xs text-muted-foreground">Total Entries</div><div className="text-lg font-bold text-blue-600 tabular-nums">{totalEntries}</div></div>
                    <div><div className="text-xs text-muted-foreground">Total Amount</div><div className="text-lg font-bold text-purple-600 tabular-nums">PKR {stats.totalAmount.toLocaleString()}</div></div>
                  </>
                )}
              </div>
              {selectedAccount === 0 && totalEntries > 0 && (
                <div className="pt-3 border-t border-gray-200 dark:border-zinc-700">
                  <div className="text-xs font-medium text-muted-foreground mb-2">Balance Breakdown by Category</div>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs text-center">
                    {([["Assets", "Asset", "text-green-600"], ["Liabilities", "Liability", "text-red-600"], ["Equity", "Equity", "text-blue-600"], ["Revenue", "Revenue", "text-purple-600"], ["Expenses", "Expense", "text-orange-600"]] as const).map(([label, key, color]) => (
                      <div key={label}>
                        <div className="text-muted-foreground">{label}</div>
                        <div className={`font-bold tabular-nums ${color}`}>PKR {stats.breakdown[key].toLocaleString()}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search by description, account, reference, or journal entry..." value={table.searchTerm} onChange={(e) => { table.setSearchTerm(e.target.value); table.setPage(1); }} className="pl-10" />
            </div>
            <DataTable
              data={entries}
              columns={columns}
              getRowId={(r) => r.id}
              loading={loading}
              emptyTitle="No payment entries found"
              emptyDescription={selectedCategory !== "all-categories" ? "No payment entries found for the selected category." : "Try adjusting your filters or create some payments first."}
              pagination={{ page: table.page, totalPages: table.getTotalPages(totalEntries), total: totalEntries, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "entries", showAllOption: false }}
            />
            {totalEntries > 0 && (
              <div className="flex justify-between items-center text-xs text-muted-foreground pt-2 border-t border-gray-200 dark:border-zinc-800">
                <span>Total Entries: {totalEntries}</span>
                <span className="font-semibold tabular-nums">Total Amount: PKR {stats.totalAmount.toLocaleString()}</span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
