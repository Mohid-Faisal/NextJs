"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2, UserPlus, Users } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DataTable, PageHeader, type DataTableColumn } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import { useApiMutation, useApiQuery } from "@/hooks";

interface Member { id: number; role: string; userId: number; name: string; email: string; userStatus: string; isSelf: boolean }
interface MembersRes { members?: Member[]; role?: string }

const ROLES = ["OWNER", "ADMIN", "STAFF", "ACCOUNTANT"];
const MANAGE_ROLES = ["OWNER", "ADMIN"];

export default function TeamSettingsPage() {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("STAFF");
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, setData } = useApiQuery<MembersRes>("/api/org/members", undefined, { toastError: "Failed to load team" });
  const { mutate: postMember, loading: adding } = useApiMutation<{ email: string; role: string }, { member: Member }>("/api/org/members", {
    method: "POST", errorMessage: "Failed to add member",
  });
  const { mutate: mutateMember } = useApiMutation<{ role?: string }>("/api/org/members", { toastError: true });

  const members = data?.members ?? [];
  const canManage = MANAGE_ROLES.includes(data?.role || "");

  const addMember = async () => {
    if (!inviteEmail.trim()) return void toast.error("Enter an email address");
    const res = await postMember({ email: inviteEmail.trim(), role: inviteRole });
    if (res?.member) {
      setData((prev) => ({ ...prev, members: [...(prev?.members ?? []), res.member] }));
      setInviteEmail("");
      setInviteRole("STAFF");
      toast.success(`${res.member.email} added as ${res.member.role}`);
    }
  };

  const changeRole = async (m: Member, newRole: string) => {
    if (newRole === m.role) return;
    setBusyId(m.id);
    if (await mutateMember({ role: newRole }, { url: `/api/org/members/${m.id}`, method: "PATCH" })) {
      setData((prev) => ({ ...prev, members: (prev?.members ?? []).map((x) => (x.id === m.id ? { ...x, role: newRole } : x)) }));
      toast.success(`${m.name || m.email} is now ${newRole}`);
    }
    setBusyId(null);
  };

  const removeMember = async (m: Member) => {
    if (!window.confirm(`Remove ${m.name || m.email} from the organization?`)) return;
    setBusyId(m.id);
    if (await mutateMember(undefined, { url: `/api/org/members/${m.id}`, method: "DELETE" })) {
      setData((prev) => ({ ...prev, members: (prev?.members ?? []).filter((x) => x.id !== m.id) }));
      toast.success("Member removed");
    }
    setBusyId(null);
  };

  const columns: DataTableColumn<Member>[] = [
    { id: "name", header: "Name", className: "font-medium", cell: (m) => <>{m.name || "—"} {m.isSelf && <span className="text-xs text-muted-foreground">(you)</span>}</> },
    { id: "email", header: "Email", className: "text-muted-foreground", cell: (m) => m.email },
    {
      id: "role", header: "Role",
      cell: (m) => canManage ? (
        <SelectField value={m.role} onValueChange={(v) => void changeRole(m, v)} options={ROLES} disabled={busyId === m.id} triggerClassName="w-36 h-8" />
      ) : <Badge variant="secondary">{m.role}</Badge>,
    },
    { id: "status", header: "Account", cell: (m) => <Badge variant={m.userStatus === "ACTIVE" ? "default" : "outline"}>{m.userStatus === "ACTIVE" ? "Active" : "Pending"}</Badge> },
  ];

  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <PageHeader title="Team" description={loading ? "Loading members…" : `${members.length} member(s) in your organization`} icon={<Users className="h-6 w-6 text-indigo-600" />} />

      {canManage && (
        <Card>
          <CardHeader>
            <p className="font-semibold">Add a member</p>
            <p className="text-sm text-muted-foreground">The person must already have an account. They&apos;ll get access on their next login.</p>
          </CardHeader>
          <CardContent className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <Field label="Email" htmlFor="inviteEmail" className="flex-1">
              <Input id="inviteEmail" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="teammate@company.com" />
            </Field>
            <div className="sm:w-44">
              <SelectField id="inviteRole" label="Role" value={inviteRole} onValueChange={setInviteRole} options={ROLES} />
            </div>
            <Button onClick={() => void addMember()} disabled={adding} className="gap-1.5">
              <UserPlus className="h-4 w-4" />{adding ? "Adding…" : "Add"}
            </Button>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={members}
        columns={columns}
        getRowId={(m) => m.id}
        loading={loading}
        emptyTitle="No members yet."
        rowActions={canManage ? (m) => (
          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={busyId === m.id} onClick={() => void removeMember(m)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        ) : undefined}
      />
    </div>
  );
}
