"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { ZodError } from "zod";
import Cookies from "js-cookie";
import {
  ArrowLeft, ArrowRight, Building2, Mail, Clock, Upload,
  CreditCard, Landmark, Smartphone, Banknote, CheckCircle2, Loader2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { OtpInput } from "@/components/ui/otp-input";
import Particles from "@/components/Particles";
import { signupSchema } from "@/zodschemas/signupSchema";
import { syncPlanFeaturesList } from "@/lib/planFeatures";
import {
  AuthCardFrame, AuthShell, IconInputField, PasswordInputWithStrength, SignupPlanCard,
  MANUAL_PAYMENT_ACCOUNTS, formatSignupAmount, getPasswordStrength, getPlanChecklist,
  getPlanPricingMeta, type SignupPlanRecord,
} from "@/components/shared/AuthShell";

const PAYMENT_METHODS = [
  { value: "CARD", label: "Credit / Debit Card", icon: CreditCard, desc: "Visa, Mastercard, PayPak (Safepay)", disabled: false },
  { value: "BANK_TRANSFER", label: "Bank Transfer", icon: Landmark, desc: "Wire or bank deposit" },
  { value: "EASYPAISA", label: "Easypaisa", icon: Smartphone, desc: "Mobile wallet" },
  { value: "JAZZCASH", label: "JazzCash", icon: Smartphone, desc: "Mobile wallet" },
  { value: "CASH", label: "Cash", icon: Banknote, desc: "Cash payment" },
];

const GLASS_CARD =
  "backdrop-blur-xl bg-white/45 dark:bg-slate-950/45 border border-white/60 dark:border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.03)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.25)] rounded-3xl";

function DarkSpaceBackground({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-70" />
      <div className="absolute top-[-10%] left-[-10%] w-[55%] h-[55%] rounded-full bg-indigo-600/15 blur-[120px] animate-pulse" style={{ animationDuration: "8s" }} />
      <div className="absolute bottom-[-10%] right-[-10%] w-[55%] h-[55%] rounded-full bg-purple-600/15 blur-[120px] animate-pulse" style={{ animationDuration: "10s" }} />
      <div className="absolute top-[20%] left-[20%] w-[45%] h-[45%] rounded-full bg-blue-600/10 blur-[100px] pointer-events-none" />
      <Particles particleColors={["#ffffff", "#4f8fff", "#a78bfa"]} particleCount={60} alphaParticles />
    </div>
  );
}

function StepStage({ isDark, extraClass = "", maxWidthClass, children }: { isDark: boolean; extraClass?: string; maxWidthClass: string; children: ReactNode }) {
  return (
    <AuthShell
      showTopLeftLogo={false}
      showFooter={false}
      containerClassName={`min-h-screen flex flex-col items-center justify-center px-4 relative overflow-hidden transition-colors duration-500 ${isDark ? "bg-[#030014]" : "bg-white"} ${extraClass}`}
      background={<DarkSpaceBackground active={isDark} />}
    >
      <motion.div className={`w-full ${maxWidthClass} relative z-10`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        {children}
      </motion.div>
    </AuthShell>
  );
}

function StepHeader({ onBack, title, subtitle, titleClass, wrapperClass }: { onBack: () => void; title: string; subtitle: string; titleClass: string; wrapperClass: string }) {
  return (
    <div className={`flex justify-center w-full pb-4 border-b border-slate-200/50 dark:border-slate-800/40 ${wrapperClass}`}>
      <div className="flex items-center gap-6 text-left w-full max-w-4xl">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onBack}
          className="rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 h-11 w-11"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className={`${titleClass} font-black tracking-tight text-slate-900 dark:text-white leading-tight`}>{title}</h1>
          <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-2">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}

export default function SignupClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { resolvedTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({ companyName: "", name: "", email: "", password: "", confirmPassword: "", phone: "", address: "" });
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [plans, setPlans] = useState<SignupPlanRecord[]>([]);
  const [selectedPlan, setSelectedPlan] = useState("");
  const [isAnnual, setIsAnnual] = useState(false);
  const [step, setStep] = useState<"signup" | "plan" | "payment" | "verification" | "pending">("signup");
  const [verificationCode, setVerificationCode] = useState("");
  const [userId, setUserId] = useState<number | null>(null);
  const [planSelectionToken, setPlanSelectionToken] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState("");
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [activatedViaCard, setActivatedViaCard] = useState(false);
  const [cardAvailable, setCardAvailable] = useState(false);
  const [cardUnavailableReason, setCardUnavailableReason] = useState(
    "Temporarily unavailable — please use JazzCash, Easypaisa, Bank Transfer, or Cash."
  );

  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";

  useEffect(() => {
    fetch("/api/billing/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const available = Boolean(data.cardAvailable);
        setCardAvailable(available);
        if (data.reason) setCardUnavailableReason(data.reason);
        if (!available) setPaymentMethod((prev) => (prev === "CARD" ? "" : prev));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const checkoutParam = searchParams.get("checkout");
    const tracker = searchParams.get("tracker") || searchParams.get("beacon");
    const sig = searchParams.get("sig") || searchParams.get("signature");
    if (checkoutParam === "success" && tracker && sig) {
      setIsLoading(true);
      fetch(`/api/signup/checkout/verify?tracker=${encodeURIComponent(tracker)}&sig=${encodeURIComponent(sig)}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setActivatedViaCard(true);
            setStep("pending");
            toast.success("Payment verified! Your workspace is now active.");
          } else toast.error(data.message || "Could not verify payment session.");
        })
        .catch(() => toast.error("Failed to verify card payment."))
        .finally(() => setIsLoading(false));
    } else if (checkoutParam === "cancelled") {
      toast("Card payment cancelled. You can try again or select another method.");
    }
    const emailParam = searchParams.get("email");
    if (emailParam) setForm((prev) => ({ ...prev, email: emailParam }));
    const errorParam = searchParams.get("error");
    if (errorParam) toast.error(decodeURIComponent(errorParam));
    const userIdParam = searchParams.get("userId");
    const orgIdParam = searchParams.get("orgId");
    if (searchParams.get("step") === "plan" && userIdParam && orgIdParam) {
      setUserId(parseInt(userIdParam, 10));
      setOrgId(parseInt(orgIdParam, 10));
      setStep("plan");
    }
  }, [searchParams]);

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    fetch(tz ? `/api/plans?tz=${encodeURIComponent(tz)}` : "/api/plans")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data?.plans?.length) setPlans(data.plans); })
      .catch((err) => console.error("Failed to load plans:", err));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("File too large. Maximum 5MB.");
    setReceiptFile(file);
    setReceiptPreview(URL.createObjectURL(file));
  };

  const uploadReceipt = async (): Promise<string | null> => {
    if (!receiptFile) return null;
    setUploadingReceipt(true);
    try {
      const formData = new FormData();
      formData.append("file", receiptFile);
      const res = await fetch("/api/signup/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (res.ok && data.url) return data.url;
      toast.error("Receipt upload failed");
      return null;
    } catch {
      toast.error("Receipt upload failed");
      return null;
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSignup = async (planCode: string) => {
    setIsLoading(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        companyName: form.companyName.trim(),
        planCode,
        phone: form.phone.trim(),
        address: form.address.trim(),
      };
      signupSchema.parse({ name: payload.name, email: payload.email, password: payload.password });
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUserId(data.userId);
        if (data.planSelectionToken) setPlanSelectionToken(data.planSelectionToken);
        if (data.organization?.id) setOrgId(data.organization.id);
        setStep("verification");
        toast.success("Verification code sent to your email!");
      } else toast.error(data.message || "Signup failed. Try again.");
    } catch (err) {
      if (err instanceof ZodError) toast.error(err.issues[0].message);
      else {
        console.error("Signup error:", err);
        toast.error("An unexpected error occurred.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleContinueToPlan = () => {
    if (!form.companyName.trim()) return toast.error("Company name is required.");
    if (!form.email.trim()) return toast.error("Email is required.");
    if (!form.password) return toast.error("Password is required.");
    if (getPasswordStrength(form.password) === "weak") return toast.error("Password is too weak.");
    try {
      signupSchema.parse({ email: form.email.trim(), password: form.password });
    } catch (err) {
      if (err instanceof ZodError) return toast.error(err.issues[0].message);
    }
    handleSignup("free");
  };

  const handleGoogleSignup = () => {
    if (!form.companyName.trim()) return toast.error("Company Name is required to set up your workspace.");
    Cookies.set("google_signup_data", JSON.stringify({ companyName: form.companyName.trim() }), { expires: 1 / 24 });
    window.location.href = "/api/auth/google";
  };

  const handleVerification = async () => {
    if (!userId) return toast.error("User ID not found.");
    setIsLoading(true);
    try {
      const res = await fetch("/api/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, verificationCode }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.planSelectionToken) setPlanSelectionToken(data.planSelectionToken);
        setStep("plan");
      } else toast.error(data.message || "Verification failed.");
    } catch {
      toast.error("An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  const updatePlan = async (body: Record<string, unknown>, onOk: () => void, fallbackErr: string) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/signup/update-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, organizationId: orgId, planSelectionToken, ...body }),
      });
      const data = await res.json();
      if (res.ok && data.success) onOk();
      else toast.error(data.message || fallbackErr);
    } catch {
      toast.error("An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePaymentSubmit = async () => {
    if (!paymentMethod) return toast.error("Please select a payment method.");
    if (paymentMethod === "CARD") {
      setIsLoading(true);
      try {
        const res = await fetch("/api/signup/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, planCode: selectedPlan, billingCycle: isAnnual ? "yearly" : "monthly", planSelectionToken }),
        });
        const data = await res.json();
        if (!res.ok || !data.url) {
          if (data.code === "SAFEPAY_UNAVAILABLE" || data.code === "SAFEPAY_NOT_CONFIGURED" || res.status === 503) {
            setCardAvailable(false);
            if (data.message) setCardUnavailableReason(data.message);
            setPaymentMethod("");
            toast.info("Card payments are temporarily unavailable. Please choose JazzCash, Easypaisa, Bank Transfer, or Cash.");
          } else toast.error(data.message || "Failed to start card checkout");
          setIsLoading(false);
          return;
        }
        window.location.href = data.url;
      } catch {
        toast.error("An unexpected error occurred.");
        setIsLoading(false);
      }
      return;
    }
    if (!referenceId.trim()) return toast.error("Please enter a transaction/reference ID.");
    const receiptUrl = receiptFile ? await uploadReceipt() : null;
    updatePlan(
      { planCode: selectedPlan, paymentMethod, referenceId: referenceId.trim(), receiptUrl, billingCycle: isAnnual ? "annually" : "monthly" },
      () => { setStep("pending"); toast.success("Payment submitted successfully! Waiting for approval."); },
      "Failed to submit payment details"
    );
  };

  if (step === "pending") {
    return (
      <StepStage isDark={isDark} maxWidthClass="max-w-lg text-center">
        <Card className={GLASS_CARD}>
          <CardContent className="p-10 space-y-6">
            <div className="w-20 h-20 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-2 shadow-lg shadow-indigo-500/20">
              {activatedViaCard ? <CheckCircle2 className="w-10 h-10 text-white" /> : <Clock className="w-10 h-10 text-white" />}
            </div>
            <h1 className={`text-2xl font-extrabold tracking-tight ${isDark ? "text-white" : "text-gray-900"}`}>
              {activatedViaCard ? "Workspace Activated!" : "Account Pending Approval"}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {activatedViaCard
                ? "Your international card payment has been confirmed and your workspace is ready. Sign in to start managing shipments."
                : "Thank you for signing up! Your payment and reference details are being reviewed by our finance department. Approval usually takes between 1-3 business hours."}
            </p>
            <div className="bg-white/50 dark:bg-slate-950/40 rounded-2xl p-5 border border-slate-100 dark:border-slate-800 text-left space-y-2 text-xs">
              {form.companyName && (
                <div className="flex justify-between"><span className="text-slate-400 font-semibold">Workspace:</span><span className="font-bold text-slate-700 dark:text-slate-300">{form.companyName}</span></div>
              )}
              {form.name && (
                <div className="flex justify-between"><span className="text-slate-400 font-semibold">Owner Name:</span><span className="font-bold text-slate-700 dark:text-slate-300">{form.name}</span></div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Status:</span>
                <span className={`px-2 py-0.5 rounded font-bold uppercase tracking-wider text-[10px] ${activatedViaCard ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"}`}>
                  {activatedViaCard ? "Active" : "Under Review"}
                </span>
              </div>
            </div>
            <Button onClick={() => router.push("/auth/login")} className="w-full py-5 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-500/10 cursor-pointer">
              {activatedViaCard ? "Sign In to Workspace" : "Back to Login"}
            </Button>
          </CardContent>
        </Card>
      </StepStage>
    );
  }

  if (step === "verification") {
    return (
      <StepStage isDark={isDark} maxWidthClass="max-w-[440px]">
        <Card className={GLASS_CARD}>
          <CardContent className="p-8 space-y-6">
            <div className="text-center space-y-2">
              <h1 className={`text-2xl font-extrabold tracking-tight ${isDark ? "text-white" : "text-gray-900"}`}>Verify Email Address</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[280px] mx-auto leading-relaxed">
                We&apos;ve sent a 6-digit confirmation code to <span className="font-bold text-slate-700 dark:text-slate-300">{form.email}</span>.
              </p>
            </div>
            <OtpInput
              idPrefix="verification"
              value={verificationCode}
              onChange={setVerificationCode}
              className="justify-between gap-2.5 py-2"
              inputClassName="w-12 h-14 font-bold bg-white/50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/25 rounded-xl"
            />
            <div className="space-y-3">
              <Button onClick={handleVerification} disabled={verificationCode.length < 6 || isLoading} className="w-full py-5 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-500/10 cursor-pointer flex items-center justify-center">
                {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Verify Code"}
              </Button>
              <button type="button" onClick={() => handleSignup("free")} className="w-full text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
                Resend Verification Code
              </button>
            </div>
          </CardContent>
        </Card>
      </StepStage>
    );
  }

  if (step === "plan") {
    const sortedPlans = [...plans].filter((p) => p.code !== "trial" && p.code !== "free").sort((a, b) => a.priceMonthlyUsd - b.priceMonthlyUsd);
    const trialPlan = plans.find((p) => p.code === "trial");
    const tf = (trialPlan?.features ?? {}) as Record<string, unknown>;
    const trialDays = Number(tf.trialDays) || 7;
    const activeCurrency = (typeof sortedPlans[0]?.features?.currency === "string" && sortedPlans[0].features.currency) || "PKR";
    const trialChecklist = Array.isArray(tf.featuresList)
      ? syncPlanFeaturesList(tf.featuresList as string[], { trialDays })
      : [`${trialDays} Days Access`, "Core Features Included", "Easy upgrade path"];

    return (
      <StepStage isDark={isDark} extraClass="h-screen max-h-screen py-4 overflow-y-auto lg:overflow-y-hidden" maxWidthClass="max-w-[1480px] flex flex-col items-center">
        <StepHeader
          onBack={() => setStep("verification")}
          title="Simple, transparent pricing"
          subtitle="Choose the plan that fits your logistics operation. Start free, upgrade as you grow."
          titleClass="text-3xl sm:text-4xl md:text-5xl lg:text-[44px]"
          wrapperClass="mb-6"
        />
        <div className="flex flex-wrap xl:flex-nowrap justify-center items-stretch gap-4 w-full max-w-[1440px] mx-auto mt-4">
          <SignupPlanCard
            name={trialPlan?.name || "Free Trial"}
            description={(typeof tf.description === "string" && tf.description) || "Test the system with full features. No credit card required upfront."}
            priceLabel={formatSignupAmount(0, activeCurrency)}
            intervalLabel={`/${trialDays} days`}
            checklist={trialChecklist}
            ctaLabel="Start Free Trial"
            loading={isLoading}
            onSelect={() => {
              setSelectedPlan("trial");
              updatePlan({ planCode: "trial" }, () => {
                setStep("pending");
                toast.success(`Registration complete! Your ${trialDays}-day free trial is awaiting approval.`);
              }, "Failed to start free trial.");
            }}
          />
          {sortedPlans.map((plan) => {
            const { currency, discountPercent, annualPrice } = getPlanPricingMeta(plan);
            return (
              <SignupPlanCard
                key={plan.id}
                name={plan.name}
                description={typeof plan.features?.description === "string" ? plan.features.description : ""}
                priceLabel={formatSignupAmount(plan.priceMonthlyUsd, currency)}
                intervalLabel="/month"
                highlighted={plan.code === "growth"}
                checklist={getPlanChecklist(plan)}
                ctaLabel="Choose Plan"
                loading={isLoading}
                onSelect={() => {
                  setSelectedPlan(plan.code);
                  updatePlan({ planCode: plan.code, billingCycle: isAnnual ? "annually" : "monthly" }, () => setStep("payment"), "Failed to update plan selection.");
                }}
                subPrice={
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 font-semibold flex items-center flex-wrap gap-1">
                    <span>{formatSignupAmount(annualPrice, currency)}/year</span>
                    <span className="text-green-600 dark:text-green-400 font-bold ml-0.5">(save {discountPercent}%)</span>
                  </p>
                }
              />
            );
          })}
        </div>
      </StepStage>
    );
  }

  if (step === "payment") {
    const chosenPlan = plans.find((p) => p.code === selectedPlan);
    const chosenMeta = chosenPlan ? getPlanPricingMeta(chosenPlan) : null;
    const dueAmount = chosenPlan && chosenMeta ? (isAnnual ? chosenMeta.annualPrice : chosenPlan.priceMonthlyUsd) : 0;
    const accountRows = MANUAL_PAYMENT_ACCOUNTS[paymentMethod];

    return (
      <StepStage isDark={isDark} extraClass="h-screen max-h-screen pt-4 pb-16" maxWidthClass="max-w-xl flex flex-col items-center">
        <StepHeader
          onBack={() => setStep("plan")}
          title="Submit payment details"
          subtitle="Send subscription fee and enter transaction details below."
          titleClass="text-3xl sm:text-4xl md:text-[36px] lg:text-[38px]"
          wrapperClass="mb-4"
        />
        <Card className={`${GLASS_CARD} overflow-hidden w-full`}>
          <CardContent className="p-6 pt-4 space-y-6">
            {chosenPlan && chosenMeta && (
              <div className="bg-white/40 dark:bg-slate-950/40 rounded-xl p-3 border border-white/60 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/50 dark:border-slate-800/40">
                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Billing Cycle</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold ${!isAnnual ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-slate-500"}`}>Monthly</span>
                    <button type="button" onClick={() => setIsAnnual((v) => !v)} aria-label="Toggle annual billing" className="relative w-8 h-4.5 rounded-full bg-slate-200 dark:bg-slate-800 transition-colors focus:outline-none cursor-pointer">
                      <motion.div className="absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-indigo-600 dark:bg-indigo-400 shadow-xs" animate={{ x: isAnnual ? 14 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 30 }} />
                    </button>
                    <span className={`text-[10px] font-bold flex items-center gap-1 ${isAnnual ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-slate-500"}`}>
                      Yearly
                      <span className="text-[8px] font-extrabold px-1 py-0.2 bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-400 rounded">-{chosenMeta.discountPercent}%</span>
                    </span>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Selected Plan</span>
                    <h4 className="text-sm font-extrabold capitalize text-slate-800 dark:text-white mt-0.5">{chosenPlan.name} Plan</h4>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Amount Due</span>
                    <p className="text-base font-black text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {`${chosenMeta.currency} ${Math.round(dueAmount).toLocaleString()}`}
                      <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 ml-1">{isAnnual ? "/year" : "/month"}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Select Payment Option</Label>
              <div className="grid grid-cols-2 gap-3">
                {PAYMENT_METHODS.map(({ value, label, icon: Icon, desc, disabled }) => {
                  const active = paymentMethod === value;
                  const isCard = value === "CARD";
                  const isDisabled = isCard ? !cardAvailable : disabled;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={isDisabled ? undefined : () => setPaymentMethod(value)}
                      disabled={isDisabled}
                      className={`text-left rounded-xl border p-3.5 transition-all focus:outline-none ${isCard ? "col-span-2" : ""} ${
                        isDisabled
                          ? "opacity-60 border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 cursor-not-allowed"
                          : active
                            ? "border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 dark:border-indigo-500 ring-2 ring-indigo-500/10 cursor-pointer scale-[1.02] shadow-sm"
                            : "border-slate-200 dark:border-slate-800 bg-slate-100/60 hover:bg-slate-100 hover:border-slate-300 dark:bg-slate-900/30 dark:hover:bg-slate-900/50 dark:hover:border-slate-700 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 shrink-0 ${active ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400"}`} />
                          <span className={`text-xs font-bold ${active ? "text-indigo-600 dark:text-indigo-400" : "text-slate-700 dark:text-slate-300"}`}>{label}</span>
                        </div>
                        {isCard && !cardAvailable && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 shrink-0">Unavailable</span>
                        )}
                      </div>
                      <p className="text-[9px] text-slate-400 mt-1 pl-6 leading-normal">{isCard && !cardAvailable ? cardUnavailableReason : desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {accountRows && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="bg-slate-100/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-xs">
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Recipient Account Details</p>
                <div className="space-y-1.5 text-xs">
                  {accountRows.map((row) => (
                    <div key={row.label} className={`flex justify-between ${row.mono ? "items-center gap-2 pt-1 border-t border-slate-200/50 dark:border-slate-800/50" : ""}`}>
                      <span className="text-slate-400">{row.label}</span>
                      <span className={row.mono ? "font-mono font-bold text-indigo-600 dark:text-indigo-400 select-all bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 px-2 py-0.5 rounded break-all" : row.accent ? "font-bold text-indigo-600 dark:text-indigo-400 select-all tracking-wider" : "font-bold text-slate-700 dark:text-slate-300"}>
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {paymentMethod === "CARD" ? (
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 rounded-2xl p-4 space-y-1.5 text-xs">
                <p className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-2"><CreditCard className="w-4 h-4" />Secure Card Checkout (Safepay)</p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  You will be redirected to Safepay&apos;s encrypted checkout page to pay in PKR with Visa, Mastercard, or PayPak. Your workspace activates immediately upon payment.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="referenceId" className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Transaction Reference ID</Label>
                  <div className="relative group">
                    <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                    <Input id="referenceId" value={referenceId} onChange={(e) => setReferenceId(e.target.value)} placeholder="Enter 12-digit transaction ID" className="pl-9 h-9 bg-white/50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/25 rounded-xl transition-all text-sm" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Upload Receipt Screenshot <span className="text-slate-400 dark:text-slate-500">(Optional)</span>
                  </Label>
                  <div onClick={() => fileInputRef.current?.click()} className={`border border-dashed rounded-xl p-3 text-center cursor-pointer transition-all hover:border-indigo-400/80 bg-white/40 dark:bg-slate-950/20 ${receiptPreview ? "border-green-400 bg-green-50/20 dark:bg-green-950/10" : "border-slate-200 dark:border-slate-800"}`}>
                    {receiptPreview ? (
                      <div className="space-y-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={receiptPreview} alt="Receipt preview" className="max-h-12 mx-auto rounded-lg shadow-sm" />
                        <p className="text-xs text-green-600 dark:text-green-400 font-bold flex items-center justify-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Receipt Attached</p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Upload className="w-5 h-5 text-slate-400 dark:text-slate-700 mx-auto" />
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Click to upload screenshot</p>
                        <p className="text-[9px] text-slate-400">PNG, JPG up to 5MB</p>
                      </div>
                    )}
                  </div>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleReceiptChange} className="hidden" />
                </div>
              </>
            )}

            <Button
              onClick={handlePaymentSubmit}
              disabled={!paymentMethod || (paymentMethod !== "CARD" && !referenceId.trim()) || isLoading || uploadingReceipt}
              className="w-full h-10 text-sm bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-600 text-white font-bold rounded-xl shadow-md shadow-indigo-500/10 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {isLoading || uploadingReceipt ? (
                <><Loader2 className="w-4 h-4 animate-spin" />{uploadingReceipt ? "Uploading..." : paymentMethod === "CARD" ? "Redirecting to Safepay..." : "Processing..."}</>
              ) : paymentMethod === "CARD" ? (
                <>Pay Securely with Card <ArrowRight className="w-4 h-4" /></>
              ) : (
                <>Submit Details &amp; Complete Setup <CheckCircle2 className="w-4 h-4" /></>
              )}
            </Button>
          </CardContent>
        </Card>
      </StepStage>
    );
  }

  return (
    <AuthCardFrame title="Register" googleLabel="Sign up with Google" onGoogleClick={handleGoogleSignup}>
      <div className="space-y-4">
        <IconInputField id="companyName" name="companyName" label="Company Name" value={form.companyName} onChange={handleChange} placeholder="Acme Logistics Ltd" icon={Building2} />
        <IconInputField id="email" name="email" type="email" label="Work Email Address" value={form.email} onChange={handleChange} placeholder="jane@company.com" icon={Mail} />
        <PasswordInputWithStrength id="password" name="password" label="Password" value={form.password} onChange={handleChange} showStrength />

        <div className="flex items-start gap-2.5 pt-2 text-left">
          <Checkbox id="agreeMarketing" checked={agreeMarketing} onCheckedChange={(c) => setAgreeMarketing(!!c)} className="mt-1 accent-indigo-600 focus:ring-indigo-500 h-4 w-4 rounded border-slate-300" />
          <Label htmlFor="agreeMarketing" className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed cursor-pointer select-none">
            I agree to receive product updates and special offers via WhatsApp and SMS. You can withdraw consent anytime. More info in{" "}
            <Link href="/privacy" className="text-indigo-600 dark:text-indigo-400 hover:underline">Privacy Policy</Link>.
          </Label>
        </div>

        <Button onClick={handleContinueToPlan} disabled={getPasswordStrength(form.password) === "weak" || isLoading} className="w-full h-11 text-sm bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold rounded-xl shadow-md shadow-indigo-500/10 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center">
          {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Register"}
        </Button>

        <div className="text-xs text-center text-slate-400 dark:text-slate-500 leading-relaxed pt-2">
          By continuing you agree with our{" "}
          <Link href="/terms" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Terms of Service</Link>{" "}
          and confirm that you have read our{" "}
          <Link href="/privacy" className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">Privacy Policy</Link>.
          We may send you product updates and special offers via email. You can opt out anytime (see Privacy Policy).
        </div>

        <p className="text-sm text-center pt-4 text-slate-500 dark:text-slate-400 font-medium">
          Already have an account?{" "}
          <Link href="/auth/login" className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline">Log in</Link>
        </p>
      </div>
    </AuthCardFrame>
  );
}
