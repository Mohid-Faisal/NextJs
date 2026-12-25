"use client";

import { useState } from "react";
import { DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { motion } from "framer-motion";
import { toast } from "sonner";

interface DeleteDialogProps {
  onDelete?: () => void;
  onClose?: () => void;
  entityType: "vendor" | "recipient" | "customer" | "shipment" | "invoice" | "payment";
  entityId: number;
  entityIds?: number[];
}

function getDeleteUrl(entityType: DeleteDialogProps["entityType"], id: number) {
  if (entityType === "invoice") return `/api/accounts/invoices/${id}`;
  if (entityType === "payment") return `/api/accounts/payments/${id}`;
  return `/api/${entityType}s/${id}`;
}

export default function DeleteDialog({ onDelete, onClose, entityType, entityId, entityIds }: DeleteDialogProps) {
  const isBulk = Boolean(entityIds && entityIds.length > 1);
  const idsToDelete = isBulk && entityIds ? entityIds : [entityId];
  const primaryId = idsToDelete[0];

  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"password" | "verification">("password");
  const [verificationCode, setVerificationCode] = useState("");
  const [busy, setBusy] = useState<null | "sending" | "deleting" | "verifying">(null);

  const executeBatchDelete = async (body: Record<string, string>) => {
    let successCount = 0;
    let failCount = 0;
    let lastError = "";
    for (const id of idsToDelete) {
      try {
        const res = await fetch(getDeleteUrl(entityType, id), {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.ok) successCount++;
        else {
          failCount++;
          const data = await res.json().catch(() => null);
          if (data?.error) lastError = data.error;
        }
      } catch (err) {
        failCount++;
        if (err instanceof Error) lastError = err.message;
      }
    }
    return { successCount, failCount, lastError };
  };

  const handlePasswordSubmit = async () => {
    if (!password.trim()) { toast.error("Please enter your password"); return; }

    if (entityType === "shipment") {
      setBusy("sending");
      try {
        const res = await fetch(`/api/shipments/${primaryId}/send-2fa`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        const data = await res.json();
        if (res.ok) {
          setStep("verification");
          toast.success("Verification code sent to your email!");
        } else {
          toast.error(data.error || "Failed to send verification code");
        }
      } catch (err) {
        console.error("Error sending 2FA code:", err);
        toast.error("An error occurred while sending verification code");
      } finally {
        setBusy(null);
      }
      return;
    }

    setBusy("deleting");
    try {
      const { successCount, failCount, lastError } = await executeBatchDelete({ password });
      if (successCount > 0) {
        const cap = entityType.charAt(0).toUpperCase() + entityType.slice(1);
        toast.success(isBulk ? `${successCount} ${entityType}(s) deleted successfully!${failCount > 0 ? ` (${failCount} failed)` : ""}` : `${cap} deleted successfully!`);
        onDelete?.();
        onClose?.();
        setPassword("");
      } else {
        toast.error(lastError || `Failed to delete ${entityType}(s)`);
      }
    } catch (err) {
      console.error("Delete error:", err);
      toast.error("An error occurred while deleting");
    } finally {
      setBusy(null);
    }
  };

  const handleVerificationSubmit = async () => {
    if (!verificationCode.trim()) { toast.error("Please enter the verification code"); return; }
    if (verificationCode.length !== 6) { toast.error("Please enter the 6-digit verification code"); return; }

    setBusy("verifying");
    try {
      const { successCount, failCount, lastError } = await executeBatchDelete({ password, verificationCode });
      if (successCount > 0) {
        try {
          await fetch("/api/auth/reset-2fa", { method: "POST", headers: { "Content-Type": "application/json" } });
        } catch { /* non-critical */ }
        toast.success(isBulk ? `${successCount} shipment(s) deleted successfully!${failCount > 0 ? ` (${failCount} failed)` : ""}` : "Shipment deleted successfully!");
        onDelete?.();
        onClose?.();
        setPassword("");
        setVerificationCode("");
        setStep("password");
      } else {
        toast.error(lastError || "Failed to delete shipment(s)");
      }
    } catch (err) {
      console.error("Verification error:", err);
      toast.error("An error occurred during verification");
    } finally {
      setBusy(null);
    }
  };

  if (step === "verification" && entityType === "shipment") {
    return (
      <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} className="w-full">
        <DialogHeader>
          <DialogTitle className="text-lg text-center mb-2">Two-Factor Authentication</DialogTitle>
        </DialogHeader>
        <div className="text-sm text-gray-700 mb-4 text-center">
          We&apos;ve sent a 6-digit verification code to your email. Please enter it below to confirm the deletion.
        </div>
        <div className="space-y-4">
          <Label className="text-sm text-center block">Enter the 6-digit code:</Label>
          <OtpInput idPrefix="verification" value={verificationCode} onChange={setVerificationCode} placeholder="0" disabled={busy === "verifying"} />
        </div>
        <DialogFooter className="mt-6 flex justify-between">
          <Button type="button" variant="ghost" onClick={() => { setStep("password"); setVerificationCode(""); }} disabled={busy === "verifying"}>
            ← Back
          </Button>
          <Button type="button" variant="destructive" onClick={handleVerificationSubmit} disabled={busy === "verifying" || verificationCode.length !== 6}>
            {busy === "verifying" ? "Verifying..." : "Confirm Deletion"}
          </Button>
        </DialogFooter>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} className="w-full">
      <DialogHeader>
        <DialogTitle className="text-lg text-center mb-2">Confirm Deletion</DialogTitle>
      </DialogHeader>
      <div className="text-sm text-gray-700 mb-4 text-center">
        {isBulk ? (
          <>Are you sure you want to delete <strong>{idsToDelete.length}</strong> selected {entityType}(s)? This action cannot be undone.</>
        ) : (
          <>Are you sure you want to delete this {entityType}? This action cannot be undone.</>
        )}
        {entityType === "shipment" && (
          <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded text-red-700">
            ⚠️ Shipment deletion requires two-factor authentication for security.
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="password" className="text-sm">Enter your password to confirm:</Label>
        <Input
          id="password"
          type="password"
          placeholder="Your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void handlePasswordSubmit(); }}
        />
      </div>
      <DialogFooter className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy !== null}>Cancel</Button>
        <Button type="button" variant="destructive" onClick={handlePasswordSubmit} disabled={busy !== null}>
          {busy === "sending" ? "Sending Code..." : busy === "deleting" ? "Deleting..." : "Continue"}
        </Button>
      </DialogFooter>
    </motion.div>
  );
}
