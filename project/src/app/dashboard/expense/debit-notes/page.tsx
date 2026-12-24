"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  PlusCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Printer,
  FileText,
  Trash2,
  MoreVertical,
  Pencil,
  Search,
  Upload,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import CreateDebitNoteDialog from "@/components/CreateDebitNoteDialog";
import { TablePagination } from "@/components/TablePagination";
import { TableViewOptions, type ColumnOption } from "@/components/TableViewOptions";

const debitNoteColumns: ColumnOption[] = [
  { id: "debitNoteNumber", label: "Adjustment #" },
  { id: "type", label: "Type" },
  { id: "vendor", label: "Vendor" },
  { id: "bill", label: "Bill / Invoice" },
  { id: "date", label: "Date" },
  { id: "amount", label: "Amount" },
  { id: "description", label: "Description" },
  { id: "actions", label: "Actions" },
];

type DebitNote = {
  id: number;
  debitNoteNumber: string;
  billId?: number;
  bill?: {
    id: number;
    invoiceNumber: string;
    totalAmount: number;
  };
  vendorId?: number;
  vendor?: {
    id: number;
    PersonName: string;
    CompanyName: string;
  };
  amount: number;
  date: string;
  description?: string;
  currency: string;
  createdAt: string;
  type?: "DEBIT" | "CREDIT";
};

type SortField = keyof DebitNote;
type SortOrder = "asc" | "desc";

export default function DebitNotesPage() {
  const [debitNotes, setDebitNotes] = useState<DebitNote[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | "all">(10);
  const totalPages =
    pageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(total / (pageSize as number)));

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    debitNoteNumber: true,
    type: true,
    vendor: true,
    bill: true,
    date: true,
    amount: true,
    description: true,
    actions: true,
  });

  const toggleColumn = (id: string) => {
    setVisibleColumns((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : false,
    }));
  };


  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState<SortField>("createdAt");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const billParam = new URLSearchParams(window.location.search).get("bill");
    if (billParam) {
      setSearchTerm(billParam);
    }
  }, []);

  const [openCreateDialog, setOpenCreateDialog] = useState(false);
  const [editNoteId, setEditNoteId] = useState<number | null>(null);

  const fetchDebitNotes = async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: pageSize === "all" ? "all" : String(pageSize),
        ...(searchTerm && { search: searchTerm }),
        sortField: sortField,
        sortOrder: sortOrder,
      });

      const res = await fetch(`/api/debit-notes?${params.toString()}`);
      const json = await res.json();
      
      setDebitNotes(json.debitNotes || []);
      setTotal(json.total || 0);
      setTotalAmount(json.totalAmount ?? 0);
    } catch (err) {
      console.error("Error fetching debit notes:", err);
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDebitNotes();
  };

  useEffect(() => {
    fetchDebitNotes();
  }, [page, pageSize, searchTerm, sortField, sortOrder]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
    setPage(1);
  };





  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="ml-2 h-4 w-4" />;
    return sortOrder === "asc" ? (
      <ArrowUp className="ml-2 h-4 w-4" />
    ) : (
      <ArrowDown className="ml-2 h-4 w-4" />
    );
  };



  const exportToCSV = () => {
         const headers = [
       "ID",
       "Adjustment #",
       "Type",
       "Vendor",
       "Bill/Invoice #",
       "Date",
       "Amount",
       "Description",
     ];
         const rows = debitNotes?.map((dn) => [
      dn.id,
      dn.debitNoteNumber,
      dn.type || (dn.amount < 0 ? "CREDIT" : "DEBIT"),
      dn.vendor?.PersonName || dn.vendor?.CompanyName || "-",
      dn.bill?.invoiceNumber || "-",
      new Date(dn.date).toLocaleString(undefined, {
        dateStyle: "short",
        timeStyle: "short",
      }),
      `${dn.currency} ${dn.amount.toLocaleString()}`,
      dn.description || "-",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `adjustments_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
  };

  const exportToPrint = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
         const rows = debitNotes
       ?.map(
        (dn) => `
                 <tr>
           <td>${dn.id}</td>
           <td>${dn.debitNoteNumber}</td>
           <td>${dn.type || (dn.amount < 0 ? "CREDIT" : "DEBIT")}</td>
           <td>${dn.vendor?.PersonName || dn.vendor?.CompanyName || "-"}</td>
           <td>${dn.bill?.invoiceNumber || "-"}</td>
           <td>${new Date(dn.date).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</td>
           <td>${dn.currency} ${dn.amount.toLocaleString()}</td>
           <td>${dn.description || "-"}</td>
         </tr>`
      )
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Adjustments</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            table { border-collapse: collapse; width: 100%; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
            th { background-color: #f2f2f2; }
          </style>
        </head>
        <body>
          <h1>Adjustments</h1>
          <p>Total Amount: ${totalAmount.toLocaleString()}</p>
          <table>
            <thead>
              <tr>
                                 <th>ID</th>
                 <th>Adjustment #</th>
                 <th>Type</th>
                 <th>Vendor</th>
                 <th>Bill/Invoice #</th>
                 <th>Date</th>
                 <th>Amount</th>
                 <th>Description</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 transition-all duration-300 ease-in-out ml-0 lg:ml-0">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-3 gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            <FileText className="w-8 sm:w-10 h-8 sm:h-10 text-orange-600" />
            Manage Adjustments
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            Compensate for less payment to vendors
          </p>
        </div>
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 flex-wrap">
          <div className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[100px] bg-white dark:bg-gray-900 text-gray-850 dark:text-gray-200 shadow-sm border border-gray-150/40">
            <span className="text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-300">
              {total}
            </span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Total Records
            </span>
          </div>
          <div className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[120px] bg-white dark:bg-gray-900 text-gray-850 dark:text-gray-200 shadow-sm border border-gray-150/40">
            <span className="text-lg sm:text-xl font-bold text-green-600 dark:text-green-300">
              {Math.round(totalAmount).toLocaleString()}
            </span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Total Amount
            </span>
          </div>
        </div>
      </div>

      {/* Filters and Actions Toolbar */}
      <div className="mb-4 sm:mb-6 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5">
        {/* Left side - Search bar */}
        <div className="relative w-full xl:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search..."
            value={searchTerm}
            onChange={(e) => {
              setPage(1);
              setSearchTerm(e.target.value);
            }}
            className="pl-9 h-9 text-xs sm:text-sm rounded-lg"
          />
        </div>

        {/* Right side - Action buttons */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-1 xl:pb-0 shrink-0">
          {/* View Column Selector */}
          <TableViewOptions
            columns={debitNoteColumns}
            visibleColumns={visibleColumns}
            onToggleColumn={toggleColumn}
          />

          {/* Refresh Button */}
          <Button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            title="Refresh"
            className="w-9 h-9 p-0 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 shrink-0 flex items-center rounded-lg shadow-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>

          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-9 px-3 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 text-xs font-semibold shrink-0 flex items-center gap-1.5 rounded-lg shadow-sm">
                <Upload className="w-3.5 h-3.5" />
                <span>Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[110px]">
              <DropdownMenuItem onClick={exportToCSV} className="flex items-center gap-2 text-xs">
                <Table className="w-3.5 h-3.5" />
                CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportToPrint} className="flex items-center gap-2 text-xs">
                <Printer className="w-3.5 h-3.5" />
                Print
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            onClick={() => {
              setEditNoteId(null);
              setOpenCreateDialog(true);
            }}
            size="sm"
            className="h-9 bg-blue-500 hover:bg-blue-600 text-white flex items-center gap-1.5 text-xs font-semibold px-3 rounded-lg shadow-sm shrink-0"
          >
            <PlusCircle className="w-4 h-4" /> <span>Add New</span>
          </Button>
        </div>
      </div>

      <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
        <CardContent className="p-0 overflow-x-auto min-w-0">
          {!debitNotes || debitNotes.length === 0 ? (
            <p className="text-slate-400 text-center py-10 text-sm">
              No adjustments found.
            </p>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                <tr>
                  {visibleColumns.debitNoteNumber !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button
                        onClick={() => handleSort("debitNoteNumber")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">ADJUSTMENT</span>
                        <span className="sm:hidden">ADJ</span>
                        {getSortIcon("debitNoteNumber")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.type !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">TYPE</span>
                      <span className="sm:hidden">TYPE</span>
                    </th>
                  )}
                  {visibleColumns.vendor !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button
                        onClick={() => handleSort("vendor")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">VENDOR</span>
                        <span className="sm:hidden">VENDOR</span>
                        {getSortIcon("vendor")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.bill !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">BILL/INVOICE</span>
                      <span className="sm:hidden">BILL</span>
                    </th>
                  )}
                  {visibleColumns.date !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button
                        onClick={() => handleSort("date")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">DATE</span>
                        <span className="sm:hidden">DATE</span>
                        {getSortIcon("date")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.amount !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button
                        onClick={() => handleSort("amount")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">AMOUNT</span>
                        <span className="sm:hidden">AMOUNT</span>
                        {getSortIcon("amount")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.description !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">DESCRIPTION</span>
                      <span className="sm:hidden">DESC</span>
                    </th>
                  )}
                  {visibleColumns.actions !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">ACTIONS</span>
                      <span className="sm:hidden">ACT</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                {debitNotes.map((dn) => (
                  <tr
                    key={dn.id}
                    className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    {visibleColumns.debitNoteNumber !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="bg-orange-500 text-white px-2 sm:px-3 py-1 rounded-full text-xs font-medium">
                          <span className="hidden sm:inline">{dn.debitNoteNumber}</span>
                          <span className="sm:hidden">{dn.debitNoteNumber?.substring(0, 8)}...</span>
                        </span>
                      </td>
                    )}
                    {visibleColumns.type !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${ (dn.type || (dn.amount < 0 ? "CREDIT" : "DEBIT")) === "DEBIT" ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" : "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200"}`}>
                          {dn.type || (dn.amount < 0 ? "CREDIT" : "DEBIT")}
                        </span>
                      </td>
                    )}
                    {visibleColumns.vendor !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{dn.vendor?.PersonName || dn.vendor?.CompanyName || "-"}</span>
                        <span className="sm:hidden">{dn.vendor?.PersonName?.substring(0, 10) || dn.vendor?.CompanyName?.substring(0, 10) || "-"}...</span>
                      </td>
                    )}
                    {visibleColumns.bill !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        {dn.bill?.invoiceNumber ? (
                          <span className="bg-blue-100 text-blue-800 px-1 sm:px-2 py-1 rounded text-xs font-medium">
                            <span className="hidden sm:inline">{dn.bill.invoiceNumber}</span>
                            <span className="sm:hidden">{dn.bill.invoiceNumber?.substring(0, 8)}...</span>
                          </span>
                        ) : (
                          <span className="text-gray-400 text-xs">No Bill</span>
                        )}
                      </td>
                    )}
                    {visibleColumns.date !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        {new Date(dn.date).toLocaleString(undefined, {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                    )}
                    {visibleColumns.amount !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 font-medium">
                        {dn.currency} {dn.amount.toLocaleString()}
                      </td>
                    )}
                    {visibleColumns.description !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{dn.description || `${dn.debitNoteNumber} Adjustment`}</span>
                        <span className="sm:hidden">{dn.description?.substring(0, 15) || `${dn.debitNoteNumber} Adjustment`.substring(0, 15)}...</span>
                      </td>
                    )}
                    {visibleColumns.actions !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => {
                                setEditNoteId(dn.id);
                                setOpenCreateDialog(true);
                              }}
                            >
                              <Pencil className="mr-2 h-4 w-4" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={async () => {
                                if (confirm("Are you sure you want to delete this adjustment? This action cannot be undone.")) {
                                  try {
                                    const res = await fetch(`/api/debit-notes/${dn.id}`, {
                                      method: "DELETE",
                                    });
                                    if (res.ok) {
                                      toast.success("Adjustment deleted successfully");
                                      // Refresh the data
                                      const params = new URLSearchParams({
                                        page: String(page),
                                        limit: pageSize === "all" ? "all" : String(pageSize),
                                        ...(searchTerm && { search: searchTerm }),
                                        sortField: sortField,
                                        sortOrder: sortOrder,
                                      });
                                      const fetchRes = await fetch(`/api/debit-notes?${params.toString()}`);
                                      const json = await fetchRes.json();
                                      setDebitNotes(json.debitNotes);
                                      setTotal(json.total);
                                    } else {
                                      const error = await res.json();
                                      toast.error(error.error || "Failed to delete adjustment");
                                    }
                                  } catch (error) {
                                    console.error("Error deleting adjustment:", error);
                                    toast.error("Failed to delete adjustment");
                                  }
                                }
                              }}
                              className="text-red-600 focus:text-red-600"
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <TablePagination
        page={page}
        totalPages={totalPages}
        total={total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        entityName="adjustments"
      />

      {/* Create Adjustment Dialog */}
      <Dialog
        open={openCreateDialog}
        onOpenChange={(open) => {
          setOpenCreateDialog(open);
          if (!open) setEditNoteId(null);
        }}
      >
        <DialogContent className="max-w-md w-full">
          <CreateDebitNoteDialog
            key={editNoteId ?? "new"}
            editId={editNoteId}
            onClose={() => {
              setOpenCreateDialog(false);
              setEditNoteId(null);
            }}
            onSuccess={() => {
              setOpenCreateDialog(false);
              setEditNoteId(null);
              // Refresh the data
              const params = new URLSearchParams({
                page: String(page),
                limit: pageSize === "all" ? "all" : String(pageSize),
                ...(searchTerm && { search: searchTerm }),
                sortField: sortField,
                sortOrder: sortOrder,
              });
              fetch(`/api/debit-notes?${params.toString()}`)
                .then(res => res.json())
                .then(json => {
                  setDebitNotes(json.debitNotes);
                  setTotal(json.total);
                });
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
