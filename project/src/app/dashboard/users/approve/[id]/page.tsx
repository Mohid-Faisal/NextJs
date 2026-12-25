"use client";

import { useParams, useRouter } from "next/navigation";
import { Calendar, CheckCircle, Loader2, Mail, Shield, User as UserIcon, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/dashboard";
import { useApiMutation, useApiQuery } from "@/hooks";

interface ApproveUser { id: number; name: string; email: string; role: string; status: string; isApproved: boolean; createdAt: string }

export default function ApproveUserPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params?.id ? String(params.id) : null;

  const { data: user, setData: setUser, loading, error } = useApiQuery<ApproveUser>(userId ? `/api/users/${userId}` : null);
  const { mutate: approveUser, loading: approving, error: approveError } = useApiMutation<undefined, ApproveUser>(
    user ? `/api/users/approve/${user.id}` : "",
    { method: "POST" }
  );

  const handleApprove = async () => {
    if (!user) return;
    const updated = await approveUser(undefined, { url: `/api/users/approve/${user.id}`, method: "POST" });
    if (updated) {
      setUser(updated);
      setTimeout(() => router.push("/dashboard/users"), 2000);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-64 text-muted-foreground gap-2"><Loader2 className="w-5 h-5 animate-spin" />Loading user details...</div>;

  if (error || approveError || !user) {
    return (
      <div className="flex items-center justify-center h-64 text-center">
        <div>
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">{approveError || error || "User not found"}</h2>
          <Button onClick={() => router.push("/dashboard/users")}>Back to Users</Button>
        </div>
      </div>
    );
  }

  if (user.isApproved) {
    return (
      <div className="flex items-center justify-center h-64 text-center">
        <div>
          <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">User Already Approved</h2>
          <p className="text-muted-foreground mb-4">This user has already been approved and can now log in.</p>
          <Button onClick={() => router.push("/dashboard/users")}>Back to Users</Button>
        </div>
      </div>
    );
  }

  const infoRows = [
    { icon: UserIcon, label: "Name", value: <p className="font-medium">{user.name}</p> },
    { icon: Mail, label: "Email", value: <p className="font-medium">{user.email}</p> },
    { icon: Shield, label: "Role", value: <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">{user.role}</Badge> },
    { icon: Calendar, label: "Registration Date", value: <p className="font-medium">{new Date(user.createdAt).toLocaleDateString()}</p> },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full bg-white dark:bg-zinc-900">
      <div className="max-w-2xl mx-auto">
        <PageHeader backHref="/dashboard/users" backLabel="Back to Users" title="Approve User Registration" description="Review the user details below and approve or reject their registration." />
        <Card className="shadow-xl rounded-2xl border">
          <CardHeader><CardTitle className="flex items-center gap-2"><UserIcon className="w-5 h-5" />User Information</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {infoRows.map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-center gap-3">
                  <Icon className="w-5 h-5 text-muted-foreground" />
                  <div><p className="text-sm text-muted-foreground">{label}</p>{value}</div>
                </div>
              ))}
            </div>
            <div className="pt-4 border-t space-y-4">
              <div className="flex items-center gap-3">
                <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">Pending Approval</Badge>
                <span className="text-sm text-muted-foreground">This user cannot log in until approved</span>
              </div>
              <div className="flex gap-3">
                <Button onClick={() => void handleApprove()} disabled={approving} className="bg-green-500 hover:bg-green-600 text-white">
                  {approving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                  {approving ? "Approving..." : "Approve User"}
                </Button>
                <Button variant="outline" onClick={() => router.push("/dashboard/users")} className="border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                  <XCircle className="w-4 h-4 mr-2" />Reject
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
