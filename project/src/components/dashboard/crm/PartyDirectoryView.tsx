"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Check, Download, FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  DataTable, FilterBar, FormDialog, HeaderStatTabs,
  type BulkImportTemplate, type DataTableAction, type DataTableColumn, type HeaderStatTabItem,
} from "@/components/dashboard";
import type { ColumnOption } from "@/components/TableViewOptions";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApiQuery, useTableState, type QueryParams } from "@/hooks";
import type { ExportCell } from "@/lib/exportReports";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";

const DeleteDialog = dynamic(() => import("@/components/DeleteDialog"), { ssr: false });

export interface PartyDirectoryRecord {
  id: number;
  CompanyName: string;
  PersonName?: string | null;
  Phone?: string | null;
  Country?: string | null;
  City?: string | null;
  currentBalance?: number | null;
}

export interface PartyDirectoryHelpers<T extends PartyDirectoryRecord> {
  openDelete: (row: T) => void;
  openStartingBalance: (row: T) => void;
  openView: (row: T) => void;
  openEdit: (row: T) => void;
  refetch: () => void;
}

export function BalancePill({ balance }: { balance: number | null | undefined }) {
  const val = balance ?? 0;
  const cls =
    val > 0
      ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
      : val < 0
        ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
        : "bg-slate-100 text-slate-800 dark:bg-zinc-800 dark:text-slate-200";
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${cls}`}>{val.toLocaleString()}</span>;
}

export function CountPill({ icon, count, tone = "blue" }: { icon: ReactNode; count: number; tone?: "blue" | "purple" }) {
  const cls =
    tone === "purple"
      ? "bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border-purple-200/80 dark:border-purple-800/60"
      : "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200/80 dark:border-blue-800/60";
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border tabular-nums ${cls}`}>
      {icon}
      {count}
    </span>
  );
}

export interface PartyDirectoryViewProps<
  T extends PartyDirectoryRecord,
  TResponse extends Record<string, unknown> = Record<string, unknown>,
  TTab extends string = string,
> {
  entity: "customer" | "vendor" | "recipient";
  title: string;
  description: string;
  icon: ReactNode;
  apiUrl: string;
  responseKey: string;
  entityName: string;
  searchPlaceholder: string;
  columns: DataTableColumn<T>[] | ((helpers: PartyDirectoryHelpers<T>) => DataTableColumn<T>[]);
  columnOptions: ColumnOption[];
  initialTab?: TTab;
  getTabParams?: (tab: TTab) => QueryParams;
  getTabSubtitle?: (tab: TTab) => string;
  buildHeaderTabs?: (args: { response: TResponse | undefined; total: number; activeTab: TTab; selectTab: (tab: TTab) => void }) => HeaderStatTabItem[];
  exportConfig: { title: string; filename: string; headers: string[]; mapRow: (row: T) => ExportCell[] };
  importTemplate: BulkImportTemplate;
  startingBalance?: { apiPath: (id: number) => string; negativeIsDebit: boolean; hint: string };
  rowClassName?: string | ((row: T) => string);
  renderPrimaryAction: (refetch: () => void) => ReactNode;
  buildRowActions: (helpers: PartyDirectoryHelpers<T>) => DataTableAction<T>[];
  renderExtraDialogs?: (state: {
    viewing: T | null; closeView: () => void; editing: T | null; closeEdit: () => void; refetch: () => void;
  }) => ReactNode;
}

export function PartyDirectoryView<
  T extends PartyDirectoryRecord,
  TResponse extends Record<string, unknown> = Record<string, unknown>,
  TTab extends string = string,
>({
  entity, title, description, icon, apiUrl, responseKey, entityName, searchPlaceholder,
  columns, columnOptions, initialTab, getTabParams, getTabSubtitle, buildHeaderTabs,
  exportConfig, importTemplate, startingBalance, rowClassName,
  renderPrimaryAction, buildRowActions, renderExtraDialogs,
}: PartyDirectoryViewProps<T, TResponse, TTab>) {
  const initialColumns = useMemo(() => Object.fromEntries(columnOptions.map((c) => [c.id, true])), [columnOptions]);
  const table = useTableState<string, number>({ initialPage: 1, initialPageSize: 10, initialSortField: "id", initialSortOrder: "desc", initialColumns });

  const [activeTab, setActiveTab] = useState<TTab>((initialTab ?? "all") as TTab);
  const [viewing, setViewing] = useState<T | null>(null);
  const [editing, setEditing] = useState<T | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; ids?: number[] } | null>(null);
  const [balanceTarget, setBalanceTarget] = useState<T | null>(null);
  const [balanceAmount, setBalanceAmount] = useState("");
  const [balanceDate, setBalanceDate] = useState("");
  const [savingBalance, setSavingBalance] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const queryParams = useMemo<QueryParams>(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      search: table.debouncedSearch || undefined,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
      ...(getTabParams ? getTabParams(activeTab) : {}),
    }),
    [table.page, table.pageSize, table.debouncedSearch, table.sortField, table.sortOrder, activeTab, getTabParams]
  );

  const { data: response, loading, refreshing, refetch } = useApiQuery<TResponse>(apiUrl, queryParams, { toastError: true });
  const rows = useMemo<T[]>(() => {
    const list = response?.[responseKey];
    return Array.isArray(list) ? (list as T[]) : [];
  }, [response, responseKey]);
  const total = typeof response?.total === "number" ? response.total : 0;

  const selectTab = (next: TTab) => { setActiveTab(next); table.setPage(1); table.clearSelection(); };
  const headerTabs = buildHeaderTabs?.({ response, total, activeTab, selectTab });
  const tabSubtitle = getTabSubtitle?.(activeTab);

  const helpers: PartyDirectoryHelpers<T> = {
    openDelete: (row) => setDeleteTarget({ id: row.id }),
    openStartingBalance: (row) => {
      setBalanceTarget(row);
      setBalanceAmount(String(row.currentBalance ?? 0));
      setBalanceDate(toDatetimeLocalValue(new Date()));
    },
    openView: (row) => setViewing(row),
    openEdit: (row) => setEditing(row),
    refetch: () => void refetch(),
  };

  const handleSaveStartingBalance = async () => {
    if (!startingBalance || !balanceTarget) return;
    const balanceValue = parseFloat(balanceAmount);
    if (!balanceAmount || Number.isNaN(balanceValue)) return void toast.error("Please enter a valid starting balance");
    if (!balanceDate) return void toast.error("Please select a date");

    setSavingBalance(true);
    try {
      const type = startingBalance.negativeIsDebit ? (balanceValue < 0 ? "DEBIT" : "CREDIT") : (balanceValue < 0 ? "CREDIT" : "DEBIT");
      const res = await fetch(startingBalance.apiPath(balanceTarget.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type, amount: Math.abs(balanceValue), description: "Starting Balance Adjustment",
          reference: `STARTING-BALANCE-${Date.now()}`, date: parseDateInputAsLocalDate(balanceDate).toISOString(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success("Starting balance set successfully!");
        setBalanceTarget(null);
        void refetch();
      } else {
        toast.error(data.error || "Failed to set starting balance");
      }
    } catch {
      toast.error("Failed to set starting balance");
    } finally {
      setSavingBalance(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full min-w-0 bg-white dark:bg-zinc-900 transition-all duration-300 ease-in-out">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-3 gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            {icon}
            {title}
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2">{description}</p>
          {tabSubtitle && (
            <p className="text-sm text-blue-600 dark:text-blue-400 mt-1 font-medium">
              {tabSubtitle}
            </p>
          )}
        </div>
        {headerTabs && headerTabs.length > 0 && <HeaderStatTabs items={headerTabs} />}
      </div>

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder={searchPlaceholder}
        columns={columnOptions} visibleColumns={table.visibleColumns} onToggleColumn={table.toggleColumn}
        onRefresh={() => void refetch()} refreshing={refreshing}
        onImport={() => setImportOpen(true)} importLabel="Import"
        getExportOptions={() => ({ title: exportConfig.title, filename: exportConfig.filename, headers: exportConfig.headers, rows: rows.map(exportConfig.mapRow), total })}
        primaryAction={renderPrimaryAction(() => void refetch())}
        className="mb-3"
      />

      <DataTable<T, number>
        data={rows}
        columns={typeof columns === "function" ? columns(helpers) : columns}
        getRowId={(row) => row.id}
        loading={loading}
        emptyTitle={`No ${entityName} found`}
        sortField={table.sortField} sortOrder={table.sortOrder} onSort={table.handleSort}
        visibleColumns={table.visibleColumns}
        rowClassName={rowClassName}
        rowActions={buildRowActions(helpers)}
        pagination={{
          page: table.page, totalPages: table.getTotalPages(total), total,
          pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName,
        }}
      />

      {deleteTarget && (
        <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <DialogContent className="max-w-md w-full">
            <DeleteDialog
              entityType={entity} entityId={deleteTarget.id} entityIds={deleteTarget.ids}
              onDelete={() => { table.clearSelection(); setDeleteTarget(null); void refetch(); }}
              onClose={() => setDeleteTarget(null)}
            />
          </DialogContent>
        </Dialog>
      )}

      {startingBalance && (
        <FormDialog
          open={Boolean(balanceTarget)} onOpenChange={(o) => !o && setBalanceTarget(null)}
          title="Set Starting Balance"
          description={balanceTarget ? `${balanceTarget.CompanyName} — Current Balance: $${(balanceTarget.currentBalance || 0).toLocaleString()}` : undefined}
          submitLabel="Set Balance" submitting={savingBalance} onSubmit={handleSaveStartingBalance}
        >
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="party-starting-balance">Starting Balance</Label>
              <Input id="party-starting-balance" type="number" step="0.01" value={balanceAmount} onChange={(e) => setBalanceAmount(e.target.value)} placeholder="0.00" required />
              <p className="text-xs text-muted-foreground">{startingBalance.hint}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="party-starting-date">Date &amp; Time</Label>
              <Input id="party-starting-date" type="datetime-local" value={balanceDate} onChange={(e) => setBalanceDate(e.target.value)} required />
            </div>
          </div>
        </FormDialog>
      )}

      <FormDialog
        open={importOpen} onOpenChange={(o) => { setImportOpen(o); if (!o) setImportFile(null); }}
        title={`Import ${title}`} description="Bulk upload from CSV or Excel file"
        submitLabel="Import" submitDisabled={!importFile}
        onSubmit={() => {
          if (!importFile) return void toast.error("Please select a file to import first.");
          toast.success(`${title} imported successfully!`);
          setImportOpen(false);
          setImportFile(null);
          if (importInputRef.current) importInputRef.current.value = "";
          void refetch();
        }}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-100 dark:border-blue-900/40 bg-blue-50/50 dark:bg-blue-950/20 px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4 text-blue-600 shrink-0" />Download the template to see the required format.</span>
            <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={() => {
              void import("@/lib/exportReports").then(({ downloadCsvTemplate }) => {
                downloadCsvTemplate(importTemplate.headers, importTemplate.sampleRows, importTemplate.filename);
                toast.success(`${importTemplate.label || title} template downloaded successfully!`);
              });
            }}>
              <Download className="h-3.5 w-3.5" /> Template
            </Button>
          </div>
          <div onClick={() => importInputRef.current?.click()} className="border-2 border-dashed border-slate-300 dark:border-zinc-700 rounded-xl p-6 text-center cursor-pointer hover:border-indigo-400 transition-colors">
            <input ref={importInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              if (picked) { setImportFile(picked); toast.success(`Selected file: ${picked.name}`); }
            }} />
            <Upload className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm font-semibold">Click or drop your file here</p>
            <p className="text-xs text-muted-foreground mt-0.5">CSV, XLSX, XLS • Max. 5 MB</p>
            {importFile && (
              <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-full border border-emerald-200/70">
                <Check className="w-3.5 h-3.5" /> {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
              </div>
            )}
          </div>
        </div>
      </FormDialog>

      {renderExtraDialogs?.({ viewing, closeView: () => setViewing(null), editing, closeEdit: () => setEditing(null), refetch: () => void refetch() })}
    </div>
  );
}
