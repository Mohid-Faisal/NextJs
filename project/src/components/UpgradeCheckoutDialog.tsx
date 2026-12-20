"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CreditCard,
  Copy,
  Check,
  UploadCloud,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Lock,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatPlanPrice } from "@/lib/planPricing";

export type CheckoutPlan = {
  id: number;
  code: string;
  name: string;
  priceMonthlyUsd: number;
  maxUsers: number;
  maxShipmentsPerMonth: number;
  features: Record<string, unknown>;
};

type PaymentTabKey = "CARD" | "BANK_TRANSFER" | "JAZZCASH" | "EASYPAISA" | "SADAPAY";

type Props = {
  plan: CheckoutPlan | null;
  billingCycle: "monthly" | "yearly";
  onBillingCycleChange: (cycle: "monthly" | "yearly") => void;
  cardAvailable: boolean;
  cardUnavailableReason: string;
  checkoutBusy: boolean;
  onCardCheckout: (planCode: string, cycle: "monthly" | "yearly") => void;
  onClose: () => void;
  onProofSubmitted?: () => void;
};

const PAYMENT_TABS: {
  key: PaymentTabKey;
  label: string;
  sublabel: string;
  logo?: string;
}[] = [
  { key: "CARD", label: "Debit/Credit Cards", sublabel: "Visa, Mastercard" },
  {
    key: "BANK_TRANSFER",
    label: "Bank Transfer",
    sublabel: "Allied Bank",
    logo: "/logo/alliedbank.png",
  },
  {
    key: "JAZZCASH",
    label: "Jazz Cash",
    sublabel: "Mobile Wallet",
    logo: "/logo/jazzcash.png",
  },
  {
    key: "EASYPAISA",
    label: "Easy Paisa",
    sublabel: "Mobile Wallet",
    logo: "/logo/easypaisa.svg",
  },
  {
    key: "SADAPAY",
    label: "Sada Pay",
    sublabel: "Mobile Wallet",
    logo: "/logo/sadapay.png",
  },
];

const MANUAL_ACCOUNT_DETAILS: Record<
  Exclude<PaymentTabKey, "CARD">,
  {
    bankName: string;
    accountTitle: string;
    accountLabel: string;
    accountValue: string;
    logo: string;
    gradient: string;
    instructions: string;
  }
> = {
  BANK_TRANSFER: {
    bankName: "Allied Bank Limited (ABL)",
    accountTitle: "Zeeshan Ahmad Chaudhry",
    accountLabel: "IBAN",
    accountValue: "PK95ABPA0010010882520048",
    logo: "/logo/alliedbank.png",
    gradient: "from-blue-800 via-blue-900 to-slate-950",
    instructions:
      "Transfer the total amount to our Allied Bank account, then enter your transaction reference (TID) below.",
  },
  JAZZCASH: {
    bankName: "JazzCash Mobile Wallet",
    accountTitle: "Zeeshan Ahmad",
    accountLabel: "Mobile Number",
    accountValue: "0310-7654321",
    logo: "/logo/jazzcash.png",
    gradient: "from-rose-600 via-red-700 to-amber-700",
    instructions:
      "Send the total amount via JazzCash wallet transfer, then enter your TID / reference number below.",
  },
  EASYPAISA: {
    bankName: "Easypaisa Mobile Wallet",
    accountTitle: "Zeeshan Ahmad",
    accountLabel: "Mobile Number",
    accountValue: "0300-1234567",
    logo: "/logo/easypaisa.svg",
    gradient: "from-green-600 to-emerald-800",
    instructions:
      "Send the total amount via Easypaisa wallet transfer, then enter your TID / reference number below.",
  },
  SADAPAY: {
    bankName: "SadaPay Mobile Wallet",
    accountTitle: "Mohid Faisal",
    accountLabel: "Mobile Number",
    accountValue: "0321 4067 018",
    logo: "/logo/sadapay.png",
    gradient: "from-teal-500 to-cyan-700",
    instructions:
      "Send the total amount via SadaPay transfer, then enter your transaction reference number below.",
  },
};

export default function UpgradeCheckoutDialog({
  plan,
  billingCycle,
  onBillingCycleChange,
  cardAvailable,
  cardUnavailableReason,
  checkoutBusy,
  onCardCheckout,
  onClose,
  onProofSubmitted,
}: Props) {
  const [activeTab, setActiveTab] = useState<PaymentTabKey>(
    cardAvailable ? "CARD" : "BANK_TRANSFER"
  );
  const [referenceId, setReferenceId] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (plan) {
      setActiveTab(cardAvailable ? "CARD" : "BANK_TRANSFER");
      setReferenceId("");
      setReceiptUrl("");
      setCopiedField(null);
    }
  }, [plan, cardAvailable]);

  if (!plan) return null;

  const features = (plan.features || {}) as Record<string, unknown>;
  const currency = typeof features.currency === "string" ? features.currency : "PKR";
  const baseMonthly = Number(plan.priceMonthlyUsd) || 0;
  const discountPercent =
    features.yearlyDiscountPercent !== undefined &&
    Number.isFinite(Number(features.yearlyDiscountPercent))
      ? Number(features.yearlyDiscountPercent)
      : 15;

  const rawAnnualFull = baseMonthly * 12;
  const annualTotal =
    features.annualPrice !== undefined && Number.isFinite(Number(features.annualPrice))
      ? Number(features.annualPrice)
      : rawAnnualFull * (1 - discountPercent / 100);

  const subtotal = billingCycle === "yearly" ? rawAnnualFull : baseMonthly;
  const totalDue = billingCycle === "yearly" ? annualTotal : baseMonthly;
  const savings = billingCycle === "yearly" ? Math.max(0, rawAnnualFull - annualTotal) : 0;

  const numericTotal =
    totalDue > 0 && totalDue < 10 ? Number(totalDue.toFixed(2)) : Math.round(totalDue);

  const handleCopy = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value.replace(/\s+/g, ""));
      setCopiedField(field);
      toast.success(`${field} copied!`);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      toast.error("Could not copy automatically.");
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setReceiptUrl(data.url);
      toast.success("Receipt uploaded!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload receipt");
    } finally {
      setUploading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === "CARD") return;
    if (!referenceId.trim()) {
      toast.error("Please enter the Transaction ID / Ref #.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/billing/manual-payment/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: plan.code,
          amount: numericTotal,
          method: activeTab,
          referenceId: referenceId.trim(),
          receiptUrl: receiptUrl || undefined,
          billingCycle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit payment proof");

      toast.success(
        "Payment proof submitted! Your plan will be activated once verified by our team."
      );
      setReferenceId("");
      setReceiptUrl("");
      onProofSubmitted?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit payment proof");
    } finally {
      setSubmitting(false);
    }
  };

  const manualInfo = activeTab !== "CARD" ? MANUAL_ACCOUNT_DETAILS[activeTab] : null;

  return (
    <Dialog
      open={true}
      onOpenChange={(open) => {
        if (!open && !checkoutBusy && !submitting) onClose();
      }}
    >
      <DialogContent
        size="4xl"
        className="p-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto gap-0"
      >
        {/* Header */}
        <DialogHeader className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800">
          <DialogTitle className="text-lg sm:text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <span>Select Payment Method</span>
            <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-900/60 capitalize">
              {plan.name}
            </span>
          </DialogTitle>
        </DialogHeader>

        {/* Horizontal Payment Method Tabs (Daraz Cashier style) */}
        <div className="px-4 sm:px-6 pt-4 pb-3 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-200/80 dark:border-slate-800">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {PAYMENT_TABS.map((tab) => {
              const isSelected = activeTab === tab.key;
              const isCardDisabled = tab.key === "CARD" && !cardAvailable;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`relative flex flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-3.5 text-center border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-white dark:bg-slate-900 border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm"
                      : isCardDisabled
                      ? "bg-slate-100/70 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800 opacity-70 hover:opacity-90"
                      : "bg-white/70 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-900"
                  }`}
                >
                  {isCardDisabled && (
                    <span className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 leading-none">
                      Unavailable
                    </span>
                  )}
                  <div className="w-10 h-10 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-center p-1.5 shrink-0">
                    {tab.logo ? (
                      <img
                        src={tab.logo}
                        alt={tab.label}
                        className={`w-full h-full object-contain ${
                          isCardDisabled ? "grayscale" : ""
                        }`}
                      />
                    ) : (
                      <CreditCard
                        className={`w-6 h-6 ${
                          isCardDisabled
                            ? "text-slate-400"
                            : isSelected
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-sky-500"
                        }`}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold leading-tight truncate ${
                        isSelected
                          ? "text-indigo-700 dark:text-indigo-300"
                          : "text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {tab.label}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-none">
                      {tab.sublabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Two-Column Body: Payment Details (Left) + Order Summary (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 sm:p-6 bg-white dark:bg-slate-900">
          {/* Left: Selected Payment Panel */}
          <div className="lg:col-span-7 space-y-4">
            {activeTab === "CARD" ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/30">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                      Debit / Credit Card (Safepay)
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400">
                      VISA
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400">
                      Mastercard
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-400">
                      PayPak
                    </span>
                  </div>
                </div>

                {cardAvailable ? (
                  <>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      You will be redirected to Safepay&apos;s PCI-DSS encrypted checkout page to enter your card details securely. Your plan activates automatically right after payment.
                    </p>
                    <Button
                      type="button"
                      disabled={checkoutBusy}
                      onClick={() => onCardCheckout(plan.code, billingCycle)}
                      className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                    >
                      {checkoutBusy ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin mr-2" />
                          Redirecting to Safepay…
                        </>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 mr-2" />
                          Pay {formatPlanPrice(numericTotal, currency)} Securely
                        </>
                      )}
                    </Button>
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                          Card payments are currently unavailable
                        </p>
                        <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-1 leading-relaxed">
                          {cardUnavailableReason}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(["BANK_TRANSFER", "JAZZCASH", "EASYPAISA", "SADAPAY"] as const).map(
                        (altKey) => (
                          <Button
                            key={altKey}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setActiveTab(altKey)}
                            className="bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                          >
                            Use {PAYMENT_TABS.find((t) => t.key === altKey)?.label}
                          </Button>
                        )
                      )}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  Card details are never stored on our servers.
                </p>
              </div>
            ) : (
              manualInfo && (
                <form onSubmit={handleManualSubmit} className="space-y-4">
                  {/* Styled Account Details Card */}
                  <div
                    className={`rounded-2xl bg-gradient-to-br ${manualInfo.gradient} text-white p-4 shadow-md space-y-3`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                          <img
                            src={manualInfo.logo}
                            alt={manualInfo.bankName}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div>
                          <p className="font-bold text-sm leading-tight">
                            {manualInfo.bankName}
                          </p>
                          <p className="text-[11px] text-white/80">
                            Account Title: {manualInfo.accountTitle}
                          </p>
                        </div>
                      </div>
                      <Badge className="bg-white/20 hover:bg-white/20 text-white border-0 text-[10px]">
                        Manual Transfer
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-3 py-2.5">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase tracking-wider text-white/75 block">
                          {manualInfo.accountLabel}
                        </span>
                        <span className="font-mono font-bold text-sm tracking-wide break-all">
                          {manualInfo.accountValue}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          handleCopy(manualInfo.accountValue, manualInfo.accountLabel)
                        }
                        className="shrink-0 h-8 text-xs font-bold bg-white/90 hover:bg-white text-slate-900 cursor-pointer"
                      >
                        {copiedField === manualInfo.accountLabel ? (
                          <>
                            <Check className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 mr-1" />
                            Copy
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {manualInfo.instructions}
                  </p>

                  {/* Transaction Reference + Screenshot Upload */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor="modal-tid"
                        className="text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        Transaction ID / Ref # <span className="text-rose-500">*</span>
                      </Label>
                      <Input
                        id="modal-tid"
                        type="text"
                        placeholder="e.g. TID / Ref No"
                        value={referenceId}
                        onChange={(e) => setReferenceId(e.target.value)}
                        required
                        className="h-10 rounded-xl"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Receipt Screenshot (optional)
                      </Label>
                      <div className="flex items-center gap-2 h-10">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={uploading}
                          asChild
                          className="h-10 rounded-xl px-3.5 cursor-pointer"
                        >
                          <label className="flex items-center gap-2 cursor-pointer">
                            {uploading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <UploadCloud className="w-4 h-4" />
                            )}
                            <span className="text-xs font-semibold">
                              {receiptUrl ? "Change File" : "Upload Receipt"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={handleUpload}
                              disabled={uploading}
                            />
                          </label>
                        </Button>
                        {receiptUrl && (
                          <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Ready
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting || uploading}
                    className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-500/15 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        Submitting Payment…
                      </>
                    ) : (
                      `Submit Payment (${formatPlanPrice(numericTotal, currency)})`
                    )}
                  </Button>
                </form>
              )
            )}
          </div>

          {/* Right: Order Summary (Daraz Cashier style) */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-5 space-y-4 sticky top-4">
              <h4 className="font-extrabold text-base text-slate-900 dark:text-white">
                Order Summary
              </h4>

              {/* Billing Cycle Toggle */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => onBillingCycleChange("monthly")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    billingCycle === "monthly"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => onBillingCycleChange("yearly")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    billingCycle === "yearly"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Yearly <span className="text-emerald-600 dark:text-emerald-400">(-{discountPercent}%)</span>
                </button>
              </div>

              <div className="space-y-2.5 text-sm pt-1">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                  <span className="capitalize">
                    {plan.name} Plan ({billingCycle === "yearly" ? "12 months" : "1 month"})
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatPlanPrice(subtotal, currency)}
                  </span>
                </div>

                {savings > 0 && (
                  <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                    <span>Annual Discount ({discountPercent}%)</span>
                    <span className="tabular-nums">
                      -{formatPlanPrice(savings, currency)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                  <span>Payment Method</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {PAYMENT_TABS.find((t) => t.key === activeTab)?.label}
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-700 pt-3 flex items-baseline justify-between gap-2">
                <span className="font-bold text-sm text-slate-900 dark:text-white">
                  Total Amount
                </span>
                <span className="text-xl sm:text-2xl font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                  {formatPlanPrice(numericTotal, currency)}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {activeTab === "CARD" && cardAvailable
                    ? "Instant activation upon successful payment."
                    : "Your plan activates promptly once your transfer proof is verified."}
                </span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
