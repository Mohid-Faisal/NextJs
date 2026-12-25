"use client";

import { useEffect, useState } from "react";
import { Building, CheckCircle2, CreditCard, Sparkles, User } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/dashboard";
import { Field, PasswordSecurityCard } from "@/components/dashboard/settings";
import { useApiMutation } from "@/hooks";
import { getClientSession } from "@/lib/clientSession";

interface ProfileState {
  name: string; email: string; role: string; status: string; joined: string; phone: string; address: string;
  isOwner: boolean; orgName: string; orgSlug: string; orgCurrency: string; planName: string;
  maxUsers: number | string; maxShipments: number | string;
}

const INITIAL: ProfileState = {
  name: "User", email: "", role: "Employee", status: "Active", joined: "", phone: "", address: "",
  isOwner: false, orgName: "", orgSlug: "", orgCurrency: "USD", planName: "Free Plan", maxUsers: 5, maxShipments: 100,
};

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileState>(INITIAL);
  const [loading, setLoading] = useState(true);

  const { mutate: saveProfile, loading: saving } = useApiMutation<
    { name: string; phone: string; address: string },
    { name: string; phone?: string; address?: string }
  >("/api/profile/me", {
    method: "PUT", successMessage: "Profile details updated successfully!", errorMessage: "Failed to update profile details.",
  });

  useEffect(() => {
    void (async () => {
      try {
        const [session, pRes, oRes] = await Promise.all([getClientSession(), fetch("/api/profile/me"), fetch("/api/org/current")]);
        const next: ProfileState = { ...INITIAL };
        if (session) {
          next.name = session.name || "User";
          next.email = (session.email || "").trim().toLowerCase();
        }
        if (pRes.ok) {
          const me = await pRes.json();
          Object.assign(next, {
            name: me.name || next.name, email: me.email || next.email, role: me.orgRole || me.role || "Employee",
            status: me.status || "Active", phone: me.phone || "", address: me.address || "", isOwner: me.orgRole === "OWNER",
            joined: me.createdAt ? new Date(me.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "",
          });
        }
        if (oRes.ok) {
          const { organization: o } = await oRes.json();
          if (o) {
            next.orgName = o.name;
            next.orgSlug = o.slug;
            next.orgCurrency = o.currency || "USD";
            if (o.subscription?.status === "trialing") {
              next.planName = "14-Day Free Trial";
              next.maxUsers = "Unlimited";
              next.maxShipments = "Unlimited";
            } else if (o.subscription?.plan) {
              next.planName = o.subscription.plan.name || "SaaS Plan";
              next.maxUsers = o.subscription.plan.maxUsers || 5;
              next.maxShipments = o.subscription.plan.maxShipmentsPerMonth || 100;
            }
          }
        }
        setProfile(next);
      } catch {
        toast.error("Failed to load profile details");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleUpdate = async () => {
    if (!profile.name.trim()) return void toast.error("Name cannot be empty.");
    const res = await saveProfile({ name: profile.name.trim(), phone: profile.phone.trim(), address: profile.address.trim() });
    if (res) setProfile((p) => ({ ...p, name: res.name, phone: res.phone || "", address: res.address || "" }));
  };

  if (loading) return <div className="flex items-center justify-center min-h-[400px] text-sm text-muted-foreground">Loading Profile Details...</div>;

  const summaryRows = [
    { label: "Role", val: <Badge variant="outline" className="capitalize font-bold">{profile.role}</Badge> },
    { label: "Ownership", val: <span className={`font-bold ${profile.isOwner ? "text-[#4F46E5]" : "text-muted-foreground"}`}>{profile.isOwner ? "Organization Owner" : "Standard User / Member"}</span> },
    { label: "Status", val: <span className="inline-flex items-center gap-1 text-green-600 font-bold"><CheckCircle2 className="w-3.5 h-3.5" />{profile.status}</span> },
    { label: "Member Since", val: <span className="font-medium">{profile.joined || "N/A"}</span> },
  ];

  const orgTiles = [
    { label: "Organization Name", value: profile.orgName || "PSS default", cls: "font-semibold" },
    { label: "Slug / Unique ID", value: profile.orgSlug || "pss_default", cls: "font-mono" },
    { label: "Default Currency", value: profile.orgCurrency, cls: "font-mono font-bold text-indigo-600 dark:text-indigo-400" },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full min-w-0 bg-gray-50 dark:bg-zinc-950 min-h-[calc(100vh-64px)] text-sm">
      <PageHeader showBackButton backHref="/dashboard" title="Profile Information" description="View your personal account settings and organization details." />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <Card className="lg:col-span-1 h-fit rounded-xl overflow-hidden">
          <div className="h-24 bg-gradient-to-r from-[#4F46E5] to-[#6366F1]" />
          <CardContent className="pt-0 pb-6 px-6 flex flex-col items-center">
            <div className="w-20 h-20 rounded-full border-4 border-white dark:border-zinc-900 bg-indigo-50 dark:bg-indigo-950/40 text-[#4F46E5] flex items-center justify-center text-2xl font-extrabold shadow-sm -mt-10 select-none">
              {profile.name[0]?.toUpperCase()}
            </div>
            <h2 className="text-lg font-bold mt-4">{profile.name}</h2>
            <p className="text-xs text-muted-foreground mt-1">{profile.email}</p>
            <div className="w-full border-t mt-6 pt-5 space-y-3.5 text-xs">
              {summaryRows.map((r) => (
                <div key={r.label} className="flex justify-between items-center">
                  <span className="text-muted-foreground font-semibold uppercase tracking-wider">{r.label}</span>
                  {r.val}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <Card className="rounded-xl">
            <CardHeader className="border-b pb-5">
              <CardTitle className="text-lg font-bold flex items-center gap-2"><User className="w-5 h-5 text-[#4F46E5]" />Personal Profile Details</CardTitle>
              <CardDescription className="text-xs">Update your contact details and home/work address.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="FULL NAME"><Input value={profile.name} onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))} placeholder="Jane Doe" /></Field>
                <Field label="EMAIL ADDRESS"><Input type="email" value={profile.email} disabled className="bg-muted/40 cursor-not-allowed" /></Field>
                <Field label="PHONE NUMBER"><Input value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} placeholder="+1 (555) 000-0000" /></Field>
                <Field label="ADDRESS"><Input value={profile.address} onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))} placeholder="123 Logistics Way, Suite 100" /></Field>
              </div>
              <div className="pt-2 flex justify-end">
                <Button onClick={() => void handleUpdate()} disabled={saving} className="bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold">
                  {saving ? "Saving Profile..." : "Save Profile Details"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-xl">
            <CardHeader className="border-b pb-5">
              <CardTitle className="text-lg font-bold flex items-center gap-2"><Building className="w-5 h-5 text-[#4F46E5]" />Organization details</CardTitle>
              <CardDescription className="text-xs">Your organization and currency settings.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
              {orgTiles.map((t) => (
                <div key={t.label}>
                  <span className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{t.label}</span>
                  <span className={`block text-sm mt-1 ${t.cls}`}>{t.value}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="rounded-xl">
            <CardHeader className="border-b pb-5">
              <CardTitle className="text-lg font-bold flex items-center gap-2"><CreditCard className="w-5 h-5 text-[#4F46E5]" />Subscription Plan</CardTitle>
              <CardDescription className="text-xs">Details of your subscription quota and limits.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-5">
              <div className="flex items-center gap-3 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/30 rounded-xl p-4">
                <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900 rounded-xl flex items-center justify-center shrink-0"><Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-300" /></div>
                <div>
                  <span className="block text-xs font-bold text-indigo-600 uppercase">Current Plan</span>
                  <span className="block text-sm font-bold mt-0.5">{profile.planName}</span>
                </div>
                <Badge className="ml-auto bg-[#4F46E5] text-white">Active</Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <span className="block text-[11px] font-bold text-muted-foreground uppercase">Users Limit</span>
                  <span className="block text-sm font-semibold mt-1">{profile.maxUsers === "Unlimited" ? "Unlimited" : `${profile.maxUsers} Team Members`}</span>
                </div>
                <div>
                  <span className="block text-[11px] font-bold text-muted-foreground uppercase">Monthly Shipment Quota</span>
                  <span className="block text-sm font-semibold mt-1">{profile.maxShipments === "Unlimited" ? "Unlimited" : `${profile.maxShipments} Shipments/Month`}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <PasswordSecurityCard userEmail={profile.email} title="Security & Password" description="Securely update your password verified via 2FA code sent to your email." idPrefix="profile" />
        </div>
      </div>
    </div>
  );
}
