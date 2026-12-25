"use client";

import { useState } from "react";
import { KeyRound, Lock } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiMutation } from "@/hooks";
import { Field } from "./SettingsFormHelpers";

export interface PasswordSecurityCardProps {
  userEmail?: string;
  title?: string;
  description?: string;
  idPrefix?: string;
}

interface PwRes {
  success?: boolean;
  message?: string;
  error?: string;
}

export function PasswordSecurityCard({
  userEmail,
  title = "Change Password (2FA Verified)",
  description = "Verify your current password and confirm via the 6-digit code sent to your email.",
  idPrefix = "pw",
}: PasswordSecurityCardProps) {
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");

  const { mutate: postPw, loading } = useApiMutation<Record<string, unknown>, PwRes>(
    "/api/profile/change-password",
    { method: "POST" }
  );

  const handleRequest2FA = async () => {
    if (!pw.current || !pw.next || !pw.confirm) return void toast.error("Please fill in all password fields.");
    if (pw.next !== pw.confirm) return void toast.error("New password and confirm password do not match.");
    if (pw.next.length < 6) return void toast.error("New password must be at least 6 characters.");
    const res = await postPw({ action: "send-2fa", currentPassword: pw.current });
    if (res?.success) {
      setCodeSent(true);
      toast.success(res.message || "2FA verification code sent to your email!");
    } else if (res) {
      toast.error(res.error || "Failed to send verification code.");
    }
  };

  const handleConfirmChange = async () => {
    if (!code.trim()) return void toast.error("Please enter the 6-digit verification code.");
    const res = await postPw({ action: "change-password", newPassword: pw.next, code: code.trim() });
    if (res?.success) {
      toast.success("Password updated successfully!");
      setPw({ current: "", next: "", confirm: "" });
      setCode("");
      setCodeSent(false);
    } else if (res) {
      toast.error(res.error || "Failed to update password.");
    }
  };

  const fields = [
    { key: "current" as const, label: "Current Password", placeholder: "Enter current password" },
    { key: "next" as const, label: "New Password", placeholder: "At least 6 characters" },
    { key: "confirm" as const, label: "Confirm New Password", placeholder: "Re-enter new password" },
  ];

  return (
    <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
      <CardHeader className="border-b border-gray-100 dark:border-zinc-800 pb-5">
        <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
          <Lock className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />
          {title}
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">{description}</CardDescription>
      </CardHeader>
      <CardContent className="pt-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {fields.map((f) => (
            <Field key={f.key} label={f.label} htmlFor={`${idPrefix}-${f.key}`}>
              <Input
                id={`${idPrefix}-${f.key}`}
                type="password"
                value={pw[f.key]}
                onChange={(e) => setPw((p) => ({ ...p, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                disabled={codeSent}
              />
            </Field>
          ))}
        </div>

        {!codeSent ? (
          <div className="flex justify-end pt-1">
            <Button type="button" onClick={() => void handleRequest2FA()} disabled={loading} className="bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer">
              <KeyRound className="w-4 h-4 mr-2" />
              {loading ? "Sending Code..." : "Send 2FA Verification Code"}
            </Button>
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
            <Field
              label="6-Digit Verification Code"
              htmlFor={`${idPrefix}-2fa`}
              hint={userEmail ? `Code sent to ${userEmail}.` : undefined}
              className="max-w-xs"
            >
              <Input
                id={`${idPrefix}-2fa`}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                maxLength={6}
                className="tracking-[6px] font-mono font-bold text-center text-base"
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void handleConfirmChange()} disabled={loading} className="bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer">
                {loading ? "Updating..." : "Confirm & Update Password"}
              </Button>
              <Button type="button" variant="outline" onClick={() => { setCodeSent(false); setCode(""); }} className="cursor-pointer">
                Cancel
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
