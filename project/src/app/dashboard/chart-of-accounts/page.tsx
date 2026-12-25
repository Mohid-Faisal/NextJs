"use client";

import { useMemo, useState } from "react";
import { Edit, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { DataTable, FilterBar, FormDialog, PageHeader, type DataTableAction, type DataTableColumn } from "@/components/dashboard";
import { useApiMutation, useApiQuery, useTableState } from "@/hooks";

interface AccountRow {
  id: number; code: string; accountName: string; category: string; type: string;
  debitRule: string; creditRule: string; description?: string; isActive: boolean;
}
interface FormState {
  code: string; accountName: string; category: string; type: string;
  debitRule: string; creditRule: string; description: string;
}

const EMPTY_FORM: FormState = { code: "", accountName: "", category: "", type: "", debitRule: "", creditRule: "", description: "" };
const CATEGORIES = ["Asset", "Liability", "Equity", "Expense", "Revenue"] as const;
const RULES = ["Increases", "Decreases", "No Rule"] as const;
const TYPES_BY_CATEGORY: Record<string, string[]> = {
  Asset: ["Current Asset", "Fixed Asset", "Prepayment"],
  Liability: ["Current Liability", "Non-Current Liability"],
  Equity: ["Equity"],
  Expense: ["Direct Costs", "Overhead", "Depreciation"],
  Revenue: ["Revenue"],
};
const CATEGORY_BADGE: Record<string, string> = {
  Asset: "bg-blue-100 text-blue-800", Liability: "bg-red-100 text-red-800",
  Equity: "bg-green-100 text-green-800", Expense: "bg-orange-100 text-orange-800", Revenue: "bg-purple-100 text-purple-800",
};

function SelectField({ id, label, value, onChange, options, placeholder }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: readonly string[]; placeholder: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{options.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

export default function ChartOfAccountsPage() {
  const table = useTableState({ initialPageSize: 50 });
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [isInitialized, setIsInitialized] = useState(false);
  const [dialogMode, setDialogMode] = useState<"add" | "edit" | null>(null);
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const [formData, setFormData] = useState<FormState>(EMPTY_FORM);

  const queryParams = useMemo(
    () => ({
      page: table.page, limit: typeof table.pageSize === "number" ? table.pageSize : 50,
      search: table.debouncedSearch || undefined,
      category: categoryFilter !== "all" ? categoryFilter : undefined,
      type: typeFilter !== "all" ? typeFilter : undefined,
    }),
    [table.page, table.pageSize, table.debouncedSearch, categoryFilter, typeFilter]
  );

  const { data: res, loading, refetch } = useApiQuery<{ data?: AccountRow[]; total?: number }>("/api/chart-of-accounts", queryParams, { toastError: "Failed to fetch accounts" });
  const accounts = res?.data ?? [];
  const total = res?.total ?? 0;

  const initMutation = useApiMutation<{ action: string }, { success?: boolean; message?: string; error?: string }>("/api/chart-of-accounts", {
    method: "PUT", errorMessage: "Failed to initialize accounts",
    onSuccess: (r) => {
      if (r.success) { toast.success(r.message || "Default accounts initialized"); setIsInitialized(true); void refetch(); }
      else toast.error(r.error || "Failed to initialize accounts");
    },
  });

  const saveMutation = useApiMutation<FormState, { success?: boolean; error?: string }>("/api/chart-of-accounts", {
    method: "POST", errorMessage: "Failed to save account",
    onSuccess: (r) => {
      if (r.success) {
        toast.success(dialogMode === "edit" ? "Account updated successfully" : "Account created successfully");
        setDialogMode(null); setEditing(null); setFormData(EMPTY_FORM); void refetch();
      } else toast.error(r.error || "Failed to save account");
    },
  });

  const deleteMutation = useApiMutation<undefined, { success?: boolean; error?: string }>("/api/chart-of-accounts", {
    method: "DELETE", errorMessage: "Failed to delete account",
    onSuccess: (r) => {
      if (r.success) { toast.success("Account deleted successfully"); void refetch(); }
      else toast.error(r.error || "Failed to delete account");
    },
  });

  const openEdit = (a: AccountRow) => {
    setEditing(a);
    setFormData({ code: a.code, accountName: a.accountName, category: a.category, type: a.type, debitRule: a.debitRule, creditRule: a.creditRule, description: a.description || "" });
    setDialogMode("edit");
  };

  const handleSave = async () => {
    if (dialogMode === "edit" && editing) {
      await saveMutation.mutate(formData, { url: `/api/chart-of-accounts/${editing.id}`, method: "PUT" });
    } else {
      await saveMutation.mutate(formData, { url: "/api/chart-of-accounts", method: "POST" });
    }
  };

  const columns: DataTableColumn<AccountRow>[] = [
    { id: "code", header: "Code", className: "font-mono", cell: (a) => a.code },
    { id: "name", header: "Account Name", className: "font-medium", cell: (a) => a.accountName },
    { id: "category", header: "Category", cell: (a) => <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${CATEGORY_BADGE[a.category] ?? "bg-slate-100 text-slate-800"}`}>{a.category}</span> },
    { id: "type", header: "Type", cell: (a) => a.type },
    { id: "debitRule", header: "Debit Rule", cell: (a) => a.debitRule },
    { id: "creditRule", header: "Credit Rule", cell: (a) => a.creditRule },
    { id: "status", header: "Status", cell: (a) => <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${a.isActive ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{a.isActive ? "Active" : "Inactive"}</span> },
  ];

  const rowActions: DataTableAction<AccountRow>[] = [
    { label: "Edit", icon: <Edit className="w-4 h-4" />, onClick: openEdit },
    {
      label: "Delete", icon: <Trash2 className="w-4 h-4" />, variant: "destructive",
      onClick: (a) => { if (confirm("Are you sure you want to delete this account?")) void deleteMutation.mutate(undefined, { url: `/api/chart-of-accounts/${a.id}`, method: "DELETE" }); },
    },
  ];

  const filterTypes = categoryFilter !== "all" ? (TYPES_BY_CATEGORY[categoryFilter] ?? []) : [];

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 space-y-4">
      <PageHeader
        title="Chart of Accounts"
        description="Manage your company's chart of accounts"
        actions={
          <>
            {!isInitialized && <Button variant="outline" onClick={() => void initMutation.mutate({ action: "initialize" })} disabled={initMutation.loading}>Initialize Default Accounts</Button>}
            <Button onClick={() => { setEditing(null); setFormData(EMPTY_FORM); setDialogMode("add"); }}><Plus className="w-4 h-4 mr-2" /> Add Account</Button>
          </>
        }
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search accounts..."
        filters={[
          { id: "category", value: categoryFilter, onChange: (v) => { setCategoryFilter(v); setTypeFilter("all"); table.setPage(1); }, placeholder: "All Categories", options: [{ value: "all", label: "All Categories" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))] },
          { id: "type", value: typeFilter, onChange: (v) => { setTypeFilter(v); table.setPage(1); }, placeholder: "All Types", options: [{ value: "all", label: "All Types" }, ...filterTypes.map((t) => ({ value: t, label: t }))] },
        ]}
        getExportOptions={() => ({
          title: "Chart of Accounts", filename: "chart_of_accounts", total: total || accounts.length,
          headers: ["Code", "Account Name", "Category", "Type", "Debit Rule", "Credit Rule", "Description", "Active"],
          rows: accounts.map((a) => [a.code, a.accountName, a.category, a.type, a.debitRule, a.creditRule, a.description || "", a.isActive ? "Yes" : "No"]),
        })}
      />

      <DataTable
        data={accounts} columns={columns} getRowId={(r) => r.id} loading={loading} rowActions={rowActions}
        emptyTitle="No accounts found" emptyDescription="Add an account, initialize default accounts, or adjust your filters."
        pagination={{ page: table.page, totalPages: table.getTotalPages(total), total, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "accounts", showAllOption: false }}
      />

      <FormDialog
        open={dialogMode !== null}
        onOpenChange={(o) => !o && setDialogMode(null)}
        title={dialogMode === "edit" ? "Edit Account" : "Add New Account"}
        onSubmit={handleSave}
        submitLabel={dialogMode === "edit" ? "Update Account" : "Create Account"}
        submitting={saveMutation.loading}
        maxWidthClass="max-w-md w-full"
      >
        <div><Label htmlFor="coa-code">Account Code</Label><Input id="coa-code" value={formData.code} onChange={(e) => setFormData({ ...formData, code: e.target.value })} placeholder="e.g., 1101" /></div>
        <div><Label htmlFor="coa-name">Account Name</Label><Input id="coa-name" value={formData.accountName} onChange={(e) => setFormData({ ...formData, accountName: e.target.value })} placeholder="e.g., Cash" /></div>
        <SelectField id="coa-category" label="Category" value={formData.category} onChange={(v) => setFormData({ ...formData, category: v, type: "" })} options={CATEGORIES} placeholder="Select category" />
        <SelectField id="coa-type" label="Type" value={formData.type} onChange={(v) => setFormData({ ...formData, type: v })} options={TYPES_BY_CATEGORY[formData.category] ?? []} placeholder="Select type" />
        <SelectField id="coa-debit" label="Debit Rule" value={formData.debitRule} onChange={(v) => setFormData({ ...formData, debitRule: v })} options={RULES} placeholder="Select debit rule" />
        <SelectField id="coa-credit" label="Credit Rule" value={formData.creditRule} onChange={(v) => setFormData({ ...formData, creditRule: v })} options={RULES} placeholder="Select credit rule" />
        <div><Label htmlFor="coa-desc">Description</Label><Input id="coa-desc" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder="Optional description" /></div>
      </FormDialog>
    </div>
  );
}
