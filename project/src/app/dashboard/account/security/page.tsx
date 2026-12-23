"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { getClientSession } from "@/lib/clientSession";

export default function AccountSecurityPage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState("");
  const [roleLabel, setRoleLabel] = useState("User");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);

  useEffect(() => {
    void (async () => {
      const session = await getClientSession();
      if (session) {
        setUserEmail(session.email || "");
        setRoleLabel(
          session.platformRole === "SUPER_ADMIN"
            ? "Super Admin"
            : session.orgRole === "OWNER"
              ? "Org Owner"
              : "Staff Member"
        );
      }
    })();
  }, []);

  const handleRequest2FACode = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("Please fill in all password fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }

    setIsSendingCode(true);
    try {
      const res = await fetch("/api/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-2fa",
          currentPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCodeSent(true);
        toast.success(data.message || "2FA verification code sent to your email!");
      } else {
        toast.error(data.error || "Failed to send verification code.");
      }
    } catch {
      toast.error("Unable to send 2FA verification code.");
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleChangePasswordSubmit = async () => {
    if (!verificationCode.trim()) {
      toast.error("Please enter the 6-digit verification code.");
      return;
    }

    setIsSubmittingPassword(true);
    try {
      const res = await fetch("/api/profile/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-password",
          newPassword,
          code: verificationCode,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Password updated successfully!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setVerificationCode("");
        setCodeSent(false);
      } else {
        toast.error(data.error || "Failed to update password.");
      }
    } catch {
      toast.error("Unable to update password.");
    } finally {
      setIsSubmittingPassword(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 sm:p-8 space-y-6">
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          onClick={() => router.back()}
          className="rounded-xl"
        >
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-600" />
            Security &amp; Authentication
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage your password, 2-factor email verification, and session security.
          </p>
        </div>
      </div>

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

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-600" />
            Change Password (2FA Verified)
          </CardTitle>
          <CardDescription>
            Verify your current password and confirm via the 6-digit code sent to your email.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="sec-current-pw">Current Password</Label>
              <Input
                id="sec-current-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                disabled={codeSent}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sec-new-pw">New Password</Label>
              <Input
                id="sec-new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                disabled={codeSent}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sec-confirm-pw">Confirm New Password</Label>
              <Input
                id="sec-confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                disabled={codeSent}
              />
            </div>
          </div>

          {!codeSent ? (
            <div className="flex justify-end">
              <Button
                onClick={handleRequest2FACode}
                disabled={isSendingCode}
                className="bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <KeyRound className="w-4 h-4 mr-2" />
                {isSendingCode ? "Sending Code..." : "Send 2FA Verification Code"}
              </Button>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 space-y-3">
              <div className="space-y-1.5 max-w-xs">
                <Label htmlFor="sec-2fa-code">6-Digit Verification Code</Label>
                <Input
                  id="sec-2fa-code"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  maxLength={8}
                  className="tracking-widest font-bold"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={handleChangePasswordSubmit}
                  disabled={isSubmittingPassword}
                  className="bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {isSubmittingPassword ? "Updating..." : "Confirm & Update Password"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCodeSent(false);
                    setVerificationCode("");
                  }}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
