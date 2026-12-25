"use client";

import { useMemo, useState } from "react";
import { Building2, DollarSign, Lock, ShieldAlert, ShieldCheck, Trash2, Unlock } from "lucide-react";
import { toast } from "sonner";
import { DataTable, FilterBar, FormDialog, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, saasJsonRequest, saasStatusVariant, useSaasOrgMutations, useSaasOrgs, type SaasOrganization } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTableState } from "@/hooks";
import { isDemoOrg } from "@/lib/saas/trialStatus";

const COLUMNS: DataTableColumn<SaasOrganization>[] = [
  {
    id: "name", header: "Name", className: "font-semibold",
    cell: (org) => (
      <div className="flex items-center gap-2">
        <span>{org.name}</span>
        {isDemoOrg(org) && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-900">Demo Account</span>}
      </div>
    ),
  },
  { id: "slug", header: "Slug", className: "text-muted-foreground font-medium", cell: (org) => org.slug },
  {
    id: "email", header: "Email",
    cell: (org) => {
      const primary = org.ownerEmail || org.memberEmails?.[0];
      if (!primary) return <span className="text-muted-foreground">—</span>;
      return (
        <div className="flex items-center gap-1.5">
          <span className="truncate max-w-[220px]" title={(org.memberEmails || []).join(", ")}>{primary}</span>
          {org.memberEmails && org.memberEmails.length > 1 && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-muted-foreground" title={org.memberEmails.join(", ")}>+{org.memberEmails.length - 1}</span>
          )}
        </div>
      );
    },
  },
  { id: "status", header: "Status", cell: (org) => <Badge variant={saasStatusVariant(org.status)} className="capitalize text-[10px] rounded-full font-bold">{org.status}</Badge> },
  {
    id: "plan", header: "Plan",
    cell: (org) => org.plan ? (
      <div className="flex flex-col">
        <span className="capitalize font-semibold">{org.plan.name}</span>
        {org.subscriptionStatus && <span className="text-[10px] text-muted-foreground capitalize">{org.subscriptionStatus.replace("_", " ")}</span>}
      </div>
    ) : <span className="text-muted-foreground">—</span>,
  },
  { id: "members", header: "Members", align: "right", className: "font-semibold tabular-nums", cell: (org) => org.memberCount },
  { id: "shipments", header: "Shipments", align: "right", className: "font-semibold tabular-nums", cell: (org) => org.shipmentCount },
  { id: "created", header: "Created", className: "text-muted-foreground", cell: (org) => new Date(org.createdAt).toLocaleDateString() },
];

function ManageOrganizationsContent() {
  const { organizations: orgs, loading, refreshing, refetch } = useSaasOrgs();
  const { pendingId, updateStatus, markPaid } = useSaasOrgMutations(() => void refetch());
  const table = useTableState<string, number>({ initialPageSize: 10 });

  const [deleteOrg, setDeleteOrg] = useState<SaasOrganization | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteStep, setDeleteStep] = useState<"password" | "verification">("password");
  const [delete2FACode, setDelete2FACode] = useState("");
  const [busyDelete, setBusyDelete] = useState(false);

  const filteredOrgs = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    if (!q) return orgs;
    return orgs.filter((o) =>
      o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q) ||
      (o.ownerEmail || "").toLowerCase().includes(q) || (o.plan?.name || "").toLowerCase().includes(q) ||
      (o.memberEmails || []).some((e) => e.toLowerCase().includes(q))
    );
  }, [orgs, table.debouncedSearch]);

  const handleDeleteSubmit = async () => {
    if (!deleteOrg) return;
    if (deleteStep === "password") {
      if (!deletePassword) return void toast.error("Password is required to request deletion code");
      setBusyDelete(true);
      const ok = await saasJsonRequest(`/api/saas/organizations/${deleteOrg.id}/send-2fa`, "POST", { password: deletePassword }, "Failed to send verification code");
      setBusyDelete(false);
      if (ok) { setDeleteStep("verification"); toast.success("A 6-digit verification code has been sent to your email!"); }
      return;
    }
    if (delete2FACode.length !== 6) return void toast.error("Please enter a valid 6-digit verification code");
    setBusyDelete(true);
    const ok = await saasJsonRequest(`/api/saas/organizations/${deleteOrg.id}`, "DELETE", { password: deletePassword, verificationCode: delete2FACode }, "Failed to delete organization");
    setBusyDelete(false);
    if (ok) { toast.success("Organization and all its data deleted successfully!"); setDeleteOrg(null); void refetch(); }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Organizations" description="Review, mark paid, suspend, or delete tenant orgs and all their data."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="rose"><Building2 className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
      />

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder="Search by name, slug, email, or plan..."
        extraLeft={<span className="text-xs text-muted-foreground px-1">{filteredOrgs.length} org(s)</span>}
      />

      <DataTable
        data={table.paginate(filteredOrgs)} columns={COLUMNS} getRowId={(org) => org.id} loading={loading}
        emptyTitle="No organizations found"
        rowClassName={(org) => (isDemoOrg(org) ? "bg-slate-50/40 dark:bg-zinc-900/30" : "")}
        rowActions={[
          { label: "Mark paid", icon: <DollarSign className="h-3.5 w-3.5 text-emerald-500" />, disabled: (o) => pendingId === o.id, onClick: (o) => void markPaid(o) },
          { label: "Activate", icon: <Unlock className="h-3.5 w-3.5 text-emerald-600" />, hidden: (o) => o.status !== "suspended", disabled: (o) => pendingId === o.id, onClick: (o) => void updateStatus(o, "active") },
          { label: "Suspend", icon: <ShieldAlert className="h-3.5 w-3.5 text-orange-500" />, hidden: (o) => o.status === "suspended", disabled: (o) => pendingId === o.id, onClick: (o) => void updateStatus(o, "suspended") },
          { label: "Delete", icon: <Trash2 className="h-3.5 w-3.5" />, variant: "destructive", onClick: (o) => { setDeleteOrg(o); setDeletePassword(""); setDelete2FACode(""); setDeleteStep("password"); } },
        ]}
        pagination={{ page: table.page, totalPages: table.getTotalPages(filteredOrgs.length), total: filteredOrgs.length, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "orgs" }}
      />

      <FormDialog
        open={Boolean(deleteOrg)} onOpenChange={(o) => !o && setDeleteOrg(null)}
        title={`Delete Org — ${deleteOrg?.name ?? ""}`}
        description="This permanently deletes the organization including all shipments, customers, invoices, transactions, settings, and users. This cannot be undone."
        onSubmit={handleDeleteSubmit} submitting={busyDelete}
        submitVariant={deleteStep === "verification" ? "destructive" : "default"}
        submitLabel={deleteStep === "password" ? "Request 2FA Code" : "Permanently Delete Org"}
        submitDisabled={deleteStep === "password" ? !deletePassword : delete2FACode.length !== 6}
        footerExtra={deleteStep === "verification" ? <Button type="button" variant="ghost" onClick={() => setDeleteStep("password")}>Back</Button> : undefined}
      >
        {deleteStep === "password" ? (
          <div className="space-y-2">
            <Label htmlFor="deletePassword">Confirm Your Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="deletePassword" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder="Enter admin password to continue" className="pl-9" />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200/60 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>We sent a 6-digit verification code to your email. Enter the code below to complete deletion.</span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="delete2FACode">Verification Code</Label>
              <Input id="delete2FACode" value={delete2FACode} onChange={(e) => setDelete2FACode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit verification code" className="text-center tracking-[4px] font-bold text-lg h-11" />
            </div>
          </div>
        )}
      </FormDialog>
    </div>
  );
}

export default function SaasManageOrganizationsPage() {
  return <SuperAdminGuard><ManageOrganizationsContent /></SuperAdminGuard>;
}
