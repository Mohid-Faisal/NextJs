"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { UserCheck, RefreshCw, ShieldAlert, Check, X, Building2 } from "lucide-react";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type PendingOrg = {
  id: number;
  name: string;
  slug: string;
  status: string;
  role: string;
};

type PendingUser = {
  id: number;
  name: string;
  email: string;
  status: string;
  createdAt: string;
  organizations: PendingOrg[];
};

export default function PendingApprovalsPage() {
  const [users, setUsers] = useState<PendingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/saas/pending-approvals");
      if (res.status === 401 || res.status === 403) {
        setForbidden(true);
        setUsers([]);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load pending approvals");
      setForbidden(false);
      setUsers(data.users ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load pending approvals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (user: PendingUser) => {
    setBusyId(user.id);
    try {
      const res = await fetch(`/api/users/approve/${user.id}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Approval failed");
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      window.dispatchEvent(new Event("pending-approvals-updated"));
      toast.success(`${user.name || user.email} approved`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (user: PendingUser) => {
    if (
      !window.confirm(
        `Reject ${user.name || user.email}? This deletes their account` +
          (user.organizations.length ? " and any brand-new trial workspace they just created." : ".")
      )
    )
      return;
    setBusyId(user.id);
    try {
      const res = await fetch(`/api/saas/pending-approvals/${user.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reject failed");
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      window.dispatchEvent(new Event("pending-approvals-updated"));
      toast.success("Account rejected");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reject failed");
    } finally {
      setBusyId(null);
    }
  };

  if (forbidden) {
    return (
      <div className="p-6">
        <Card className="max-w-lg mx-auto mt-10">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Access denied</h2>
            <p className="text-sm text-muted-foreground">
              This area is restricted to platform super administrators.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/60 flex items-center justify-center shrink-0 shadow-xs">
            <UserCheck className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">Pending Approvals</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">
              Review and approve newly registered tenant accounts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/saas/organizations">
            <Button variant="ghost" size="sm">
              <Building2 className="h-4 w-4" />
              Organizations
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <p className="text-sm text-muted-foreground">
            {loading ? "Loading…" : `${users.length} account(s) awaiting approval`}
          </p>
        </CardHeader>
        <CardContent>
          <Table className="text-xs">
            <TableHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
              <TableRow>
                <TableHead className="font-bold">Name</TableHead>
                <TableHead className="font-bold">Email</TableHead>
                <TableHead className="font-bold">Organization</TableHead>
                <TableHead className="font-bold">State</TableHead>
                <TableHead className="font-bold">Requested</TableHead>
                <TableHead className="text-right font-bold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs text-slate-700 dark:text-slate-200">
              {!loading && users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No accounts awaiting approval.
                  </TableCell>
                </TableRow>
              )}
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.name || "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{u.email}</TableCell>
                  <TableCell>
                    {u.organizations.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {u.organizations.map((o) => (
                          <span key={o.id} className="text-sm">
                            {o.name}{" "}
                            <Badge variant="outline" className="ml-1">
                              {o.role}
                            </Badge>
                          </span>
                        ))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="capitalize">
                      {u.status === "PENDING_VERIFICATION"
                        ? "Unverified"
                        : u.status === "PENDING_APPROVAL"
                        ? "Awaiting approval"
                        : u.status === "PENDING_PLAN_SELECTION"
                        ? "Selecting plan"
                        : u.status.toLowerCase()}
                    </Badge>
                  </TableCell>
                  <TableCell>{new Date(u.createdAt).toLocaleDateString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === u.id}
                        onClick={() => approve(u)}
                      >
                        <Check className="h-4 w-4" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busyId === u.id}
                        onClick={() => reject(u)}
                      >
                        <X className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
