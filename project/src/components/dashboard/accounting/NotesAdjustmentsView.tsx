"use client";

import { useMemo, useState } from "react";
import { FileText, Pencil, PlusCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import CreateCreditNoteDialog from "@/components/CreateCreditNoteDialog";
import CreateDebitNoteDialog from "@/components/CreateDebitNoteDialog";
import type { ColumnOption } from "@/components/TableViewOptions";
import {
  DataTable,
  FilterBar,
  PageHeader,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/dashboard";
import { useApiMutation, useApiQuery, useTableState } from "@/hooks";

export type NotesMode = "credit" | "debit";

interface NoteParty {
  id: number;
  PersonName?: string;
  CompanyName?: string;
}

interface NoteDoc {
  id: number;
  invoiceNumber: string;
  totalAmount?: number;
}

interface AdjustmentNote {
  id: number;
  creditNoteNumber?: string;
  debitNoteNumber?: string;
  customer?: NoteParty | null;
  vendor?: NoteParty | null;
  invoice?: NoteDoc | null;
  bill?: NoteDoc | null;
  amount: number;
  date: string;
  description?: string;
  currency: string;
  createdAt: string;
  type?: "DEBIT" | "CREDIT";
}

interface NotesResponse {
  creditNotes?: AdjustmentNote[];
  debitNotes?: AdjustmentNote[];
  total?: number;
  totalAmount?: number;
}

function formatNoteDate(val: string): string {
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

export function NotesAdjustmentsView({ mode }: { mode: NotesMode }) {
  const isCredit = mode === "credit";
  const endpoint = isCredit ? "/api/credit-notes" : "/api/debit-notes";
  const numberKey = isCredit ? "creditNoteNumber" : "debitNoteNumber";
  const partyKey = isCredit ? "customer" : "vendor";
  const docKey = isCredit ? "invoice" : "bill";

  const columnOptions = useMemo<ColumnOption[]>(
    () => [
      { id: numberKey, label: "Adjustment #" },
      { id: "type", label: "Type" },
      { id: partyKey, label: isCredit ? "Customer" : "Vendor" },
      { id: docKey, label: isCredit ? "Invoice #" : "Bill / Invoice" },
      { id: "date", label: "Date" },
      { id: "amount", label: "Amount" },
      { id: "description", label: "Description" },
      { id: "actions", label: "Actions" },
    ],
    [numberKey, partyKey, docKey, isCredit]
  );

  const table = useTableState<string, number>({
    initialSortField: "createdAt",
    initialSortOrder: "desc",
    initialColumns: Object.fromEntries(columnOptions.map((c) => [c.id, true])),
  });

  const [openCreateDialog, setOpenCreateDialog] = useState(false);
  const [editNoteId, setEditNoteId] = useState<number | null>(null);

  const queryParams = useMemo(
    () => ({
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      ...(table.debouncedSearch ? { search: table.debouncedSearch } : {}),
      sortField: table.sortField,
      sortOrder: table.sortOrder,
    }),
    [
      table.page,
      table.pageSize,
      table.debouncedSearch,
      table.sortField,
      table.sortOrder,
    ]
  );

  const { data, loading, refreshing, refetch } = useApiQuery<NotesResponse>(
    endpoint,
    queryParams,
    { toastError: "Failed to load adjustments" }
  );

  const deleteMutation = useApiMutation<void, { success?: boolean }>(endpoint, {
    method: "DELETE",
    successMessage: "Adjustment deleted successfully",
    errorMessage: "Failed to delete adjustment",
  });

  const notes = useMemo(
    () => (isCredit ? data?.creditNotes : data?.debitNotes) ?? [],
    [data, isCredit]
  );
  const total = data?.total ?? 0;
  const totalAmount = data?.totalAmount ?? 0;

  const getNoteNumber = (n: AdjustmentNote) =>
    (isCredit ? n.creditNoteNumber : n.debitNoteNumber) || "-";

  const getNoteType = (n: AdjustmentNote): "DEBIT" | "CREDIT" => {
    if (n.type) return n.type;
    if (isCredit) {
      return n.description?.toLowerCase().startsWith("debit note")
        ? "DEBIT"
        : "CREDIT";
    }
    return n.amount < 0 ? "CREDIT" : "DEBIT";
  };

  const getPartyName = (n: AdjustmentNote) => {
    const party = isCredit ? n.customer : n.vendor;
    return party?.PersonName || party?.CompanyName || "-";
  };

  const getDocNumber = (n: AdjustmentNote) =>
    (isCredit ? n.invoice?.invoiceNumber : n.bill?.invoiceNumber) || "";

  const handleDelete = async (note: AdjustmentNote) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this adjustment? This action cannot be undone."
      )
    ) {
      return;
    }
    const res = await deleteMutation.mutate(undefined, {
      url: `${endpoint}/${note.id}`,
      method: "DELETE",
    });
    if (res) void refetch();
  };

  const columns: DataTableColumn<AdjustmentNote>[] = [
    {
      id: numberKey,
      header: "Adjustment #",
      sortKey: numberKey,
      cell: (n) => (
        <span
          className={`px-2.5 py-0.5 rounded-full text-xs font-medium text-white ${
            isCredit ? "bg-emerald-600" : "bg-orange-500"
          }`}
        >
          {getNoteNumber(n)}
        </span>
      ),
    },
    {
      id: "type",
      header: "Type",
      cell: (n) => {
        const t = getNoteType(n);
        return (
          <span
            className={`px-2 py-0.5 rounded text-xs font-medium ${
              t === "DEBIT"
                ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200"
                : "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-200"
            }`}
          >
            {t}
          </span>
        );
      },
    },
    {
      id: partyKey,
      header: isCredit ? "Customer" : "Vendor",
      sortKey: partyKey,
      cell: (n) => getPartyName(n),
    },
    {
      id: docKey,
      header: isCredit ? "Invoice #" : "Bill / Invoice",
      cell: (n) => {
        const doc = getDocNumber(n);
        return doc ? (
          <span className="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 px-2 py-0.5 rounded text-xs font-medium">
            {doc}
          </span>
        ) : (
          <span className="text-muted-foreground text-xs">
            {isCredit ? "No Invoice" : "No Bill"}
          </span>
        );
      },
    },
    {
      id: "date",
      header: "Date",
      sortKey: "date",
      cell: (n) => formatNoteDate(n.date),
    },
    {
      id: "amount",
      header: "Amount",
      sortKey: "amount",
      align: "right",
      cell: (n) => (
        <span className="font-medium tabular-nums">
          {n.currency} {Number(n.amount || 0).toLocaleString()}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      cell: (n) => n.description || `${getNoteNumber(n)} Adjustment`,
    },
  ];

  const rowActions: DataTableAction<AdjustmentNote>[] = [
    {
      label: "Edit",
      icon: <Pencil className="h-4 w-4" />,
      onClick: (n) => {
        setEditNoteId(n.id);
        setOpenCreateDialog(true);
      },
    },
    {
      label: "Delete",
      icon: <Trash2 className="h-4 w-4" />,
      variant: "destructive",
      onClick: (n) => void handleDelete(n),
    },
  ];

  const getExportOptions = () => ({
    title: "Adjustments",
    filename: "adjustments",
    headers: [
      "ID",
      "Adjustment #",
      "Type",
      isCredit ? "Customer" : "Vendor",
      isCredit ? "Invoice #" : "Bill/Invoice #",
      "Date",
      "Amount",
      "Description",
    ],
    rows: notes.map((n) => [
      n.id,
      getNoteNumber(n),
      getNoteType(n),
      getPartyName(n),
      getDocNumber(n) || "-",
      formatNoteDate(n.date),
      `${n.currency} ${Number(n.amount || 0).toLocaleString()}`,
      n.description || "-",
    ]),
    summaryItems: [
      { label: "Total Records", value: total },
      { label: "Total Amount", value: Math.round(totalAmount).toLocaleString() },
    ],
    rightAlignColumns: [6],
  });

  const handleDialogSuccess = () => {
    setOpenCreateDialog(false);
    setEditNoteId(null);
    void refetch();
  };

  return (
    <div className="p-4 sm:p-6 w-full bg-white dark:bg-zinc-900 min-h-full">
      <PageHeader
        title="Manage Adjustments"
        description={
          isCredit
            ? "Compensate for overpayment from customers"
            : "Compensate for less payment to vendors"
        }
        icon={
          <FileText
            className={`w-8 h-8 ${isCredit ? "text-green-600" : "text-orange-600"}`}
          />
        }
        actions={
          <div className="flex items-center gap-2 bg-slate-100 dark:bg-zinc-800 rounded-lg p-1">
            <div className="px-3.5 py-1.5 rounded-md bg-white dark:bg-zinc-900 flex flex-col items-center min-w-[96px] shadow-xs">
              <span className="text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {total}
              </span>
              <span className="text-[11px] text-muted-foreground">Total Records</span>
            </div>
            <div className="px-3.5 py-1.5 rounded-md bg-white dark:bg-zinc-900 flex flex-col items-center min-w-[116px] shadow-xs">
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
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
        searchPlaceholder="Search adjustments..."
        columns={columnOptions}
        visibleColumns={table.visibleColumns}
        onToggleColumn={table.toggleColumn}
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        getExportOptions={getExportOptions}
        exportFormats={["csv", "print"]}
        primaryAction={
          <Button
            size="sm"
            onClick={() => {
              setEditNoteId(null);
              setOpenCreateDialog(true);
            }}
            className="h-9 gap-1.5"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Add New</span>
          </Button>
        }
      />

      <DataTable
        data={notes}
        columns={columns}
        getRowId={(n) => n.id}
        loading={loading}
        emptyTitle="No adjustments found"
        sortField={table.sortField}
        sortOrder={table.sortOrder}
        onSort={table.handleSort}
        visibleColumns={table.visibleColumns}
        rowActions={rowActions}
        pagination={{
          page: table.page,
          totalPages: table.getTotalPages(total),
          total,
          pageSize: table.pageSize,
          onPageChange: table.setPage,
          onPageSizeChange: table.setPageSize,
          entityName: "adjustments",
        }}
      />

      <Dialog
        open={openCreateDialog}
        onOpenChange={(open) => {
          setOpenCreateDialog(open);
          if (!open) setEditNoteId(null);
        }}
      >
        <DialogContent className="max-w-md w-full">
          {isCredit ? (
            <CreateCreditNoteDialog
              key={editNoteId ?? "new"}
              editId={editNoteId}
              onClose={() => {
                setOpenCreateDialog(false);
                setEditNoteId(null);
              }}
              onSuccess={handleDialogSuccess}
            />
          ) : (
            <CreateDebitNoteDialog
              key={editNoteId ?? "new"}
              editId={editNoteId}
              onClose={() => {
                setOpenCreateDialog(false);
                setEditNoteId(null);
              }}
              onSuccess={handleDialogSuccess}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
