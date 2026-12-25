"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, Check, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { DataTable, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, saasJsonRequest } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApiQuery } from "@/hooks";

interface PendingUser {
  id: number; name: string; email: string; status: string; createdAt: string;
  organizations: Array<{ id: number; name: string; slug: string; status: string; role: string }>;
}

const EMPTY_USERS: PendingUser[] = [];
const STATE_LABELS: Record<string, string> = {
  PENDING_VERIFICATION: "Unverified", PENDING_APPROVAL: "Awaiting approval", PENDING_PLAN_SELECTION: "Selecting plan",
};

const COLUMNS: DataTableColumn<PendingUser>[] = [
  { id: "name", header: "Name", className: "font-medium", cell: (u) => u.name || "—" },
  { id: "email", header: "Email", className: "text-muted-foreground", cell: (u) => u.email },
  {
    id: "orgs", header: "Organization",
    cell: (u) => u.organizations.length === 0 ? <span className="text-muted-foreground">—</span> : (
      <div className="flex flex-col gap-1">
        {u.organizations.map((o) => <span key={o.id} className="text-sm">{o.name} <Badge variant="outline" className="ml-1">{o.role}</Badge></span>)}
      </div>
    ),
  },
  { id: "state", header: "State", cell: (u) => <Badge variant="secondary" className="capitalize">{STATE_LABELS[u.status] ?? u.status.toLowerCase()}</Badge> },
  { id: "requested", header: "Requested", cell: (u) => new Date(u.createdAt).toLocaleDateString() },
];

function PendingApprovalsContent() {
  const { data, setData, loading, refreshing, refetch } = useApiQuery<PendingUser[], { users?: PendingUser[] }>(
    "/api/saas/pending-approvals", undefined, { initialData: EMPTY_USERS, select: (r) => r.users ?? [], toastError: "Failed to load pending approvals" }
  );
  const users = data ?? EMPTY_USERS;
  const [busyId, setBusyId] = useState<number | null>(null);

  const act = async (user: PendingUser, mode: "approve" | "reject") => {
    if (mode === "reject" && !window.confirm(`Reject ${user.name || user.email}? This deletes their account${user.organizations.length ? " and any brand-new trial workspace they just created." : "."}`)) {
      return;
    }
    setBusyId(user.id);
    const ok = await saasJsonRequest(
      mode === "approve" ? `/api/users/approve/${user.id}` : `/api/saas/pending-approvals/${user.id}`,
      mode === "approve" ? "POST" : "DELETE", undefined, mode === "approve" ? "Approval failed" : "Reject failed"
    );
    setBusyId(null);
    if (ok) {
      setData((prev) => (prev ?? EMPTY_USERS).filter((u) => u.id !== user.id));
      window.dispatchEvent(new Event("pending-approvals-updated"));
      toast.success(mode === "approve" ? `${user.name || user.email} approved` : "Account rejected");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pending Approvals" description={`Review and approve newly registered tenant accounts (${users.length} awaiting).`}
        icon={<SaasIconBadge tone="amber"><UserCheck className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
        actions={
          <Button asChild variant="ghost" size="sm" className="gap-1.5">
            <Link href="/dashboard/saas/organizations"><Building2 className="h-4 w-4" />Organizations</Link>
          </Button>
        }
      />

      <DataTable
        data={users} columns={COLUMNS} getRowId={(u) => u.id} loading={loading}
        emptyTitle="No accounts awaiting approval" emptyDescription="All newly registered accounts have been reviewed."
        rowActions={(u) => (
          <div className="flex justify-end gap-2">
            <Button size="sm" disabled={busyId === u.id} onClick={() => void act(u, "approve")} className="gap-1 h-8"><Check className="h-4 w-4" />Approve</Button>
            <Button size="sm" variant="destructive" disabled={busyId === u.id} onClick={() => void act(u, "reject")} className="gap-1 h-8"><X className="h-4 w-4" />Reject</Button>
          </div>
        )}
      />
    </div>
  );
}

export default function PendingApprovalsPage() {
  return <SuperAdminGuard><PendingApprovalsContent /></SuperAdminGuard>;
}
