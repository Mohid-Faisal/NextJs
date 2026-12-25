"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { ZodError } from "zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ResetPasswordSchema } from "@/zodschemas/resetpasswordSchema";
import { AuthShell, PasswordInputWithStrength, getPasswordStrength } from "@/components/shared/AuthShell";

export default function ResetPasswordClient() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", code: "", password: "", confirmPassword: "" });
  const [codeSent, setCodeSent] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSendCode = async () => {
    if (!form.email) return toast.error("Please enter your registered email.");
    setSendingCode(true);
    try {
      const response = await fetch("/api/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        toast.success(data.message || "Reset code sent. Check your inbox.");
        setCodeSent(true);
      } else {
        toast.error(data.message || "Failed to send reset code.");
      }
    } catch (err) {
      console.error("Reset code error:", err);
      toast.error("An unexpected error occurred.");
    } finally {
      setSendingCode(false);
    }
  };

  const handleReset = async () => {
    try {
      const validated = ResetPasswordSchema.parse(form);
      if (validated.password !== form.confirmPassword) return toast.error("Passwords do not match.");
      setSubmitting(true);
      const response = await fetch("/api/reset-password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: validated.email, code: form.code, password: validated.password }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        toast.success("Password reset successful!");
        router.push("/auth/login");
      } else {
        toast.error(data.message || "Failed to reset password.");
      }
    } catch (err) {
      if (err instanceof ZodError) toast.error(err.issues[0].message);
      else {
        console.error("Reset error:", err);
        toast.error("An unexpected error occurred.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell showTopLeftLogo={false} showFooter={false} containerClassName="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-background px-4 relative">
      <motion.div className="w-full max-w-md" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: "easeOut" }}>
        <h1 className="text-3xl font-bold text-center text-primary mb-6">Reset Password</h1>
        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <div className="flex gap-2">
                <Input id="email" name="email" type="email" value={form.email} onChange={handleChange} placeholder="Enter your registered email" />
                <Button type="button" variant="outline" onClick={handleSendCode} disabled={sendingCode || !form.email}>
                  {sendingCode ? "Sending..." : codeSent ? "Resend Code" : "Send Code"}
                </Button>
              </div>
            </div>
            {codeSent && (
              <div className="space-y-2">
                <Label htmlFor="code">Verification Code</Label>
                <Input id="code" name="code" inputMode="numeric" maxLength={6} value={form.code} onChange={handleChange} placeholder="6-digit code from your email" />
              </div>
            )}
            <PasswordInputWithStrength
              id="password"
              name="password"
              label="New Password"
              value={form.password}
              onChange={handleChange}
              withIcon={false}
              labelClassName=""
              inputClassName="pr-10"
              showStrength
              showHints
              compactStrength={false}
            />
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input id="confirmPassword" name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} placeholder="Re-enter your password" />
            </div>
            <Button onClick={handleReset} className="w-full mt-2 text-lg" disabled={getPasswordStrength(form.password) === "weak" || !codeSent || submitting}>
              {submitting ? "Resetting..." : "Reset Password"}
            </Button>
            <div className="text-sm text-center mt-4">
              <Link href="/auth/login" className="text-primary hover:underline">Back to Login</Link>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </AuthShell>
  );
}
