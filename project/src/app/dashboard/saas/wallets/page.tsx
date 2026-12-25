"use client";

import { useMemo, useState } from "react";
import { DollarSign, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { DataTable, FilterBar, KpiGrid, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, saasStatusVariant, useSaasOrgs, type SaasPaymentProofRecord } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTableState } from "@/hooks";

interface WalletRecord { id: number; orgName: string; slug: string; balance: number; currency: string; status: string; lastUpdated: string; }
interface WalletTx { id: number; amount: number; currency: string; method: string; referenceId: string; status: string; createdAt: string; planName: string; }

const WALLET_COLUMNS: DataTableColumn<WalletRecord>[] = [
  { id: "orgName", header: "Organization", className: "font-semibold", cell: (w) => w.orgName },
  { id: "slug", header: "Slug", className: "text-muted-foreground font-mono text-xs", cell: (w) => w.slug },
  { id: "status", header: "Wallet Status", cell: (w) => <Badge variant={w.status === "active" ? "default" : "secondary"} className="capitalize">{w.status}</Badge> },
  { id: "lastUpdated", header: "Last Transaction", cell: (w) => w.lastUpdated },
  { id: "balance", header: "Balance", align: "right", className: "font-bold tabular-nums", cell: (w) => `$${w.balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
];

const TX_COLUMNS: DataTableColumn<WalletTx>[] = [
  { id: "date", header: "Date", className: "whitespace-nowrap", cell: (t) => new Date(t.createdAt).toLocaleDateString() },
  { id: "plan", header: "Plan", cell: (t) => t.planName },
  { id: "method", header: "Method", className: "text-xs uppercase", cell: (t) => t.method },
  { id: "ref", header: "Reference", className: "font-mono text-xs", cell: (t) => t.referenceId },
  { id: "status", header: "Status", cell: (t) => <Badge variant={saasStatusVariant(t.status)} className="capitalize">{t.status}</Badge> },
  { id: "amount", header: "Amount", align: "right", className: "font-semibold whitespace-nowrap tabular-nums", cell: (t) => `${t.currency} ${t.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
];

function SaasWalletsContent() {
  const { organizations: orgs, loading, refreshing, refetch } = useSaasOrgs();
  const table = useTableState<string, number>({ initialPageSize: 10 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedWallet, setSelectedWallet] = useState<WalletRecord | null>(null);
  const [transactions, setTransactions] = useState<WalletTx[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  const wallets = useMemo<WalletRecord[]>(() => orgs.map((org) => ({
    id: org.id, orgName: org.name, slug: org.slug,
    balance: (org.paymentProofs ?? []).filter((p) => p.status === "approved").reduce((s, p) => s + Number(p.amount || 0), 0),
    currency: org.currency || "USD",
    status: org.status === "active" ? "active" : org.status === "trial" ? "trial" : "inactive",
    lastUpdated: new Date(org.createdAt).toLocaleDateString(),
  })), [orgs]);

  const filtered = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    return wallets.filter((w) =>
      (statusFilter === "all" || w.status === statusFilter) &&
      (!q || w.orgName.toLowerCase().includes(q) || w.slug.toLowerCase().includes(q))
    );
  }, [wallets, table.debouncedSearch, statusFilter]);

  const openTransactions = async (wallet: WalletRecord) => {
    setSelectedWallet(wallet);
    setLoadingTx(true);
    try {
      const res = await fetch("/api/saas/payment-proofs");
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.proofs)) {
        const proofs = data.proofs as SaasPaymentProofRecord[];
        setTransactions(proofs
          .filter((p) => p.organization?.id === wallet.id || p.organizationId === wallet.id)
          .map((p) => ({
            id: p.id, amount: Number(p.amount || 0), currency: p.currency || wallet.currency || "USD",
            method: p.method || "MANUAL", referenceId: p.referenceId || "—", status: p.status || "pending",
            createdAt: p.createdAt, planName: p.plan?.name || "Subscription",
          }))
        );
      } else { setTransactions([]); toast.error(data.error || "Failed to load transactions"); }
    } catch { setTransactions([]); toast.error("Failed to load wallet transactions"); }
    finally { setLoadingTx(false); }
  };

  const totalBalance = wallets.reduce((a, w) => a + w.balance, 0);
  const approvedTx = transactions.filter((t) => t.status === "approved").reduce((s, t) => s + t.amount, 0);
  const pendingTx = transactions.filter((t) => t.status === "pending").reduce((s, t) => s + t.amount, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tenant Wallets" description="Manage virtual wallets and credit balances for organizations."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="emerald"><Wallet className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
      />

      <KpiGrid
        columns={3} loading={loading && orgs.length === 0}
        items={[
          { id: "custody", title: "Total Platform Custody Balance", value: `$${totalBalance.toLocaleString("en-US", { minimumFractionDigits: 2 })}`, subtitle: "Approved tenant wallet credits", icon: <DollarSign className="h-5 w-5" /> },
          { id: "active", title: "Active Wallets", value: `${wallets.filter((w) => w.status === "active").length} / ${wallets.length}`, subtitle: "Tenant wallets currently active", icon: <Wallet className="h-5 w-5" /> },
          { id: "currency", title: "Default Currency", value: "USD / PKR", subtitle: "Multi-currency exchange supported", icon: <DollarSign className="h-5 w-5" /> },
        ]}
      />

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder="Search organization or slug..."
        filters={[{ id: "status", value: statusFilter, onChange: (v) => { setStatusFilter(v); table.setPage(1); }, options: [{ value: "all", label: "All Statuses" }, { value: "active", label: "Active" }, { value: "trial", label: "Trial" }, { value: "inactive", label: "Inactive" }] }]}
      />

      <DataTable
        data={table.paginate(filtered)} columns={WALLET_COLUMNS} getRowId={(w) => w.id} loading={loading}
        emptyTitle="No wallets match your filters"
        rowActions={(wallet) => <Button variant="outline" size="sm" onClick={() => void openTransactions(wallet)}>Transactions</Button>}
        pagination={{ page: table.page, totalPages: table.getTotalPages(filtered.length), total: filtered.length, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "wallets" }}
      />

      <Dialog open={Boolean(selectedWallet)} onOpenChange={(o) => !o && setSelectedWallet(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Receipt className="h-5 w-5 text-indigo-600" />Wallet Transactions — {selectedWallet?.orgName}</DialogTitle>
            <DialogDescription>Payment proofs and credit ledger history for <code>{selectedWallet?.slug}</code>.</DialogDescription>
          </DialogHeader>
          <KpiGrid columns={3} className="mb-2" items={[
            { id: "approved", title: "Approved Total", value: `$${approvedTx.toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
            { id: "pending", title: "Pending Total", value: `$${pendingTx.toLocaleString("en-US", { minimumFractionDigits: 2 })}` },
            { id: "count", title: "Total Records", value: transactions.length },
          ]} />
          <DataTable data={transactions} columns={TX_COLUMNS} getRowId={(t) => t.id} loading={loadingTx} skeletonRows={4} emptyTitle="No transactions recorded for this organization yet." />
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SaasWalletsPage() {
  return <SuperAdminGuard><SaasWalletsContent /></SuperAdminGuard>;
}
