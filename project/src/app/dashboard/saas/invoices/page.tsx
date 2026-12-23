"use client";

import { getClientSession } from "@/lib/clientSession";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Receipt, ShieldAlert, FileText, CheckCircle2, AlertCircle, RefreshCw, ArrowLeft, Search } from "lucide-react";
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
import { toast } from "sonner";

type SaaSInvoice = {
  id: string;
  orgName: string;
  amount: number;
  currency: string;
  status: "paid" | "open" | "uncollectible" | "void";
  dueDate: string;
  createdDate: string;
  planName: string;
};

export default function SaasInvoicesPage() {
  const [invoices, setInvoices] = useState<SaaSInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  useEffect(() => {
    setMounted(true);
    getClientSession().then((user) => {
      setIsSuperAdmin(!!user && user.platformRole === "SUPER_ADMIN");
    });
  }, []);

  const loadInvoices = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/saas/organizations");
      const data = await res.json();
      if (res.ok && data.organizations) {
        // 1. Get real invoices from database PaymentProofs
        const realInvoices = (data.paymentProofs || []).map((proof: any) => ({
          id: `INV-${new Date(proof.createdAt).getFullYear()}-${1000 + proof.id}`,
          orgName: proof.organization.name,
          amount: proof.amount,
          currency: "USD",
          status: proof.status === "approved" ? "paid" : proof.status === "pending" ? "open" : "void",
          dueDate: new Date(new Date(proof.createdAt).setDate(new Date(proof.createdAt).getDate() + 15)).toLocaleDateString(),
          createdDate: new Date(proof.createdAt).toLocaleDateString(),
          planName: proof.plan.name,
        }));

        // 2. Generate trial/free invoices for orgs with no payment proofs
        const trialInvoices: SaaSInvoice[] = [];
        data.organizations.forEach((org: any) => {
          const isDemo = org.id === 1 || org.slug === "pss-demo" || org.name?.toLowerCase().includes("demo");
          if (isDemo) return;
          const hasProofs = (org.paymentProofs || []).length > 0;
          if (!hasProofs && org.status === "trial") {
            trialInvoices.push({
              id: `INV-TRIAL-${1000 + org.id}`,
              orgName: org.name,
              amount: 0,
              currency: "USD",
              status: "paid",
              dueDate: new Date(new Date(org.createdAt).setDate(new Date(org.createdAt).getDate() + 7)).toLocaleDateString(),
              createdDate: new Date(org.createdAt).toLocaleDateString(),
              planName: "Free Trial (7 Days)",
            });
          }
        });

        // Combine both
        setInvoices([...realInvoices, ...trialInvoices]);
      } else {
        toast.error("Failed to load invoices");
      }
    } catch {
      toast.error("An error occurred loading invoices");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      loadInvoices();
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter]);

  const filteredInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (
        q &&
        !inv.id.toLowerCase().includes(q) &&
        !inv.orgName.toLowerCase().includes(q) &&
        !inv.planName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [invoices, searchTerm, statusFilter]);

  const totalPages =
    pageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const paginatedInvoices =
    pageSize === "all"
      ? filteredInvoices
      : filteredInvoices.slice((page - 1) * pageSize, page * pageSize);

  if (!mounted) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[300px]">
        <p className="text-muted-foreground animate-pulse font-medium">Loading invoices...</p>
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

  const invoiceVariant = (status: string) => {
    switch (status) {
      case "paid":
        return "default";
      case "open":
        return "secondary";
      case "void":
        return "destructive";
      default:
        return "outline";
    }
  };

  const totalCollected = invoices
    .filter(i => i.status === "paid")
    .reduce((acc, i) => acc + i.amount, 0);

  const pendingAmount = invoices
    .filter(i => i.status === "open")
    .reduce((acc, i) => acc + i.amount, 0);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/saas/organizations">
            <Button variant="ghost" size="icon" className="rounded-full bg-white dark:bg-slate-900 border shadow-xs">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-900/60 flex items-center justify-center shrink-0 shadow-xs">
            <Receipt className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">Platform SaaS Invoices</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">Platform service invoices generated for tenant organizations.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={loadInvoices}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Collected Revenue</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalCollected.toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground mt-1">Successfully settled payments</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Outstanding Balances</CardTitle>
            <AlertCircle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${pendingAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground mt-1">Awaiting client payment</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Invoices Issued</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{invoices.length}</div>
            <p className="text-xs text-muted-foreground mt-1">Invoices compiled in billing cycle</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <CardTitle className="text-lg">Invoices Registry</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search invoice, org, or plan..."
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
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="void">Void</SelectItem>
                <SelectItem value="uncollectible">Uncollectible</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <Table className="text-xs">
            <TableHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
              <TableRow>
                <TableHead className="font-bold">Invoice ID</TableHead>
                <TableHead className="font-bold">Organization</TableHead>
                <TableHead className="font-bold">Service Plan</TableHead>
                <TableHead className="font-bold">Created</TableHead>
                <TableHead className="font-bold">Due Date</TableHead>
                <TableHead className="font-bold">Status</TableHead>
                <TableHead className="text-right font-bold">Amount</TableHead>
                <TableHead className="text-right font-bold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs text-slate-700 dark:text-slate-200">
              {paginatedInvoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                    {loading ? "Loading invoices..." : "No invoices match your filters."}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedInvoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono font-medium">{inv.id}</TableCell>
                  <TableCell className="font-semibold">{inv.orgName}</TableCell>
                  <TableCell className="capitalize">{inv.planName}</TableCell>
                  <TableCell>{inv.createdDate}</TableCell>
                  <TableCell>{inv.dueDate}</TableCell>
                  <TableCell>
                    <Badge variant={invoiceVariant(inv.status)} className="capitalize">
                      {inv.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-bold">${inv.amount}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" onClick={() => toast.success(`Receipt printed for ${inv.id}`)}>
                      Receipt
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
            total={filteredInvoices.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            entityName="invoices"
          />
        </CardContent>
      </Card>
    </div>
  );
}
