"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Edit3, Lock, Plus, Shield, ShieldCheck, Trash2, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, FilterBar, FormDialog, type DataTableColumn } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import type { ColumnOption } from "@/components/TableViewOptions";
import RolesPermissionsTab from "@/components/RolesPermissionsTab";
import { useApiMutation, useApiQuery, useTableState } from "@/hooks";
import { getClientSession } from "@/lib/clientSession";

interface UserRecord { id: number; name: string; email: string; role?: string; status?: string; lastLoginAt?: string | null }
type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE" | "PENDING";
type ActiveTab = "users" | "roles";

const USER_COLUMNS: ColumnOption[] = [
  { id: "userInfo", label: "User Info" }, { id: "role", label: "Role" }, { id: "twoFa", label: "2FA Status" },
  { id: "status", label: "Status" }, { id: "lastLogin", label: "Last Login" }, { id: "actions", label: "Actions" },
];
const ROLE_CLS: Record<string, string> = {
  customer: "bg-pink-50 dark:bg-pink-950/20 text-pink-600 border-pink-200/40",
  vendor: "bg-amber-50 dark:bg-amber-950/20 text-amber-600 border-amber-200/40",
  employee: "bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 border-emerald-200/40",
  admin: "bg-blue-50 dark:bg-blue-950/20 text-blue-600 border-blue-200/40",
  "super admin": "bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 border-indigo-200/40",
};
const STATUS_CLS: Record<string, string> = {
  ACTIVE: "bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 border-emerald-200/40",
  PENDING: "bg-amber-50 dark:bg-amber-950/20 text-amber-600 border-amber-200/40",
  INACTIVE: "bg-gray-100 dark:bg-zinc-800 text-gray-500 border-gray-200/40",
  SUSPENDED: "bg-red-50 dark:bg-red-950/20 text-red-600 border-red-200/40",
};
const ROLE_OPTIONS = ["Customer", "Vendor", "Employee", "Admin", "Super Admin"];
const STATUS_OPTIONS = ["Active", "Inactive", "Suspended"];
const EMPTY_FORM = { name: "", email: "", password: "", role: "Employee", status: "Active" };

function UsersAndRolesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam: ActiveTab = searchParams.get("tab") === "roles" ? "roles" : "users";
  const [activeTab, setActiveTab] = useState<ActiveTab>(tabParam);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [openModal, setOpenModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const table = useTableState<string, number>({
    initialColumns: { userInfo: true, role: true, twoFa: true, status: true, lastLogin: true, actions: true },
    debounceMs: 150,
  });

  useEffect(() => { setActiveTab(tabParam); }, [tabParam]);
  useEffect(() => {
    let cancelled = false;
    void getClientSession().then((u) => {
      if (cancelled) return;
      if (!u) return setIsAuthorized(false);
      setCurrentUserId(Number(u.id));
      setIsAuthorized(u.platformRole === "SUPER_ADMIN" || u.orgRole === "OWNER");
    });
    return () => { cancelled = true; };
  }, []);

  const { data: users = [], loading, refreshing, refetch } = useApiQuery<UserRecord[]>("/api/users", undefined, {
    enabled: isAuthorized === true, select: (d) => (Array.isArray(d) ? d : []), toastError: "Failed to load users data",
  });
  const { mutate: mutateUser, loading: saving } = useApiMutation<Record<string, unknown>>("/api/users", { toastError: true });

  const counts = useMemo(() => {
    const c = (s: string) => users.filter((u) => (u.status || "ACTIVE").toUpperCase() === s).length;
    return { ALL: users.length, ACTIVE: c("ACTIVE"), PENDING: c("PENDING"), INACTIVE: c("INACTIVE") };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== "ALL" && (u.status || "ACTIVE").toUpperCase() !== statusFilter) return false;
      return !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.role || "").toLowerCase().includes(q);
    });
  }, [users, statusFilter, table.debouncedSearch]);

  const handleSave = async () => {
    if (!form.name.trim() || !form.email.trim() || (!editingUser && !form.password.trim())) {
      return void toast.error("Please fill in name, email and password fields");
    }
    const payload = editingUser
      ? { name: form.name, email: form.email, role: form.role, status: form.status }
      : { name: form.name, email: form.email, password: form.password, role: form.role };
    const res = await mutateUser(payload, { url: editingUser ? `/api/users/${editingUser.id}` : "/api/users", method: editingUser ? "PUT" : "POST" });
    if (res) {
      toast.success(editingUser ? "User details updated" : "User invited successfully");
      setOpenModal(false);
      setEditingUser(null);
      await refetch();
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this user?")) return;
    if (await mutateUser(undefined, { url: `/api/users/${id}`, method: "DELETE" })) {
      toast.success("User removed successfully");
      await refetch();
    }
  };

  if (isAuthorized === null) return <div className="flex items-center justify-center min-h-[calc(100vh-64px)] text-sm text-muted-foreground">Checking permissions...</div>;
  if (!isAuthorized) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)] p-4">
        <Card className="max-w-md w-full shadow-lg border-red-100 rounded-xl overflow-hidden">
          <div className="h-2 bg-red-500" />
          <CardContent className="p-6 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mb-4"><Lock className="w-6 h-6" /></div>
            <h2 className="text-xl font-bold">Access Denied</h2>
            <p className="text-sm text-muted-foreground mt-2">You do not have permission to view the Users, Teams &amp; Roles page. This section is restricted to Super Administrators and Organization Owners.</p>
            <Button onClick={() => router.push("/dashboard")} className="mt-6 bg-blue-600 hover:bg-blue-700 text-white">Back to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const columns: DataTableColumn<UserRecord>[] = [
    {
      id: "userInfo", header: "User Info",
      cell: (u) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center text-sm font-bold shrink-0">{u.name ? u.name.charAt(0).toUpperCase() : "U"}</div>
          <div className="min-w-0"><div className="font-semibold truncate">{u.name}</div><div className="text-xs text-muted-foreground truncate">{u.email}</div></div>
        </div>
      ),
    },
    { id: "role", header: "Role", cell: (u) => <span className={`px-2.5 py-1 text-xs font-bold rounded-full border ${ROLE_CLS[(u.role || "Employee").toLowerCase()] ?? "bg-gray-50 text-gray-600 border-gray-200/40"}`}>{u.role || "Employee"}</span> },
    { id: "twoFa", header: "2FA Status", align: "center", cell: () => <Shield className="w-4 h-4 text-gray-300 dark:text-zinc-700 mx-auto" /> },
    { id: "status", header: "Status", cell: (u) => <span className={`px-2.5 py-1 text-xs font-bold rounded-full border ${STATUS_CLS[(u.status || "ACTIVE").toUpperCase()] ?? STATUS_CLS.INACTIVE}`}>{u.status === "PENDING" ? "Pending" : u.status || "Active"}</span> },
    { id: "lastLogin", header: "Last Login", className: "text-xs text-muted-foreground whitespace-nowrap", cell: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "Never") },
  ];

  const statusTabs: Array<{ id: StatusFilter; label: string; count: number; color: string }> = [
    { id: "ALL", label: "Total Users", count: counts.ALL, color: "text-blue-600 dark:text-blue-300" },
    { id: "ACTIVE", label: "Active", count: counts.ACTIVE, color: "text-emerald-600 dark:text-emerald-300" },
    { id: "PENDING", label: "Pending", count: counts.PENDING, color: "text-amber-600 dark:text-amber-300" },
    { id: "INACTIVE", label: "Inactive", count: counts.INACTIVE, color: "text-gray-600 dark:text-gray-400" },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full min-w-0 max-w-full overflow-x-hidden bg-white dark:bg-zinc-900 min-h-[calc(100vh-64px)]">
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          const next: ActiveTab = v === "roles" ? "roles" : "users";
          setActiveTab(next);
          router.replace(next === "roles" ? "/dashboard/users?tab=roles" : "/dashboard/users", { scroll: false });
        }}
        className="gap-6"
      >
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold flex items-center gap-3">
              {activeTab === "roles" ? <ShieldCheck className="w-8 h-8 text-blue-600" /> : <Users className="w-8 h-8 text-blue-600" />}
              Users, Teams &amp; Roles
            </h2>
            <p className="text-muted-foreground mt-1.5 text-sm">
              {activeTab === "roles" ? "Define access levels and manage permission sets for each role" : "Manage your organization's users, teams, and their roles"}
            </p>
          </div>
          <TabsList className="h-10 p-1 bg-gray-100 dark:bg-zinc-800 rounded-lg">
            <TabsTrigger value="users" className="px-4 py-1.5 text-sm font-semibold gap-2 cursor-pointer"><Users className="w-4 h-4" />Users &amp; Teams</TabsTrigger>
            <TabsTrigger value="roles" className="px-4 py-1.5 text-sm font-semibold gap-2 cursor-pointer"><ShieldCheck className="w-4 h-4" />Roles &amp; Permissions</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="users" className="space-y-5 mt-0">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <p className="text-sm text-blue-600 dark:text-blue-400 font-medium">
              {statusFilter === "ALL" ? `Showing all ${filteredUsers.length} registered users` : `Showing only ${statusFilter.toLowerCase()} users (${filteredUsers.length})`}
            </p>
            <div className="flex items-center gap-2 bg-gray-100 dark:bg-zinc-800 rounded-lg p-1 flex-wrap">
              {statusTabs.map((t) => (
                <button key={t.id} type="button" onClick={() => setStatusFilter(t.id)} className={`px-3 py-1.5 text-xs font-semibold rounded-md flex flex-col items-center min-w-[92px] cursor-pointer ${statusFilter === t.id ? "bg-white dark:bg-zinc-700 shadow-sm text-indigo-600" : "text-muted-foreground hover:bg-white/60"}`}>
                  <span className={`text-base font-bold ${t.color}`}>{t.count}</span>
                  <span className="text-[11px]">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <FilterBar
            search={table.searchTerm}
            onSearchChange={table.setSearchTerm}
            searchPlaceholder="Search users by name, email or role..."
            columns={USER_COLUMNS}
            visibleColumns={table.visibleColumns}
            onToggleColumn={table.toggleColumn}
            onRefresh={() => void refetch().then(() => toast.success("Users refreshed"))}
            refreshing={refreshing}
            primaryAction={
              <Button size="sm" onClick={() => { setEditingUser(null); setForm(EMPTY_FORM); setOpenModal(true); }} className="h-9 bg-blue-600 hover:bg-blue-700 text-white gap-1.5 text-xs font-semibold px-3">
                <Plus className="w-4 h-4" />Invite User
              </Button>
            }
          />

          <DataTable
            data={filteredUsers}
            columns={columns}
            getRowId={(u) => u.id}
            loading={loading}
            visibleColumns={table.visibleColumns}
            emptyTitle="No users found."
            rowActions={(u) => u.id === currentUserId ? (
              <span className="text-xs text-muted-foreground italic pr-2 select-none">Logged In (You)</span>
            ) : (
              <div className="inline-flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Edit user" onClick={() => { setEditingUser(u); setForm({ name: u.name, email: u.email, password: "", role: u.role || "Employee", status: u.status || "Active" }); setOpenModal(true); }}><Edit3 className="w-3.5 h-3.5" /></Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-rose-600" title="Delete user" onClick={() => void handleDelete(u.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            )}
          />
          <p className="text-xs text-muted-foreground">Showing {filteredUsers.length} of {users.length} users</p>
        </TabsContent>

        <TabsContent value="roles" className="mt-0"><RolesPermissionsTab /></TabsContent>
      </Tabs>

      <FormDialog open={openModal} onOpenChange={(o) => !o && setOpenModal(false)} title={editingUser ? "Edit User Details" : "Invite New User"} onSubmit={handleSave} submitting={saving} maxWidthClass="sm:max-w-md">
        <Field label="FULL NAME"><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Maria Transport" /></Field>
        <Field label="EMAIL ADDRESS"><Input value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="e.g. maria.transport@demo.co" /></Field>
        {!editingUser && <Field label="INITIAL PASSWORD"><Input type="password" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} placeholder="Password" /></Field>}
        <SelectField label="ROLE" value={form.role} onValueChange={(role) => setForm((p) => ({ ...p, role }))} options={ROLE_OPTIONS} />
        {editingUser && <SelectField label="STATUS" value={form.status} onValueChange={(status) => setForm((p) => ({ ...p, status }))} options={STATUS_OPTIONS} />}
      </FormDialog>
    </div>
  );
}

export default function UsersAndTeamsPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[calc(100vh-64px)] text-sm text-muted-foreground">Loading Users, Teams &amp; Roles...</div>}>
      <UsersAndRolesContent />
    </Suspense>
  );
}
