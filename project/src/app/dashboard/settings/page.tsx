"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  CreditCard,
  Hash,
  Lock,
  Sliders,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardLoading, PageHeader } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";

type TabId = "billing" | "bookingNumbering";

interface BillingSettings {
  currency: string;
  tax: string;
  paymentTerms: string;
  invoiceFooter: string;
  invoiceDesign: string;
}
interface BookingNumbering {
  prefix: string;
  suffix: string;
  padding: number;
  nextNumber: number;
  reset: string;
}

const TABS: Array<{ id: TabId; label: string; description: string; icon: LucideIcon }> = [
  { id: "billing", label: "Billing", description: "Manage currency, tax, invoice design", icon: CreditCard },
  { id: "bookingNumbering", label: "Booking Numbers", description: "Prefix, padding and next number for booking numbers", icon: Hash },
];

const BILLING_CURRENCIES = [
  "USD - United States Dollar ($)", "PKR - Pakistani Rupee (Rs)", "EUR - Euro (€)",
  "GBP - British Pound (£)", "AED - UAE Dirham (AED)", "INR - Indian Rupee (₹)",
];

const INVOICE_DESIGNS = [
  { id: "MODERN PURPLE", label: "Modern Purple", brand: "PSS INVOICE", active: "border-[#4F46E5] bg-[#4F46E5]/5", badge: "bg-[#4F46E5]", card: "bg-indigo-950/90", div: "border-gray-700/50", total: "text-[#A5B4FC]" },
  { id: "EXPRESS RED", label: "Express Red", brand: "PSS EXPRESS", active: "border-red-500 bg-red-500/5", badge: "bg-red-500", card: "bg-red-950/90", div: "border-red-900/50", total: "text-[#FCA5A5]" },
];

const safeJson = async <T,>(res: Response, fallback: T): Promise<T> =>
  res.ok ? res.json().catch(() => fallback) : fallback;

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabId>("billing");
  const [saving, setSaving] = useState(false);
  const [billing, setBilling] = useState<BillingSettings>({
    currency: "USD - United States Dollar ($)",
    tax: "0%",
    paymentTerms: "Payment is due upon receipt.",
    invoiceFooter: "Thank you for your business.",
    invoiceDesign: "MODERN PURPLE",
  });
  const [booking, setBooking] = useState<BookingNumbering>({
    prefix: "BK",
    suffix: "",
    padding: 8,
    nextNumber: 1,
    reset: "Never",
  });

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "statuses" || t === "services") {
      router.replace(`/dashboard/settings/services-statuses?tab=${t}`);
      return;
    }
    if (t === "billing" || t === "bookingNumbering") {
      setActiveTab(t);
    }
  }, [searchParams, router]);

  const loadAll = useCallback(async () => {
    try {
      const [bRes, bkRes] = await Promise.all([
        fetch("/api/settings/custom?key=settings_billing"),
        fetch("/api/settings/custom?key=settings_booking_numbering"),
      ]);
      const [b, bk] = await Promise.all([
        safeJson<{ value?: string }>(bRes, {}),
        safeJson<{ value?: string }>(bkRes, {}),
      ]);
      if (b.value) setBilling(JSON.parse(b.value) as BillingSettings);
      if (bk.value) setBooking(JSON.parse(bk.value) as BookingNumbering);
    } catch {
      toast.error("Failed to load settings data");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveCustomKey = async (key: string, val: unknown, okMsg: string, errMsg: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: JSON.stringify(val) }),
      });
      if (res.ok) {
        toast.success(okMsg);
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || errMsg);
      }
    } catch {
      toast.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const bookingPreview = `${booking.prefix || ""}${String(booking.nextNumber || 1).padStart(Number(booking.padding) || 0, "0")}${booking.suffix || ""}`;

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full min-w-0 max-w-full overflow-x-hidden bg-gray-50 dark:bg-zinc-950 min-h-[calc(100vh-64px)] text-sm space-y-5">
      <PageHeader title="Settings" description="Manage your organization billing preferences and booking sequence." />

      <Link
        href="/dashboard/settings/services-statuses"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-3 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/50 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0057FF] text-white flex items-center justify-center shrink-0">
            <Sliders className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
              Services &amp; Shipment Statuses moved to its own Configuration page
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              Manage delivery statuses, services, vendor mappings, modes, transit times, packaging, branches, and offices with live analytics.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0057FF] shrink-0">
          Open page <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>

      <div className="flex flex-col lg:flex-row gap-8 items-start">
        <div className="w-full lg:w-72 shrink-0 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-xl p-3 space-y-1 shadow-sm">
          {TABS.map(({ id, label, description, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-lg text-left transition-all ${
                  active ? "bg-[#4F46E5]/10 text-[#4F46E5] font-semibold border border-[#4F46E5]/20" : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-800/60 border border-transparent"
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? "text-[#4F46E5]" : "text-gray-400"}`} />
                <div className="min-w-0">
                  <span className="block text-sm leading-tight">{label}</span>
                  <span className="block text-xs text-gray-400 dark:text-zinc-500 mt-0.5 font-normal truncate">{description}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex-1 w-full min-w-0">
          {activeTab === "billing" && (
            <form onSubmit={(e) => { e.preventDefault(); void saveCustomKey("settings_billing", billing, "Billing and currency configuration saved!", "Failed to save billing settings"); }} className="space-y-6">
              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="border-b pb-5">
                  <CardTitle className="text-xl font-bold">Currency &amp; Invoicing</CardTitle>
                  <CardDescription>Default currency, payment terms, and invoice footer text.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <SelectField label="DEFAULT CURRENCY *" value={billing.currency} onValueChange={(currency) => setBilling((p) => ({ ...p, currency }))} options={BILLING_CURRENCIES} hint="Used as default for new shipments and invoices." />
                    <Field label="TAX (MANAGED IN SHIPPING CONFIG)" hint="Tax name and rate are configured in Shipping Configuration and applied to all invoices.">
                      <div className="flex items-center gap-3 border rounded-lg px-3.5 py-2 bg-gray-50/50 dark:bg-zinc-800/40">
                        <span className="font-mono">Tax</span>
                        <span className="bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded text-xs border border-blue-200/50">{billing.tax || "0%"}</span>
                        <button type="button" onClick={() => { const n = window.prompt("Enter Tax Percentage (e.g. 5%):", billing.tax); if (n !== null) setBilling((p) => ({ ...p, tax: n })); }} className="text-sm text-indigo-600 hover:text-indigo-800 font-bold ml-auto">Edit →</button>
                      </div>
                    </Field>
                  </div>
                  <Field label="PAYMENT TERMS" hint='Printed in the "Terms" section of every invoice.'>
                    <Textarea value={billing.paymentTerms} onChange={(e) => setBilling((p) => ({ ...p, paymentTerms: e.target.value }))} placeholder="e.g. Payment is due upon receipt." />
                  </Field>
                  <Field label="INVOICE FOOTER" hint="Appears at the bottom of every invoice.">
                    <Textarea value={billing.invoiceFooter} onChange={(e) => setBilling((p) => ({ ...p, invoiceFooter: e.target.value }))} placeholder="e.g. Thank you for your business." />
                  </Field>
                </CardContent>
              </Card>

              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="border-b pb-5">
                  <CardTitle className="text-xl font-bold">Invoice Design</CardTitle>
                  <CardDescription>Choose the visual style for your documents.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {INVOICE_DESIGNS.map((d) => {
                      const sel = billing.invoiceDesign === d.id;
                      return (
                        <div key={d.id} onClick={() => setBilling((p) => ({ ...p, invoiceDesign: d.id }))} className={`relative border-2 rounded-xl p-4 cursor-pointer transition-all ${sel ? d.active : "border-gray-200 dark:border-zinc-800 hover:border-gray-400"}`}>
                          <div className={`${d.badge} text-white px-3 py-1 text-xs font-bold rounded-md inline-block uppercase`}>{d.label}</div>
                          <div className={`mt-4 border rounded-lg p-3 aspect-[4/3] ${d.card} flex flex-col justify-between`}>
                            <div className="flex justify-between"><span className="text-xs font-bold text-white">{d.brand}</span><span className="text-[10px] text-gray-300">#INV-00123</span></div>
                            <div className="space-y-1"><div className="w-1/2 h-1.5 bg-gray-400/50 rounded" /><div className="w-1/3 h-1 bg-gray-400/50 rounded" /></div>
                            <div className={`flex justify-between items-end border-t ${d.div} pt-2`}><span className="text-[10px] text-gray-300">Total</span><span className={`text-sm font-bold ${d.total}`}>$2,500.00</span></div>
                          </div>
                          {sel && <div className={`absolute top-3 right-3 w-5 h-5 ${d.badge} text-white rounded-full flex items-center justify-center`}><Check className="w-3.5 h-3.5" /></div>}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 flex justify-end">
                    <Button type="submit" disabled={saving} className="bg-[#4F46E5] hover:bg-[#4338CA] text-white px-6 font-semibold">Save Changes</Button>
                  </div>
                </CardContent>
              </Card>
            </form>
          )}

          {activeTab === "bookingNumbering" && (
            <form onSubmit={(e) => { e.preventDefault(); void saveCustomKey("settings_booking_numbering", booking, "Booking numbering sequence updated successfully!", "Failed to save booking numbering settings"); }} className="relative min-h-[300px]">
              <div className="absolute inset-0 bg-white/70 dark:bg-zinc-950/70 backdrop-blur-xs flex flex-col items-center justify-center z-50 text-center p-6 rounded-xl">
                <div className="bg-blue-50 dark:bg-blue-950/80 p-4 rounded-full border border-blue-100 dark:border-blue-900/60 mb-4"><Lock className="w-8 h-8 text-blue-600 animate-pulse" /></div>
                <h3 className="text-2xl font-bold">Coming Soon</h3>
                <p className="text-sm text-muted-foreground mt-2 max-w-sm">We are working on dynamic booking sequence configuration. Default sequential booking numbers are used for now.</p>
              </div>
              <Card className="shadow-sm border rounded-xl blur-xs select-none pointer-events-none">
                <CardHeader className="border-b pb-5"><CardTitle className="text-xl font-bold">Booking numbering</CardTitle><CardDescription>Prefix, padding and next number for booking numbers.</CardDescription></CardHeader>
                <CardContent className="pt-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="PREFIX"><Input value={booking.prefix} onChange={(e) => setBooking((p) => ({ ...p, prefix: e.target.value }))} /></Field>
                    <Field label="SUFFIX"><Input value={booking.suffix} onChange={(e) => setBooking((p) => ({ ...p, suffix: e.target.value }))} /></Field>
                    <Field label="PADDING"><Input type="number" value={booking.padding} onChange={(e) => setBooking((p) => ({ ...p, padding: parseInt(e.target.value, 10) || 0 }))} /></Field>
                    <Field label="NEXT #"><Input type="number" value={booking.nextNumber} onChange={(e) => setBooking((p) => ({ ...p, nextNumber: parseInt(e.target.value, 10) || 1 }))} /></Field>
                  </div>
                  <div className="rounded-lg border bg-gray-50/50 dark:bg-zinc-800/30 p-4">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Next Number Preview</div>
                    <div className="text-lg font-bold mt-1 font-mono">{bookingPreview}</div>
                  </div>
                </CardContent>
              </Card>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <SettingsPageInner />
    </Suspense>
  );
}
