"use client";

import * as React from "react";
import { useState } from "react";
import {
  Anchor, CheckCircle2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Eye, Globe2, Loader2, Mail, MessageSquare, Package, Phone, Plane, Send,
  ShieldCheck, TrainFront, Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  getProviderTypeLabel, getServiceModeLabel,
  type MarketplaceSnapshot, type PublicVendor, type RfqAttachment,
} from "@/lib/marketplace/types";

export const MKT_INPUT =
  "w-full h-9 rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm";
export const MKT_INPUT_SOFT =
  "h-9 rounded-lg border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 text-xs sm:text-sm";
export const MKT_CARD =
  "rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900";
export const MKT_SECTION =
  "rounded-xl border border-blue-100 dark:border-zinc-800 bg-[#F8FBFF]/60 dark:bg-zinc-950/40 p-4 space-y-3";
export const MKT_BTN_PRIMARY =
  "bg-[#0057FF] hover:bg-[#0046D5] text-white font-semibold cursor-pointer";
export const MKT_BTN_OUTLINE =
  "border-blue-200 dark:border-zinc-700 text-xs cursor-pointer";

export async function mktFetch<T extends Record<string, unknown> = Record<string, unknown>>(
  url: string,
  opts?: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; fallbackError?: string; silent?: boolean }
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  try {
    const res = await fetch(url, {
      method: opts?.method ?? "GET",
      cache: opts?.method && opts.method !== "GET" ? undefined : "no-store",
      headers: opts?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok && !opts?.silent) {
      toast.error(typeof data?.error === "string" ? data.error : opts?.fallbackError || "Request failed.");
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    if (!opts?.silent) toast.error(opts?.fallbackError || "Network error. Please try again.");
    return { ok: false, status: 0, data: {} as T & { error?: string } };
  }
}

export async function readAttachments(
  files: FileList | null,
  existing: RfqAttachment[],
  max = 5
): Promise<RfqAttachment[]> {
  if (!files || files.length === 0) return existing;
  const next = [...existing];
  for (const file of Array.from(files).slice(0, max - next.length)) {
    if (file.size > 1024 * 1024) {
      toast.error(`${file.name} exceeds 1 MB limit.`);
      continue;
    }
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(file);
    });
    next.push({ name: file.name, size: file.size, type: file.type, dataUrl });
  }
  return next;
}

export function ServiceModeIcon({ mode, className = "w-4 h-4" }: { mode: string; className?: string }) {
  if (mode === "AIR_FREIGHT") return <Plane className={className} />;
  if (mode === "SEA_FCL" || mode === "SEA_LCL") return <Anchor className={className} />;
  if (mode === "ROAD_FREIGHT") return <Truck className={className} />;
  if (mode === "RAIL_FREIGHT") return <TrainFront className={className} />;
  return <Package className={className} />;
}

const STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70",
  QUOTED: "bg-blue-50 text-[#0057FF] border-blue-200 dark:bg-blue-950/50 dark:text-sky-300 dark:border-blue-800/70",
  AWARDED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70",
  CLOSED: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${STATUS_STYLES[status] ?? STATUS_STYLES.OPEN}`}>
      {status}
    </span>
  );
}

export function ListingViewsBadge({
  viewCount, quoteCount, compact = false, pill = false,
}: {
  viewCount?: number | null; quoteCount: number; compact?: boolean; pill?: boolean;
}) {
  const count = Math.max(viewCount ?? 0, quoteCount);
  const shape = pill ? "rounded-full px-2.5 py-0.5 text-[11px]" : compact ? "rounded px-1.5 py-0.5 text-[9px]" : "rounded-md px-2 py-0.5 text-[10px]";
  if (count === 0) {
    return <span className={`${shape} bg-emerald-500 text-white font-extrabold uppercase tracking-wider`}>NEW</span>;
  }
  return (
    <span className={`inline-flex items-center gap-1 ${shape} bg-slate-100 dark:bg-zinc-800 font-semibold text-slate-600 dark:text-slate-300 tabular-nums`}>
      <Eye className={compact ? "w-2.5 h-2.5 text-[#0057FF]" : "w-3 h-3 text-[#0057FF]"} />
      {compact ? count : `Read · ${count} ${count === 1 ? "vendor" : "vendors"}`}
    </span>
  );
}

export function MktField({
  label, className = "min-w-0 space-y-1", children,
}: {
  label: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-200">{label}</Label>
      {children}
    </div>
  );
}

export function MktSelect({
  value, onValueChange, options, placeholder, triggerClassName = MKT_INPUT,
}: {
  value: string;
  onValueChange: (val: string) => void;
  options: ReadonlyArray<string | { value: string; label: string }>;
  placeholder?: string;
  triggerClassName?: string;
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={triggerClassName}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="bg-white dark:bg-zinc-900 border-blue-200 dark:border-zinc-700">
        {options.map((opt) => {
          const val = typeof opt === "string" ? opt : opt.value;
          const lbl = typeof opt === "string" ? opt : opt.label;
          return <SelectItem key={val} value={val}>{lbl}</SelectItem>;
        })}
      </SelectContent>
    </Select>
  );
}

export function SegmentedToggle<T extends string>({
  value,
  onChange,
  options,
  variant = "pill",
  activeClass = "bg-[#0057FF] text-white",
  className = "",
}: {
  value: T;
  onChange: (val: T) => void;
  options: ReadonlyArray<{ value: T; label: string; icon?: React.ComponentType<{ className?: string }> }>;
  variant?: "pill" | "grid";
  activeClass?: string;
  className?: string;
}) {
  const wrapCls = variant === "grid"
    ? `grid grid-cols-2 rounded-lg border border-blue-200 dark:border-zinc-700 bg-[#F0F6FF] dark:bg-zinc-950 p-0.5 h-9 text-xs ${className}`
    : `inline-flex rounded-full border border-blue-200 dark:border-zinc-700 bg-[#F0F6FF] dark:bg-zinc-950 p-0.5 text-xs ${className}`;
  return (
    <div className={wrapCls}>
      {options.map(({ value: val, label, icon: Icon }) => (
        <button
          key={val}
          type="button"
          onClick={() => onChange(val)}
          className={`inline-flex items-center justify-center gap-1 font-semibold cursor-pointer ${
            variant === "grid" ? "rounded-md" : "rounded-full px-2.5 py-1"
          } ${value === val ? activeClass : "text-[#475569] dark:text-slate-400"}`}
        >
          {Icon && <Icon className={variant === "grid" ? "w-3.5 h-3.5 shrink-0" : "w-3 h-3"} />}
          {label}
        </button>
      ))}
    </div>
  );
}

export function MktPagination({
  totalItems, page, pageSize, onPageChange, onPageSizeChange, noun,
  sizes = [10, 20, 50, 100], className = "pt-1", outline = false,
}: {
  totalItems: number; page: number; pageSize: number;
  onPageChange: (next: number) => void; onPageSizeChange: (nextSize: number) => void;
  noun: string; sizes?: number[]; className?: string; outline?: boolean;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);
  const btnCls = outline
    ? "h-8 w-8 rounded-lg border-blue-200/80 dark:border-zinc-700 cursor-pointer"
    : "h-8 w-8 rounded-lg bg-white/80 dark:bg-zinc-900 hover:bg-blue-50 dark:hover:bg-zinc-800 cursor-pointer";
  const nav = [
    { label: "First page", disabled: safePage <= 1, onClick: () => onPageChange(1), Icon: ChevronsLeft },
    { label: "Previous page", disabled: safePage <= 1, onClick: () => onPageChange(Math.max(1, safePage - 1)), Icon: ChevronLeft },
    { label: "Next page", disabled: safePage >= totalPages, onClick: () => onPageChange(Math.min(totalPages, safePage + 1)), Icon: ChevronRight },
    { label: "Last page", disabled: safePage >= totalPages, onClick: () => onPageChange(totalPages), Icon: ChevronsRight },
  ];

  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 ${className}`}>
      <span>Showing {start} to {end} of {totalItems} {noun}</span>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <MktSelect
            value={String(pageSize)}
            onValueChange={(val) => { onPageSizeChange(Number(val)); onPageChange(1); }}
            options={sizes.map(String)}
            triggerClassName={
              outline
                ? "h-8 w-[68px] rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-medium text-foreground"
                : "h-8 w-[68px] rounded-lg border-0 shadow-none bg-white dark:bg-zinc-900 text-xs font-medium text-[#0B1F3A] dark:text-white"
            }
          />
        </div>
        <span className="font-semibold text-[#0B1F3A] dark:text-white tabular-nums">Page {safePage} of {totalPages}</span>
        <div className="flex items-center gap-1">
          {nav.map(({ label, disabled, onClick, Icon }) => (
            <Button key={label} type="button" size="icon" variant={outline ? "outline" : "ghost"} disabled={disabled} onClick={onClick} aria-label={label} className={btnCls}>
              <Icon className="w-3.5 h-3.5" />
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UnlockedContactCard({
  title, name, email, phone, website, whatsappLabel = "WhatsApp", variant = "vendor",
}: {
  title: string; name?: string; email: string; phone?: string | null;
  website?: string | null; whatsappLabel?: string; variant?: "shipper" | "vendor";
}) {
  const digits = phone ? phone.replace(/[^\d]/g, "") : "";
  const isShipper = variant === "shipper";
  return (
    <div className={isShipper ? "mt-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4" : "mt-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-white/90 dark:bg-zinc-900/90 p-3"}>
      <div className={isShipper ? "flex items-center gap-2 mb-2" : "mb-1.5"}>
        {isShipper && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
        <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">{title}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#0B1F3A] dark:text-slate-100">
        {name && <span className="font-semibold">{name}</span>}
        <a href={`mailto:${email}`} className="inline-flex items-center gap-1.5 font-medium text-[#0057FF] dark:text-sky-400 hover:underline">
          <Mail className="w-3.5 h-3.5" />{email}
        </a>
        {phone && (
          <>
            <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 font-medium text-[#0B1F3A] dark:text-slate-200 hover:text-[#0057FF] dark:hover:text-sky-400">
              <Phone className="w-3.5 h-3.5" />{phone}
            </a>
            {digits.length >= 7 && (
              <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-0.5 font-semibold transition-colors">
                {whatsappLabel}
              </a>
            )}
          </>
        )}
        {website && (
          <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#475569] dark:text-slate-300 hover:text-[#0057FF] dark:hover:text-sky-400 hover:underline">
            <Globe2 className="w-3.5 h-3.5" />Website
          </a>
        )}
      </div>
    </div>
  );
}

const DM_FIELDS = [
  ["senderName", "Your Name *", "Full name", "text", true],
  ["senderEmail", "Your Email *", "you@company.com", "email", true],
  ["senderCompany", "Company (optional)", "Your company", "text", false],
  ["subject", "Subject *", "Lane or quote inquiry", "text", true],
] as const;

export function DirectMessageModal({
  vendor, onClose, defaultName, defaultEmail, defaultCompany,
}: {
  vendor: PublicVendor | null; onClose: () => void; defaultName: string; defaultEmail: string; defaultCompany: string;
}) {
  const [form, setForm] = useState({ senderName: defaultName, senderEmail: defaultEmail, senderCompany: defaultCompany, subject: "", message: "" });
  const [sending, setSending] = useState(false);

  React.useEffect(() => {
    if (vendor) setForm((f) => ({ ...f, subject: `Shipping Inquiry for ${vendor.companyName}`, message: "" }));
  }, [vendor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    setSending(true);
    const res = await mktFetch(`/api/marketplace/vendors/${vendor.id}/message`, {
      method: "POST", body: form, fallbackError: "Unable to send direct message.",
    });
    setSending(false);
    if (!res.ok) return;
    toast.success(`Direct message sent to ${vendor.companyName}!`);
    onClose();
  };

  return (
    <Dialog open={Boolean(vendor)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md" className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 shadow-2xl">
        {vendor && (
          <div className="space-y-4">
            <DialogHeader className="pb-2.5 border-b border-blue-100 dark:border-zinc-800 space-y-1">
              <DialogTitle className="font-display text-lg font-bold text-[#0B1F3A] dark:text-white pr-6">Direct Message — {vendor.companyName}</DialogTitle>
              <DialogDescription className="text-xs text-[#475569] dark:text-slate-400">
                Send a private inquiry directly to {vendor.companyName} ({vendor.city}, {vendor.country}).
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DM_FIELDS.map(([key, label, placeholder, type, required]) => (
                  <MktField key={key} label={label}>
                    <Input type={type} required={required} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={placeholder} className={MKT_INPUT_SOFT} />
                  </MktField>
                ))}
              </div>
              <MktField label="Message *">
                <Textarea required rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Share shipment route, cargo type, weight, or questions..." className="rounded-lg border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 text-xs sm:text-sm" />
              </MktField>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={onClose} className={`h-9 rounded-lg ${MKT_BTN_OUTLINE}`}>Cancel</Button>
                <Button type="submit" disabled={sending} className={`h-9 rounded-lg text-xs px-4 ${MKT_BTN_PRIMARY}`}>
                  {sending ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1.5" />}
                  {sending ? "Sending..." : "Send Direct Message"}
                </Button>
              </div>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ProviderProfileModal({
  vendor, onClose, onDirectInquiry, onSnapshotUpdated,
}: {
  vendor: PublicVendor | null; onClose: () => void;
  onDirectInquiry: (vendor: PublicVendor) => void;
  onSnapshotUpdated: (snapshot: MarketplaceSnapshot) => void;
}) {
  const [review, setReview] = useState({ authorName: "", company: "", rating: "5", comment: "" });
  const [submitting, setSubmitting] = useState(false);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    setSubmitting(true);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/vendors/${vendor.id}/reviews`, {
      method: "POST", body: { ...review, rating: Number(review.rating) }, fallbackError: "Failed to post review.",
    });
    setSubmitting(false);
    if (!res.ok) return;
    if (res.data.snapshot) onSnapshotUpdated(res.data.snapshot);
    setReview({ authorName: "", company: "", rating: "5", comment: "" });
    toast.success("Thank you! Your review has been published.");
  };

  return (
    <Dialog open={Boolean(vendor)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900">
        {vendor && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3 text-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {vendor.logoUrl && <img src={vendor.logoUrl} alt={vendor.companyName} className="w-10 h-10 rounded-lg object-contain border" />}
                <div>
                  <div className="flex items-center gap-2">
                    <span>{vendor.companyName}</span>
                    {vendor.verified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#0057FF]">
                        <ShieldCheck className="w-3 h-3" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-normal text-slate-500 mt-0.5">{getProviderTypeLabel(vendor.providerType)} · HQ: {vendor.headquarters}</p>
                </div>
              </DialogTitle>
              <DialogDescription>{vendor.description}</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: "Customer Rating", val: `★ ${vendor.rating.toFixed(1)} (${vendor.reviews.length} reviews)`, cls: "text-amber-600" },
                  { label: "Completed Shipments", val: vendor.completedShipments.toLocaleString(), cls: "text-[#0B1F3A] dark:text-white" },
                  { label: "Response Rate & Time", val: `${vendor.responseRatePct}% · ~${vendor.avgResponseHours}h`, cls: "text-[#0057FF]" },
                  { label: "Years & Availability", val: `${vendor.yearsInOperation} yrs · ${vendor.serviceAvailability}`, cls: "text-emerald-700" },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border p-3 bg-[#F8FBFF] dark:bg-zinc-950">
                    <p className="text-slate-500">{m.label}</p>
                    <p className={`text-base font-extrabold mt-0.5 ${m.cls}`}>{m.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border p-3 space-y-2">
                  <p className="font-bold text-[#0B1F3A] dark:text-white">Courier, Air, Sea, Road &amp; Rail Capabilities</p>
                  <div className="flex flex-wrap gap-1.5">
                    {vendor.serviceModes.map((m) => (
                      <span key={m} className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold">
                        <ServiceModeIcon mode={m} className="w-3.5 h-3.5 text-[#0057FF]" />{getServiceModeLabel(m)}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border p-3 space-y-2">
                  <p className="font-bold text-[#0B1F3A] dark:text-white">Operating Countries &amp; Regions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {vendor.operatingCountries.map((c) => <span key={c} className="rounded-md bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold">{c}</span>)}
                    {vendor.regionsServed.map((r) => <span key={r} className="rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-semibold">{r}</span>)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 bg-[#F8FBFF]/60 dark:bg-zinc-950">
                <div className="space-y-1">
                  <p className="font-bold text-[#0B1F3A] dark:text-white">Registration &amp; Contact Information</p>
                  <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
                    {vendor.registrationNumber && <span>Reg #: <strong>{vendor.registrationNumber}</strong></span>}
                    <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-[#0057FF]" />{vendor.contactEmail}</span>
                    {vendor.contactPhone && <span className="inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-[#0057FF]" />{vendor.contactPhone}</span>}
                    {vendor.website && <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#0057FF] hover:underline"><Globe2 className="w-3.5 h-3.5" />Website</a>}
                  </div>
                </div>
                <Button type="button" size="sm" onClick={() => { const t = vendor; onClose(); onDirectInquiry(t); }} className={`rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>
                  <MessageSquare className="w-3.5 h-3.5 mr-1.5" />Send Direct Inquiry
                </Button>
              </div>

              <div className="space-y-3 border-t pt-3">
                <p className="font-bold text-sm text-[#0B1F3A] dark:text-white">Customer Ratings &amp; Reviews ({vendor.reviews.length})</p>
                {vendor.reviews.length === 0 ? (
                  <p className="text-slate-400">No written reviews yet. Be the first to review this provider.</p>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {vendor.reviews.map((rev) => (
                      <div key={rev.id} className="rounded-lg border p-2.5 bg-slate-50/70 dark:bg-zinc-950">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#0B1F3A] dark:text-white">{rev.authorName}{rev.company ? ` (${rev.company})` : ""}</span>
                          <span className="font-bold text-amber-600">★ {rev.rating.toFixed(1)}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 mt-1">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
                <form onSubmit={handleReviewSubmit} className="rounded-xl border p-3 space-y-2 bg-[#F8FBFF]/60 dark:bg-zinc-950">
                  <p className="font-bold text-[#0B1F3A] dark:text-white">Leave a Customer Review</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input required value={review.authorName} onChange={(e) => setReview({ ...review, authorName: e.target.value })} placeholder="Your name *" className="h-8 text-xs" />
                    <Input value={review.company} onChange={(e) => setReview({ ...review, company: e.target.value })} placeholder="Company (optional)" className="h-8 text-xs" />
                    <MktSelect value={review.rating} onValueChange={(v) => setReview({ ...review, rating: v })} options={["5", "4.5", "4", "3", "2", "1"].map((r) => ({ value: r, label: `${r} Stars` }))} triggerClassName="h-8 text-xs" />
                  </div>
                  <Textarea required rows={2} value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} placeholder="Share your shipping experience..." className="text-xs" />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={submitting} className={`h-8 rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>
                      {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}Submit Review
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
