"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Loader2, Mail, Save, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { CitySelect, CountryFlagSelect, findCountryByName } from "@/components/ui/location-pickers";
import {
  CARGO_TYPES, CUSTOMER_SEGMENTS, GLOBAL_REGIONS, INCOTERMS, PRICE_RANGE_TIERS,
  PROVIDER_TYPES, RFQ_VISIBILITIES, SERVICE_MODES, SUPPORTED_CURRENCIES,
  type MarketplaceSnapshot, type PublicVendor, type RfqAttachment,
} from "@/lib/marketplace/types";
import { getCountryBusinessProfile } from "@/lib/marketplace/international";
import {
  MKT_BTN_OUTLINE, MKT_BTN_PRIMARY, MKT_INPUT, MKT_SECTION,
  MktField, MktSelect, ServiceModeIcon, mktFetch, readAttachments,
} from "./shared";

export type PendingVerification = { target: "inquiry" | "vendor"; id: number; email: string; label: string };

export type VerifiedPayload = {
  target: "inquiry" | "vendor"; snapshot?: MarketplaceSnapshot;
  inquiryId?: number; referenceCode?: string; companyName?: string;
};

export type RfqFormState = {
  customerType: "B2B" | "B2C"; customerSegment: string; customerName: string; companyName: string;
  customerEmail: string; customerPhone: string; serviceMode: string; cargoType: string;
  originCountry: string; originCity: string; originPostalCode: string;
  destinationCountry: string; destinationCity: string; destinationPostalCode: string;
  pickupRequired: boolean; deliveryRequired: boolean; weightKg: string;
  lengthCm: string; widthCm: string; heightCm: string; volumeCbm: string; pieces: string;
  incoterm: string; targetDate: string; preferredDeliveryTime: string; expiresAt: string;
  visibility: "PUBLIC" | "PRIVATE" | "INVITE_ONLY"; invitedVendorIds: number[];
  insuranceRequired: boolean; customsRequired: boolean; specialHandling: string;
  attachments: RfqAttachment[]; budgetMax: string; currency: string; notes: string;
};

export function createInitialRfqForm(defaultName = "", defaultCompanyName = "", defaultEmail = ""): RfqFormState {
  return {
    customerType: "B2B", customerSegment: "B2B_ENTERPRISE", customerName: defaultName,
    companyName: defaultCompanyName, customerEmail: defaultEmail, customerPhone: "",
    serviceMode: "AIR_FREIGHT", cargoType: CARGO_TYPES[0], originCountry: "Pakistan", originCity: "",
    originPostalCode: "", destinationCountry: "United Kingdom", destinationCity: "", destinationPostalCode: "",
    pickupRequired: true, deliveryRequired: true, weightKg: "250", lengthCm: "", widthCm: "", heightCm: "",
    volumeCbm: "", pieces: "10", incoterm: "DDP", targetDate: "", preferredDeliveryTime: "", expiresAt: "",
    visibility: "PUBLIC", invitedVendorIds: [], insuranceRequired: false, customsRequired: false,
    specialHandling: "", attachments: [], budgetMax: "", currency: "USD", notes: "",
  };
}

const PICKER_CLS = "rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm";
const SMALL_INPUT = "h-9 bg-white dark:bg-zinc-900 text-xs";
const FORM_SHELL = "rounded-2xl border border-blue-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 shadow-[0_14px_40px_-14px_rgba(0,87,255,0.12)] w-full mb-6";
const SUMMARY_CARD = "rounded-xl border border-blue-200 dark:border-blue-900/60 bg-gradient-to-br from-[#F8FBFF] to-white dark:from-zinc-950 dark:to-zinc-900 p-4 space-y-3 shadow-xs";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Label className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A] dark:text-slate-300 block">{children}</Label>;
}

function TogglePillGroup({
  label, options, selected, onToggle, onSelectAllToggle, activeClass = "bg-[#0057FF] border-[#0057FF] text-white",
}: {
  label: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  selected: string[];
  onToggle: (val: string) => void;
  onSelectAllToggle: () => void;
  activeClass?: string;
}) {
  const allSelected = selected.length === options.length;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-200">{label}</Label>
        <button type="button" onClick={onSelectAllToggle} className="text-[11px] font-semibold text-[#0057FF] hover:underline cursor-pointer">
          {allSelected ? "Reset" : "Select all"}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onToggle(opt.value)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-all cursor-pointer ${
              selected.includes(opt.value) ? activeClass : "bg-white dark:bg-zinc-900 border-blue-200 dark:border-zinc-700 text-[#0B1F3A] dark:text-slate-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function VerificationCard({
  pending, target, onVerified,
}: {
  pending: PendingVerification | null; target: "inquiry" | "vendor"; onVerified: (data: VerifiedPayload) => void;
}) {
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pending || pending.target !== target) return;
    setCode("");
    requestAnimationFrame(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }, [pending, target]);

  if (!pending || pending.target !== target) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setVerifying(true);
    const res = await mktFetch<Omit<VerifiedPayload, "target">>("/api/marketplace/verify", {
      method: "POST",
      body: { action: "verify", type: pending.target, id: pending.id, email: pending.email, code: code.trim() },
      fallbackError: "Invalid verification code.",
    });
    setVerifying(false);
    if (!res.ok) return;
    setCode("");
    onVerified({ target: pending.target, ...res.data });
  };

  const handleResend = async () => {
    setResending(true);
    const res = await mktFetch<{ message?: string }>("/api/marketplace/verify", {
      method: "POST",
      body: { action: "resend", type: pending.target, id: pending.id, email: pending.email },
      fallbackError: "Could not resend verification email.",
    });
    setResending(false);
    if (res.ok) toast.success(res.data.message || `Fresh verification code sent to ${pending.email}.`);
  };

  return (
    <div ref={cardRef} className="mb-6 rounded-2xl border-2 border-[#0057FF]/50 bg-[#F0F6FF] dark:bg-blue-950/30 p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#0057FF] text-white flex items-center justify-center shrink-0"><Mail className="w-5 h-5" /></div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-[#0B1F3A] dark:text-white">Verify Your Email to Publish {pending.label}</h3>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-slate-300 leading-relaxed">
            We sent a 6-digit code and one-click confirmation link to <strong className="text-[#0B1F3A] dark:text-white">{pending.email}</strong>. Your{" "}
            {target === "inquiry" ? "shipping inquiry" : "logistics provider profile"} will appear live on the marketplace immediately after verification.
          </p>
        </div>
      </div>
      <form onSubmit={handleConfirm} className="flex flex-col sm:flex-row gap-3">
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter 6-digit code (e.g. 482910)" maxLength={10} required className="h-11 rounded-xl border-blue-300 dark:border-blue-800 bg-white dark:bg-zinc-950 text-base font-bold tracking-[0.2em] sm:max-w-xs" />
        <Button type="submit" disabled={verifying || !code.trim()} className={`h-11 rounded-xl px-6 ${MKT_BTN_PRIMARY}`}>
          {verifying ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Verifying...</> : "Verify & Publish Live"}
        </Button>
        <Button type="button" variant="outline" disabled={resending} onClick={handleResend} className="h-11 rounded-xl border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 cursor-pointer">
          {resending ? "Sending..." : "Resend Code"}
        </Button>
      </form>
    </div>
  );
}

function FormHeader({
  title, subtitle, isAuthenticated, authLabel, guestLabel, onClose,
}: {
  title: string; subtitle: string; isAuthenticated: boolean; authLabel: string; guestLabel: string; onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-blue-100 dark:border-zinc-800 mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A] dark:text-white">{title}</h3>
        <span className="text-xs text-[#475569] dark:text-slate-400 hidden sm:inline">{subtitle}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${isAuthenticated ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70" : "bg-blue-50 dark:bg-blue-950/40 text-[#0057FF] dark:text-sky-300 border-blue-200 dark:border-blue-800/70"}`}>
          <ShieldCheck className="w-3 h-3" />{isAuthenticated ? authLabel : guestLabel}
        </span>
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1 rounded-full bg-[#0057FF] hover:bg-[#0046D5] text-white px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer">
          <X className="w-3 h-3" />Close form
        </button>
      </div>
    </div>
  );
}

const LOGISTICS_CHECKS = [
  ["pickupRequired", "Pickup Required"], ["deliveryRequired", "Door Delivery"],
  ["customsRequired", "Customs Clearance"], ["insuranceRequired", "Cargo Insurance"],
] as const;

export function PostInquiryForm({
  form, setForm, vendors, isAuthenticated, pendingVerification, onPendingVerification, onPublished, onVerified, onClose,
}: {
  form: RfqFormState; setForm: React.Dispatch<React.SetStateAction<RfqFormState>>; vendors: PublicVendor[];
  isAuthenticated: boolean; pendingVerification: PendingVerification | null;
  onPendingVerification: (p: PendingVerification) => void;
  onPublished: (data: { snapshot?: MarketplaceSnapshot; inquiryId?: number; referenceCode?: string }) => void;
  onVerified: (data: VerifiedPayload) => void; onClose: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const patch = <K extends keyof RfqFormState>(key: K, val: RfqFormState[K]) => setForm((prev) => ({ ...prev, [key]: val }));

  const computedDimStats = useMemo(() => {
    const l = Number(form.lengthCm), w = Number(form.widthCm), h = Number(form.heightCm);
    const pcs = Math.max(1, Number(form.pieces) || 1), actual = Number(form.weightKg) || 0;
    if (l > 0 && w > 0 && h > 0) {
      const volWeight = Number((((l * w * h) / 5000) * pcs).toFixed(2));
      return { volWeight, chargeableWeight: Math.max(actual, volWeight), cbm: Number((((l * w * h) / 1000000) * pcs).toFixed(4)) };
    }
    return null;
  }, [form.lengthCm, form.widthCm, form.heightCm, form.pieces, form.weightKg]);

  const submitInquiry = async (saveAsDraft: boolean) => {
    setSubmitting(true);
    const res = await mktFetch<{ requiresVerification?: boolean; id?: number; email?: string; referenceCode?: string; snapshot?: MarketplaceSnapshot; inquiryId?: number }>("/api/marketplace/inquiries", {
      method: "POST",
      body: {
        ...form, weightKg: Number(form.weightKg),
        lengthCm: form.lengthCm ? Number(form.lengthCm) : undefined,
        widthCm: form.widthCm ? Number(form.widthCm) : undefined,
        heightCm: form.heightCm ? Number(form.heightCm) : undefined,
        volumeCbm: form.volumeCbm ? Number(form.volumeCbm) : computedDimStats?.cbm,
        pieces: Number(form.pieces) || 1, budgetMax: form.budgetMax ? Number(form.budgetMax) : undefined, saveAsDraft,
      },
      fallbackError: "Unable to submit shipping inquiry.",
    });
    setSubmitting(false);
    if (!res.ok) return;
    if (res.data.requiresVerification && res.data.id) {
      const email = res.data.email || form.customerEmail;
      onPendingVerification({ target: "inquiry", id: res.data.id, email, label: res.data.referenceCode || "Your Shipping Inquiry" });
      toast.success(`Verification code sent to ${email}. Enter it below to publish your inquiry live.`);
      return;
    }
    patch("notes", "");
    onPublished(res.data);
    toast.success(`Inquiry ${res.data.referenceCode ?? ""} published! Global vendors can now submit quotes.`);
  };

  const originProfile = getCountryBusinessProfile(form.originCountry);
  const destProfile = getCountryBusinessProfile(form.destinationCountry);
  const lanes = [
    { prefix: "Origin", cKey: "originCountry" as const, cityKey: "originCity" as const, pKey: "originPostalCode" as const, postalLbl: originProfile.postalLabel, ph: "e.g. 54000", countryPh: "Select origin country", cityPh: "Select origin city" },
    { prefix: "Dest.", cKey: "destinationCountry" as const, cityKey: "destinationCity" as const, pKey: "destinationPostalCode" as const, postalLbl: destProfile.postalLabel, ph: "e.g. 67655", countryPh: "Select destination country", cityPh: "Select destination city" },
  ];

  return (
    <div className={FORM_SHELL}>
      <FormHeader title="Post Global Shipping Inquiry" subtitle="· Select mode, route & cargo details for instant quotes" isAuthenticated={isAuthenticated} authLabel="SaaS Verified — Instant Post" guestLabel="Email Verification Required" onClose={onClose} />
      <VerificationCard pending={pendingVerification} target="inquiry" onVerified={onVerified} />

      <form onSubmit={(e) => { e.preventDefault(); void submitInquiry(false); }} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-4">
          <div className={MKT_SECTION}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionTitle>1. Segment &amp; Service Mode</SectionTitle>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOMER_SEGMENTS.map((seg) => (
                  <button key={seg.value} type="button" onClick={() => setForm((p) => ({ ...p, customerSegment: seg.value, customerType: seg.customerType }))} className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer border ${form.customerSegment === seg.value ? "bg-[#0057FF] text-white border-[#0057FF] shadow-2xs" : "bg-white dark:bg-zinc-900 border-blue-200 dark:border-zinc-700 text-[#475569] dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white"}`}>
                    {seg.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {SERVICE_MODES.map((m) => (
                <button key={m.value} type="button" onClick={() => patch("serviceMode", m.value)} className={`rounded-lg border px-2.5 py-2.5 text-left transition-all cursor-pointer flex items-center gap-2 ${form.serviceMode === m.value ? "border-[#0057FF] bg-[#0057FF] text-white shadow-xs" : "border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0B1F3A] dark:text-slate-200 hover:border-blue-300 dark:hover:border-zinc-600"}`}>
                  <ServiceModeIcon mode={m.value} className="w-4 h-4 shrink-0" />
                  <span className="text-[11px] font-semibold leading-tight line-clamp-2">{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={MKT_SECTION}>
            <SectionTitle>2. International Trade Lane (Origin &rarr; Destination)</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              {lanes.map((ln) => (
                <div key={ln.prefix} className="contents">
                  <MktField label={`${ln.prefix} Country *`} className="lg:col-span-2 min-w-0 space-y-1">
                    <CountryFlagSelect value={form[ln.cKey]} onValueChange={(val) => setForm((p) => ({ ...p, [ln.cKey]: val, [ln.cityKey]: "" }))} placeholder={ln.countryPh} triggerClassName={PICKER_CLS} />
                  </MktField>
                  <MktField label={`${ln.prefix} City *`} className="lg:col-span-2 min-w-0 space-y-1">
                    <CitySelect countryCode={form[ln.cKey]} value={form[ln.cityKey]} onValueChange={(val) => patch(ln.cityKey, val)} allowCustom placeholder={ln.cityPh} triggerClassName={PICKER_CLS} />
                  </MktField>
                  <MktField label={`${ln.prefix} ${ln.postalLbl}`} className="lg:col-span-2 min-w-0 space-y-1">
                    <Input value={form[ln.pKey]} onChange={(e) => patch(ln.pKey, e.target.value)} placeholder={ln.ph} className={MKT_INPUT} />
                  </MktField>
                </div>
              ))}
            </div>
          </div>

          <div className={MKT_SECTION}>
            <SectionTitle>3. Cargo Specifications, Dimensions &amp; Commercial Terms</SectionTitle>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <MktField label="Cargo Category *" className="col-span-2 min-w-0 space-y-1"><MktSelect value={form.cargoType} onValueChange={(v) => patch("cargoType", v)} options={CARGO_TYPES} /></MktField>
              <MktField label="Pieces *"><Input type="number" min="1" required value={form.pieces} onChange={(e) => patch("pieces", e.target.value)} className={MKT_INPUT} /></MktField>
              <MktField label="Weight (kg) *"><Input type="number" step="any" min="0.1" required value={form.weightKg} onChange={(e) => patch("weightKg", e.target.value)} className={MKT_INPUT} /></MktField>
              <MktField label="Volume (CBM)"><Input type="number" step="any" min="0" value={form.volumeCbm} onChange={(e) => patch("volumeCbm", e.target.value)} placeholder="Auto/Opt." className={MKT_INPUT} /></MktField>
              <MktField label="Incoterm"><MktSelect value={form.incoterm} onValueChange={(v) => patch("incoterm", v)} options={INCOTERMS} /></MktField>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              {([["lengthCm", "Length (cm)", "L", "0"], ["widthCm", "Width (cm)", "W", "0"], ["heightCm", "Height (cm)", "H", "0"], ["budgetMax", "Target Budget", "Optional", "1"]] as const).map(([key, label, ph, min]) => (
                <MktField key={key} label={label}><Input type="number" min={min} value={form[key]} onChange={(e) => patch(key, e.target.value)} placeholder={ph} className={MKT_INPUT} /></MktField>
              ))}
              <MktField label="Currency"><MktSelect value={form.currency} onValueChange={(v) => patch("currency", v)} options={SUPPORTED_CURRENCIES} /></MktField>
              <MktField label="Ready / Ship Date"><Input type="date" value={form.targetDate} onChange={(e) => patch("targetDate", e.target.value)} className={MKT_INPUT} /></MktField>
            </div>
            {computedDimStats && (
              <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 px-3 py-2 text-xs flex flex-wrap gap-5 text-[#0B1F3A] dark:text-sky-200">
                <span>Volumetric Weight: <strong>{computedDimStats.volWeight} kg</strong></span>
                <span>Chargeable Weight: <strong>{computedDimStats.chargeableWeight} kg</strong></span>
                <span>Calculated Volume: <strong>{computedDimStats.cbm} CBM</strong></span>
              </div>
            )}
            <MktField label="Shipment Notes & Cargo Description *">
              <Textarea required rows={3} value={form.notes} onChange={(e) => patch("notes", e.target.value)} placeholder="Describe commodity, HS code (if known), packaging type, pickup timing, customs or special handling..." className="rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm resize-y" />
            </MktField>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 xl:sticky xl:top-6">
          <div className={MKT_SECTION}>
            <SectionTitle>4. Shipper Contact Details</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {([
                ["customerName", "Contact Name *", "Full name", "text", true],
                ["companyName", "Company", form.customerType === "B2B" ? "Company name" : "Optional", "text", false],
                ["customerEmail", "Email *", "you@company.com", "email", true],
                ["customerPhone", `Phone (${originProfile.dialCode})`, `${originProfile.dialCode} 300 0000000`, "tel", false],
              ] as const).map(([key, label, ph, type, req]) => (
                <MktField key={key} label={label}><Input type={type} required={req} value={form[key]} onChange={(e) => patch(key, e.target.value)} placeholder={ph} className={MKT_INPUT} /></MktField>
              ))}
            </div>
          </div>

          <div className={MKT_SECTION}>
            <SectionTitle>5. Logistics Options &amp; Compliance</SectionTitle>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {LOGISTICS_CHECKS.map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 rounded-lg border border-blue-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 py-2 cursor-pointer">
                  <Checkbox checked={form[key]} onCheckedChange={(v) => patch(key, Boolean(v))} /><span>{label}</span>
                </label>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <MktField label="Delivery Window"><Input value={form.preferredDeliveryTime} onChange={(e) => patch("preferredDeliveryTime", e.target.value)} placeholder="e.g. 5-7 business days" className={SMALL_INPUT} /></MktField>
              <MktField label="RFQ Expiry"><Input type="date" value={form.expiresAt} onChange={(e) => patch("expiresAt", e.target.value)} className={SMALL_INPUT} /></MktField>
              <MktField label="RFQ Visibility"><MktSelect value={form.visibility} onValueChange={(v) => patch("visibility", v as RfqFormState["visibility"])} options={RFQ_VISIBILITIES} triggerClassName={SMALL_INPUT} /></MktField>
              <MktField label="Special Handling"><Input value={form.specialHandling} onChange={(e) => patch("specialHandling", e.target.value)} placeholder="Fragile, DG, Temp..." className={SMALL_INPUT} /></MktField>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold cursor-pointer hover:bg-blue-50 dark:hover:bg-zinc-800">
                <FileUp className="w-3.5 h-3.5 text-[#0057FF]" />Attach Docs ({form.attachments.length}/5)
                <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.doc,.docx" onChange={async (e) => patch("attachments", await readAttachments(e.target.files, form.attachments))} className="hidden" />
              </label>
              <span className="text-[11px] text-[#475569] dark:text-slate-400">PDF, XLSX, Images</span>
            </div>
            {vendors.length > 0 && (
              <div className="pt-2 border-t border-blue-100 dark:border-zinc-800 space-y-1.5">
                <Label className="text-[11px] font-semibold">Invite Specific Providers (Optional)</Label>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {vendors.slice(0, 10).map((v) => {
                    const selected = form.invitedVendorIds.includes(v.id);
                    return (
                      <button key={v.id} type="button" onClick={() => patch("invitedVendorIds", selected ? form.invitedVendorIds.filter((id) => id !== v.id) : [...form.invitedVendorIds, v.id])} className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border cursor-pointer transition-colors ${selected ? "bg-[#0057FF] text-white border-[#0057FF]" : "bg-white dark:bg-zinc-900 border-blue-200 dark:border-zinc-700 text-[#0B1F3A] dark:text-slate-200"}`}>
                        {v.companyName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className={SUMMARY_CARD}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-white">Ready to Broadcast</span>
              <span className="text-[11px] font-semibold text-[#0057FF]">{form.serviceMode}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-[#475569] dark:text-slate-400">
              <div>Corridor: <strong className="text-[#0B1F3A] dark:text-slate-200">{form.originCountry} &rarr; {form.destinationCountry}</strong></div>
              <div>Load: <strong className="text-[#0B1F3A] dark:text-slate-200">{form.pieces || "1"} pcs &middot; {form.weightKg || "0"} kg</strong></div>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <Button type="submit" disabled={submitting} className={`w-full h-10 rounded-xl text-xs sm:text-sm shadow-sm ${MKT_BTN_PRIMARY}`}>
                {submitting ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Publishing Inquiry...</> : "Publish Inquiry Now"}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" disabled={submitting} onClick={() => void submitInquiry(true)} className={`h-9 rounded-lg font-semibold ${MKT_BTN_OUTLINE}`}>
                  <Save className="w-3.5 h-3.5 mr-1.5" />Save Draft
                </Button>
                <Button type="button" variant="outline" onClick={onClose} className={`h-9 rounded-lg dark:bg-zinc-950 dark:text-slate-200 ${MKT_BTN_OUTLINE}`}>Cancel</Button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

export function RegisterVendorForm({
  currentVendor, defaultCompanyName, defaultEmail, isAuthenticated, pendingVerification,
  onPendingVerification, onActivated, onVerified, onClose,
}: {
  currentVendor: PublicVendor | null; defaultCompanyName: string; defaultEmail: string;
  isAuthenticated: boolean; pendingVerification: PendingVerification | null;
  onPendingVerification: (p: PendingVerification) => void;
  onActivated: (snapshot?: MarketplaceSnapshot) => void;
  onVerified: (data: VerifiedPayload) => void; onClose: () => void;
}) {
  const [form, setForm] = useState({
    companyName: defaultCompanyName, providerType: "FREIGHT_FORWARDER", country: "Pakistan", city: "",
    serviceModes: ["COURIER_PARCEL", "AIR_FREIGHT"], regionsServed: ["South Asia", "Middle East & GCC", "Europe"],
    contactEmail: defaultEmail, contactPhone: "", website: "", headquarters: "", logoUrl: "", registrationNumber: "",
    yearsInOperation: "5", serviceAvailability: "24/7 Global Desk", priceRangeTier: "MID_MARKET",
    typicalDeliveryDays: "2-5 Days", operatingCountries: "", description: "",
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!currentVendor) return;
    setForm((prev) => ({
      ...prev, companyName: currentVendor.companyName, providerType: currentVendor.providerType,
      country: currentVendor.country, city: currentVendor.city,
      serviceModes: currentVendor.serviceModes.length > 0 ? currentVendor.serviceModes : prev.serviceModes,
      regionsServed: currentVendor.regionsServed.length > 0 ? currentVendor.regionsServed : prev.regionsServed,
      website: currentVendor.website || "", description: currentVendor.description,
    }));
  }, [currentVendor]);

  const toggleArr = (key: "serviceModes" | "regionsServed", val: string) =>
    setForm((prev) => {
      const list = prev[key];
      if (list.includes(val)) return list.length === 1 ? prev : { ...prev, [key]: list.filter((x) => x !== val) };
      return { ...prev, [key]: [...list, val] };
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const countryMeta = findCountryByName(form.country);
    setSubmitting(true);
    const res = await mktFetch<{ requiresVerification?: boolean; id?: number; email?: string; companyName?: string; snapshot?: MarketplaceSnapshot }>("/api/marketplace/vendors", {
      method: "POST",
      body: {
        ...form, countryCode: countryMeta?.isoCode ?? "", yearsInOperation: Number(form.yearsInOperation) || 5,
        operatingCountries: form.operatingCountries ? form.operatingCountries.split(",").map((s) => s.trim()).filter(Boolean) : [],
      },
      fallbackError: "Unable to register provider.",
    });
    setSubmitting(false);
    if (!res.ok) return;
    if (res.data.requiresVerification && res.data.id) {
      const email = res.data.email || form.contactEmail;
      onPendingVerification({ target: "vendor", id: res.data.id, email, label: res.data.companyName || form.companyName });
      toast.success(`Verification code sent to ${email}. Enter it below to activate your logistics profile.`);
      return;
    }
    toast.success("Provider profile active! You can now bid on open shipping inquiries.");
    onActivated(res.data.snapshot);
  };

  const profile = getCountryBusinessProfile(form.country);

  return (
    <div className={FORM_SHELL}>
      <FormHeader title={currentVendor ? "Update Provider Profile" : "Register Your Logistics Company"} subtitle="· Review global RFQs & submit competitive quotes" isAuthenticated={isAuthenticated} authLabel="PSS SaaS Verified — Instant" guestLabel="Email 2FA Verification" onClose={onClose} />
      <VerificationCard pending={pendingVerification} target="vendor" onVerified={onVerified} />

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-4">
          <div className={MKT_SECTION}>
            <SectionTitle>1. Company Identity &amp; Headquarters</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <MktField label="Company Name *"><Input required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="e.g., Horizon Global Cargo" className={MKT_INPUT} /></MktField>
              <MktField label="Provider Category *"><MktSelect value={form.providerType} onValueChange={(providerType) => setForm({ ...form, providerType })} options={PROVIDER_TYPES} /></MktField>
              <MktField label="Country *"><CountryFlagSelect value={form.country} onValueChange={(val) => setForm({ ...form, country: val, city: "" })} placeholder="Select country" triggerClassName={PICKER_CLS} /></MktField>
              <MktField label="City / Hub *"><CitySelect countryCode={form.country} value={form.city} onValueChange={(city) => setForm({ ...form, city })} allowCustom placeholder="Select city" triggerClassName={PICKER_CLS} /></MktField>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {([
                ["headquarters", "Headquarters Address / Hub", "e.g. Dubai Logistics City, UAE"],
                ["registrationNumber", profile.verificationDocLabel, profile.verificationPlaceholder],
                ["logoUrl", "Company Logo URL", "https://.../logo.png"],
              ] as const).map(([key, label, ph]) => (
                <MktField key={key} label={label}><Input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={ph} className="h-9 rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs" /></MktField>
              ))}
            </div>
          </div>

          <div className={`${MKT_SECTION} space-y-4`}>
            <SectionTitle>2. Service Capabilities &amp; Global Corridors</SectionTitle>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <TogglePillGroup
                label="Supported Service Modes *"
                options={SERVICE_MODES}
                selected={form.serviceModes}
                onToggle={(v) => toggleArr("serviceModes", v)}
                onSelectAllToggle={() => setForm((p) => ({ ...p, serviceModes: p.serviceModes.length === SERVICE_MODES.length ? [SERVICE_MODES[0].value] : SERVICE_MODES.map((m) => m.value) }))}
              />
              <TogglePillGroup
                label="Regions & Corridors Served *"
                options={GLOBAL_REGIONS.map((r) => ({ value: r, label: r }))}
                selected={form.regionsServed}
                onToggle={(v) => toggleArr("regionsServed", v)}
                onSelectAllToggle={() => setForm((p) => ({ ...p, regionsServed: p.regionsServed.length === GLOBAL_REGIONS.length ? ["Global"] : [...GLOBAL_REGIONS] }))}
                activeClass="bg-[#0B1F3A] dark:bg-[#0057FF] border-[#0B1F3A] dark:border-[#0057FF] text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <MktField label="Operating Countries" className="sm:col-span-1 space-y-1">
                <Input value={form.operatingCountries} onChange={(e) => setForm({ ...form, operatingCountries: e.target.value })} placeholder="Pakistan, UAE, UK, Germany..." className={SMALL_INPUT} />
              </MktField>
              <MktField label="Logistics Capabilities & Fleet Overview *" className="sm:col-span-2 space-y-1">
                <Textarea required rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe your customs brokerage, ports/airports covered, express lanes, or warehousing strengths..." className="rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm resize-y" />
              </MktField>
            </div>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-4 xl:sticky xl:top-6">
          <div className={MKT_SECTION}>
            <SectionTitle>3. Quotes Desk &amp; Contact</SectionTitle>
            <div className="space-y-2.5">
              <MktField label="Quotes Email *"><Input type="email" required value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} placeholder="rfq@company.com" className={MKT_INPUT} /></MktField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <MktField label="Phone / WhatsApp"><Input type="tel" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} placeholder={`${profile.dialCode} 4 000 0000`} className={MKT_INPUT} /></MktField>
                <MktField label="Website (optional)"><Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://yourcompany.com" className={MKT_INPUT} /></MktField>
              </div>
            </div>
          </div>

          <div className={MKT_SECTION}>
            <SectionTitle>4. Operations &amp; SLA Benchmarks</SectionTitle>
            <div className="grid grid-cols-2 gap-2.5">
              <MktField label="Years in Operation"><Input type="number" min="1" value={form.yearsInOperation} onChange={(e) => setForm({ ...form, yearsInOperation: e.target.value })} className={SMALL_INPUT} /></MktField>
              <MktField label="Availability"><Input value={form.serviceAvailability} onChange={(e) => setForm({ ...form, serviceAvailability: e.target.value })} placeholder="24/7 Global Desk" className={SMALL_INPUT} /></MktField>
              <MktField label="Price Tier"><MktSelect value={form.priceRangeTier} onValueChange={(priceRangeTier) => setForm({ ...form, priceRangeTier })} options={PRICE_RANGE_TIERS} triggerClassName={SMALL_INPUT} /></MktField>
              <MktField label="Typical Delivery"><Input value={form.typicalDeliveryDays} onChange={(e) => setForm({ ...form, typicalDeliveryDays: e.target.value })} placeholder="2-5 Days" className={SMALL_INPUT} /></MktField>
            </div>
          </div>

          <div className={SUMMARY_CARD}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-white truncate">{form.companyName.trim() || "Your Logistics Company"}</span>
              <span className="text-[11px] font-semibold text-[#0057FF] shrink-0">{form.serviceModes.length} mode{form.serviceModes.length === 1 ? "" : "s"}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-[#475569] dark:text-slate-400">
              <div className="truncate">Hub: <strong className="text-[#0B1F3A] dark:text-slate-200">{form.city || form.country}</strong></div>
              <div className="truncate">Regions: <strong className="text-[#0B1F3A] dark:text-slate-200">{form.regionsServed.length} selected</strong></div>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <Button type="submit" disabled={submitting} className={`w-full h-10 rounded-xl text-xs sm:text-sm shadow-sm ${MKT_BTN_PRIMARY}`}>
                {submitting ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Saving Profile...</> : currentVendor ? "Save Provider Profile" : "Activate Provider Profile"}
              </Button>
              <Button type="button" variant="outline" onClick={onClose} className={`w-full h-9 rounded-lg dark:bg-zinc-950 dark:text-slate-200 ${MKT_BTN_OUTLINE}`}>Cancel</Button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
