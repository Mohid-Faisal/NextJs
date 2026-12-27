"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { BookOpen, Building2, Search, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DataTable, PageHeader, type DataTableColumn } from "@/components/dashboard";
import { useApiQuery, useTableState } from "@/hooks";

interface LedgerParty { id: number; CompanyName: string; PersonName: string; currentBalance: number; creditLimit?: number }
interface PartyTransaction {
  id: number; type: string; amount: number; description: string; reference?: string; invoice?: string;
  previousBalance: number; newBalance: number; createdAt: string;
  shipmentInfo?: { awbNo: string; weight: number; destination: string; referenceNo: string; status: string; shipmentDate: string } | null;
}
type SortField = "createdAt" | "amount" | "type" | "description" | "reference";

const tone = (v: number) => (v > 0 ? "text-red-600 dark:text-red-400" : v < 0 ? "text-green-600 dark:text-green-400" : "text-gray-600 dark:text-gray-400");

export default function LedgerPage() {
  const [activeTab, setActiveTab] = useState<"customers" | "vendors">("customers");
  const [selectedParty, setSelectedParty] = useState<LedgerParty | null>(null);
  const table = useTableState<SortField>({ initialPageSize: 10, initialSortField: "createdAt", initialSortOrder: "desc" });

  const { data: customersRes, loading: lc } = useApiQuery<{ customers?: LedgerParty[] }>("/api/customers", undefined, { staleTimeMs: 2 * 60_000 });
  const { data: vendorsRes, loading: lv } = useApiQuery<{ vendors?: LedgerParty[] }>("/api/vendors", undefined, { staleTimeMs: 2 * 60_000 });

  const parties = useMemo(() => {
    const raw = activeTab === "customers" ? (customersRes?.customers ?? []) : (vendorsRes?.vendors ?? []);
    const q = table.searchTerm.trim().toLowerCase();
    return q ? raw.filter((p) => p.CompanyName.toLowerCase().includes(q) || p.PersonName.toLowerCase().includes(q)) : raw;
  }, [activeTab, customersRes, vendorsRes, table.searchTerm]);

  const txUrl = selectedParty ? `/api/accounts/transactions/${activeTab === "customers" ? "customer" : "vendor"}/${selectedParty.id}` : null;
  const txParams = useMemo(
    () => ({ page: table.page, limit: typeof table.pageSize === "number" ? table.pageSize : 10, search: table.debouncedSearch || undefined, sortField: table.sortField, sortOrder: table.sortOrder }),
    [table.page, table.pageSize, table.debouncedSearch, table.sortField, table.sortOrder]
  );
  const { data: txRes, loading: loadingTx } = useApiQuery<{ transactions?: PartyTransaction[]; total?: number }>(txUrl, txParams, { enabled: Boolean(selectedParty), staleTimeMs: 30_000 });

  const transactions = txRes?.transactions ?? [];
  const totalTx = txRes?.total ?? transactions.length;

  const columns: DataTableColumn<PartyTransaction>[] = [
    { id: "date", header: "Date", sortKey: "createdAt", className: "whitespace-nowrap tabular-nums", cell: (t) => format(parseISO(t.createdAt), "dd-MM-yyyy") },
    { id: "shipDate", header: "Ship.Date", className: "whitespace-nowrap tabular-nums", cell: (t) => (t.shipmentInfo?.shipmentDate ? format(parseISO(t.shipmentInfo.shipmentDate), "yyyy-MM-dd") : "-") },
    { id: "awb", header: "AwbNo", cell: (t) => t.shipmentInfo?.awbNo || "-" },
    { id: "weight", header: "Weight", cell: (t) => (t.shipmentInfo?.weight ? t.shipmentInfo.weight.toFixed(2) : "-") },
    { id: "status", header: "Status", cell: (t) => t.shipmentInfo?.status || "-" },
    { id: "destination", header: "Destination", cell: (t) => t.shipmentInfo?.destination || "-" },
    { id: "ref", header: "Reference No", cell: (t) => t.shipmentInfo?.referenceNo || t.reference || "-" },
    { id: "description", header: "Description", sortKey: "description", cell: (t) => t.description },
    { id: "dr", header: "DR.", sortKey: "amount", className: "font-medium whitespace-nowrap tabular-nums", cell: (t) => (t.type === "DEBIT" ? <span className="text-red-600 dark:text-red-400">{t.amount.toLocaleString()}</span> : "-") },
    { id: "cr", header: "CR.", sortKey: "amount", className: "font-medium whitespace-nowrap tabular-nums", cell: (t) => (t.type === "CREDIT" ? <span className="text-green-600 dark:text-green-400">{t.amount.toLocaleString()}</span> : "-") },
    { id: "balance", header: "Balance", className: "font-medium whitespace-nowrap tabular-nums", cell: (t) => <span className={tone(t.newBalance)}>{t.newBalance.toLocaleString()}</span> },
  ];

  if (lc && lv) return <div className="p-10 max-w-7xl mx-auto text-center text-muted-foreground">Loading...</div>;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto bg-white dark:bg-zinc-900 space-y-6">
      <PageHeader title="Ledger" description="View customer and vendor transaction ledgers" icon={<BookOpen className="w-8 h-8 text-blue-600" />} className="mb-2" />

      <div className="flex space-x-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg w-fit">
        {([["customers", "Customer Ledger", Users], ["vendors", "Vendor Ledger", Building2]] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => { setActiveTab(id); setSelectedParty(null); table.setPage(1); }}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all cursor-pointer ${activeTab === id ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"}`}
          >
            <Icon className="w-4 h-4 inline mr-2" /> {label}
          </button>
        ))}
      </div>

      <Card className="rounded-2xl border border-gray-200 dark:border-gray-700">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Search className="w-4 h-4" /> Select {activeTab === "customers" ? "Customer" : "Vendor"}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Input placeholder={`Search ${activeTab}...`} value={table.searchTerm} onChange={(e) => table.setSearchTerm(e.target.value)} />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 max-h-48 overflow-y-auto">
            {parties.length === 0 ? (
              <p className="text-muted-foreground text-center py-8 col-span-full">No {activeTab} found</p>
            ) : (
              parties.map((party) => {
                const selected = selectedParty?.id === party.id;
                const activeCls = activeTab === "customers" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20" : "border-orange-500 bg-orange-50 dark:bg-orange-900/20";
                return (
                  <div
                    key={party.id}
                    onClick={() => { setSelectedParty(party); table.setPage(1); }}
                    className={`p-3 border rounded-lg cursor-pointer transition-all ${selected ? activeCls : "border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-600"}`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm truncate">{party.CompanyName}</h3>
                        <p className="text-xs text-muted-foreground truncate">{party.PersonName}</p>
                      </div>
                      <div className={`text-sm font-medium shrink-0 tabular-nums ${tone(party.currentBalance)}`}>PKR {party.currentBalance.toLocaleString()}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {selectedParty ? (
        <Card className="rounded-2xl border border-gray-200 dark:border-gray-700">
          <CardHeader>
            <div className="flex justify-between items-start gap-4">
              <div>
                <CardTitle className="text-xl font-bold">{selectedParty.CompanyName}</CardTitle>
                <p className="text-sm text-muted-foreground">{selectedParty.PersonName}</p>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted-foreground mb-1">Current Balance</div>
                <div className={`text-2xl font-bold tabular-nums ${tone(selectedParty.currentBalance)}`}>PKR {selectedParty.currentBalance.toLocaleString()}</div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search transactions..." value={table.searchTerm} onChange={(e) => table.setSearchTerm(e.target.value)} className="pl-9" />
            </div>
            <DataTable
              data={transactions}
              columns={columns}
              getRowId={(r) => r.id}
              loading={loadingTx}
              sortField={table.sortField}
              sortOrder={table.sortOrder}
              onSort={(f) => table.handleSort(f as SortField)}
              emptyTitle="No transactions found"
              emptyDescription="No transactions match your current filter."
              pagination={{ page: table.page, totalPages: table.getTotalPages(totalTx), total: totalTx, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "transactions", showAllOption: false, pageSizeOptions: [5, 10, 25, 50, 100] }}
            />
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-2xl border border-gray-200 dark:border-gray-700">
          <CardContent className="py-12 text-center">
            <BookOpen className="w-14 h-14 text-muted-foreground mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-muted-foreground mb-1">Select a {activeTab === "customers" ? "Customer" : "Vendor"}</h3>
            <p className="text-sm text-muted-foreground">Choose a {activeTab === "customers" ? "customer" : "vendor"} from the list to view their transaction ledger</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
