"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/dashboard";
import { PasswordSecurityCard } from "@/components/dashboard/settings";
import { getClientSession } from "@/lib/clientSession";

export default function AccountSecurityPage() {
  const [userEmail, setUserEmail] = useState("");
  const [roleLabel, setRoleLabel] = useState("User");

  useEffect(() => {
    void getClientSession().then((session) => {
      if (!session) return;
      setUserEmail(session.email || "");
      setRoleLabel(
        session.platformRole === "SUPER_ADMIN"
          ? "Super Admin"
          : session.orgRole === "OWNER"
            ? "Org Owner"
            : "Staff Member"
      );
    });
  }, []);

  return (
    <div className="max-w-4xl mx-auto p-6 sm:p-8 space-y-6">
      <PageHeader
        showBackButton
        backHref="/dashboard"
        title="Security & Authentication"
        description="Manage your password, 2-factor email verification, and session security."
        icon={<ShieldCheck className="w-6 h-6 text-blue-600" />}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Session &amp; 2FA Protection</CardTitle>
          <CardDescription>
            Your account uses httpOnly JWT sessions and email 2FA for sensitive actions.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Mail className="w-4 h-4 text-blue-600" />
              <span>{userEmail || "Signed-in user"}</span>
              <Badge variant="secondary" className="text-[11px]">{roleLabel}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              2-Factor Email Verification is active for password changes and deletions.
            </p>
          </div>
          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-0">
            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
            Protected
          </Badge>
        </CardContent>
      </Card>

      <PasswordSecurityCard userEmail={userEmail} idPrefix="sec" />
    </div>
  );
}
