"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  BarChart3, Clock, Globe2, Languages, Lock, Moon, Package, Send,
  ShieldCheck, SlidersHorizontal, Sun, Users, X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { BackCloseButton } from "@/components/ui/back-close-button";
import { CARGO_TYPES, SUPPORTED_CURRENCIES, type MarketplaceSnapshot, type PublicInquiry, type PublicVendor } from "@/lib/marketplace/types";
import { getDefaultUsdRates } from "@/lib/marketplace/currency";
import { GLOBAL_TIMEZONES } from "@/lib/marketplace/international";
import { MARKETPLACE_LANGUAGES, getMarketplaceDirection, getMarketplaceTranslations, type MarketplaceLocale } from "@/lib/marketplace/i18n";
import MarketplaceNotificationCenter from "./MarketplaceNotificationCenter";
import MarketplaceRfqBoard from "./MarketplaceRfqBoard";
import type { PendingVerification, RfqFormState, VerifiedPayload } from "./MarketplaceForms";
import { mktFetch } from "./shared";

const TabFallback = () => (
  <div className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 min-h-[360px] animate-pulse" />
);

const MarketplaceAdminPanel = dynamic(() => import("./MarketplaceAdminPanel"), {
  ssr: false,
  loading: TabFallback,
});
const MarketplaceDashboard = dynamic(() => import("./MarketplaceDashboard"), {
  ssr: false,
  loading: TabFallback,
});
const MarketplaceProviderDirectory = dynamic(() => import("./MarketplaceProviderDirectory"), {
  ssr: false,
  loading: TabFallback,
});
const PostInquiryForm = dynamic(() => import("./MarketplaceForms").then((m) => m.PostInquiryForm), {
  ssr: false,
  loading: TabFallback,
});
const RegisterVendorForm = dynamic(() => import("./MarketplaceForms").then((m) => m.RegisterVendorForm), {
  ssr: false,
  loading: TabFallback,
});
const DirectMessageModal = dynamic(() => import("./shared").then((m) => m.DirectMessageModal), {
  ssr: false,
});

function createInitialRfqForm(defaultName = "", defaultCompanyName = "", defaultEmail = ""): RfqFormState {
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

type MarketplaceTab = "dashboard" | "board" | "vendors" | "post" | "register" | "admin";

const PREF_SELECT_CLS =
  "w-full rounded-lg border border-blue-200/80 dark:border-zinc-800 bg-[#F8FBFF] dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-[#0B1F3A] dark:text-slate-200 focus:outline-none cursor-pointer";

export default function MarketplaceClient({
  initialSnapshot, isAuthenticated = false, isSuperAdmin = false,
  defaultCompanyName = "", defaultEmail = "", defaultName = "",
  initialSelectedInquiryId = null, initialRfqToken = null, initialAcceptQuoteId = null,
}: {
  initialSnapshot: MarketplaceSnapshot; isAuthenticated?: boolean; isSuperAdmin?: boolean;
  defaultCompanyName?: string; defaultEmail?: string; defaultName?: string;
  initialSelectedInquiryId?: number | null; initialRfqToken?: string | null; initialAcceptQuoteId?: number | null;
}) {
  const [snapshot, setSnapshot] = useState<MarketplaceSnapshot>(initialSnapshot);
  const [activeTab, setActiveTab] = useState<MarketplaceTab>("board");
  const [selectedInquiryId, setSelectedInquiryId] = useState<number | null>(
    initialSelectedInquiryId && initialSnapshot.inquiries.some((i) => i.id === initialSelectedInquiryId)
      ? initialSelectedInquiryId
      : (initialSnapshot.inquiries[0]?.id ?? null)
  );
  const [locale, setLocale] = useState<MarketplaceLocale>("en");
  const [displayCurrency, setDisplayCurrency] = useState("USD");
  const [timeZone, setTimeZone] = useState("UTC");
  const [liveRates, setLiveRates] = useState<Record<string, number>>(() => getDefaultUsdRates());
  const [fxSource, setFxSource] = useState<"live" | "fallback">("fallback");
  const { setTheme, resolvedTheme } = useTheme();
  const [mountedTheme, setMountedTheme] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const prefsRef = useRef<HTMLDivElement>(null);
  const [vendorSearch, setVendorSearch] = useState("");
  const [rfqForm, setRfqForm] = useState<RfqFormState>(() => createInitialRfqForm(defaultName, defaultCompanyName, defaultEmail));
  const [pendingVerification, setPendingVerification] = useState<PendingVerification | null>(null);
  const [directMsgVendor, setDirectMsgVendor] = useState<PublicVendor | null>(null);

  const t = useMemo(() => getMarketplaceTranslations(locale), [locale]);
  const dir = useMemo(() => getMarketplaceDirection(locale), [locale]);

  useEffect(() => {
    setMountedTheme(true);
    const onOutside = (e: MouseEvent) => { if (prefsRef.current && !prefsRef.current.contains(e.target as Node)) setPrefsOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPrefsOpen(false); };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onOutside); document.removeEventListener("keydown", onKey); };
  }, []);

  useEffect(() => {
    try {
      const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detectedTz) setTimeZone(detectedTz);
    } catch { /* keep UTC */ }
    void mktFetch<{ rates?: Record<string, number>; source?: string }>("/api/marketplace/exchange-rates", { silent: true }).then((res) => {
      if (res.ok && res.data.rates) {
        setLiveRates(res.data.rates);
        setFxSource(res.data.source === "live" ? "live" : "fallback");
      }
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "admin" && isSuperAdmin) setActiveTab("admin");
    const inquiryIdParam = params.get("inquiryId");
    if (inquiryIdParam && !Number.isNaN(Number(inquiryIdParam))) {
      setSelectedInquiryId(Number(inquiryIdParam));
      setActiveTab("board");
    }
    const verifyType = params.get("verifyType");
    const token = params.get("token");
    if ((verifyType === "inquiry" || verifyType === "vendor") && token) {
      let active = true;
      void mktFetch<Omit<VerifiedPayload, "target">>("/api/marketplace/verify", {
        method: "POST", body: { action: "verify", type: verifyType, token },
        fallbackError: "Email verification link is invalid or expired.",
      }).then((res) => {
        if (!active || !res.ok) return;
        if (res.data.snapshot) setSnapshot(res.data.snapshot);
        if (res.data.inquiryId) setSelectedInquiryId(res.data.inquiryId);
        setActiveTab(verifyType === "vendor" ? "vendors" : "board");
        toast.success(
          verifyType === "inquiry"
            ? `Email verified! Inquiry ${res.data.referenceCode ?? ""} is now live on the marketplace.`
            : `Email verified! ${res.data.companyName ?? "Provider profile"} is now live on the marketplace.`
        );
        const url = new URL(window.location.href);
        url.searchParams.delete("verifyType");
        url.searchParams.delete("token");
        window.history.replaceState({}, "", url.toString());
      });
      return () => { active = false; };
    }
  }, [isSuperAdmin]);

  const refreshSnapshot = async () => {
    const res = await mktFetch<MarketplaceSnapshot>("/api/marketplace", { silent: true });
    if (res.ok && res.data?.inquiries) setSnapshot(res.data);
  };

  const handleDuplicateInquiry = (inq: PublicInquiry) => {
    setRfqForm((prev) => ({
      ...prev, customerType: inq.customerType === "B2C" ? "B2C" : "B2B",
      customerSegment: inq.customerSegment || "B2B_ENTERPRISE", serviceMode: inq.serviceMode, cargoType: inq.cargoType,
      originCountry: inq.originCountry, originCity: inq.originCity, originPostalCode: inq.originPostalCode || "",
      destinationCountry: inq.destinationCountry, destinationCity: inq.destinationCity, destinationPostalCode: inq.destinationPostalCode || "",
      weightKg: String(inq.weightKg), volumeCbm: inq.volumeCbm ? String(inq.volumeCbm) : "", pieces: String(inq.pieces),
      incoterm: inq.incoterm, currency: inq.currency, notes: inq.notes,
      visibility: (inq.visibility as RfqFormState["visibility"]) || "PUBLIC",
      insuranceRequired: inq.insuranceRequired, customsRequired: inq.customsRequired, specialHandling: inq.specialHandling || "",
    }));
    setActiveTab("post");
    toast.success(`Duplicated ${inq.referenceCode} into the RFQ form.`);
  };

  const handleVerified = (data: VerifiedPayload) => {
    if (data.snapshot) setSnapshot(data.snapshot);
    if (data.inquiryId) setSelectedInquiryId(data.inquiryId);
    setPendingVerification(null);
    if (data.target === "inquiry") {
      setRfqForm((p) => ({ ...p, notes: "" }));
      toast.success(`Email verified! Inquiry ${data.referenceCode ?? ""} is now published live on the site.`);
    } else {
      toast.success(`Email verified! ${data.companyName ?? "Your provider profile"} is now live and ready to quote.`);
    }
    setActiveTab("board");
  };

  const tabs: Array<{ id: MarketplaceTab; label: string; count?: number; icon: typeof Package }> = [
    { id: "dashboard", label: "Overview Dashboard", icon: BarChart3 },
    { id: "board", label: t.tabBoard, count: snapshot.stats.totalInquiries, icon: Package },
    { id: "vendors", label: t.tabDirectory, count: snapshot.stats.totalVendors, icon: Users },
    { id: "post", label: t.tabInquiry, icon: Send },
    { id: "register", label: t.tabVendor, icon: ShieldCheck },
    ...(isSuperAdmin ? [{ id: "admin" as const, label: "Admin Dashboard", icon: Lock }] : []),
  ];
  const isDark = mountedTheme && resolvedTheme === "dark";

  return (
    <div dir={dir} className="min-h-screen flex flex-col bg-[#F5F9FF] dark:bg-zinc-950 text-[#0B1F3A] dark:text-slate-100 transition-colors duration-500">
      <header className="w-full border-b border-blue-200/70 dark:border-zinc-800/90 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md sticky top-0 z-40 transition-colors">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12 h-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <Link href="/" aria-label="Proxima Smart Solutions Home" className="flex items-center gap-3 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/SaaS-Logo.png" alt="Proxima Smart Solutions (PSS) Logo" className="h-11 sm:h-12 w-auto object-contain rounded-lg dark:bg-white/95 dark:px-2 dark:py-1" />
            </Link>
            <div className="hidden md:flex items-center min-w-0 border-l border-blue-200/80 dark:border-zinc-800 pl-3 sm:pl-4">
              <h1 className="font-display font-extrabold text-[#0B1F3A] dark:text-white text-lg lg:text-xl xl:text-2xl leading-tight tracking-[-0.02em] truncate">
                Global B2B &amp; B2C Courier, Cargo &amp; Freight Quotation <span className="text-[#0057FF] dark:text-sky-400">Marketplace</span>.
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-blue-200/80 dark:border-zinc-800 bg-[#F8FBFF] dark:bg-zinc-900 px-2 py-1">
              <span className="text-[11px] font-medium text-[#475569] dark:text-slate-400">{t.displayCurrency}:</span>
              <select aria-label="Display comparison currency" value={displayCurrency} onChange={(e) => setDisplayCurrency(e.target.value)} className="bg-transparent text-xs font-bold text-[#0057FF] dark:text-sky-400 focus:outline-none cursor-pointer">
                {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c} className="bg-white dark:bg-zinc-900 text-[#0B1F3A] dark:text-white">{c}</option>)}
              </select>
              {fxSource === "live" && <span className="rounded bg-emerald-100 dark:bg-emerald-950/60 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">LIVE FX</span>}
            </div>

            <MarketplaceNotificationCenter isAuthenticated={isAuthenticated} onSelectInquiry={(id) => { setSelectedInquiryId(id); setActiveTab("board"); }} />

            <div className="relative" ref={prefsRef}>
              <button type="button" onClick={() => setPrefsOpen((v) => !v)} aria-label="Language, timezone and theme settings" aria-expanded={prefsOpen} title="Language, Time Zone & Night Mode" className="w-10 h-10 rounded-full bg-white/80 dark:bg-white/10 backdrop-blur-md border border-slate-200/80 dark:border-white/20 hover:bg-white dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition-all duration-200 hover:scale-110 active:scale-90 flex items-center justify-center shadow-lg cursor-pointer">
                <SlidersHorizontal className="h-4 w-4 text-[#0057FF] dark:text-sky-400" />
              </button>
              {prefsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl p-3.5 space-y-3 z-50">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-2">
                    <span className="text-xs font-bold text-[#0B1F3A] dark:text-white">Preferences</span>
                    <button type="button" onClick={() => setPrefsOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer" aria-label="Close preferences"><X className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><Languages className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400" /><span>Language</span></label>
                    <select aria-label="Marketplace language" value={locale} onChange={(e) => setLocale(e.target.value as MarketplaceLocale)} className={`${PREF_SELECT_CLS} font-semibold`}>
                      {MARKETPLACE_LANGUAGES.map((lang) => <option key={lang.code} value={lang.code} className="bg-white dark:bg-zinc-900 text-[#0B1F3A] dark:text-white">{lang.nativeLabel}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300"><Clock className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400" /><span>Time Zone</span></label>
                    <select aria-label="Marketplace timezone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={`${PREF_SELECT_CLS} font-medium`}>
                      {!GLOBAL_TIMEZONES.some((tz) => tz.value === timeZone) && <option value={timeZone} className="bg-white dark:bg-zinc-900">{timeZone}</option>}
                      {GLOBAL_TIMEZONES.map((tz) => <option key={tz.value} value={tz.value} className="bg-white dark:bg-zinc-900">{tz.label}</option>)}
                    </select>
                  </div>
                  <div className="pt-1 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200">
                      {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400" />}<span>Night Mode</span>
                    </span>
                    <button type="button" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${isDark ? "bg-[#0057FF]" : "bg-slate-200 dark:bg-zinc-700"}`} aria-label="Toggle night mode">
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isDark ? "translate-x-6" : "translate-x-1"}`} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <BackCloseButton fallbackHref="/" />
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-br from-[#FFFFFF] via-[#F0F6FF] to-[#DFECFF] dark:from-zinc-950 dark:via-zinc-900 dark:to-slate-900/90 border-b border-blue-200/70 dark:border-zinc-800 py-3 transition-colors">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12 space-y-2.5">
          <div className="md:hidden text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-sky-800/70 bg-white/95 dark:bg-zinc-900/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.11em] text-[#0057FF] dark:text-sky-400 shadow-xs">
              <Globe2 className="w-3 h-3" /><span>Global B2B &amp; B2C Freight Marketplace</span>
            </div>
            <h1 className="font-display font-extrabold text-[#0B1F3A] dark:text-white text-base leading-tight tracking-[-0.02em]">
              Global B2B &amp; B2C Courier, Cargo &amp; Freight Quotation <span className="text-[#0057FF] dark:text-sky-400">Marketplace</span>.
            </h1>
          </div>
          <div role="tablist" aria-label="Marketplace views" className="flex flex-wrap items-center justify-center gap-2">
            {tabs.map(({ id, label, count, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={active} onClick={() => setActiveTab(id)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${active ? "bg-[#0057FF] text-white shadow-sm" : "bg-white dark:bg-zinc-900 border border-blue-200/80 dark:border-zinc-800 text-[#475569] dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white hover:border-blue-300 dark:hover:border-zinc-700"}`}>
                  <Icon className="w-4 h-4 shrink-0" /><span>{label}</span>
                  {count !== undefined && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${active ? "bg-white/20 text-white" : "bg-blue-50 dark:bg-zinc-800 text-[#0057FF] dark:text-sky-400"}`}>{count}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-8 sm:py-10 flex-1">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          {activeTab === "post" && (
            <PostInquiryForm
              form={rfqForm} setForm={setRfqForm} vendors={snapshot.vendors} isAuthenticated={isAuthenticated}
              pendingVerification={pendingVerification} onPendingVerification={setPendingVerification}
              onPublished={(d) => { if (d.snapshot) setSnapshot(d.snapshot); if (d.inquiryId) setSelectedInquiryId(d.inquiryId); setActiveTab("board"); }}
              onVerified={handleVerified} onClose={() => setActiveTab("board")}
            />
          )}
          {activeTab === "register" && (
            <RegisterVendorForm
              currentVendor={snapshot.currentVendor} defaultCompanyName={defaultCompanyName} defaultEmail={defaultEmail}
              isAuthenticated={isAuthenticated} pendingVerification={pendingVerification} onPendingVerification={setPendingVerification}
              onActivated={(snap) => { if (snap) setSnapshot(snap); setActiveTab("board"); }}
              onVerified={handleVerified} onClose={() => setActiveTab("vendors")}
            />
          )}
          {activeTab === "dashboard" && (
            <MarketplaceDashboard stats={snapshot.stats} analytics={snapshot.analytics} displayCurrency={displayCurrency} isSuperAdmin={isSuperAdmin} onSelectInquiry={setSelectedInquiryId} onOpenBoard={() => setActiveTab("board")} />
          )}
          {activeTab === "board" && (
            <MarketplaceRfqBoard
              snapshot={snapshot} setSnapshot={setSnapshot} selectedInquiryId={selectedInquiryId} setSelectedInquiryId={setSelectedInquiryId}
              displayCurrency={displayCurrency} liveRates={liveRates} locale={locale} timeZone={timeZone} t={t} isSuperAdmin={isSuperAdmin}
              initialSelectedInquiryId={initialSelectedInquiryId} initialRfqToken={initialRfqToken} initialAcceptQuoteId={initialAcceptQuoteId}
              onDuplicateInquiry={handleDuplicateInquiry} onOpenRegister={() => setActiveTab("register")}
            />
          )}
          {activeTab === "vendors" && (
            <MarketplaceProviderDirectory vendors={snapshot.vendors} externalSearch={vendorSearch} onExternalSearchChange={setVendorSearch} onDirectInquiry={setDirectMsgVendor} onSnapshotUpdated={setSnapshot} />
          )}
          {activeTab === "admin" && isSuperAdmin && (
            <MarketplaceAdminPanel onMutated={refreshSnapshot} onAddInquiry={() => setActiveTab("post")} onAddVendor={() => setActiveTab("register")} />
          )}
        </div>
      </section>

      {directMsgVendor && (
        <DirectMessageModal vendor={directMsgVendor} onClose={() => setDirectMsgVendor(null)} defaultName={defaultName} defaultEmail={defaultEmail} defaultCompany={defaultCompanyName} />
      )}

      <footer className="mt-auto border-t border-blue-200/70 dark:border-zinc-800 bg-white/70 dark:bg-zinc-950/90 py-6 transition-colors">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <p>© {new Date().getFullYear()} Proxima Smart Solutions (PSS). All rights reserved.</p>
          <p>Global Courier, Cargo &amp; Freight Quotation Marketplace</p>
        </div>
      </footer>
    </div>
  );
}
