"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle, Eye, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { DataTable, FilterBar, FormDialog, PageHeader, type DataTableAction, type DataTableColumn } from "@/components/dashboard";
import { useApiMutation, useApiQuery, useTableState } from "@/hooks";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";
import { formatDateTime24, type ChartOfAccount } from "@/components/dashboard/reports";

interface JournalEntryLine {
  id: number; accountId: number; debitAmount: number; creditAmount: number;
  description?: string; reference?: string; account: ChartOfAccount;
}
interface JournalEntry {
  id: number; entryNumber: string; date: string; description: string; reference?: string;
  totalDebit: number; totalCredit: number; isPosted: boolean; postedAt?: string; lines: JournalEntryLine[];
}
interface DraftLine { accountId: number; debitAmount: number; creditAmount: number; description: string }

const emptyLine = (): DraftLine => ({ accountId: 0, debitAmount: 0, creditAmount: 0, description: "" });
const initForm = () => ({ date: toDatetimeLocalValue(new Date()), description: "", reference: "", lines: [emptyLine(), emptyLine()] });

export default function JournalEntriesPage() {
  const table = useTableState({ initialPageSize: 50 });
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [isPostedFilter, setIsPostedFilter] = useState("all");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [viewingEntry, setViewingEntry] = useState<JournalEntry | null>(null);
  const [formData, setFormData] = useState(initForm);

  const queryParams = useMemo(
    () => ({
      page: table.page, limit: typeof table.pageSize === "number" ? table.pageSize : 50,
      search: table.debouncedSearch || undefined, fromDate: fromDate || undefined, toDate: toDate || undefined,
      isPosted: isPostedFilter !== "all" ? isPostedFilter : undefined,
    }),
    [table.page, table.pageSize, table.debouncedSearch, fromDate, toDate, isPostedFilter]
  );

  const { data: entriesRes, loading, refetch } = useApiQuery<{ data?: JournalEntry[]; total?: number }>("/api/journal-entries", queryParams, { toastError: "Failed to fetch journal entries" });
  const { data: accountsRes, loading: accountsLoading } = useApiQuery<{ data?: ChartOfAccount[] }>("/api/chart-of-accounts", { limit: 1000 }, { enabled: isAddOpen, staleTimeMs: 5 * 60_000 });

  const entries = entriesRes?.data ?? [];
  const total = entriesRes?.total ?? 0;
  const accounts = accountsRes?.data ?? [];

  const createMutation = useApiMutation<Record<string, unknown>, { success?: boolean; error?: string }>("/api/journal-entries", {
    method: "POST", errorMessage: "Failed to create journal entry",
    onSuccess: (r) => {
      if (r.success) { toast.success("Journal entry created successfully"); setIsAddOpen(false); setFormData(initForm()); void refetch(); }
      else toast.error(r.error || "Failed to create journal entry");
    },
  });

  const postMutation = useApiMutation<{ action: string; entryId: number }, { success?: boolean; error?: string }>("/api/journal-entries", {
    method: "PUT", errorMessage: "Failed to post journal entry",
    onSuccess: (r) => {
      if (r.success) { toast.success("Journal entry posted successfully"); void refetch(); }
      else toast.error(r.error || "Failed to post journal entry");
    },
  });

  const totalDebit = formData.lines.reduce((s, l) => s + (l.debitAmount || 0), 0);
  const totalCredit = formData.lines.reduce((s, l) => s + (l.creditAmount || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const updateLine = <K extends keyof DraftLine>(idx: number, field: K, value: DraftLine[K]) =>
    setFormData((p) => ({ ...p, lines: p.lines.map((l, i) => (i === idx ? { ...l, [field]: value } : l)) }));

  const handleCreate = async () => {
    if (!formData.description || formData.lines.length < 2) { toast.error("Description and at least 2 lines are required"); return; }
    if (formData.lines.some((l) => l.accountId === 0)) { toast.error("All lines must have accounts selected"); return; }
    if (Math.abs(totalDebit - totalCredit) > 0.01) { toast.error("Total debits must equal total credits"); return; }
    await createMutation.mutate({ ...formData, date: parseDateInputAsLocalDate(formData.date).toISOString() });
  };

  const columns: DataTableColumn<JournalEntry>[] = [
    { id: "entryNumber", header: "Entry #", className: "font-mono", cell: (e) => e.entryNumber },
    { id: "date", header: "Date", className: "whitespace-nowrap tabular-nums", cell: (e) => formatDateTime24(e.date) },
    { id: "description", header: "Description", cell: (e) => e.description },
    { id: "reference", header: "Reference", cell: (e) => e.reference || "-" },
    { id: "debit", header: "Total Debit", align: "right", className: "whitespace-nowrap tabular-nums", cell: (e) => `PKR ${e.totalDebit.toFixed(2)}` },
    { id: "credit", header: "Total Credit", align: "right", className: "whitespace-nowrap tabular-nums", cell: (e) => `PKR ${e.totalCredit.toFixed(2)}` },
    {
      id: "status", header: "Status",
      cell: (e) => <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${e.isPosted ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>{e.isPosted ? "Posted" : "Draft"}</span>,
    },
  ];

  const rowActions: DataTableAction<JournalEntry>[] = [
    { label: "View", icon: <Eye className="w-4 h-4" />, onClick: setViewingEntry },
    { label: "Post Entry", icon: <CheckCircle className="w-4 h-4" />, hidden: (e) => e.isPosted, onClick: (e) => void postMutation.mutate({ action: "post", entryId: e.id }) },
  ];

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 space-y-4">
      <PageHeader
        title="Journal Entries"
        description="Manage your company's journal entries"
        actions={<Button onClick={() => setIsAddOpen(true)}><Plus className="w-4 h-4 mr-2" /> New Entry</Button>}
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search entries..."
        filters={[{ id: "status", value: isPostedFilter, onChange: (v) => { setIsPostedFilter(v); table.setPage(1); }, placeholder: "All Status", options: [{ value: "all", label: "All Status" }, { value: "true", label: "Posted" }, { value: "false", label: "Draft" }] }]}
        extraLeft={
          <div className="flex items-center gap-2">
            <Input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); table.setPage(1); }} aria-label="From Date" className="w-36 h-9 text-xs bg-white dark:bg-zinc-900" />
            <Input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); table.setPage(1); }} aria-label="To Date" className="w-36 h-9 text-xs bg-white dark:bg-zinc-900" />
          </div>
        }
        getExportOptions={() => ({
          title: "Journal Entries", filename: "journal_entries", total: total || entries.length,
          headers: ["Date", "Entry #", "Description", "Reference", "Debit", "Credit", "Status", "Lines"],
          rightAlignColumns: [4, 5],
          rows: entries.map((e) => [formatDateTime24(e.date), e.entryNumber, e.description, e.reference || "", e.totalDebit.toLocaleString(), e.totalCredit.toLocaleString(), e.isPosted ? "Posted" : "Draft", e.lines.map((l) => `${l.account?.code || ""} ${l.account?.accountName || ""}`).join("; ")]),
        })}
      />

      <DataTable
        data={entries} columns={columns} getRowId={(r) => r.id} loading={loading} rowActions={rowActions}
        emptyTitle="No journal entries found" emptyDescription="Create a journal entry or adjust your search filters."
        pagination={{ page: table.page, totalPages: table.getTotalPages(total), total, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "entries", showAllOption: false }}
      />

      <FormDialog open={isAddOpen} onOpenChange={setIsAddOpen} title="Create New Journal Entry" onSubmit={handleCreate} submitLabel="Create Entry" submitting={createMutation.loading} submitDisabled={!isBalanced} maxWidthClass="max-w-4xl w-full">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div><Label htmlFor="je-date">Date &amp; Time</Label><Input id="je-date" type="datetime-local" value={formData.date} onChange={(e) => setFormData({ ...formData, date: e.target.value })} /></div>
          <div className="md:col-span-2"><Label htmlFor="je-desc">Description</Label><Input id="je-desc" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Enter description" /></div>
        </div>
        <div><Label htmlFor="je-ref">Reference</Label><Input id="je-ref" value={formData.reference} onChange={(e) => setFormData({ ...formData, reference: e.target.value })} placeholder="Optional reference" /></div>

        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <Label>Journal Entry Lines</Label>
            <Button type="button" variant="outline" size="sm" onClick={() => setFormData((p) => ({ ...p, lines: [...p.lines, emptyLine()] }))}><Plus className="w-4 h-4 mr-1.5" /> Add Line</Button>
          </div>
          {formData.lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end border p-3 rounded-lg">
              <div className="sm:col-span-4">
                <Label className="text-xs">Account</Label>
                <Select value={String(line.accountId)} onValueChange={(v) => updateLine(idx, "accountId", parseInt(v, 10) || 0)}>
                  <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                  <SelectContent>
                    {accountsLoading ? <SelectItem value="loading" disabled>Loading accounts...</SelectItem>
                      : accounts.length > 0 ? accounts.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.code} - {a.accountName}</SelectItem>)
                      : <SelectItem value="none" disabled>No accounts available</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2"><Label className="text-xs">Debit</Label><Input type="number" step="0.01" value={line.debitAmount || ""} onChange={(e) => updateLine(idx, "debitAmount", parseFloat(e.target.value) || 0)} placeholder="0.00" /></div>
              <div className="sm:col-span-2"><Label className="text-xs">Credit</Label><Input type="number" step="0.01" value={line.creditAmount || ""} onChange={(e) => updateLine(idx, "creditAmount", parseFloat(e.target.value) || 0)} placeholder="0.00" /></div>
              <div className="sm:col-span-3"><Label className="text-xs">Description</Label><Input value={line.description} onChange={(e) => updateLine(idx, "description", e.target.value)} placeholder="Line description" /></div>
              <div className="sm:col-span-1">
                {formData.lines.length > 2 && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setFormData((p) => ({ ...p, lines: p.lines.filter((_, i) => i !== idx) }))} className="text-red-600">Remove</Button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t pt-3 flex flex-wrap justify-between items-center gap-3 text-sm">
          <div className="flex gap-6 tabular-nums">
            <span><span className="text-muted-foreground">Total Debit:</span> <strong>PKR {totalDebit.toFixed(2)}</strong></span>
            <span><span className="text-muted-foreground">Total Credit:</span> <strong>PKR {totalCredit.toFixed(2)}</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            {!isBalanced && <AlertCircle className="w-4 h-4 text-red-500" />}
            <span className={isBalanced ? "text-green-600 font-medium" : "text-red-600 font-medium"}>{isBalanced ? "Balanced" : "Not Balanced"}</span>
          </div>
        </div>
      </FormDialog>

      <FormDialog open={Boolean(viewingEntry)} onOpenChange={(o) => !o && setViewingEntry(null)} title="Journal Entry Details" cancelLabel="Close" maxWidthClass="max-w-4xl w-full">
        {viewingEntry && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div><Label className="text-xs text-muted-foreground">Entry Number</Label><p className="font-mono font-semibold">{viewingEntry.entryNumber}</p></div>
              <div><Label className="text-xs text-muted-foreground">Date</Label><p>{formatDateTime24(viewingEntry.date)}</p></div>
              <div>
                <Label className="text-xs text-muted-foreground">Status</Label>
                <div><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${viewingEntry.isPosted ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>{viewingEntry.isPosted ? "Posted" : "Draft"}</span></div>
              </div>
            </div>
            <div><Label className="text-xs text-muted-foreground">Description</Label><p>{viewingEntry.description}</p></div>
            {viewingEntry.reference && <div><Label className="text-xs text-muted-foreground">Reference</Label><p>{viewingEntry.reference}</p></div>}
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Journal Entry Lines</Label>
              {viewingEntry.lines.map((line, i) => (
                <div key={line.id ?? i} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center border p-2.5 rounded text-xs">
                  <div className="sm:col-span-4 text-muted-foreground">{line.account.code} - {line.account.accountName}</div>
                  <div className="sm:col-span-2 text-right font-mono">PKR {line.debitAmount.toFixed(2)}</div>
                  <div className="sm:col-span-2 text-right font-mono">PKR {line.creditAmount.toFixed(2)}</div>
                  <div className="sm:col-span-4">{line.description || "-"}</div>
                </div>
              ))}
            </div>
            <div className="border-t pt-3 flex justify-between items-center">
              <div className="flex gap-6 tabular-nums">
                <span>Total Debit: <strong>PKR {viewingEntry.totalDebit.toFixed(2)}</strong></span>
                <span>Total Credit: <strong>PKR {viewingEntry.totalCredit.toFixed(2)}</strong></span>
              </div>
              <span className="text-green-600 font-medium">Balanced</span>
            </div>
          </div>
        )}
      </FormDialog>
    </div>
  );
}
