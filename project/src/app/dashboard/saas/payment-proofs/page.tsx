"use client";

import { useMemo, useState } from "react";
import { Calendar, Check, ExternalLink, Landmark, MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import { DataTable, FilterBar, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, formatPaymentMethod, saasJsonRequest, saasStatusVariant, type SaasPaymentProofRecord } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApiQuery, useTableState } from "@/hooks";

const EMPTY_PROOFS: SaasPaymentProofRecord[] = [];

const COLUMNS: DataTableColumn<SaasPaymentProofRecord>[] = [
  { id: "org", header: "Organization", cell: (p) => <div><div className="font-semibold">{p.organization.name}</div><div className="text-xs text-muted-foreground font-mono">@{p.organization.slug}</div></div> },
  { id: "plan", header: "Requested Plan", className: "capitalize font-medium", cell: (p) => p.plan.name },
  { id: "amount", header: "Amount Paid", className: "font-mono whitespace-nowrap", cell: (p) => `${p.currency || "PKR"} ${p.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
  {
    id: "amountPkr", header: "Amount (PKR)", className: "font-mono whitespace-nowrap",
    cell: (p) => {
      const pkr = p.amountPkr || (p.currency === "PKR" ? p.amount : 0);
      return `PKR ${pkr > 0 ? pkr.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}`;
    },
  },
  { id: "method", header: "Method", cell: (p) => formatPaymentMethod(p.method || "") },
  { id: "ref", header: "Reference ID", className: "font-mono text-xs font-semibold", cell: (p) => p.referenceId || "—" },
  { id: "submitted", header: "Submitted Date", className: "text-xs text-muted-foreground whitespace-nowrap", cell: (p) => <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(p.createdAt).toLocaleDateString()}</span> },
  {
    id: "receipt", header: "Receipt",
    cell: (p) => p.receiptUrl
      ? <a href={p.receiptUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1 text-xs font-semibold">View <ExternalLink className="h-3 w-3" /></a>
      : <span className="text-xs text-muted-foreground italic">No image</span>,
  },
  { id: "status", header: "Status", cell: (p) => <Badge variant={saasStatusVariant(p.status)} className="capitalize">{p.status}</Badge> },
];

function SaasPaymentProofsContent() {
  const { data, setData, loading, refreshing, refetch } = useApiQuery<SaasPaymentProofRecord[], { proofs?: SaasPaymentProofRecord[] }>(
    "/api/saas/payment-proofs", undefined, { initialData: EMPTY_PROOFS, select: (r) => r.proofs ?? [], toastError: "Failed to load payment proofs" }
  );
  const proofs = data ?? EMPTY_PROOFS;
  const table = useTableState<string, number>({ initialPageSize: 10 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [busyId, setBusyId] = useState<number | null>(null);

  const methodOptions = useMemo(() => {
    const methods = Array.from(new Set(proofs.map((p) => (p.method || "").toUpperCase()).filter(Boolean))).sort();
    return [{ value: "all", label: "All Methods" }, ...methods.map((m) => ({ value: m, label: formatPaymentMethod(m) }))];
  }, [proofs]);

  const filtered = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    return proofs.filter((p) =>
      (statusFilter === "all" || p.status === statusFilter) &&
      (methodFilter === "all" || (p.method || "").toUpperCase() === methodFilter) &&
      (!q || p.organization.name.toLowerCase().includes(q) || (p.organization.slug || "").toLowerCase().includes(q) || p.plan.name.toLowerCase().includes(q) || (p.referenceId || "").toLowerCase().includes(q) || (p.method || "").toLowerCase().includes(q))
    );
  }, [proofs, table.debouncedSearch, statusFilter, methodFilter]);

  const handleReview = async (proof: SaasPaymentProofRecord, decision: "approved" | "rejected") => {
    let payload: Record<string, unknown>;
    let successMsg: string;
    if (decision === "approved") {
      const input = window.prompt(`Approve payment for "${proof.organization.name}"?\nEnter number of months to activate subscription:`, "1");
      if (input === null) return;
      const months = parseInt(input, 10);
      if (Number.isNaN(months) || months <= 0) return void toast.error("Please enter a valid number of months.");
      payload = { status: "approved", months, notes: `Approved by admin for ${months} month(s).` };
      successMsg = `Payment proof approved! Organization active for ${months} month(s).`;
    } else {
      const notes = window.prompt(`Reject payment for "${proof.organization.name}"?\nEnter rejection reason/notes:`, "Invalid payment reference or missing receipt image.");
      if (notes === null) return;
      payload = { status: "rejected", notes };
      successMsg = "Payment proof rejected.";
    }
    setBusyId(proof.id);
    const json = await saasJsonRequest<{ proof?: { notes?: string } }>(`/api/saas/payment-proofs/${proof.id}`, "PATCH", payload, `Failed to ${decision} payment`);
    setBusyId(null);
    if (json) {
      toast.success(successMsg);
      setData((prev) => (prev ?? EMPTY_PROOFS).map((p) => (p.id === proof.id ? { ...p, status: decision, notes: json.proof?.notes ?? p.notes } : p)));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payments" description="Review and approve manual subscription payments from tenants."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="violet"><Landmark className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
      />

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder="Search org, plan, or reference..."
        filters={[
          { id: "status", value: statusFilter, onChange: (v) => { setStatusFilter(v); table.setPage(1); }, options: [{ value: "all", label: "All Statuses" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }] },
          { id: "method", value: methodFilter, onChange: (v) => { setMethodFilter(v); table.setPage(1); }, options: methodOptions },
        ]}
        extraLeft={<span className="text-xs text-muted-foreground px-1">{filtered.length} payment proof(s)</span>}
      />

      <DataTable
        data={table.paginate(filtered)} columns={COLUMNS} getRowId={(p) => p.id} loading={loading}
        emptyTitle={proofs.length === 0 ? "No payment proofs submitted yet" : "No payment proofs match your filters"}
        rowActions={(proof) => proof.status === "pending" ? (
          <div className="flex items-center justify-end gap-1.5">
            <Button size="sm" onClick={() => void handleReview(proof, "approved")} disabled={busyId !== null} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1 h-8"><Check className="h-3.5 w-3.5" />Approve</Button>
            <Button size="sm" variant="destructive" onClick={() => void handleReview(proof, "rejected")} disabled={busyId !== null} className="gap-1 h-8"><X className="h-3.5 w-3.5" />Reject</Button>
          </div>
        ) : proof.notes ? (
          <div className="text-xs text-muted-foreground inline-flex items-center gap-1 max-w-[180px] truncate" title={proof.notes}><MessageSquare className="h-3 w-3 shrink-0" /><span className="truncate">{proof.notes}</span></div>
        ) : null}
        pagination={{ page: table.page, totalPages: table.getTotalPages(filtered.length), total: filtered.length, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "payments" }}
      />
    </div>
  );
}

export default function SaaSManualPaymentsPage() {
  return <SuperAdminGuard><SaasPaymentProofsContent /></SuperAdminGuard>;
}
