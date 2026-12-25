"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Receipt } from "lucide-react";
import { toast } from "sonner";
import { DataTable, FilterBar, KpiGrid, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, saasStatusVariant, useSaasOrgs } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTableState } from "@/hooks";
import { isDemoOrg } from "@/lib/saas/trialStatus";

interface SaasInvoice {
  id: string; orgName: string; amount: number; currency: string;
  status: "paid" | "open" | "uncollectible" | "void"; dueDate: string; createdDate: string; planName: string;
}

const COLUMNS: DataTableColumn<SaasInvoice>[] = [
  { id: "id", header: "Invoice ID", className: "font-mono font-medium", cell: (inv) => inv.id },
  { id: "orgName", header: "Organization", className: "font-semibold", cell: (inv) => inv.orgName },
  { id: "planName", header: "Service Plan", className: "capitalize", cell: (inv) => inv.planName },
  { id: "created", header: "Created", cell: (inv) => inv.createdDate },
  { id: "due", header: "Due Date", cell: (inv) => inv.dueDate },
  { id: "status", header: "Status", cell: (inv) => <Badge variant={saasStatusVariant(inv.status)} className="capitalize">{inv.status}</Badge> },
  { id: "amount", header: "Amount", align: "right", className: "font-bold tabular-nums", cell: (inv) => `$${inv.amount}` },
];

function SaasInvoicesContent() {
  const { organizations, paymentProofs, loading, refreshing, refetch } = useSaasOrgs();
  const table = useTableState<string, string>({ initialPageSize: 10 });
  const [statusFilter, setStatusFilter] = useState("all");

  const invoices = useMemo<SaasInvoice[]>(() => {
    const real: SaasInvoice[] = paymentProofs.map((proof) => {
      const created = new Date(proof.createdAt);
      return {
        id: `INV-${created.getFullYear()}-${1000 + proof.id}`, orgName: proof.organization.name,
        amount: proof.amount, currency: "USD",
        status: proof.status === "approved" ? "paid" : proof.status === "pending" ? "open" : "void",
        dueDate: new Date(created.getTime() + 15 * 86_400_000).toLocaleDateString(),
        createdDate: created.toLocaleDateString(), planName: proof.plan.name,
      };
    });
    const trial: SaasInvoice[] = organizations
      .filter((org) => !isDemoOrg(org) && (org.paymentProofs ?? []).length === 0 && org.status === "trial")
      .map((org) => {
        const created = new Date(org.createdAt);
        return {
          id: `INV-TRIAL-${1000 + org.id}`, orgName: org.name, amount: 0, currency: "USD", status: "paid",
          dueDate: new Date(created.getTime() + 7 * 86_400_000).toLocaleDateString(),
          createdDate: created.toLocaleDateString(), planName: "Free Trial (7 Days)",
        };
      });
    return [...real, ...trial];
  }, [organizations, paymentProofs]);

  const filtered = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    return invoices.filter((inv) =>
      (statusFilter === "all" || inv.status === statusFilter) &&
      (!q || inv.id.toLowerCase().includes(q) || inv.orgName.toLowerCase().includes(q) || inv.planName.toLowerCase().includes(q))
    );
  }, [invoices, table.debouncedSearch, statusFilter]);

  const totalCollected = invoices.filter((i) => i.status === "paid").reduce((a, i) => a + i.amount, 0);
  const pendingAmount = invoices.filter((i) => i.status === "open").reduce((a, i) => a + i.amount, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Platform SaaS Invoices" description="Platform service invoices generated for tenant organizations."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="orange"><Receipt className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
      />

      <KpiGrid
        columns={3} loading={loading && invoices.length === 0}
        items={[
          { id: "collected", title: "Total Collected Revenue", value: `$${totalCollected.toLocaleString("en-US", { minimumFractionDigits: 2 })}`, subtitle: "Successfully settled payments", icon: <CheckCircle2 className="h-5 w-5" />, iconBgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" },
          { id: "pending", title: "Outstanding Balances", value: `$${pendingAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}`, subtitle: "Awaiting client payment", icon: <AlertCircle className="h-5 w-5" />, iconBgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400" },
          { id: "total", title: "Total Invoices Issued", value: invoices.length, subtitle: "Invoices compiled in billing cycle", icon: <FileText className="h-5 w-5" /> },
        ]}
      />

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder="Search invoice, org, or plan..."
        filters={[{ id: "status", value: statusFilter, onChange: (v) => { setStatusFilter(v); table.setPage(1); }, options: [{ value: "all", label: "All Statuses" }, { value: "paid", label: "Paid" }, { value: "open", label: "Open" }, { value: "void", label: "Void" }, { value: "uncollectible", label: "Uncollectible" }] }]}
      />

      <DataTable<SaasInvoice, string>
        data={table.paginate(filtered)} columns={COLUMNS} getRowId={(inv) => inv.id} loading={loading}
        emptyTitle="No invoices match your filters"
        rowActions={(inv) => <Button variant="outline" size="sm" onClick={() => toast.success(`Receipt printed for ${inv.id}`)}>Receipt</Button>}
        pagination={{ page: table.page, totalPages: table.getTotalPages(filtered.length), total: filtered.length, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "invoices" }}
      />
    </div>
  );
}

export default function SaasInvoicesPage() {
  return <SuperAdminGuard><SaasInvoicesContent /></SuperAdminGuard>;
}
