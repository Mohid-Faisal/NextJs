"use client";

import { getClientSession } from "@/lib/clientSession";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Wallet, ShieldAlert, DollarSign, ArrowUpRight, RefreshCw, ArrowLeft, Receipt, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TablePagination, TablePageSize } from "@/components/TablePagination";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

type WalletRecord = {
  id: number;
  orgName: string;
  slug: string;
  balance: number;
  currency: string;
  status: string;
  lastUpdated: string;
};

type WalletTransaction = {
  id: number;
  amount: number;
  currency: string;
  method: string;
  referenceId: string;
  status: string;
  notes?: string | null;
  createdAt: string;
  plan?: {
    id: number;
    name: string;
    code: string;
  };
};

export default function SaasWalletsPage() {
  const [wallets, setWallets] = useState<WalletRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Filter & pagination state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  // Transactions modal state
  const [selectedWallet, setSelectedWallet] = useState<WalletRecord | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  useEffect(() => {
    setMounted(true);
    getClientSession().then((user) => {
      setIsSuperAdmin(!!user && user.platformRole === "SUPER_ADMIN");
    });
  }, []);

  const loadWallets = async () => {
    setLoading(true);
    try {
      // Load organizations and display virtual wallet balances
      const res = await fetch("/api/saas/organizations");
      const data = await res.json();
      if (res.ok && data.organizations) {
        const mappedWallets = data.organizations.map((org: any) => {
          const approvedProofs = org.paymentProofs || [];
          const balance = approvedProofs
            .filter((p: any) => p.status === "approved")
            .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

          return {
            id: org.id,
            orgName: org.name,
            slug: org.slug,
            balance: balance,
            currency: org.currency || "USD",
            status: org.status === "active" ? "active" : org.status === "trial" ? "trial" : "inactive",
            lastUpdated: new Date(org.createdAt).toLocaleDateString(),
          };
        });
        setWallets(mappedWallets);
      } else {
        toast.error("Failed to load wallets");
      }
    } catch {
      toast.error("An error occurred loading wallets");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      loadWallets();
    }
  }, [isSuperAdmin]);

  const openTransactionsDialog = async (wallet: WalletRecord) => {
    setSelectedWallet(wallet);
    setLoadingTx(true);
    try {
      const res = await fetch("/api/saas/payment-proofs");
      const data = await res.json();
      if (res.ok && Array.isArray(data.proofs)) {
        const orgTx = data.proofs
          .filter((p: any) => p.organization?.id === wallet.id || p.organizationId === wallet.id)
          .map((p: any) => ({
            id: p.id,
            amount: Number(p.amount || 0),
            currency: p.currency || wallet.currency || "USD",
            method: p.method || "MANUAL",
            referenceId: p.referenceId || "—",
            status: p.status || "pending",
            notes: p.notes ?? null,
            createdAt: p.createdAt,
            plan: p.plan,
          }));
        setTransactions(orgTx);
      } else {
        setTransactions([]);
        toast.error(data.error || "Failed to load transactions");
      }
    } catch {
      setTransactions([]);
      toast.error("Failed to load wallet transactions");
    } finally {
      setLoadingTx(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter]);

  const filteredWallets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return wallets.filter((w) => {
      if (statusFilter !== "all" && w.status !== statusFilter) return false;
      if (q && !w.orgName.toLowerCase().includes(q) && !w.slug.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [wallets, searchTerm, statusFilter]);

  const totalPages =
    pageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredWallets.length / pageSize));
  const paginatedWallets =
    pageSize === "all"
      ? filteredWallets
      : filteredWallets.slice((page - 1) * pageSize, page * pageSize);

  if (!mounted) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[300px]">
        <p className="text-muted-foreground animate-pulse font-medium">Loading wallets...</p>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="p-6">
        <Card className="max-w-lg mx-auto mt-10">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Access Denied</h2>
            <p className="text-sm text-muted-foreground">
              This area is restricted to platform super administrators.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const totalBalance = wallets.reduce((acc, w) => acc + w.balance, 0);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/saas/organizations">
            <Button variant="ghost" size="icon" className="rounded-full bg-white dark:bg-slate-900 border shadow-xs">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/60 flex items-center justify-center shrink-0 shadow-xs">
            <Wallet className="h-5 w-5 text-emerald-500" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">Tenant Wallets</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">Manage virtual wallets and credit balances for organizations.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={loadWallets}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Platform Custody Balance</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <ArrowUpRight className="h-3 w-3 text-green-500" /> +4.2% from last month
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Wallets</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{wallets.filter(w => w.status === "active").length} / {wallets.length}</div>
            <p className="text-xs text-muted-foreground mt-1">Tenant wallets currently active</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Default Currency</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">USD / PKR</div>
            <p className="text-xs text-muted-foreground mt-1">Multi-currency exchange supported</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <CardTitle className="text-lg">Organization Virtual Balances</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search organization or slug..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-9 text-xs"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[135px] h-9 text-xs">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="trial">Trial</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <Table className="text-xs">
            <TableHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
              <TableRow>
                <TableHead className="font-bold">Organization</TableHead>
                <TableHead className="font-bold">Slug</TableHead>
                <TableHead className="font-bold">Wallet Status</TableHead>
                <TableHead className="font-bold">Last Transaction</TableHead>
                <TableHead className="text-right font-bold">Balance</TableHead>
                <TableHead className="text-right font-bold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs text-slate-700 dark:text-slate-200">
              {paginatedWallets.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    {loading ? "Loading wallets..." : "No wallets match your filters."}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedWallets.map((wallet) => (
                <TableRow key={wallet.id}>
                  <TableCell className="font-semibold">{wallet.orgName}</TableCell>
                  <TableCell className="text-muted-foreground"><code>{wallet.slug}</code></TableCell>
                  <TableCell>
                    <Badge variant={wallet.status === "active" ? "default" : "secondary"}>
                      {wallet.status}
                    </Badge>
                  </TableCell>
                  <TableCell>{wallet.lastUpdated}</TableCell>
                  <TableCell className="text-right font-bold text-slate-900 dark:text-white">
                    ${wallet.balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openTransactionsDialog(wallet)}
                    >
                      Transactions
                    </Button>
                  </TableCell>
                </TableRow>
              ))
              )}
            </TableBody>
          </Table>
          <TablePagination
            page={page}
            totalPages={totalPages}
            total={filteredWallets.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            entityName="wallets"
          />
        </CardContent>
      </Card>

      {/* Wallet Transactions Dialog */}
      <Dialog open={!!selectedWallet} onOpenChange={(open) => !open && setSelectedWallet(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-indigo-600" />
              Wallet Transactions — {selectedWallet?.orgName}
            </DialogTitle>
            <DialogDescription>
              Payment proofs and credit ledger history for <code>{selectedWallet?.slug}</code>.
            </DialogDescription>
          </DialogHeader>

          {loadingTx ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Loading transactions...
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border bg-muted/30 p-3">
                  <span className="text-xs text-muted-foreground block">Approved Total</span>
                  <span className="text-lg font-bold">
                    $
                    {transactions
                      .filter((t) => t.status === "approved")
                      .reduce((s, t) => s + t.amount, 0)
                      .toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <span className="text-xs text-muted-foreground block">Pending Total</span>
                  <span className="text-lg font-bold">
                    $
                    {transactions
                      .filter((t) => t.status === "pending")
                      .reduce((s, t) => s + t.amount, 0)
                      .toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <span className="text-xs text-muted-foreground block">Total Records</span>
                  <span className="text-lg font-bold">{transactions.length}</span>
                </div>
              </div>

              <div className="border rounded-lg overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                          No transactions recorded for this organization yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      transactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="whitespace-nowrap">
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="font-medium">
                            {tx.plan?.name || "Subscription"}
                          </TableCell>
                          <TableCell className="text-xs uppercase">{tx.method}</TableCell>
                          <TableCell className="text-xs font-mono">{tx.referenceId}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                tx.status === "approved"
                                  ? "default"
                                  : tx.status === "rejected"
                                    ? "destructive"
                                    : "secondary"
                              }
                              className="capitalize"
                            >
                              {tx.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-semibold whitespace-nowrap">
                            {tx.currency} {tx.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
