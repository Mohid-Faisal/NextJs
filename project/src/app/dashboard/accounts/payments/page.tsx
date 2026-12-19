"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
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
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import Link from "next/link";
import { Table, Plus, Edit, Trash2, Search, Calendar, ArrowUp, ArrowDown, ArrowUpDown, Printer, FileText, Upload, Download, Coins, RefreshCw, Eye } from "lucide-react";
import { toast } from "sonner";
import DeleteDialog from "@/components/DeleteDialog";
import { usePermissions } from "@/components/PermissionContext";
import { TablePagination } from "@/components/TablePagination";
import { TableViewOptions, type ColumnOption } from "@/components/TableViewOptions";
import {
  format,
  parseISO,
} from "date-fns";

const formatPaymentDate = (dateVal?: string | Date | null, formatPattern = "dd/MM/yy HH:mm") => {
  if (!dateVal) return "-";
  try {
    const d = typeof dateVal === "string" ? parseISO(dateVal) : new Date(dateVal);
    if (isNaN(d.getTime())) {
      const fallback = new Date(dateVal);
      if (isNaN(fallback.getTime())) return String(dateVal);
      return format(fallback, formatPattern);
    }
    return format(d, formatPattern);
  } catch {
    return String(dateVal || "-");
  }
};

const paymentColumns: ColumnOption[] = [
  { id: "id", label: "ID" },
  { id: "type", label: "Type" },
  { id: "category", label: "Category" },
  { id: "date", label: "Date" },
  { id: "amount", label: "Amount" },
  { id: "fromAccount", label: "From" },
  { id: "toAccount", label: "To" },
  { id: "mode", label: "Mode" },
  { id: "reference", label: "Ref / TID" },
  { id: "invoice", label: "Invoice" },
  { id: "journal", label: "Journal Entry" },
  { id: "actions", label: "Actions" },
];

type Payment = {
  id: number;
  transactionType: "Income" | "Expense" | "Transfer" | "Adjustment" | "Equity";
  category: string;
  date: string; // ISO
  amount: number;
  fromAccount: string;
  toAccount: string;
  mode: "Cash" | "Bank Transfer" | "Card" | "Cheque";
  reference?: string;
  invoice?: string;
  description?: string;
  journalEntryNumber?: string; // Add journal entry number
};

type SortField = keyof Payment;
type SortOrder = "asc" | "desc";

export default function PaymentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currency } = usePermissions();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [counts, setCounts] = useState({
    total: 0,
    income: 0,
    expense: 0,
    transfer: 0,
    return: 0
  });

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | "all">(10);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / (pageSize as number)));

  const [typeFilter, setTypeFilter] = useState("All");
  const [modeFilter, setModeFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  
  // Date range states
  const [periodType, setPeriodType] = useState<'month' | 'last3month' | 'last6month' | 'year' | 'financialyear' | 'custom'>('month');
  const [dateRange, setDateRange] = useState<{ from: Date; to?: Date } | undefined>(() => {
    const now = new Date();
    const firstDayOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    );
    return { from: firstDayOfMonth, to: tomorrow };
  });
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  const [sortField, setSortField] = useState<SortField>("date");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState<Payment | null>(null);

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    id: true,
    type: true,
    category: true,
    date: true,
    amount: true,
    fromAccount: true,
    toAccount: true,
    mode: true,
    reference: true,
    invoice: true,
    journal: true,
    actions: true,
  });

  const toggleColumn = (id: string) => {
    setVisibleColumns((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : false,
    }));
  };

  // Details Dialog state
  const [selectedPaymentDetails, setSelectedPaymentDetails] = useState<Payment | null>(null);
  const [openDetailsDialog, setOpenDetailsDialog] = useState(false);

  const handleViewDetails = (payment: Payment) => {
    setSelectedPaymentDetails(payment);
    setOpenDetailsDialog(true);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
  };

  // Selection states
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<number[]>([]);
  const [openBulkDeleteDialog, setOpenBulkDeleteDialog] = useState(false);

  const selectedTotal = useMemo(() => {
    if (!Array.isArray(payments)) return 0;
    return payments
      .filter((p) => p && selectedTransactionIds.includes(p.id))
      .reduce((sum, p) => sum + (p?.amount || 0), 0);
  }, [payments, selectedTransactionIds]);

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked && Array.isArray(payments)) {
      setSelectedTransactionIds(payments.map((p) => p.id));
    } else {
      setSelectedTransactionIds([]);
    }
  };

  const handleToggleSelect = (id: number) => {
    setSelectedTransactionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = () => {
    setOpenBulkDeleteDialog(true);
  };

  // Bulk-import state
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResults, setImportResults] = useState<{
    summary: { processed: number; imported: number; failed: number };
    results: { row: number; success: boolean; message?: string; amount?: number; category?: string; type?: string; journalEntry?: string }[];
  } | null>(null);

  const handleDownloadTemplate = () => {
    const headers = [
      "Transaction Type", "Category", "Date", "Amount", "Payment Method", "Reference", "Description"
    ];
    const rows = [
      ["Income", "Sales", "2026-07-18", "1500", "Bank Transfer", "REF789", "Payment for services"]
    ];
    
    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.map(val => `"${val.replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "payments_template.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Payments template downloaded successfully!");
  };

  // Check for query parameter when coming from dashboard
  useEffect(() => {
    const typeParam = searchParams.get('type');
    if (typeParam === 'All') {
      setTypeFilter("All");
      // Clear the query parameter from URL
      router.replace('/dashboard/accounts/payments', { scroll: false });
    }
  }, [searchParams, router]);

  // Update date range based on period type
  const updatePeriodDates = () => {
    const now = new Date();
    let startDate: Date;
    let endDate: Date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); // Tomorrow to include today

    switch (periodType) {
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'last3month':
        const threeMonthsAgo = new Date(now);
        threeMonthsAgo.setMonth(now.getMonth() - 3);
        startDate = new Date(threeMonthsAgo.getFullYear(), threeMonthsAgo.getMonth(), 1);
        break;
      case 'last6month':
        const sixMonthsAgo = new Date(now);
        sixMonthsAgo.setMonth(now.getMonth() - 6);
        startDate = new Date(sixMonthsAgo.getFullYear(), sixMonthsAgo.getMonth(), 1);
        break;
      case 'year':
        // Last 12 months from today
        const twelveMonthsAgo = new Date(now);
        twelveMonthsAgo.setMonth(now.getMonth() - 12);
        startDate = new Date(twelveMonthsAgo.getFullYear(), twelveMonthsAgo.getMonth(), twelveMonthsAgo.getDate());
        break;
      case 'financialyear':
        if (now.getMonth() >= 6) {
          startDate = new Date(now.getFullYear(), 6, 1); // July 1 of current year
        } else {
          startDate = new Date(now.getFullYear() - 1, 6, 1); // July 1 of previous year
        }
        break;
      case 'custom':
        if (customStartDate && customEndDate) {
          startDate = new Date(customStartDate);
          startDate.setHours(0, 0, 0, 0); // Start of the day
          endDate = new Date(customEndDate);
          endDate.setHours(23, 59, 59, 999); // End of the selected day
          setDateRange({ from: startDate, to: endDate });
        } else {
          // Don't set date range if custom dates not provided - prevents fetching
          setDateRange(undefined);
          setPayments([]);
          setTotal(0);
          return;
        }
        break;
      default:
        const defaultThreeMonthsAgo = new Date(now);
        defaultThreeMonthsAgo.setMonth(now.getMonth() - 3);
        startDate = new Date(defaultThreeMonthsAgo.getFullYear(), defaultThreeMonthsAgo.getMonth(), 1);
    }

    setDateRange({ from: startDate, to: endDate });
  };

  useEffect(() => {
    updatePeriodDates();
  }, [periodType, customStartDate, customEndDate]);

  useEffect(() => {
    // Don't fetch if custom period is selected but dates are not provided
    if (periodType === 'custom' && (!customStartDate || !customEndDate)) {
      setRefreshing(false);
      return;
    }
    const fetchPayments = async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: pageSize === "all" ? "all" : String(pageSize),
        ...(typeFilter !== "All" && { type: typeFilter }),
        ...(modeFilter !== "All" && { mode: modeFilter }),
        ...(searchTerm && { search: searchTerm }),
        ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
        ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
        sortField: sortField,
        sortOrder: sortOrder,
      });

      try {
        const res = await fetch(`/api/accounts/payments?${params.toString()}`);
        if (!res.ok) {
          setPayments([]);
          setTotal(0);
          setTotalAmount(0);
          return;
        }
        const json = await res.json();
        setPayments(Array.isArray(json?.payments) ? json.payments : []);
        setTotal(Number(json?.total || 0));
        setTotalAmount(json?.totalAmount !== undefined && json?.totalAmount !== null ? Number(json.totalAmount) : 0);
        if (json?.counts) {
          setCounts(json.counts);
        }
      } catch (err) {
        console.error("Error fetching payments:", err);
        setPayments([]);
        setTotal(0);
        setTotalAmount(0);
      } finally {
        setRefreshing(false);
      }
    };

    fetchPayments();
  }, [page, pageSize, typeFilter, modeFilter, searchTerm, dateRange, sortField, sortOrder, periodType, customStartDate, customEndDate, refreshKey]);

  const handleImport = async () => {
    if (!importFile) {
      toast.error("Please choose an Excel file first");
      return;
    }
    setImporting(true);
    setImportResults(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      const res = await fetch("/api/accounts/payments/bulk-import", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json?.error || "Import failed");
        return;
      }
      setImportResults(json);
      const { imported, failed } = json.summary || { imported: 0, failed: 0 };
      if (failed > 0) {
        toast.warning(`Imported ${imported}, ${failed} failed. See details below.`);
      } else {
        toast.success(`Imported ${imported} transactions`);
      }
      // Refresh the list
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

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



  // Export functions
  const exportToExcel = (data: any[], headers: string[], filename: string) => {
    const csvContent = [headers, ...data]
      .map(row => row.map((cell: any) => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToPrint = (data: any[], headers: string[], title: string, total: number) => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const tableHTML = `
        <html>
          <head>
            <title>${title}</title>
            <style>
              body { font-family: Arial, sans-serif; margin: 20px; }
              table { border-collapse: collapse; width: 100%; }
              th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
              th { background-color: #f2f2f2; }
              h1 { color: #333; }
            </style>
          </head>
          <body>
            <h1>${title}</h1>
            <p>Total: ${total}</p>
            <p>Generated on: ${new Date().toLocaleDateString()}</p>
            <table>
              <thead>
                <tr>
                  ${headers.map(header => `<th>${header}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${data.map(row => `<tr>${row.map((cell: any) => `<td>${cell}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
          </body>
        </html>
      `;
      
      printWindow.document.write(tableHTML);
      printWindow.document.close();
      printWindow.print();
    }
  };

  const exportToPDF = async (data: any[], headers: string[], title: string, total: number) => {
    setIsGeneratingPDF(true);
    try {
      const { Document, Page, Text, View, StyleSheet, pdf } = await import('@react-pdf/renderer');
      
      const styles = StyleSheet.create({
        page: {
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          padding: 30,
        },
        title: {
          fontSize: 24,
          marginBottom: 10,
          textAlign: 'center',
          color: '#333',
        },
        subtitle: {
          fontSize: 12,
          marginBottom: 5,
          color: '#666',
        },
        table: {
          width: 'auto',
          borderStyle: 'solid',
          borderWidth: 1,
          borderRightWidth: 0,
          borderBottomWidth: 0,
          borderColor: '#bfbfbf',
        },
        tableRow: {
          margin: 'auto',
          flexDirection: 'row',
        },
        tableColHeader: {
          width: '9.09%',
          borderStyle: 'solid',
          borderWidth: 1,
          borderLeftWidth: 0,
          borderTopWidth: 0,
          borderColor: '#bfbfbf',
          backgroundColor: '#4285f4',
        },
        tableCol: {
          width: '9.09%',
          borderStyle: 'solid',
          borderWidth: 1,
          borderLeftWidth: 0,
          borderTopWidth: 0,
          borderColor: '#bfbfbf',
        },
        tableCellHeader: {
          margin: 'auto',
          marginTop: 5,
          fontSize: 6,
          fontWeight: 'bold',
          color: '#ffffff',
        },
        tableCell: {
          margin: 'auto',
          marginTop: 5,
          fontSize: 6,
          color: '#333',
        },
      });

      const MyDocument = () => {
        return (
          <Document>
            <Page size="A4" style={styles.page}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>Total: {total}</Text>
              <Text style={styles.subtitle}>Generated on: {new Date().toLocaleDateString()}</Text>
              
              <View style={styles.table}>
                <View style={styles.tableRow}>
                  {headers.map((header, index) => (
                    <View key={index} style={styles.tableColHeader}>
                      <Text style={styles.tableCellHeader}>{header}</Text>
                    </View>
                  ))}
                </View>
                
                {data.map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.tableRow}>
                    {row.map((cell: any, cellIndex: number) => (
                      <View key={cellIndex} style={styles.tableCol}>
                        <Text style={styles.tableCell}>{String(cell || '')}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </Page>
          </Document>
        );
      };

      const blob = await pdf(<MyDocument />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${title.toLowerCase().replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error: any) {
      console.error('PDF generation error:', error);
      alert(`Error generating PDF: ${error?.message || 'Unknown error'}`);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const getPaymentExportData = (paymentsList: Payment[]) => {
    if (!Array.isArray(paymentsList)) return { headers: [], data: [] };
    const headers = ["ID", "Type", "Category", "Date", "Amount", "From", "To", "Mode", "Reference", "Invoice"];
    const data = paymentsList.map(payment => [
      payment.id,
      payment.transactionType || "",
      payment.category || "",
      formatPaymentDate(payment.date, "dd-MM-yyyy HH:mm"),
      `${(payment as any)?.currency || currency || "PKR"} ${(payment.amount || 0).toLocaleString()}`,
      payment.fromAccount || "",
      payment.toAccount || "",
      payment.mode || "",
      payment.reference || "N/A",
      payment.invoice || "N/A"
    ]);
    return { headers, data };
  };

  const handleExportExcel = () => {
    const { headers, data } = getPaymentExportData(payments);
    exportToExcel(data, headers, 'payments');
  };

  const handleExportPrint = () => {
    const { headers, data } = getPaymentExportData(payments);
    exportToPrint(data, headers, 'Payments Report', total);
  };

  const handleExportPDF = () => {
    const { headers, data } = getPaymentExportData(payments);
    exportToPDF(data, headers, 'Payments Report', total);
  };

     const handleEdit = (payment: Payment) => {
     // Navigate to add payment page with edit mode and payment data
     const queryParams = new URLSearchParams({
       mode: 'edit',
       id: payment.id.toString()
     });
     
     window.location.href = `/dashboard/accounts/payments/add?${queryParams.toString()}`;
   };

  const handleViewJournalEntry = (journalEntryNumber: string) => {
    // Navigate to journal entries page with filter for this entry
    window.location.href = `/dashboard/journal-entries?search=${journalEntryNumber}`;
  };

  const handleDelete = (payment: Payment) => {
    setPaymentToDelete(payment);
    setOpenDeleteDialog(true);
  };

  const handleDeleteSuccess = async () => {
    // Refresh the payments list
    const params = new URLSearchParams({
      page: String(page),
      limit: pageSize === "all" ? "all" : String(pageSize),
      ...(typeFilter !== "All" && { type: typeFilter }),
      ...(modeFilter !== "All" && { mode: modeFilter }),
      ...(searchTerm && { search: searchTerm }),
      ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
      ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
      sortField: sortField,
      sortOrder: sortOrder,
    });

    try {
      const res = await fetch(`/api/accounts/payments?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setPayments(Array.isArray(json?.payments) ? json.payments : []);
        setTotal(Number(json?.total || 0));
        setTotalAmount(json?.totalAmount !== undefined && json?.totalAmount !== null ? Number(json.totalAmount) : 0);
        if (json?.counts) {
          setCounts(json.counts);
        }
      }
    } catch (err) {
      console.error("Error refreshing payments:", err);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full bg-white dark:bg-zinc-900 transition-all duration-300 ease-in-out ml-0 lg:ml-0">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 sm:mb-6 gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            <Coins className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />
            Transactions
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2 text-xs sm:text-sm">
            {typeFilter === "All" && "Showing all transaction records"}
            {typeFilter === "Income" && "Showing only income transaction records"}
            {typeFilter === "Expense" && "Showing only expense transaction records"}
            {typeFilter === "Transfer" && "Showing only transfer transaction records"}
            {typeFilter === "Return" && "Showing only return transaction records"}
          </p>
        </div>
        
        {/* Top Right Tabs */}
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 flex-wrap">
          <button
            type="button"
            onClick={() => { setTypeFilter("All"); setPage(1); }}
            className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] ${
              typeFilter === "All"
                ? "bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-900/40"
            }`}
          >
            <span className="text-lg font-bold text-blue-600 dark:text-blue-300">{counts.total}</span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Total Records</span>
          </button>
          
          <button
            type="button"
            onClick={() => { setTypeFilter("Income"); setPage(1); }}
            className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] ${
              typeFilter === "Income"
                ? "bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-900/40"
            }`}
          >
            <span className="text-lg font-bold text-blue-600 dark:text-blue-300">{counts.income}</span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Income</span>
          </button>

          <button
            type="button"
            onClick={() => { setTypeFilter("Expense"); setPage(1); }}
            className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] ${
              typeFilter === "Expense"
                ? "bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-900/40"
            }`}
          >
            <span className="text-lg font-bold text-red-600 dark:text-red-300">{counts.expense}</span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Expense</span>
          </button>

          <button
            type="button"
            onClick={() => { setTypeFilter("Transfer"); setPage(1); }}
            className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] ${
              typeFilter === "Transfer"
                ? "bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-900/40"
            }`}
          >
            <span className="text-lg font-bold text-blue-600 dark:text-blue-300">{counts.transfer}</span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Transfer</span>
          </button>

          <button
            type="button"
            onClick={() => { setTypeFilter("Return"); setPage(1); }}
            className={`px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[90px] ${
              typeFilter === "Return"
                ? "bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-900/40"
            }`}
          >
            <span className="text-lg font-bold text-orange-600 dark:text-orange-300">{counts.return}</span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Return</span>
          </button>

          <div
            aria-disabled
            className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[120px] bg-white dark:bg-gray-900 text-gray-850 dark:text-gray-250 shadow-sm border border-gray-150/40 cursor-default select-none"
          >
            <span className="text-lg font-bold text-green-600 dark:text-green-300">
              {Math.round(totalAmount).toLocaleString()}
            </span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Total Amount</span>
          </div>
        </div>
      </div>

      {/* Filters and Actions Toolbar */}
      <div className="mb-4 sm:mb-6 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5">
        {/* Left side - Search bar */}
        <div className="relative flex-1 min-w-[200px] max-w-full xl:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search by description, category, amount, reference..."
            value={searchTerm}
            onChange={(e) => {
              setPage(1);
              setSearchTerm(e.target.value);
            }}
            className="pl-9 text-xs sm:text-sm rounded-lg h-9"
          />
        </div>

        {/* Right side - Filters and Actions (Single Line) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 xl:pb-0 flex-nowrap shrink-0">
          {/* View Column Selector */}
          <TableViewOptions
            columns={paymentColumns}
            visibleColumns={visibleColumns}
            onToggleColumn={toggleColumn}
          />

          {/* Refresh Button (Icon only) */}
          <Button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            title="Refresh transactions"
            className="w-9 h-9 p-0 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 shrink-0 flex items-center rounded-lg shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>

          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-9 px-3 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 text-xs font-semibold shrink-0 flex items-center gap-1.5 rounded-lg shadow-sm">
                <Upload className="w-4 h-4" />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[110px]">
              <DropdownMenuItem onClick={handleExportExcel} className="flex items-center gap-2 text-xs">
                <Table className="w-3.5 h-3.5" />
                Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPrint} className="flex items-center gap-2 text-xs">
                <Printer className="w-3.5 h-3.5" />
                Print
              </DropdownMenuItem>
              <DropdownMenuItem 
                onClick={handleExportPDF} 
                disabled={isGeneratingPDF}
                className="flex items-center gap-2 text-xs"
              >
                <FileText className="w-3.5 h-3.5" />
                {isGeneratingPDF ? 'Generating...' : 'PDF'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Import Button */}
          <Button
            onClick={() => {
              setImportFile(null);
              setImportResults(null);
              setImportDialogOpen(true);
            }}
            className="h-9 px-3 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 flex items-center gap-1.5 rounded-lg text-xs font-semibold shadow-sm shrink-0"
          >
            <Download className="w-4 h-4" />
            Import
          </Button>

          {/* Date Range Filter */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Select
              value={periodType}
              onValueChange={(value: string) => {
                setPeriodType(value as any);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[135px] h-9 text-xs">
                <SelectValue placeholder="Select period" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">Current Month</SelectItem>
                <SelectItem value="last3month">Last 3 Month</SelectItem>
                <SelectItem value="last6month">Last 6 Month</SelectItem>
                <SelectItem value="year">Last 12 Months</SelectItem>
                <SelectItem value="financialyear">Financial Year</SelectItem>
                <SelectItem value="custom">Custom Period</SelectItem>
              </SelectContent>
            </Select>
            
            {periodType === 'custom' && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-[125px] h-9 text-xs"
                />
                <span className="text-gray-500 shrink-0 text-xs">to</span>
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-[125px] h-9 text-xs"
                />
              </div>
            )}
          </div>

          {/* Mode Filter */}
          <Select value={modeFilter} onValueChange={(v) => { setModeFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[110px] h-9 shrink-0 text-xs">
              <SelectValue placeholder="Mode" />
            </SelectTrigger>
            <SelectContent>
              {['All','Cash','Bank Transfer','Card','Cheque'].map(m => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Add Payment Button */}
          <Button asChild className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 text-xs font-semibold px-3.5 h-9 rounded-lg shadow-sm shrink-0">
            <Link href="/dashboard/accounts/payments/add" className="flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Transaction
            </Link>
          </Button>
        </div>
      </div>

      <Card className="shadow-xl rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <CardContent className="p-3 sm:p-4 lg:p-6 overflow-x-auto">
          {(!Array.isArray(payments) || payments.length === 0) ? (
            <p className="text-gray-600 dark:text-gray-400 text-center py-10 text-lg">No payments found.</p>
          ) : (
            <table className="min-w-full table-auto border-separate border-spacing-y-2 sm:border-spacing-y-4">
              <thead>
                <tr className="text-xs sm:text-sm text-gray-500 dark:text-gray-300">
                  <th className="px-2 sm:px-3 lg:px-4 py-2 text-left w-10">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                      checked={payments.length > 0 && selectedTransactionIds.length === payments.length}
                      onChange={handleSelectAll}
                    />
                  </th>
                  {visibleColumns.id !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("id")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">ID</span>
                        <span className="sm:hidden">ID</span>
                        {getSortIcon("id")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.type !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("transactionType")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Type</span>
                        <span className="sm:hidden">Type</span>
                        {getSortIcon("transactionType")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.category !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("category")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Category</span>
                        <span className="sm:hidden">Cat</span>
                        {getSortIcon("category")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.date !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("date")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Date</span>
                        <span className="sm:hidden">Date</span>
                        {getSortIcon("date")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.amount !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("amount")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Amount</span>
                        <span className="sm:hidden">Amt</span>
                        {getSortIcon("amount")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.fromAccount !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("fromAccount")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">From</span>
                        <span className="sm:hidden">From</span>
                        {getSortIcon("fromAccount")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.toAccount !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("toAccount")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">To</span>
                        <span className="sm:hidden">To</span>
                        {getSortIcon("toAccount")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.mode !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("mode")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Mode</span>
                        <span className="sm:hidden">Mode</span>
                        {getSortIcon("mode")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.reference !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("reference")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Ref / TID</span>
                        <span className="sm:hidden">Ref</span>
                        {getSortIcon("reference")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.invoice !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button onClick={() => handleSort("invoice")} className="flex items-center hover:text-gray-700 dark:hover:text-gray-200">
                        <span className="hidden sm:inline">Invoice</span>
                        <span className="sm:hidden">Inv</span>
                        {getSortIcon("invoice")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.journal !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">Journal Entry</span>
                      <span className="sm:hidden">Journal</span>
                    </th>
                  )}
                  {visibleColumns.actions !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">Actions</span>
                      <span className="sm:hidden">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="text-xs sm:text-sm text-gray-700 dark:text-gray-200 font-light">
                {Array.isArray(payments) && payments.map((p) => (
                  <tr key={p.id} className="bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:shadow-md transition-shadow duration-300">
                    <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                        checked={selectedTransactionIds.includes(p.id)}
                        onChange={() => handleToggleSelect(p.id)}
                      />
                    </td>
                    {visibleColumns.id !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 font-medium">{p.id}</td>
                    )}
                    {visibleColumns.type !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.transactionType}</span>
                        <span className="sm:hidden">{p.transactionType?.substring(0, 4)}</span>
                      </td>
                    )}
                    {visibleColumns.category !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.category}</span>
                        <span className="sm:hidden">{p.category?.substring(0, 8)}...</span>
                      </td>
                    )}
                    {visibleColumns.date !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">{formatPaymentDate(p.date, "dd/MM/yy HH:mm")}</td>
                    )}
                    {visibleColumns.amount !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">{(p as any)?.currency || currency || "PKR"} {(p?.amount || 0).toLocaleString()}</td>
                    )}
                    {visibleColumns.fromAccount !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.fromAccount}</span>
                        <span className="sm:hidden">{p.fromAccount?.substring(0, 8)}...</span>
                      </td>
                    )}
                    {visibleColumns.toAccount !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.toAccount}</span>
                        <span className="sm:hidden">{p.toAccount?.substring(0, 8)}...</span>
                      </td>
                    )}
                    {visibleColumns.mode !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.mode}</span>
                        <span className="sm:hidden">{p.mode?.substring(0, 4)}</span>
                      </td>
                    )}
                    {visibleColumns.reference !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.reference}</span>
                        <span className="sm:hidden">{p.reference?.substring(0, 8)}...</span>
                      </td>
                    )}
                    {visibleColumns.invoice !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <span className="hidden sm:inline">{p.invoice || ""}</span>
                        <span className="sm:hidden">{p.invoice?.substring(0, 8) || ""}...</span>
                      </td>
                    )}
                    {visibleColumns.journal !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        {p.journalEntryNumber ? (
                          <button
                            onClick={() => handleViewJournalEntry(p.journalEntryNumber!)}
                            className="text-blue-600 hover:text-blue-800 hover:underline text-xs"
                            title="View journal entry"
                          >
                            <span className="hidden sm:inline">{p.journalEntryNumber}</span>
                            <span className="sm:hidden">{p.journalEntryNumber?.substring(0, 6)}...</span>
                          </button>
                        ) : (
                          <span className="text-gray-400 text-xs">N/A</span>
                        )}
                      </td>
                    )}
                    {visibleColumns.actions !== false && (
                      <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleViewDetails(p)}
                            className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                            title="View transaction details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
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
        entityName="payments"
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={openDeleteDialog} onOpenChange={setOpenDeleteDialog}>
        <DialogContent>
          {paymentToDelete && (
            <DeleteDialog
              entityType="payment"
              entityId={paymentToDelete.id}
              onDelete={handleDeleteSuccess}
              onClose={() => {
                setOpenDeleteDialog(false);
                setPaymentToDelete(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk Delete Dialog */}
      <Dialog open={openBulkDeleteDialog} onOpenChange={setOpenBulkDeleteDialog}>
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="payment"
            entityId={selectedTransactionIds[0] || 0}
            entityIds={selectedTransactionIds}
            onDelete={async () => {
              setSelectedTransactionIds([]);
              setOpenBulkDeleteDialog(false);
              setRefreshKey((prev) => prev + 1);
            }}
            onClose={() => {
              setOpenBulkDeleteDialog(false);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Floating Selected Capsule */}
      <AnimatePresence>
        {selectedTransactionIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-zinc-950 text-white rounded-full px-6 py-3.5 shadow-2xl flex items-center gap-6 z-50 border border-slate-800"
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-300">
                {selectedTransactionIds.length} selected
              </span>
              <span className="h-4 w-px bg-slate-700" />
              <span className="text-sm font-extrabold text-emerald-400">
                {currency} {selectedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            
            <div className="h-4 w-px bg-slate-700" />
            
            <div className="flex items-center gap-2">
              <button
                onClick={handleBulkDelete}
                className="flex items-center gap-2 text-sm font-bold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer bg-transparent border-0"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                Delete selected
              </button>
              
              <span className="h-4 w-px bg-slate-700" />
              
              <button
                onClick={() => setSelectedTransactionIds([])}
                className="flex items-center gap-1.5 text-sm font-bold text-slate-300 hover:text-white transition-colors cursor-pointer bg-transparent border-0"
              >
                <span className="text-lg leading-none font-light">×</span>
                <span>Deselect all</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Transactions Dialog */}
      {/* Import Modal */}
      <Dialog open={importDialogOpen} onOpenChange={(open: boolean) => {
        if (!importing) setImportDialogOpen(open);
      }}>
        <DialogContent className="max-w-3xl w-[95vw] sm:w-full max-h-[90vh] flex flex-col p-6 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center gap-3 border-b border-slate-100 dark:border-zinc-800 pb-4 shrink-0">
            <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-950/40 text-[#4F46E5] rounded-xl flex items-center justify-center border border-indigo-100 dark:border-indigo-900/50 shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">Import Transactions</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Bulk upload from CSV or Excel file</p>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
              Upload a <code className="bg-slate-100 dark:bg-zinc-800 px-1 py-0.5 rounded font-mono text-xs">.xlsx</code> or <code className="bg-slate-100 dark:bg-zinc-800 px-1 py-0.5 rounded font-mono text-xs">.csv</code> file with columns:
              <span className="font-semibold text-slate-800 dark:text-zinc-200"> Transaction Type, Category, Date, Amount, Payment Method, Reference, Description</span>.
              The chart-of-accounts is matched by category name.
            </p>

            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-xl p-3.5 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-slate-700 dark:text-zinc-300 font-medium">Download the pre-formatted template</span>
              </div>
              <button 
                type="button"
                onClick={handleDownloadTemplate} 
                className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 font-bold underline shrink-0"
              >
                Download Template
              </button>
            </div>

            <div className="border-2 border-dashed border-slate-300 dark:border-zinc-700 hover:border-indigo-400 rounded-xl p-6 text-center bg-slate-50/70 dark:bg-zinc-800/40 transition-colors">
              <Upload className="w-8 h-8 mx-auto text-indigo-500 mb-2 opacity-80" />
              <p className="text-xs text-slate-600 dark:text-zinc-400 mb-2 font-medium">Select Excel (.xlsx) or CSV file from your computer</p>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                onChange={(e) => {
                  setImportFile(e.target.files?.[0] || null);
                  setImportResults(null);
                }}
                className="block mx-auto text-xs text-slate-600 dark:text-zinc-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 dark:file:bg-indigo-950 dark:file:text-indigo-300 hover:file:bg-indigo-100 cursor-pointer"
                disabled={importing}
              />
              {importFile && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-lg text-xs text-slate-700 dark:text-zinc-200 font-medium shadow-sm">
                  <span>Selected: <strong>{importFile.name}</strong> ({(importFile.size / 1024).toFixed(1)} KB)</span>
                </div>
              )}
            </div>

            {/* Import Results Table */}
            {importResults && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 font-medium">
                    Processed: <strong>{importResults.summary.processed}</strong>
                  </span>
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 font-medium">
                    Imported: <strong>{importResults.summary.imported}</strong>
                  </span>
                  <span className="px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 font-medium">
                    Failed: <strong>{importResults.summary.failed}</strong>
                  </span>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-zinc-750 overflow-hidden shadow-sm">
                  <div className="max-h-60 overflow-x-auto overflow-y-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 dark:bg-zinc-800/90 sticky top-0 border-b border-slate-200 dark:border-zinc-700 z-10">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 w-14">Row</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 w-24">Status</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">Type</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">Category</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap text-right">Amount</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">JE</th>
                          <th className="px-3 py-2.5 font-semibold text-slate-700 dark:text-zinc-300 min-w-[260px]">Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                        {importResults.results.map((r) => (
                          <tr key={r.row} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                            <td className="px-3 py-2 align-top font-mono text-slate-600 dark:text-zinc-400">{r.row}</td>
                            <td className="px-3 py-2 align-top">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                r.success 
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" 
                                  : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                              }`}>
                                {r.success ? "Success" : "Failed"}
                              </span>
                            </td>
                            <td className="px-3 py-2 align-top whitespace-nowrap font-medium text-slate-800 dark:text-zinc-200">{r.type || "-"}</td>
                            <td className="px-3 py-2 align-top whitespace-nowrap text-slate-800 dark:text-zinc-200">{r.category || "-"}</td>
                            <td className="px-3 py-2 align-top whitespace-nowrap text-right font-semibold text-slate-900 dark:text-white">
                              {r.amount ? r.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                            </td>
                            <td className="px-3 py-2 align-top whitespace-nowrap font-mono text-indigo-600 dark:text-indigo-400">{r.journalEntry || "-"}</td>
                            <td className="px-3 py-2 align-top text-slate-600 dark:text-zinc-400 leading-relaxed break-words text-xs">{r.message || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800 shrink-0">
            <Button
              variant="outline"
              onClick={() => setImportDialogOpen(false)}
              disabled={importing}
              className="px-4 py-2 text-xs font-semibold rounded-lg"
            >
              Close
            </Button>
            <Button 
              onClick={handleImport} 
              disabled={!importFile || importing}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold rounded-lg"
            >
              {importing ? "Importing..." : "Import"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Transaction Details & Description Popup Dialog */}
      <Dialog open={openDetailsDialog} onOpenChange={setOpenDetailsDialog}>
        <DialogContent className="max-w-lg w-full max-h-[90vh] overflow-y-auto overflow-x-hidden p-6 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-2xl">
          {selectedPaymentDetails && (
            <div className="space-y-4 min-w-0">
              {/* Header */}
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-zinc-800 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100 dark:border-indigo-900/50 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Transaction #{selectedPaymentDetails.id}
                      </h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                        selectedPaymentDetails.transactionType === "Income"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : selectedPaymentDetails.transactionType === "Expense"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                          : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                      }`}>
                        {selectedPaymentDetails.transactionType}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      {formatPaymentDate(selectedPaymentDetails.date, "dd MMMM yyyy, hh:mm a")}
                    </p>
                  </div>
                </div>
              </div>

              {/* Amount Banner */}
              <div className="bg-slate-50 dark:bg-zinc-800/60 rounded-xl p-3.5 border border-slate-200/60 dark:border-zinc-700/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider block">
                    Amount
                  </span>
                  <span className="text-xl font-black text-slate-900 dark:text-white">
                    {(selectedPaymentDetails as any)?.currency || currency || "PKR"} {(selectedPaymentDetails?.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider block">
                    Mode
                  </span>
                  <span className="inline-block px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 mt-0.5">
                    {selectedPaymentDetails.mode}
                  </span>
                </div>
              </div>

              {/* Transaction Key Details Grid */}
              <div className="grid grid-cols-2 gap-2.5 text-xs min-w-0">
                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">Category</span>
                  <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                    {selectedPaymentDetails.category || "—"}
                  </span>
                </div>

                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">Journal Entry</span>
                  {selectedPaymentDetails.journalEntryNumber ? (
                    <button
                      onClick={() => handleViewJournalEntry(selectedPaymentDetails.journalEntryNumber!)}
                      className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 text-xs sm:text-sm"
                    >
                      {selectedPaymentDetails.journalEntryNumber}
                    </button>
                  ) : (
                    <span className="text-slate-400 dark:text-zinc-500 font-semibold">—</span>
                  )}
                </div>

                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">From Account</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200 text-xs">
                    {selectedPaymentDetails.fromAccount || "—"}
                  </span>
                </div>

                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">To Account</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200 text-xs">
                    {selectedPaymentDetails.toAccount || "—"}
                  </span>
                </div>

                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words [overflow-wrap:anywhere]">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">Ref / TID</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200 font-mono text-xs">
                    {selectedPaymentDetails.reference || "—"}
                  </span>
                </div>

                <div className="p-2.5 bg-slate-50/70 dark:bg-zinc-800/40 rounded-xl border border-slate-100 dark:border-zinc-800 min-w-0 break-words [overflow-wrap:anywhere]">
                  <span className="text-slate-500 dark:text-zinc-400 font-medium block mb-0.5">Invoice</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200 font-mono text-xs">
                    {selectedPaymentDetails.invoice || "—"}
                  </span>
                </div>
              </div>

              {/* Description Section */}
              <div className="space-y-1 pt-1 min-w-0">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Description / Notes
                </span>
                <div className="bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700/80 rounded-xl p-3 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed min-h-[60px] max-h-[160px] overflow-y-auto">
                  {selectedPaymentDetails.description?.trim() ? (
                    selectedPaymentDetails.description
                  ) : (
                    <span className="text-slate-400 dark:text-zinc-500 italic">No description provided for this transaction.</span>
                  )}
                </div>
              </div>

              {/* Modal Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-zinc-800">
                <Button
                  variant="outline"
                  onClick={() => {
                    setOpenDetailsDialog(false);
                    handleDelete(selectedPaymentDetails);
                  }}
                  className="border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setOpenDetailsDialog(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg"
                  >
                    Close
                  </Button>
                  <Button
                    onClick={() => {
                      setOpenDetailsDialog(false);
                      handleEdit(selectedPaymentDetails);
                    }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 shadow-sm"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    Edit Transaction
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}


