"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, Award, CheckCircle2, Clock, Handshake, LayoutGrid, Loader2, Lock,
  MessageSquare, Navigation, Package, Paperclip, Pencil, RotateCcw, Search, Send,
  ShieldCheck, Sparkles, Star, Table2, Trash2, UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  SERVICE_MODES, SHIPMENT_STAGES, SUPPORTED_CURRENCIES, getCustomerSegmentLabel,
  getListingDayInfo, getProviderTypeLabel, getServiceModeLabel, getShipmentStageLabel,
  type MarketplaceSnapshot, type PublicInquiry, type PublicQuote, type RfqAttachment,
} from "@/lib/marketplace/types";
import { convertCurrency, formatMoney } from "@/lib/marketplace/currency";
import { formatIntlDateTime } from "@/lib/marketplace/international";
import { buildWhatsAppRfqUrl, matchProvidersForInquiry } from "@/lib/marketplace/matching";
import type { MarketplaceLocale } from "@/lib/marketplace/i18n";
import MarketplaceRfqTable from "./MarketplaceRfqTable";
import {
  ListingViewsBadge, MKT_BTN_OUTLINE, MKT_BTN_PRIMARY, MKT_CARD, MKT_INPUT_SOFT,
  MktField, MktPagination, MktSelect, SegmentedToggle, ServiceModeIcon, StatusBadge,
  UnlockedContactCard, mktFetch, readAttachments,
} from "./shared";

const DAY_BUCKETS: Record<string, Set<string>> = {
  today: new Set(["today"]),
  yesterday: new Set(["yesterday"]),
  week: new Set(["today", "yesterday", "week"]),
  month: new Set(["today", "yesterday", "week", "month"]),
};

const FILTER_CONFIG = [
  { key: "mode" as const, placeholder: "All modes", options: [{ value: "ALL", label: "All Service Modes" }, ...SERVICE_MODES] },
  { key: "customerType" as const, placeholder: "B2B / B2C", options: [{ value: "ALL", label: "B2B & B2C" }, { value: "B2B", label: "B2B Commercial" }, { value: "B2C", label: "B2C Personal" }] },
  {
    key: "status" as const, placeholder: "Status",
    options: [
      { value: "ALL", label: "All Statuses" }, { value: "OPEN", label: "Open (No Bids)" }, { value: "QUOTED", label: "Quoted" },
      { value: "AWARDED", label: "Awarded" }, { value: "DRAFT", label: "Drafts" }, { value: "CANCELLED", label: "Cancelled" },
    ],
  },
  {
    key: "listingDay" as const, placeholder: "Listing Day",
    options: [
      { value: "ALL", label: "All Listing Days" }, { value: "today", label: "Today" }, { value: "yesterday", label: "Yesterday" },
      { value: "week", label: "This Week" }, { value: "month", label: "This Month" },
    ],
  },
];

const EDIT_FIELDS = [
  ["originCity", "Origin City *", "text", true],
  ["destinationCity", "Destination City *", "text", true],
  ["weightKg", "Weight (kg) *", "number", true],
  ["pieces", "Pieces *", "number", true],
  ["budgetMax", "Target Budget", "number", false],
] as const;

export default function MarketplaceRfqBoard({
  snapshot, setSnapshot, selectedInquiryId, setSelectedInquiryId, displayCurrency,
  liveRates, locale, timeZone, t, isSuperAdmin, initialSelectedInquiryId,
  initialRfqToken, initialAcceptQuoteId, onDuplicateInquiry, onOpenRegister,
}: {
  snapshot: MarketplaceSnapshot;
  setSnapshot: React.Dispatch<React.SetStateAction<MarketplaceSnapshot>>;
  selectedInquiryId: number | null;
  setSelectedInquiryId: (id: number | null) => void;
  displayCurrency: string;
  liveRates: Record<string, number>;
  locale: MarketplaceLocale;
  timeZone: string;
  t: {
    compareCards: string; compareMatrix: string; acceptQuote: string; negotiatePrice: string;
    reviseQuote: string; submitCounterOffer: string; shipmentJourney: string; updateMilestone: string;
  };
  isSuperAdmin: boolean;
  initialSelectedInquiryId: number | null;
  initialRfqToken: string | null;
  initialAcceptQuoteId: number | null;
  onDuplicateInquiry: (inq: PublicInquiry) => void;
  onOpenRegister: () => void;
}) {
  const [filters, setFilters] = useState({ search: "", mode: "ALL", customerType: "ALL", status: "ALL", listingDay: "ALL" });
  const [boardLayout, setBoardLayout] = useState<"split" | "table">("split");
  const [quoteViewMode, setQuoteViewMode] = useState<"cards" | "matrix">("cards");
  const [quoteSort, setQuoteSort] = useState<"price" | "speed">("price");
  const [boardPage, setBoardPage] = useState(1);
  const [boardPageSize, setBoardPageSize] = useState(8);

  const [editState, setEditState] = useState<{
    id: number; originCity: string; destinationCity: string; weightKg: string; pieces: string; budgetMax: string; notes: string;
  } | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [awardingId, setAwardingId] = useState<number | null>(null);
  const [invitingVendorId, setInvitingVendorId] = useState<number | null>(null);
  const [negBox, setNegBox] = useState<{ quoteId: number; mode: "counter" | "revise"; price: string; note: string } | null>(null);
  const [negSubmitting, setNegSubmitting] = useState(false);

  const [quoteForm, setQuoteForm] = useState({
    price: "", currency: "USD", transitDaysMin: "3", transitDaysMax: "5", validUntil: "",
    serviceIncluded: "Door-to-Door DDP + Customs Clearance", customsIncluded: true, insuranceIncluded: false, notes: "",
  });
  const [quoteSubmitting, setQuoteSubmitting] = useState(false);

  const [journeyForm, setJourneyForm] = useState({ shipmentStage: "BOOKING_CONFIRMED", trackingReference: "", location: "", note: "" });
  const [journeySubmitting, setJourneySubmitting] = useState(false);

  const [msgText, setMsgText] = useState("");
  const [msgQuoteId, setMsgQuoteId] = useState("NONE");
  const [msgAttachments, setMsgAttachments] = useState<RfqAttachment[]>([]);
  const [msgSubmitting, setMsgSubmitting] = useState(false);

  const filteredInquiries = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const allowedBuckets = DAY_BUCKETS[filters.listingDay];
    return snapshot.inquiries.filter((inq) => {
      if (filters.mode !== "ALL" && inq.serviceMode !== filters.mode) return false;
      if (filters.customerType !== "ALL" && inq.customerType !== filters.customerType) return false;
      if (filters.status !== "ALL" && inq.status !== filters.status) return false;
      if (allowedBuckets && !allowedBuckets.has(getListingDayInfo(inq.createdAt).bucket)) return false;
      if (!q) return true;
      return [inq.referenceCode, inq.originCountry, inq.originCity, inq.destinationCountry, inq.destinationCity, inq.cargoType, inq.companyName]
        .some((s) => (s ?? "").toLowerCase().includes(q));
    });
  }, [snapshot.inquiries, filters]);

  const safeBoardPage = Math.min(boardPage, Math.max(1, Math.ceil(filteredInquiries.length / boardPageSize)));
  const paginatedBoardInquiries = useMemo(
    () => filteredInquiries.slice((safeBoardPage - 1) * boardPageSize, safeBoardPage * boardPageSize),
    [filteredInquiries, safeBoardPage, boardPageSize]
  );
  const selectedInquiry = useMemo(
    () => (filteredInquiries.length ? filteredInquiries.find((i) => i.id === selectedInquiryId) ?? filteredInquiries[0] : null),
    [filteredInquiries, selectedInquiryId]
  );
  const sortedQuotes = useMemo(() => {
    if (!selectedInquiry) return [];
    return [...selectedInquiry.quotes].sort((a, b) =>
      quoteSort === "speed" ? a.transitDaysMin - b.transitDaysMin || a.price - b.price : a.price - b.price || a.transitDaysMin - b.transitDaysMin
    );
  }, [selectedInquiry, quoteSort]);

  const lowestQuoteId = useMemo(() => (selectedInquiry?.quotes.length ? [...selectedInquiry.quotes].sort((a, b) => a.price - b.price)[0]?.id ?? null : null), [selectedInquiry]);
  const fastestQuoteId = useMemo(() => (selectedInquiry?.quotes.length ? [...selectedInquiry.quotes].sort((a, b) => a.transitDaysMin - b.transitDaysMin)[0]?.id ?? null : null), [selectedInquiry]);
  const matchedProviders = useMemo(
    () => (selectedInquiry ? matchProvidersForInquiry(selectedInquiry, snapshot.vendors, selectedInquiry.invitedVendorEmails).slice(0, 4) : []),
    [selectedInquiry, snapshot.vendors]
  );

  useEffect(() => {
    if (!selectedInquiry || (!selectedInquiry.canManage && !snapshot.currentVendor)) return;
    const otherType = selectedInquiry.canManage ? "VENDOR" : "CUSTOMER";
    if (!selectedInquiry.messages.some((m) => m.senderType === otherType && !m.isRead)) return;
    void mktFetch<{ snapshot?: MarketplaceSnapshot }>("/api/marketplace/messages/read", {
      method: "POST", body: { inquiryId: selectedInquiry.id }, silent: true,
    }).then((res) => { if (res.ok && res.data.snapshot) setSnapshot(res.data.snapshot); });
  }, [selectedInquiry, snapshot.currentVendor, setSnapshot]);

  const applySnap = (snap?: MarketplaceSnapshot) => { if (snap) setSnapshot(snap); };

  const handleSelectInquiry = (inqId: number) => {
    setSelectedInquiryId(inqId);
    if (!snapshot.currentVendor) return;
    void mktFetch<{ viewCount?: number }>(`/api/marketplace/inquiries/${inqId}/view`, { method: "POST", silent: true }).then((res) => {
      const count = res.data.viewCount;
      if (res.ok && typeof count === "number") {
        setSnapshot((prev) => ({ ...prev, inquiries: prev.inquiries.map((item) => (item.id === inqId ? { ...item, viewCount: count } : item)) }));
      }
    });
  };

  const handleUpdateStatus = async (inquiryId: number, status: "OPEN" | "CANCELLED" | "CLOSED") => {
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${inquiryId}`, {
      method: "PATCH", body: { status }, fallbackError: "Unable to update RFQ status.",
    });
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    toast.success(status === "CANCELLED" ? "RFQ cancelled." : status === "CLOSED" ? "Inquiry closed." : "Inquiry reopened for bids.");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editState) return;
    setEditSaving(true);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${editState.id}`, {
      method: "PATCH",
      body: {
        originCity: editState.originCity, destinationCity: editState.destinationCity,
        weightKg: Number(editState.weightKg), pieces: Number(editState.pieces) || 1,
        budgetMax: editState.budgetMax.trim() ? Number(editState.budgetMax) : null, notes: editState.notes,
      },
      fallbackError: "Unable to update inquiry.",
    });
    setEditSaving(false);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    setEditState(null);
    toast.success("Shipping inquiry updated.");
  };

  const handleDeleteInquiry = async (inq: PublicInquiry) => {
    if (typeof window !== "undefined" && !window.confirm(`Delete shipping inquiry ${inq.referenceCode} (${inq.originCity} -> ${inq.destinationCity})? This cannot be undone.`)) return;
    setDeletingId(inq.id);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${inq.id}`, { method: "DELETE", fallbackError: "Unable to delete inquiry." });
    setDeletingId(null);
    if (!res.ok) return;
    if (res.data.snapshot) { setSnapshot(res.data.snapshot); setSelectedInquiryId(res.data.snapshot.inquiries[0]?.id ?? null); }
    setEditState(null);
    toast.success(`Inquiry ${inq.referenceCode} deleted.`);
  };

  const handleAwardQuote = async (inquiryId: number, quoteId: number) => {
    setAwardingId(quoteId);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${inquiryId}/award`, {
      method: "POST",
      body: { quoteId, ...(initialRfqToken && initialSelectedInquiryId === inquiryId ? { rfqToken: initialRfqToken } : {}) },
      fallbackError: "Unable to award quote.",
    });
    setAwardingId(null);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    toast.success("Winning quote accepted! Your shipment inquiry is now awarded.");
  };

  const handleNegotiateSubmit = async (quote: PublicQuote) => {
    if (!negBox) return;
    const priceNum = Number(negBox.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      toast.error(negBox.mode === "counter" ? "Enter a valid counter-offer price." : "Enter a valid revised price.");
      return;
    }
    setNegSubmitting(true);
    const body = negBox.mode === "counter"
      ? { action: "CUSTOMER_COUNTER", counterPrice: priceNum, counterNote: negBox.note, ...(initialRfqToken && initialSelectedInquiryId === quote.inquiryId ? { rfqToken: initialRfqToken } : {}) }
      : { action: "VENDOR_REVISE", revisedPrice: priceNum, revisedNote: negBox.note };
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/quotes/${quote.id}/negotiate`, {
      method: "POST", body, fallbackError: negBox.mode === "counter" ? "Unable to submit counter-offer." : "Unable to revise quote.",
    });
    setNegSubmitting(false);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    setNegBox(null);
    toast.success(negBox.mode === "counter" ? "Counter-offer sent to provider!" : "Revised quotation published!");
  };

  const handleInviteVendor = async (inquiryId: number, vendorId: number) => {
    setInvitingVendorId(vendorId);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${inquiryId}/invite`, {
      method: "POST", body: { vendorIds: [vendorId] }, fallbackError: "Unable to invite provider.",
    });
    setInvitingVendorId(null);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    toast.success("Provider invited and notified via email!");
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry) return;
    if (!snapshot.currentVendor) {
      toast.error("Register your logistics company first to submit competitive quotes.");
      onOpenRegister();
      return;
    }
    setQuoteSubmitting(true);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>("/api/marketplace/quotes", {
      method: "POST",
      body: {
        inquiryId: selectedInquiry.id, price: Number(quoteForm.price), currency: quoteForm.currency,
        transitDaysMin: Number(quoteForm.transitDaysMin), transitDaysMax: Number(quoteForm.transitDaysMax),
        validUntil: quoteForm.validUntil, serviceIncluded: quoteForm.serviceIncluded,
        customsIncluded: quoteForm.customsIncluded, insuranceIncluded: quoteForm.insuranceIncluded, notes: quoteForm.notes,
      },
      fallbackError: "Unable to submit quote.",
    });
    setQuoteSubmitting(false);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    setQuoteForm((f) => ({ ...f, price: "", notes: "" }));
    toast.success("Quotation submitted to the marketplace!");
  };

  const handleUpdateJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !journeyForm.note.trim()) return;
    setJourneySubmitting(true);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${selectedInquiry.id}/journey`, {
      method: "PATCH", body: journeyForm, fallbackError: "Unable to update shipment milestone.",
    });
    setJourneySubmitting(false);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    setJourneyForm((f) => ({ ...f, note: "", location: "" }));
    toast.success("Shipment milestone updated & customer notified!");
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !msgText.trim()) return;
    setMsgSubmitting(true);
    const res = await mktFetch<{ snapshot?: MarketplaceSnapshot }>(`/api/marketplace/inquiries/${selectedInquiry.id}/messages`, {
      method: "POST",
      body: {
        message: msgText.trim(),
        ...(msgQuoteId !== "NONE" ? { quoteId: Number(msgQuoteId) } : {}),
        ...(msgAttachments.length > 0 ? { attachments: msgAttachments } : {}),
      },
      fallbackError: "Could not post message.",
    });
    setMsgSubmitting(false);
    if (!res.ok) return;
    applySnap(res.data.snapshot);
    setMsgText("");
    setMsgQuoteId("NONE");
    setMsgAttachments([]);
    toast.success("Message sent and counterparty notified.");
  };

  const filterTrigger = "w-full h-9 rounded-lg border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 dark:text-slate-100 text-xs";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[380px_repeat(4,minmax(0,1fr))_160px] gap-2.5 items-center">
        <div className="sm:col-span-2 lg:col-span-1 relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input value={filters.search} onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))} placeholder="Search RFQs, lanes, cities, cargo, or ID..." className="w-full pl-9 h-9 rounded-lg border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 dark:text-slate-100 text-xs" />
        </div>
        {FILTER_CONFIG.map((cfg) => (
          <MktSelect key={cfg.key} value={filters[cfg.key]} onValueChange={(v) => setFilters((f) => ({ ...f, [cfg.key]: v }))} options={cfg.options} placeholder={cfg.placeholder} triggerClassName={filterTrigger} />
        ))}
        <SegmentedToggle
          value={boardLayout}
          onChange={setBoardLayout}
          variant="grid"
          className="sm:col-span-2 lg:col-span-1"
          options={[{ value: "split", label: "Board", icon: LayoutGrid }, { value: "table", label: "Table", icon: Table2 }]}
        />
      </div>

      {boardLayout === "table" ? (
        <MarketplaceRfqTable
          inquiries={filteredInquiries}
          onSelectInquiry={(inq) => { setSelectedInquiryId(inq.id); setBoardLayout("split"); }}
          onDuplicateInquiry={onDuplicateInquiry}
          onUpdateStatus={(id, status) => void handleUpdateStatus(id, status)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-3">
            {filteredInquiries.length === 0 ? (
              <div className={`${MKT_CARD} p-8 text-center space-y-3`}>
                <Package className="w-10 h-10 text-blue-300 dark:text-slate-600 mx-auto" />
                <p className="font-semibold text-[#0B1F3A] dark:text-white">No matching shipping inquiries</p>
                <p className="text-sm text-[#475569] dark:text-slate-400">Clear filters or post a new B2B/B2C inquiry to receive global quotes.</p>
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {paginatedBoardInquiries.map((inq) => {
                    const active = selectedInquiry?.id === inq.id;
                    return (
                      <button
                        key={inq.id}
                        type="button"
                        onClick={() => handleSelectInquiry(inq.id)}
                        className={`w-full text-left rounded-2xl border p-3.5 sm:p-4 transition-all cursor-pointer ${
                          active
                            ? "border-2 border-[#0057FF] bg-white dark:bg-zinc-900 shadow-[0_14px_34px_-14px_rgba(0,87,255,0.2)]"
                            : "border-blue-200/80 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/70 hover:border-blue-300 dark:hover:border-zinc-700 hover:bg-white dark:hover:bg-zinc-900 shadow-2xs"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0057FF] dark:text-sky-400 tabular-nums">{inq.referenceCode}</span>
                            <span className="rounded-md bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-[#0B1F3A] dark:text-slate-200">{inq.customerType}</span>
                            <span className="rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 px-2 py-0.5 text-[10px] font-semibold text-[#0057FF] dark:text-sky-300">{getListingDayInfo(inq.createdAt).label}</span>
                            <ListingViewsBadge viewCount={inq.viewCount} quoteCount={inq.quotes.length} />
                            {inq.canManage && <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Your RFQ</span>}
                          </div>
                          <StatusBadge status={inq.status} />
                        </div>
                        <div className="flex items-center gap-2 text-sm sm:text-[15px] font-bold text-[#0B1F3A] dark:text-white">
                          <span className="truncate">{inq.originCity}, {inq.originCountry}</span>
                          <ArrowRight className="w-4 h-4 text-[#0057FF] dark:text-sky-400 shrink-0" />
                          <span className="truncate">{inq.destinationCity}, {inq.destinationCountry}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-medium text-[#0B1F3A] dark:text-slate-200">
                            <ServiceModeIcon mode={inq.serviceMode} className="w-3.5 h-3.5 text-[#0057FF] dark:text-sky-400" />
                            {getServiceModeLabel(inq.serviceMode)}
                          </span>
                          <span className="tabular-nums">{inq.weightKg} kg</span>
                          {inq.volumeCbm ? <span className="tabular-nums">{inq.volumeCbm} CBM</span> : null}
                          <span>{inq.incoterm}</span>
                        </div>
                        <div className="mt-2.5 pt-2 border-t border-blue-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                          <span className="text-[#475569] dark:text-slate-400 truncate max-w-[200px]">{inq.cargoType}</span>
                          <span className="font-bold text-[#0057FF] dark:text-sky-400 tabular-nums">{inq.quotes.length} {inq.quotes.length === 1 ? "Quote" : "Quotes"}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <MktPagination totalItems={filteredInquiries.length} page={safeBoardPage} pageSize={boardPageSize} onPageChange={setBoardPage} onPageSizeChange={setBoardPageSize} noun="inquiries" sizes={[8, 10, 20, 50]} />
              </>
            )}
          </div>

          <div className="lg:col-span-7 lg:sticky lg:top-24">
            {selectedInquiry && (
              <div className={`${MKT_CARD} p-5 sm:p-7 shadow-sm space-y-6`}>
                {/* Inquiry Header */}
                <div className="border-b border-blue-100 dark:border-zinc-800 pb-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 px-2.5 py-1 text-xs font-bold text-[#0057FF] dark:text-sky-400 tabular-nums">{selectedInquiry.referenceCode}</span>
                      <span className="rounded-lg bg-slate-100 dark:bg-zinc-800 px-2.5 py-1 text-xs font-bold text-[#0B1F3A] dark:text-slate-200">{selectedInquiry.customerType} Inquiry</span>
                      <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${selectedInquiry.accountSource === "SAAS" ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70" : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70"}`}>
                        {selectedInquiry.accountSource === "SAAS" ? "SaaS Member" : "Marketplace Guest"}
                      </span>
                      <StatusBadge status={selectedInquiry.status} />
                      <span className="rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#0057FF] dark:text-sky-300">Listed: {getListingDayInfo(selectedInquiry.createdAt).label}</span>
                      <ListingViewsBadge viewCount={selectedInquiry.viewCount} quoteCount={selectedInquiry.quotes.length} pill />
                      <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/70 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">{getCustomerSegmentLabel(selectedInquiry.customerSegment)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedInquiry.budgetMax && (
                        <span className="text-xs font-semibold text-[#475569] dark:text-slate-400 tabular-nums mr-1">
                          Target Budget: {selectedInquiry.currency} {selectedInquiry.budgetMax.toLocaleString()}
                        </span>
                      )}
                      {selectedInquiry.canManage && selectedInquiry.status !== "AWARDED" && (
                        <>
                          <Button
                            type="button" size="sm" variant="outline"
                            onClick={() => setEditState(editState?.id === selectedInquiry.id ? null : {
                              id: selectedInquiry.id, originCity: selectedInquiry.originCity, destinationCity: selectedInquiry.destinationCity,
                              weightKg: String(selectedInquiry.weightKg), pieces: String(selectedInquiry.pieces),
                              budgetMax: selectedInquiry.budgetMax ? String(selectedInquiry.budgetMax) : "", notes: selectedInquiry.notes,
                            })}
                            className={`h-8 rounded-lg ${MKT_BTN_OUTLINE}`}
                          >
                            <Pencil className="w-3.5 h-3.5 mr-1" />{editState?.id === selectedInquiry.id ? "Cancel Edit" : "Edit"}
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => void handleUpdateStatus(selectedInquiry.id, selectedInquiry.status === "CLOSED" ? "OPEN" : "CLOSED")} className={`h-8 rounded-lg ${MKT_BTN_OUTLINE}`}>
                            {selectedInquiry.status === "CLOSED" ? <><RotateCcw className="w-3.5 h-3.5 mr-1" />Reopen</> : <><Lock className="w-3.5 h-3.5 mr-1" />Close</>}
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={deletingId === selectedInquiry.id} onClick={() => void handleDeleteInquiry(selectedInquiry)} className="h-8 rounded-lg border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs cursor-pointer">
                            {deletingId === selectedInquiry.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <><Trash2 className="w-3.5 h-3.5 mr-1" />Delete</>}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {editState?.id === selectedInquiry.id && (
                    <form onSubmit={handleSaveEdit} className="rounded-xl border border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950/80 p-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#0057FF] dark:text-sky-400">Edit Shipping Inquiry ({selectedInquiry.referenceCode})</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {EDIT_FIELDS.map(([key, label, type, req]) => (
                          <MktField key={key} label={label}>
                            <Input type={type} step={key === "weightKg" ? "any" : undefined} min={key === "weightKg" ? "0.1" : type === "number" ? "1" : undefined} required={req} value={editState[key]} placeholder={key === "budgetMax" ? "Optional" : undefined} onChange={(e) => setEditState({ ...editState, [key]: e.target.value })} className="h-9 rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs" />
                          </MktField>
                        ))}
                      </div>
                      <MktField label="Shipment Notes *">
                        <Textarea required rows={2} value={editState.notes} onChange={(e) => setEditState({ ...editState, notes: e.target.value })} className="rounded-lg border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs" />
                      </MktField>
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditState(null)} className="h-8 rounded-lg text-xs cursor-pointer">Cancel</Button>
                        <Button type="submit" size="sm" disabled={editSaving} className={`h-8 rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>{editSaving ? "Saving..." : "Save Changes"}</Button>
                      </div>
                    </form>
                  )}

                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0B1F3A] dark:text-white flex flex-wrap items-center gap-2">
                    <span>{selectedInquiry.originCity}, {selectedInquiry.originCountry}</span>
                    <ArrowRight className="w-5 h-5 text-[#0057FF] dark:text-sky-400" />
                    <span>{selectedInquiry.destinationCity}, {selectedInquiry.destinationCountry}</span>
                  </h2>
                  <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed">{selectedInquiry.notes}</p>

                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    {[
                      { dt: "Mode & Term", dd: `${getServiceModeLabel(selectedInquiry.serviceMode)} (${selectedInquiry.incoterm})` },
                      { dt: "Cargo & Pieces", dd: `${selectedInquiry.pieces} pcs · ${selectedInquiry.cargoType}` },
                      { dt: "Weight / Volume", dd: `${selectedInquiry.weightKg} kg${selectedInquiry.volumeCbm ? ` / ${selectedInquiry.volumeCbm} CBM` : ""}`, mono: true },
                      { dt: "Shipper", dd: selectedInquiry.companyName || selectedInquiry.customerName, truncate: true },
                    ].map((s) => (
                      <div key={s.dt} className="rounded-xl bg-[#F5F9FF] dark:bg-zinc-950/70 p-3">
                        <dt className="text-[11px] font-semibold uppercase text-[#475569] dark:text-slate-400">{s.dt}</dt>
                        <dd className={`text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-white mt-0.5 ${s.mono ? "tabular-nums" : ""} ${s.truncate ? "truncate" : ""}`}>{s.dd}</dd>
                      </div>
                    ))}
                  </dl>

                  {selectedInquiry.status === "AWARDED" && selectedInquiry.customerContact && !selectedInquiry.canManage && (
                    <UnlockedContactCard variant="shipper" title="Direct Contact Unlocked — Shipper Details" name={selectedInquiry.companyName || selectedInquiry.customerName} email={selectedInquiry.customerContact.email} phone={selectedInquiry.customerContact.phone} whatsappLabel="WhatsApp Shipper" />
                  )}
                </div>

                {/* Competitive Quotes Comparison */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[#0B1F3A] dark:text-white">Competitive Vendor Quotations ({sortedQuotes.length})</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      {sortedQuotes.length > 0 && (
                        <SegmentedToggle
                          value={quoteViewMode}
                          onChange={setQuoteViewMode}
                          activeClass="bg-[#0B1F3A] dark:bg-[#0057FF] text-white"
                          options={[{ value: "cards", label: t.compareCards, icon: LayoutGrid }, { value: "matrix", label: t.compareMatrix, icon: Table2 }]}
                        />
                      )}
                      {sortedQuotes.length > 1 && (
                        <SegmentedToggle
                          value={quoteSort}
                          onChange={setQuoteSort}
                          options={[{ value: "price", label: "Lowest Price" }, { value: "speed", label: "Fastest Transit" }]}
                        />
                      )}
                    </div>
                  </div>

                  {sortedQuotes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950/60 p-6 text-center text-sm text-[#475569] dark:text-slate-400">
                      No vendor quotes submitted yet. Registered logistics providers can submit the first competitive quote below.
                    </div>
                  ) : quoteViewMode === "matrix" ? (
                    <div className="rounded-xl border border-blue-200/80 dark:border-zinc-800 overflow-x-auto bg-white dark:bg-zinc-950">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#F0F6FF] dark:bg-zinc-900 text-[#0B1F3A] dark:text-slate-200 border-b border-blue-200/80 dark:border-zinc-800">
                          <tr>
                            {["Provider", `Price (${displayCurrency})`, "Transit", "Customs / Ins.", "Status"].map((h) => <th key={h} className="py-2.5 px-3 font-bold">{h}</th>)}
                            <th className="py-2.5 px-3 font-bold text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-100 dark:divide-zinc-800">
                          {sortedQuotes.map((quote) => {
                            const converted = convertCurrency(quote.price, quote.currency, displayCurrency, liveRates);
                            const isAwarded = quote.status === "ACCEPTED";
                            return (
                              <tr key={quote.id} className={isAwarded ? "bg-emerald-50/50 dark:bg-emerald-950/20" : ""}>
                                <td className="py-2.5 px-3">
                                  <p className="font-bold text-[#0B1F3A] dark:text-white">{quote.vendor.companyName}</p>
                                  <p className="text-[11px] text-[#475569] dark:text-slate-400">{getProviderTypeLabel(quote.vendor.providerType)} · ★ {quote.vendor.rating.toFixed(1)}</p>
                                </td>
                                <td className="py-2.5 px-3 tabular-nums">
                                  <p className="font-extrabold text-[#0057FF] dark:text-sky-400">{formatMoney(quote.price, quote.currency)}</p>
                                  {quote.currency !== displayCurrency && <p className="text-[11px] text-[#475569] dark:text-slate-400">≈ {formatMoney(converted, displayCurrency)}</p>}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap font-medium">{quote.transitDaysMin}–{quote.transitDaysMax} days</td>
                                <td className="py-2.5 px-3 whitespace-nowrap">{quote.customsIncluded ? "Customs ✓" : "No Customs"} · {quote.insuranceIncluded ? "Insured ✓" : "Uninsured"}</td>
                                <td className="py-2.5 px-3 whitespace-nowrap font-semibold">
                                  {isAwarded ? "Awarded" : quote.negotiationStatus === "CUSTOMER_COUNTERED" ? `Counter: ${quote.currency} ${quote.counterPrice?.toLocaleString()}` : quote.negotiationStatus === "VENDOR_REVISED" ? "Revised" : "Submitted"}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  {selectedInquiry.canManage && selectedInquiry.status !== "AWARDED" && (
                                    <Button type="button" size="sm" disabled={awardingId === quote.id} onClick={() => void handleAwardQuote(selectedInquiry.id, quote.id)} className="h-7 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer">
                                      {t.acceptQuote}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
                      {initialAcceptQuoteId && selectedInquiry.canManage && selectedInquiry.status !== "AWARDED" && (() => {
                        const target = sortedQuotes.find((q) => q.id === initialAcceptQuoteId);
                        if (!target) return null;
                        return (
                          <div className="xl:col-span-2 rounded-xl border-2 border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="text-xs text-emerald-950 dark:text-emerald-100">
                              <p className="font-bold text-sm">Accept quote from {target.vendor.companyName}?</p>
                              <p className="text-emerald-800 dark:text-emerald-300 mt-0.5">{target.currency} {target.price.toLocaleString()} · {target.transitDaysMin}–{target.transitDaysMax} days · {target.serviceIncluded}</p>
                            </div>
                            <Button type="button" size="sm" disabled={awardingId === target.id} onClick={() => void handleAwardQuote(selectedInquiry.id, target.id)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer">
                              {awardingId === target.id ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />}Confirm &amp; Accept Quote
                            </Button>
                          </div>
                        );
                      })()}

                      {sortedQuotes.map((quote) => {
                        const isAwarded = quote.status === "ACCEPTED";
                        const activeNeg = negBox?.quoteId === quote.id ? negBox : null;
                        return (
                          <div key={quote.id} className={`rounded-xl border p-4 transition-all ${isAwarded ? "border-2 border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20" : "border-blue-200/80 dark:border-zinc-800 bg-[#F8FBFF]/60 dark:bg-zinc-950/60 hover:bg-white dark:hover:bg-zinc-900"}`}>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-[#0B1F3A] dark:text-white">{quote.vendor.companyName}</span>
                                  {quote.vendor.verified && <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 px-2 py-0.5 text-[10px] font-bold text-[#0057FF] dark:text-sky-400"><ShieldCheck className="w-3 h-3" />Verified</span>}
                                  {isAwarded && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white"><Award className="w-3 h-3" />Winning Quote</span>}
                                  {!isAwarded && quote.isPriority && <span className="rounded-full bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800/70 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">Priority Quote</span>}
                                  {!isAwarded && quote.id === lowestQuoteId && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"><Sparkles className="w-3 h-3" />Best Price</span>}
                                  {!isAwarded && quote.id === fastestQuoteId && <span className="rounded-full bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">Fastest</span>}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] dark:text-slate-400">
                                  <span>{getProviderTypeLabel(quote.vendor.providerType)} · {quote.vendor.city}, {quote.vendor.country}</span>
                                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{quote.vendor.rating.toFixed(1)}</span>
                                  <span className="inline-flex items-center gap-1 font-medium text-[#0B1F3A] dark:text-slate-200"><Clock className="w-3 h-3 text-[#0057FF] dark:text-sky-400" />{quote.transitDaysMin}–{quote.transitDaysMax} days</span>
                                </div>
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                                <div className="text-right">
                                  <p className="font-display text-2xl font-extrabold text-[#0057FF] dark:text-sky-400 tabular-nums">{quote.currency} {quote.price.toLocaleString()}</p>
                                  {quote.currency !== displayCurrency && (
                                    <p className="text-[11px] font-medium text-[#475569] dark:text-slate-400 tabular-nums">
                                      ≈ {formatMoney(convertCurrency(quote.price, quote.currency, displayCurrency, liveRates), displayCurrency, locale)}
                                    </p>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 justify-end">
                                  {selectedInquiry.canManage && selectedInquiry.status !== "AWARDED" && (
                                    <>
                                      <Button type="button" size="sm" variant="outline" onClick={() => setNegBox(activeNeg?.mode === "counter" ? null : { quoteId: quote.id, mode: "counter", price: String(Math.round(quote.price * 0.9)), note: "" })} className={`rounded-lg font-semibold ${MKT_BTN_OUTLINE}`}>
                                        <Handshake className="w-3.5 h-3.5 mr-1" />{t.negotiatePrice}
                                      </Button>
                                      <Button type="button" size="sm" disabled={awardingId === quote.id} onClick={() => void handleAwardQuote(selectedInquiry.id, quote.id)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                                        {awardingId === quote.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : t.acceptQuote}
                                      </Button>
                                    </>
                                  )}
                                  {snapshot.currentVendor?.id === quote.vendorId && selectedInquiry.status !== "AWARDED" && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => setNegBox(activeNeg?.mode === "revise" ? null : { quoteId: quote.id, mode: "revise", price: String(quote.counterPrice ?? quote.price), note: "" })} className="rounded-lg border-amber-300 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer">
                                      <Pencil className="w-3.5 h-3.5 mr-1" />{t.reviseQuote}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {quote.negotiationStatus !== "NONE" && (
                              <div className="mt-2.5 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-amber-900 dark:text-amber-200">
                                  {quote.negotiationStatus === "CUSTOMER_COUNTERED" ? `Customer Counter-Offer: ${quote.currency} ${quote.counterPrice?.toLocaleString()}` : "Provider Revised Quote"}
                                </span>
                                {quote.counterNote && <span className="text-amber-800 dark:text-amber-300">“{quote.counterNote}”</span>}
                              </div>
                            )}

                            {activeNeg && (
                              <div className={`mt-3 rounded-lg border bg-white dark:bg-zinc-900 p-3 space-y-2.5 ${activeNeg.mode === "counter" ? "border-blue-200 dark:border-zinc-700" : "border-amber-200 dark:border-amber-800/70"}`}>
                                <p className="text-xs font-bold text-[#0B1F3A] dark:text-white">
                                  {activeNeg.mode === "counter" ? `Propose Counter-Offer (${quote.currency})` : `Update Your Quoted Price (${quote.currency})`}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <Input type="number" min="1" step="any" value={activeNeg.price} onChange={(e) => setNegBox({ ...activeNeg, price: e.target.value })} placeholder={`${activeNeg.mode === "counter" ? "Target" : "New"} price (${quote.currency})`} className="h-8 text-xs" />
                                  <Input value={activeNeg.note} onChange={(e) => setNegBox({ ...activeNeg, note: e.target.value })} placeholder={activeNeg.mode === "counter" ? "Reason / target terms..." : "Updated terms or note..."} className="h-8 text-xs sm:col-span-2" />
                                </div>
                                <div className="flex justify-end gap-2">
                                  <Button type="button" size="sm" variant="ghost" onClick={() => setNegBox(null)} className="h-7 text-xs cursor-pointer">Cancel</Button>
                                  <Button type="button" size="sm" disabled={negSubmitting} onClick={() => void handleNegotiateSubmit(quote)} className={`h-7 rounded-md text-white text-xs cursor-pointer ${activeNeg.mode === "counter" ? "bg-[#0057FF] hover:bg-[#0044CC]" : "bg-amber-600 hover:bg-amber-700"}`}>
                                    {negSubmitting ? (activeNeg.mode === "counter" ? "Sending..." : "Updating...") : (activeNeg.mode === "counter" ? t.submitCounterOffer : "Publish Revised Quote")}
                                  </Button>
                                </div>
                              </div>
                            )}

                            <div className="mt-3 pt-2.5 border-t border-blue-100 dark:border-zinc-800 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-[#0B1F3A] dark:text-slate-200">{quote.serviceIncluded}</span>
                                {quote.customsIncluded && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium"><CheckCircle2 className="w-3 h-3" />Customs Included</span>}
                                {quote.insuranceIncluded && <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium"><CheckCircle2 className="w-3 h-3" />Insured</span>}
                              </div>
                              <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">{quote.notes}</p>
                              {quote.vendorContact && <UnlockedContactCard title="Direct Contact Unlocked — Winning Provider" email={quote.vendorContact.email} phone={quote.vendorContact.phone} website={quote.vendorContact.website} />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Awarded Shipment Journey Tracker */}
                {selectedInquiry.status === "AWARDED" && (
                  <div className="border-t border-blue-100 dark:border-zinc-800 pt-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Navigation className="w-4 h-4 text-[#0057FF] dark:text-sky-400" />
                        <h3 className="text-base font-bold text-[#0B1F3A] dark:text-white">{t.shipmentJourney}</h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {selectedInquiry.trackingReference && <span className="rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1 font-mono font-bold text-[#0057FF] dark:text-sky-300">Ref: {selectedInquiry.trackingReference}</span>}
                        <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-3 py-1 font-bold text-emerald-800 dark:text-emerald-300">{getShipmentStageLabel(selectedInquiry.shipmentStage)}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5">
                      {SHIPMENT_STAGES.map((stage, idx) => {
                        const currentIdx = Math.max(0, SHIPMENT_STAGES.findIndex((s) => s.value === selectedInquiry.shipmentStage));
                        return (
                          <div key={stage.value} className={`rounded-lg border px-2 py-2 text-center transition-colors ${idx <= currentIdx ? "border-emerald-300 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200" : "border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40 text-slate-400"}`}>
                            <p className="text-[10px] font-bold uppercase tracking-wide">Step {idx + 1}</p>
                            <p className="text-[11px] font-semibold leading-tight mt-0.5">{stage.label}</p>
                          </div>
                        );
                      })}
                    </div>
                    {selectedInquiry.journeyEvents.length > 0 && (
                      <div className="rounded-xl border border-blue-100 dark:border-zinc-800 bg-[#F8FBFF]/70 dark:bg-zinc-950/50 p-3.5 space-y-2.5">
                        {selectedInquiry.journeyEvents.map((ev, i) => (
                          <div key={`${ev.createdAt}-${i}`} className="flex items-start justify-between gap-3 text-xs border-b last:border-b-0 border-blue-100/70 dark:border-zinc-800 pb-2 last:pb-0">
                            <div>
                              <p className="font-bold text-[#0B1F3A] dark:text-white">{getShipmentStageLabel(ev.stage)}{ev.location ? ` · ${ev.location}` : ""}</p>
                              <p className="text-[#475569] dark:text-slate-300 mt-0.5">{ev.note}</p>
                            </div>
                            <span className="text-[11px] text-[#475569] dark:text-slate-400 whitespace-nowrap">{formatIntlDateTime(ev.createdAt, locale, timeZone)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {(isSuperAdmin || (snapshot.currentVendor && selectedInquiry.quotes.some((q) => q.status === "ACCEPTED" && q.vendorId === snapshot.currentVendor?.id))) && (
                      <form onSubmit={handleUpdateJourney} className="rounded-xl border border-blue-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-white">{t.updateMilestone} (Notifies Shipper via Email)</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <MktSelect value={journeyForm.shipmentStage} onValueChange={(shipmentStage) => setJourneyForm((f) => ({ ...f, shipmentStage }))} options={SHIPMENT_STAGES} triggerClassName="h-9 text-xs" />
                          <Input value={journeyForm.trackingReference} onChange={(e) => setJourneyForm((f) => ({ ...f, trackingReference: e.target.value }))} placeholder="AWB / BL / Container #" className="h-9 text-xs" />
                          <Input value={journeyForm.location} onChange={(e) => setJourneyForm((f) => ({ ...f, location: e.target.value }))} placeholder="Current Hub / Port / City" className="h-9 text-xs" />
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <Input required value={journeyForm.note} onChange={(e) => setJourneyForm((f) => ({ ...f, note: e.target.value }))} placeholder="Milestone update note (e.g. Cleared export customs at Lahore)..." className="h-9 text-xs flex-1" />
                          <Button type="submit" size="sm" disabled={journeySubmitting} className={`h-9 rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>{journeySubmitting ? "Updating..." : t.updateMilestone}</Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Matched Providers */}
                {selectedInquiry.status !== "AWARDED" && selectedInquiry.status !== "CANCELLED" && matchedProviders.length > 0 && (
                  <div className="border-t border-blue-100 dark:border-zinc-800 pt-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#0057FF]" />
                        <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">Intelligent Matched Providers ({matchedProviders.length})</h3>
                      </div>
                      <span className="text-[11px] text-[#475569] dark:text-slate-400">Auto-ranked by corridor, mode, cargo, verification &amp; SLA</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {matchedProviders.map(({ vendor, score, matchReasons, isInvited }) => {
                        const waUrl = buildWhatsAppRfqUrl(vendor.contactPhone, selectedInquiry.referenceCode, `${selectedInquiry.originCity} → ${selectedInquiry.destinationCity}`, typeof window !== "undefined" ? window.location.href : "https://psswwe.com/marketplace");
                        return (
                          <div key={vendor.id} className="rounded-xl border border-blue-200/80 dark:border-zinc-800 bg-[#F8FBFF]/80 dark:bg-zinc-950/60 p-3 flex flex-col justify-between gap-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0B1F3A] dark:text-white truncate">{vendor.companyName}</p>
                                <p className="text-[11px] text-[#475569] dark:text-slate-400 truncate">{vendor.city}, {vendor.country} · ★ {vendor.rating.toFixed(1)}</p>
                              </div>
                              <span className="rounded-full bg-[#0057FF] px-2 py-0.5 text-[10px] font-bold text-white shrink-0">{score}% Match</span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {matchReasons.map((reason) => <span key={reason} className="rounded bg-white dark:bg-zinc-900 border border-blue-100 dark:border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">{reason}</span>)}
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1">
                              {(selectedInquiry.canManage || isSuperAdmin) && (
                                <Button type="button" size="sm" variant={isInvited ? "outline" : "default"} disabled={isInvited || invitingVendorId === vendor.id} onClick={() => void handleInviteVendor(selectedInquiry.id, vendor.id)} className={`h-7 text-[11px] font-semibold cursor-pointer ${isInvited ? "border-emerald-300 text-emerald-700" : "bg-[#0B1F3A] hover:bg-slate-800 text-white"}`}>
                                  <UserPlus className="w-3 h-3 mr-1" />{isInvited ? "Invited ✓" : invitingVendorId === vendor.id ? "Inviting..." : "Invite to Quote"}
                                </Button>
                              )}
                              {waUrl && <a href={waUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold">WhatsApp Alert</a>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Vendor Quote Submission Panel */}
                {selectedInquiry.status !== "AWARDED" && selectedInquiry.status !== "CLOSED" && (
                  <div className="border-t border-blue-100 dark:border-zinc-800 pt-5">
                    {snapshot.currentVendor ? (
                      <form onSubmit={handleSubmitQuote} className="space-y-4">
                        <div>
                          <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                            Submit Competitive Quote as <span className="text-[#0057FF] dark:text-sky-400">{snapshot.currentVendor.companyName}</span>
                          </h3>
                          <p className="text-xs text-[#475569] dark:text-slate-400">Your bid will appear immediately in the comparison table above.</p>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <MktField label="Quote Price *"><Input type="number" step="any" min="1" required value={quoteForm.price} onChange={(e) => setQuoteForm({ ...quoteForm, price: e.target.value })} placeholder="1850" className={MKT_INPUT_SOFT} /></MktField>
                          <MktField label="Currency"><MktSelect value={quoteForm.currency} onValueChange={(currency) => setQuoteForm({ ...quoteForm, currency })} options={SUPPORTED_CURRENCIES} triggerClassName={`w-full ${MKT_INPUT_SOFT}`} /></MktField>
                          <MktField label="Min Days *"><Input type="number" min="1" required value={quoteForm.transitDaysMin} onChange={(e) => setQuoteForm({ ...quoteForm, transitDaysMin: e.target.value })} className={MKT_INPUT_SOFT} /></MktField>
                          <MktField label="Max Days *"><Input type="number" min="1" required value={quoteForm.transitDaysMax} onChange={(e) => setQuoteForm({ ...quoteForm, transitDaysMax: e.target.value })} className={MKT_INPUT_SOFT} /></MktField>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <MktField label="Service Scope *"><Input required value={quoteForm.serviceIncluded} onChange={(e) => setQuoteForm({ ...quoteForm, serviceIncluded: e.target.value })} placeholder="Door-to-Door DDP + Customs" className={MKT_INPUT_SOFT} /></MktField>
                          <MktField label="Valid Until"><Input type="date" value={quoteForm.validUntil} onChange={(e) => setQuoteForm({ ...quoteForm, validUntil: e.target.value })} className={MKT_INPUT_SOFT} /></MktField>
                        </div>
                        <div className="flex flex-wrap items-center gap-5">
                          {([["customsIncluded", "Customs clearance included"], ["insuranceIncluded", "Transit insurance included"]] as const).map(([key, lbl]) => (
                            <label key={key} className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                              <Checkbox checked={quoteForm[key]} onCheckedChange={(v) => setQuoteForm({ ...quoteForm, [key]: Boolean(v) })} />{lbl}
                            </label>
                          ))}
                        </div>
                        <MktField label="Routing & Handling Notes *">
                          <Textarea required rows={2} value={quoteForm.notes} onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })} placeholder="Outline carrier routing, pickup window, and surcharge details..." className="rounded-lg border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 dark:text-slate-100 text-sm" />
                        </MktField>
                        <Button type="submit" disabled={quoteSubmitting} className={`h-10 rounded-xl px-6 ${MKT_BTN_PRIMARY}`}>
                          {quoteSubmitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Submitting Quote...</> : "Submit Competitive Quote"}
                        </Button>
                      </form>
                    ) : (
                      <div className="rounded-xl bg-[#F0F6FF] dark:bg-zinc-950/70 border border-blue-200/80 dark:border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">Are you a courier company, freight forwarder, or cargo agent?</p>
                          <p className="text-xs text-[#475569] dark:text-slate-400">Register your logistics profile in under a minute to quote on this inquiry.</p>
                        </div>
                        <Button type="button" onClick={onOpenRegister} className="rounded-xl bg-[#0B1F3A] dark:bg-[#0057FF] hover:bg-[#0057FF] dark:hover:bg-[#0046D5] text-white text-xs font-semibold shrink-0 cursor-pointer">Register &amp; Quote</Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Q&A Discussion Thread */}
                <div className="pt-4 border-t border-blue-100 dark:border-zinc-800 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display font-bold text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-[#0057FF] dark:text-sky-400" />Inquiry Discussion &amp; Q&amp;A ({selectedInquiry.messages.length})
                    </h4>
                    <span className="text-[11px] text-[#64748B] dark:text-slate-400">Clarify HS codes, pickup timing, or customs scope before awarding</span>
                  </div>
                  {selectedInquiry.messages.length === 0 ? (
                    <div className="rounded-xl bg-[#F8FBFF] dark:bg-zinc-950/60 border border-blue-100 dark:border-zinc-800 p-4 text-xs text-[#64748B] dark:text-slate-400">
                      No questions or messages yet. Shippers and registered logistics providers can ask or clarify shipment details here.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {selectedInquiry.messages.map((msg) => {
                        const isCustomer = msg.senderType === "CUSTOMER";
                        return (
                          <div key={msg.id} className={`rounded-xl border p-3 ${isCustomer ? "border-blue-200 dark:border-blue-800/70 bg-[#F0F6FF] dark:bg-blue-950/30" : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/70"}`}>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-bold text-[#0B1F3A] dark:text-white truncate">{msg.senderName}</span>
                                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${isCustomer ? "bg-blue-100 dark:bg-blue-900/60 text-[#0057FF] dark:text-sky-300" : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-300"}`}>
                                  {isCustomer ? "Shipper" : "Provider"}
                                </span>
                              </div>
                              <span className="text-[10px] text-[#64748B] dark:text-slate-400 shrink-0 inline-flex items-center gap-1.5">
                                {msg.quoteId && <span className="rounded bg-blue-100/80 dark:bg-blue-950/60 px-1.5 py-0.5 font-semibold text-[#0057FF] dark:text-sky-300">Quote #{msg.quoteId}</span>}
                                <span>{formatIntlDateTime(msg.createdAt, locale, timeZone)}</span>
                                <span className={msg.isRead ? "text-emerald-600 font-semibold" : ""}>{msg.isRead ? "✓✓ Read" : "✓ Sent"}</span>
                              </span>
                            </div>
                            <p className="text-xs text-[#334155] dark:text-slate-300 leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                            {msg.attachments.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {msg.attachments.map((att, idx) => (
                                  <a key={`${att.name}-${idx}`} href={att.dataUrl || "#"} download={att.name} className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-[#0057FF] hover:underline">
                                    <Paperclip className="w-3 h-3" />{att.name}
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedInquiry.canManage || snapshot.currentVendor ? (
                    <form onSubmit={handleSendMessage} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedInquiry.quotes.length > 0 && (
                          <select value={msgQuoteId} onChange={(e) => setMsgQuoteId(e.target.value)} className="h-8 rounded-lg border border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 px-2 text-xs">
                            <option value="NONE">General RFQ Discussion</option>
                            {selectedInquiry.quotes.map((q) => <option key={q.id} value={String(q.id)}>Quote #{q.id} · {q.vendor.companyName} ({q.currency} {q.price})</option>)}
                          </select>
                        )}
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs font-semibold cursor-pointer hover:bg-blue-50">
                          <Paperclip className="w-3.5 h-3.5 text-[#0057FF]" />Attach ({msgAttachments.length}/5)
                          <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx,.doc,.docx" onChange={async (e) => setMsgAttachments(await readAttachments(e.target.files, msgAttachments))} className="hidden" />
                        </label>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <Input value={msgText} onChange={(e) => setMsgText(e.target.value)} placeholder={selectedInquiry.canManage ? "Reply to providers or clarify cargo details..." : `Ask shipper a question as ${snapshot.currentVendor?.companyName}...`} maxLength={600} required className="h-10 rounded-xl border-blue-200 dark:border-zinc-700 bg-[#F8FBFF] dark:bg-zinc-950 dark:text-slate-100 text-sm flex-1" />
                        <Button type="submit" disabled={msgSubmitting || !msgText.trim()} className="h-10 rounded-xl bg-[#0B1F3A] dark:bg-[#0057FF] hover:bg-[#0057FF] dark:hover:bg-[#0046D5] text-white text-xs font-semibold px-4 shrink-0 cursor-pointer">
                          {msgSubmitting ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Sending...</> : <><Send className="w-3.5 h-3.5 mr-1.5" />Send Message</>}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-[#64748B] dark:text-slate-400">Register a vendor profile or post from this browser session as the inquiry owner to join the Q&amp;A thread.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
