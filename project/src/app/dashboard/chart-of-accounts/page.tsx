"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import { 
  Search, 
  Plus, 
  MoreHorizontal, 
  Edit, 
  Trash2, 
  FileText,
  Table,
  Printer,
  Upload
} from "lucide-react";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { TablePagination } from "@/components/TablePagination";
import { exportRowsToExcel, exportRowsToPDF, exportRowsToPrint } from "@/lib/exportReports";

interface ChartOfAccount {
  id: number;
  code: string;
  accountName: string;
  category: string;
  type: string;
  debitRule: string;
  creditRule: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const ChartOfAccountsPage = () => {
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(50);
  const [isInitialized, setIsInitialized] = useState(false);

  // Dialog states
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<ChartOfAccount | null>(null);

  // Form states
  const [formData, setFormData] = useState({
    code: "",
    accountName: "",
    category: "",
    type: "",
    debitRule: "",
    creditRule: "",
    description: ""
  });

  const categories = ["Asset", "Liability", "Equity", "Expense", "Revenue"];
  const types = {
    Asset: ["Current Asset", "Fixed Asset", "Prepayment"],
    Liability: ["Current Liability", "Non-Current Liability"],
    Equity: ["Equity"],
    Expense: ["Direct Costs", "Overhead", "Depreciation"],
    Revenue: ["Revenue"]
  };

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        ...(searchTerm && { search: searchTerm }),
        ...(categoryFilter && categoryFilter !== "all" && { category: categoryFilter }),
        ...(typeFilter && typeFilter !== "all" && { type: typeFilter })
      });

      const response = await fetch(`/api/chart-of-accounts?${params}`);
      const data = await response.json();

      if (data.success) {
        setAccounts(data.data);
        setTotal(data.total);
      } else {
        toast.error("Failed to fetch accounts");
      }
    } catch (error) {
      console.error("Error fetching accounts:", error);
      toast.error("Failed to fetch accounts");
    } finally {
      setLoading(false);
    }
  };

  const initializeAccounts = async () => {
    try {
      const response = await fetch("/api/chart-of-accounts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "initialize" })
      });

      const data = await response.json();

      if (data.success) {
        toast.success(data.message);
        setIsInitialized(true);
        fetchAccounts();
      } else {
        toast.error(data.error);
      }
    } catch (error) {
      console.error("Error initializing accounts:", error);
      toast.error("Failed to initialize accounts");
    }
  };

  const createAccount = async () => {
    try {
      const response = await fetch("/api/chart-of-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Account created successfully");
        setIsAddDialogOpen(false);
        setFormData({
          code: "",
          accountName: "",
          category: "",
          type: "",
          debitRule: "",
          creditRule: "",
          description: ""
        });
        fetchAccounts();
      } else {
        toast.error(data.error);
      }
    } catch (error) {
      console.error("Error creating account:", error);
      toast.error("Failed to create account");
    }
  };

  const updateAccount = async () => {
    if (!editingAccount) return;

    try {
      const response = await fetch(`/api/chart-of-accounts/${editingAccount.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Account updated successfully");
        setIsEditDialogOpen(false);
        setEditingAccount(null);
        setFormData({
          code: "",
          accountName: "",
          category: "",
          type: "",
          debitRule: "",
          creditRule: "",
          description: ""
        });
        fetchAccounts();
      } else {
        toast.error(data.error);
      }
    } catch (error) {
      console.error("Error updating account:", error);
      toast.error("Failed to update account");
    }
  };

  const deleteAccount = async (id: number) => {
    if (!confirm("Are you sure you want to delete this account?")) return;

    try {
      const response = await fetch(`/api/chart-of-accounts/${id}`, {
        method: "DELETE"
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Account deleted successfully");
        fetchAccounts();
      } else {
        toast.error(data.error);
      }
    } catch (error) {
      console.error("Error deleting account:", error);
      toast.error("Failed to delete account");
    }
  };

  const openEditDialog = (account: ChartOfAccount) => {
    setEditingAccount(account);
    setFormData({
      code: account.code,
      accountName: account.accountName,
      category: account.category,
      type: account.type,
      debitRule: account.debitRule,
      creditRule: account.creditRule,
      description: account.description || ""
    });
    setIsEditDialogOpen(true);
  };

  const getExportData = () => {
    const headers = ["Code", "Account Name", "Category", "Type", "Debit Rule", "Credit Rule", "Description", "Active"];
    const rows = accounts.map((account) => [
      account.code,
      account.accountName,
      account.category,
      account.type,
      account.debitRule,
      account.creditRule,
      account.description || "",
      account.isActive ? "Yes" : "No",
    ]);
    return { headers, rows };
  };

  const exportToExcel = () => {
    const { headers, rows } = getExportData();
    exportRowsToExcel(rows, headers, "chart_of_accounts");
    toast.success("Chart of accounts exported");
  };

  const exportToPDF = async () => {
    const { headers, rows } = getExportData();
    await exportRowsToPDF(rows, headers, "Chart of Accounts", total || accounts.length);
    toast.success("Chart of accounts PDF exported");
  };

  const exportToPrint = () => {
    const { headers, rows } = getExportData();
    exportRowsToPrint(rows, headers, "Chart of Accounts", total || accounts.length);
  };

  useEffect(() => {
    fetchAccounts();
  }, [page, searchTerm, categoryFilter, typeFilter, limit]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 transition-all duration-300 ease-in-out ml-0 lg:ml-0"
    >
      {/* Header */}
      <div className="mb-4 sm:mb-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">
              Chart of Accounts
            </h1>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Manage your company's chart of accounts
            </p>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-2">
            {!isInitialized && (
              <Button onClick={initializeAccounts} variant="outline">
                Initialize Default Accounts
              </Button>
            )}
            <Button onClick={() => setIsAddDialogOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Add Account
            </Button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="mb-3 rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col lg:flex-row gap-3 sm:gap-4 items-start lg:items-center">
            {/* Search */}
            <div className="flex w-full max-w-sm">
              <div className="relative w-full">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Search accounts..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            {/* Category Filter */}
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Type Filter */}
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {categoryFilter && types[categoryFilter as keyof typeof types]?.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Export */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="w-[120px] justify-between bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700">
                  Export
                  <Upload className="ml-2 h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[120px]">
                <DropdownMenuItem onClick={exportToExcel} className="flex items-center gap-2">
                  <Table className="w-4 h-4" />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportToPrint} className="flex items-center gap-2">
                  <Printer className="w-4 h-4" />
                  Print
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportToPDF} className="flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  PDF
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardContent>
      </Card>

      {/* Accounts Table */}
      <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
        <CardContent className="p-0 overflow-x-auto min-w-0">
          {loading ? (
            <div className="text-center py-8 text-sm text-slate-500">Loading...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Code</span>
                      <span className="sm:hidden">Code</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Account Name</span>
                      <span className="sm:hidden">Name</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Category</span>
                      <span className="sm:hidden">Cat</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Type</span>
                      <span className="sm:hidden">Type</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Debit Rule</span>
                      <span className="sm:hidden">Debit</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Credit Rule</span>
                      <span className="sm:hidden">Credit</span>
                    </th>
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Status</span>
                      <span className="sm:hidden">Status</span>
                    </th>
                    <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                      <span className="hidden sm:inline">Actions</span>
                      <span className="sm:hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                  {accounts.map((account) => (
                    <tr key={account.id} className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="p-2 sm:p-3 font-mono">{account.code}</td>
                      <td className="p-2 sm:p-3">
                        <span className="hidden sm:inline">{account.accountName}</span>
                        <span className="sm:hidden">{account.accountName?.substring(0, 12)}...</span>
                      </td>
                      <td className="p-2 sm:p-3">
                        <span className={`px-1 sm:px-2 py-1 rounded-full text-xs ${
                          account.category === "Asset" ? "bg-blue-100 text-blue-800" :
                          account.category === "Liability" ? "bg-red-100 text-red-800" :
                          account.category === "Equity" ? "bg-green-100 text-green-800" :
                          account.category === "Expense" ? "bg-orange-100 text-orange-800" :
                          "bg-purple-100 text-purple-800"
                        }`}>
                          <span className="hidden sm:inline">{account.category}</span>
                          <span className="sm:hidden">{account.category?.substring(0, 4)}</span>
                        </span>
                      </td>
                      <td className="p-2 sm:p-3 text-xs sm:text-sm">
                        <span className="hidden sm:inline">{account.type}</span>
                        <span className="sm:hidden">{account.type?.substring(0, 8)}...</span>
                      </td>
                      <td className="p-2 sm:p-3 text-xs sm:text-sm">
                        <span className="hidden sm:inline">{account.debitRule}</span>
                        <span className="sm:hidden">{account.debitRule?.substring(0, 6)}</span>
                      </td>
                      <td className="p-2 sm:p-3 text-xs sm:text-sm">
                        <span className="hidden sm:inline">{account.creditRule}</span>
                        <span className="sm:hidden">{account.creditRule?.substring(0, 6)}</span>
                      </td>
                      <td className="p-2 sm:p-3">
                        <span className={`px-1 sm:px-2 py-1 rounded-full text-xs ${
                          account.isActive ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                        }`}>
                          <span className="hidden sm:inline">{account.isActive ? "Active" : "Inactive"}</span>
                          <span className="sm:hidden">{account.isActive ? "Active" : "Inactive"}</span>
                        </span>
                      </td>
                      <td className="p-2 sm:p-3 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm">
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEditDialog(account)}>
                              <Edit className="w-4 h-4 mr-2" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem 
                              onClick={() => deleteAccount(account.id)}
                              className="text-red-600"
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <TablePagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / limit))}
            total={total}
            pageSize={limit}
            onPageChange={setPage}
            onPageSizeChange={(s) => typeof s === "number" && setLimit(s)}
            entityName="accounts"
            showAllOption={false}
          />
        </CardContent>
      </Card>

      {/* Add Account Dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle>Add New Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 sm:space-y-4">
            <div>
              <Label htmlFor="code">Account Code</Label>
              <Input
                id="code"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="e.g., 1101"
              />
            </div>
            <div>
              <Label htmlFor="accountName">Account Name</Label>
              <Input
                id="accountName"
                value={formData.accountName}
                onChange={(e) => setFormData({ ...formData, accountName: e.target.value })}
                placeholder="e.g., Cash"
              />
            </div>
            <div>
              <Label htmlFor="category">Category</Label>
              <Select value={formData.category} onValueChange={(value) => setFormData({ ...formData, category: value, type: "" })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <Select value={formData.type} onValueChange={(value) => setFormData({ ...formData, type: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {formData.category && types[formData.category as keyof typeof types]?.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="debitRule">Debit Rule</Label>
              <Select value={formData.debitRule} onValueChange={(value) => setFormData({ ...formData, debitRule: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select debit rule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Increases">Increases</SelectItem>
                  <SelectItem value="Decreases">Decreases</SelectItem>
                  <SelectItem value="No Rule">No Rule</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="creditRule">Credit Rule</Label>
              <Select value={formData.creditRule} onValueChange={(value) => setFormData({ ...formData, creditRule: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select credit rule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Increases">Increases</SelectItem>
                  <SelectItem value="Decreases">Decreases</SelectItem>
                  <SelectItem value="No Rule">No Rule</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Optional description"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={createAccount}>
                Create Account
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Account Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle>Edit Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 sm:space-y-4">
            <div>
              <Label htmlFor="edit-code">Account Code</Label>
              <Input
                id="edit-code"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                placeholder="e.g., 1101"
              />
            </div>
            <div>
              <Label htmlFor="edit-accountName">Account Name</Label>
              <Input
                id="edit-accountName"
                value={formData.accountName}
                onChange={(e) => setFormData({ ...formData, accountName: e.target.value })}
                placeholder="e.g., Cash"
              />
            </div>
            <div>
              <Label htmlFor="edit-category">Category</Label>
              <Select value={formData.category} onValueChange={(value) => setFormData({ ...formData, category: value, type: "" })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-type">Type</Label>
              <Select value={formData.type} onValueChange={(value) => setFormData({ ...formData, type: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {formData.category && types[formData.category as keyof typeof types]?.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-debitRule">Debit Rule</Label>
              <Select value={formData.debitRule} onValueChange={(value) => setFormData({ ...formData, debitRule: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select debit rule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Increases">Increases</SelectItem>
                  <SelectItem value="Decreases">Decreases</SelectItem>
                  <SelectItem value="No Rule">No Rule</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-creditRule">Credit Rule</Label>
              <Select value={formData.creditRule} onValueChange={(value) => setFormData({ ...formData, creditRule: value })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select credit rule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Increases">Increases</SelectItem>
                  <SelectItem value="Decreases">Decreases</SelectItem>
                  <SelectItem value="No Rule">No Rule</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-description">Description</Label>
              <Input
                id="edit-description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Optional description"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={updateAccount}>
                Update Account
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
};

export default ChartOfAccountsPage;
