"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  User, 
  Search, 
  Wallet,
  Table,
  ArrowUpDown,
  ArrowUp,
  Printer,
  FileText,
  Briefcase,
  Upload
} from "lucide-react";
import { useRouter } from "next/navigation";
import { TablePagination, TablePageSize } from "@/components/TablePagination";
import { printReport } from "@/lib/reportPrint";
import { ReportBackButton } from "@/components/ReportBackButton";

type Vendor = {
  id: number;
  CompanyName: string;
  PersonName: string;
  currentBalance: number;
  creditLimit: number;
};

type BalanceFilter = "withBalance" | "positive" | "negative" | "zero" | "all";
type SortField = "id" | "companyName" | "balance";
type SortOrder = "asc" | "desc";

export default function VendorBalancesPage() {
  const router = useRouter();
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [filteredVendors, setFilteredVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>("withBalance");
  const [sortField, setSortField] = useState<SortField>("balance");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  useEffect(() => {
    fetchVendors();
  }, []);

  useEffect(() => {
    filterAndSortVendors();
    setPage(1);
  }, [vendors, searchTerm, balanceFilter, sortField, sortOrder]);

  const fetchVendors = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/vendors?limit=all');
      const data = await response.json();
      
      if (response.ok) {
        // API returns { vendors: [...], total: ... }
        const vendorsArray = Array.isArray(data.vendors) ? data.vendors : (Array.isArray(data) ? data : []);
        setVendors(vendorsArray);
      } else {
        setVendors([]);
      }
    } catch (error) {
      console.error("Error fetching vendors:", error);
      setVendors([]);
    } finally {
      setLoading(false);
    }
  };

  const filterAndSortVendors = () => {
    if (!Array.isArray(vendors)) {
      setFilteredVendors([]);
      return;
    }
    let filtered = [...vendors];

    // Apply balance filter (defaults to only vendors with non-zero balances)
    if (balanceFilter === "withBalance") {
      filtered = filtered.filter((v) => Number(v.currentBalance || 0) !== 0);
    } else if (balanceFilter === "positive") {
      filtered = filtered.filter((v) => Number(v.currentBalance || 0) > 0);
    } else if (balanceFilter === "negative") {
      filtered = filtered.filter((v) => Number(v.currentBalance || 0) < 0);
    } else if (balanceFilter === "zero") {
      filtered = filtered.filter((v) => Number(v.currentBalance || 0) === 0);
    }

    // Apply search filter
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(v => 
        (v.CompanyName || "").toLowerCase().includes(q) ||
        v.PersonName?.toLowerCase().includes(q) ||
        v.id.toString().includes(searchTerm)
      );
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let aValue: any, bValue: any;
      
      switch (sortField) {
        case "id":
          aValue = a.id;
          bValue = b.id;
          break;
        case "companyName":
          aValue = (a.CompanyName || "").toLowerCase();
          bValue = (b.CompanyName || "").toLowerCase();
          break;
        case "balance":
          aValue = Number(a.currentBalance || 0);
          bValue = Number(b.currentBalance || 0);
          break;
        default:
          return 0;
      }

      if (aValue < bValue) return sortOrder === "asc" ? -1 : 1;
      if (aValue > bValue) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    setFilteredVendors(filtered);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="ml-2 h-4 w-4" />;
    return sortOrder === "asc" ? "↑" : "↓";
  };

  const totalBalance = Array.isArray(filteredVendors) ? filteredVendors.reduce((sum, v) => sum + Number(v.currentBalance || 0), 0) : 0;
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredVendors.length / pageSize));
  const paginatedVendors =
    pageSize === "all"
      ? filteredVendors
      : filteredVendors.slice((page - 1) * pageSize, page * pageSize);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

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

  const exportToPrint = async (data: any[], headers: string[], title: string) => {
    await printReport({
      title,
      headers,
      rows: data,
      rightAlignColumns: [3, 4],
      summaryItems: [
        { label: "Total Vendors", value: filteredVendors.length },
        {
          label: "Total Balance",
          value: totalBalance.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        },
      ],
    });
  };

  const exportToPDF = async (data: any[], headers: string[], title: string) => {
    setIsGeneratingPDF(true);
    try {
      const { Document, Page, Text, View, StyleSheet, pdf } = await import('@react-pdf/renderer');
      
      const styles = StyleSheet.create({
        page: {
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          padding: 30,
        },
        table: {
          width: 'auto',
          borderStyle: 'solid',
          borderWidth: 1,
          borderRightWidth: 0,
          borderBottomWidth: 0,
        },
        tableRow: {
          flexDirection: 'row',
        },
        tableColHeader: {
          width: '20%',
          borderStyle: 'solid',
          borderWidth: 1,
          backgroundColor: '#4a5568',
          padding: 8,
        },
        tableCol: {
          width: '20%',
          borderStyle: 'solid',
          borderWidth: 1,
          padding: 6,
        },
        tableCellHeader: {
          fontSize: 9,
          fontWeight: 'bold',
          color: '#ffffff',
        },
        tableCell: {
          fontSize: 9,
          color: '#2d3748',
        },
      });

      const MyDocument = () => (
        <Document>
          <Page size="A4" style={styles.page}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 20 }}>{title}</Text>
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

  const handleExportExcel = () => {
    const headers = ["Vendor ID", "Company Name", "Contact Person", "Balance", "Credit Limit"];
    const data = filteredVendors.map(v => [
      v.id,
      v.CompanyName,
      v.PersonName || "-",
      Number(v.currentBalance || 0).toLocaleString("en-US"),
      Number(v.creditLimit || 0).toLocaleString("en-US")
    ]);
    exportToExcel(data, headers, 'vendor_balances');
  };

  const handleExportPrint = async () => {
    const headers = ["Vendor ID", "Company Name", "Contact Person", "Balance", "Credit Limit"];
    const data = filteredVendors.map(v => [
      v.id,
      v.CompanyName,
      v.PersonName || "-",
      Number(v.currentBalance || 0).toLocaleString("en-US"),
      Number(v.creditLimit || 0).toLocaleString("en-US")
    ]);
    await exportToPrint(data, headers, 'Vendor Balances Report');
  };

  const handleExportPDF = () => {
    const headers = ["Vendor ID", "Company Name", "Contact Person", "Balance", "Credit Limit"];
    const data = filteredVendors.map(v => [
      v.id,
      v.CompanyName,
      v.PersonName || "-",
      Number(v.currentBalance || 0).toLocaleString("en-US"),
      Number(v.creditLimit || 0).toLocaleString("en-US")
    ]);
    exportToPDF(data, headers, 'Vendor Balances Report');
  };

  return (
    <div className="w-full min-h-full p-3 sm:p-4 lg:p-5 bg-white dark:bg-zinc-900">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-3.5 gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            <ReportBackButton />
            <Briefcase className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />
            Vendor Balances Report
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            View vendors with current account balances
          </p>
          <p className="text-sm text-blue-600 dark:text-blue-400 mt-1 font-medium">
            {balanceFilter === "withBalance"
              ? "Showing vendors with non-zero balances"
              : balanceFilter === "positive"
              ? "Showing vendors with positive balances (> 0)"
              : balanceFilter === "negative"
              ? "Showing vendors with negative balances (< 0)"
              : balanceFilter === "zero"
              ? "Showing vendors with zero balances (0)"
              : "Showing current balances for all vendors"}
          </p>
        </div>

        {/* Read-only stats tabs on the top right */}
        <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
          <div className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[130px] bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 shadow-sm border border-gray-150/40">
            <span className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-300">
              {filteredVendors.length}
            </span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">
              Total Vendors
            </span>
          </div>
          <div className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[130px] bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-150/40">
            <span className="text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-300">
              {totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">
              Total Balance
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-3.5 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        {/* Left side - Search bar & Balance filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4.5 h-4.5" />
            <Input
              placeholder="Search vendors..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-sm rounded-lg"
            />
          </div>

          <Select
            value={balanceFilter}
            onValueChange={(value) => setBalanceFilter(value as BalanceFilter)}
          >
            <SelectTrigger className="w-full sm:w-[200px] text-sm rounded-lg bg-white dark:bg-zinc-900">
              <SelectValue placeholder="Filter by balance" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="withBalance">With Balance</SelectItem>
              <SelectItem value="positive">Positive Balance (&gt; 0)</SelectItem>
              <SelectItem value="negative">Negative Balance (&lt; 0)</SelectItem>
              <SelectItem value="zero">Zero Balance (0)</SelectItem>
              <SelectItem value="all">All Vendors</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Export Button */}
        <div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="w-[110px] justify-between bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 text-xs font-semibold">
                Export
                <Upload className="ml-2 h-4 w-4" />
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
        </div>
      </div>

      {/* Vendors Table */}
      <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
        <CardContent className="p-0 overflow-x-auto min-w-0">
          {loading ? (
            <div className="text-center py-10 text-sm text-slate-500">Loading...</div>
          ) : filteredVendors.length === 0 ? (
            <div className="text-center py-10 text-sm text-slate-400">
              {balanceFilter === "withBalance" && !searchTerm
                ? "No vendors with non-zero balances found."
                : "No vendors found."}
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                    <button
                      onClick={() => handleSort("id")}
                      className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer"
                    >
                      <span>Vendor ID</span>
                      {getSortIcon("id")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                    <button
                      onClick={() => handleSort("companyName")}
                      className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer"
                    >
                      <span>Company Name</span>
                      {getSortIcon("companyName")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Contact Person</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                    <button
                      onClick={() => handleSort("balance")}
                      className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer ml-auto"
                    >
                      <span>Balance</span>
                      {getSortIcon("balance")}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Credit Limit</th>
                  <th className="py-2.5 px-3 text-center font-bold whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                {paginatedVendors.map((vendor) => (
                  <tr key={vendor.id} className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors">
                    <td className="py-2.5 px-3 whitespace-nowrap">{vendor.id}</td>
                    <td className="py-2.5 px-3 font-medium">{vendor.CompanyName}</td>
                    <td className="py-2.5 px-3">{vendor.PersonName || "-"}</td>
                    <td className="py-2.5 px-3 text-right font-medium whitespace-nowrap">
                      <span
                        className={
                          vendor.currentBalance > 0
                            ? "text-red-600 dark:text-red-400"
                            : vendor.currentBalance < 0
                            ? "text-green-600 dark:text-green-400"
                            : "text-slate-600 dark:text-slate-400"
                        }
                      >
                        {Number(vendor.currentBalance || 0).toLocaleString("en-US")}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {Number(vendor.creditLimit || 0).toLocaleString("en-US")}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => router.push(`/dashboard/accounts/transactions/vendor/${vendor.id}`)}
                      >
                        View Transactions
                      </Button>
                    </td>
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
        total={filteredVendors.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        entityName="vendors"
      />
    </div>
  );
}
