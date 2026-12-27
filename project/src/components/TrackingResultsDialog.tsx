"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Loader2, Package, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { getCountryNameFromCode } from "@/lib/utils";
import { getTrackingUrl } from "@/lib/tracking-links";
import { AnimatePresence, motion } from "framer-motion";

type TrackingHistoryEntry = { status: string; timestamp: string; description?: string; location?: string };
type DeliveryStage = "Booked" | "Picked Up" | "In Transit" | "Arrived at Destination" | "Out for Delivery" | "Delivered";

interface Shipment {
  id: number; trackingId: string; invoiceNumber: string; destination: string;
  trackingStatus?: string | null; trackingStatusHistory?: TrackingHistoryEntry[] | null;
  shipmentDate: Date | string; createdAt: Date | string; totalCost?: number;
  weight?: number; totalWeight?: number; length?: number; width?: number; height?: number;
  serviceMode?: string; vendor?: string; packaging?: string; amount?: number;
  totalPackages?: number; packages?: unknown;
}

interface HistoryEvent {
  status: string; title: string; description?: string; detail?: string;
  location?: string; date: Date | string; isCurrent: boolean; alreadyHappened?: boolean;
}

const STAGES: DeliveryStage[] = ["Booked", "Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "Delivered"];

function getParentCarrierName(serviceMode: string | null | undefined): string {
  if (!serviceMode || !String(serviceMode).trim()) return "—";
  const s = String(serviceMode).trim().toLowerCase();
  if (s.startsWith("dhl")) return "DHL";
  if (s.startsWith("ups")) return "UPS";
  if (s.startsWith("fedex") || s.startsWith("fed ex")) return "FedEx";
  if (s.startsWith("skynet") || s.startsWith("sn")) return "Skynet";
  return serviceMode;
}

function safeFormat(date: Date | string | null | undefined, pattern: string) {
  if (!date) return "—";
  try { return format(typeof date === "string" ? new Date(date) : date, pattern); }
  catch { return "—"; }
}

function formatTimeWithTz(date: Date | string | null | undefined) {
  if (!date) return "—";
  try {
    const d = typeof date === "string" ? new Date(date) : date;
    const off = -d.getTimezoneOffset();
    const hours = Math.floor(Math.abs(off) / 60);
    const mins = Math.abs(off) % 60;
    return `${format(d, "h:mm a")} (UTC${off >= 0 ? "+" : ""}${hours}${mins ? `:${String(mins).padStart(2, "0")}` : ""})`;
  } catch { return "—"; }
}

function parseHistory(raw: unknown): TrackingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is TrackingHistoryEntry =>
    e != null && typeof e === "object" && "status" in e && typeof (e as TrackingHistoryEntry).status === "string" &&
    "timestamp" in e && typeof (e as TrackingHistoryEntry).timestamp === "string"
  );
}

function getActiveStage(status: string): DeliveryStage {
  const s = (status || "").toLowerCase();
  if (s.includes("delivered")) return "Delivered";
  if (s.includes("out for delivery")) return "Out for Delivery";
  if (s.includes("arrived at destination") || s.includes("arrived at")) return "Arrived at Destination";
  if (s.includes("in transit") || s.includes("transit")) return "In Transit";
  if (s.includes("picked up") || s.includes("picked")) return "Picked Up";
  return "Booked";
}

function getEffectiveTrackingStatus(s: Shipment): string {
  const history = parseHistory(s.trackingStatusHistory);
  if (history.length > 0) {
    return [...history].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0]?.status ?? s.trackingStatus ?? "Booked";
  }
  return s.trackingStatus ?? "Booked";
}

function getTrackingHistory(s: Shipment): HistoryEvent[] {
  const history = parseHistory(s.trackingStatusHistory);
  const destName = getCountryNameFromCode(s.destination) || s.destination || "";
  const now = Date.now();
  if (history.length > 0) {
    const sorted = [...history].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    return sorted.map((e, i) => {
      const ts = new Date(e.timestamp).getTime();
      return {
        status: e.status, title: e.status,
        description: e.location ? undefined : e.status === "In Transit" && destName ? `En route to ${destName}` : undefined,
        detail: e.description || (e.status === "In Transit" && !e.location ? "Package in transit" : undefined),
        location: e.location || undefined, date: e.timestamp,
        isCurrent: i === sorted.length - 1, alreadyHappened: !isNaN(ts) && ts <= now,
      };
    });
  }

  const active = getActiveStage(s.trackingStatus ?? "Booked");
  const bookedDate = typeof s.shipmentDate === "string" ? new Date(s.shipmentDate) : s.shipmentDate;
  const created = typeof s.createdAt === "string" ? new Date(s.createdAt) : s.createdAt;
  const laterStages: DeliveryStage[] = ["Arrived at Destination", "Out for Delivery", "Delivered"];
  const stages: HistoryEvent[] = [
    { status: "In Transit", title: "In Transit", description: `En route to ${destName || "destination"}`, detail: "Package in transit", date: active === "In Transit" || laterStages.includes(active) ? bookedDate : "", isCurrent: active === "In Transit" },
    { status: "Picked Up", title: "Picked Up", date: new Date(bookedDate.getTime() - 86400000), isCurrent: false },
    { status: "Booked", title: "Booked", date: created, isCurrent: false },
  ];
  const extras: Array<[DeliveryStage[], DeliveryStage, string | undefined]> = [
    [["Arrived at Destination", "Out for Delivery", "Delivered"], "Arrived at Destination", "Package arrived at destination country"],
    [["Out for Delivery", "Delivered"], "Out for Delivery", "Package out for delivery"],
    [["Delivered"], "Delivered", undefined],
  ];
  for (const [when, stage, detail] of extras) {
    if (when.includes(active)) {
      if (stages[0]) stages[0].isCurrent = false;
      stages.unshift({ status: stage, title: stage, detail, date: bookedDate, isCurrent: active === stage });
    }
  }
  return stages
    .filter((e) => e.date)
    .map((e) => {
      const t = new Date(e.date).getTime();
      return { ...e, alreadyHappened: !isNaN(t) && t <= now };
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(-5);
}

function getPcsDisplay(shipment: Shipment | null): string {
  if (!shipment) return "—";
  if (shipment.packages) {
    try {
      const pkgs = typeof shipment.packages === "string" ? JSON.parse(shipment.packages) : shipment.packages;
      if (Array.isArray(pkgs) && pkgs.length > 0) {
        const sum = pkgs.reduce((acc: number, p: Record<string, unknown>) => acc + (Number(p?.amount ?? p?.pieces ?? p?.quantity) || 1), 0);
        if (sum > 0) return String(sum);
      }
    } catch { /* fallback */ }
  }
  if (shipment.totalPackages != null && Number(shipment.totalPackages) > 0) return String(shipment.totalPackages);
  if (shipment.amount != null && Number(shipment.amount) > 0) return String(shipment.amount);
  return "1";
}

function AccordionSection({ title, expanded, onToggle, children }: { title: string; expanded: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div>
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between py-4 px-5 text-left font-bold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
        <span>{title}</span>
        {expanded ? <ChevronUp className="w-5 h-5 text-red-500 shrink-0" /> : <ChevronDown className="w-5 h-5 text-red-500 shrink-0" />}
      </button>
      {expanded && <div className="px-5 pb-5 pt-0 border-t border-gray-100 dark:border-gray-700">{children}</div>}
    </div>
  );
}

export default function TrackingResultsDialog({
  open = true, onOpenChange, initialBookingId = "", autoSearch = true, asPage = false, embedded = false, orgSlug, onOrganizationLoaded,
}: {
  open?: boolean; onOpenChange?: (open: boolean) => void; initialBookingId?: string;
  autoSearch?: boolean; asPage?: boolean; embedded?: boolean; orgSlug?: string; onOrganizationLoaded?: (org: { id: number; name: string } | null) => void;
}) {
  const [bookingId, setBookingId] = useState(initialBookingId);
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [recipient, setRecipient] = useState<{ City?: string; Country?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(true);
  const [updatesExpanded, setUpdatesExpanded] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const handleSearch = useCallback(async (override?: string) => {
    const q = (override ?? bookingId).trim();
    if (!q) { toast.error("Please enter a booking ID"); return; }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    const seq = ++searchSeqRef.current;
    setLoading(true);
    setSearched(true);
    try {
      const qs = new URLSearchParams({ bookingId: q });
      if (orgSlug) qs.set("org", orgSlug);
      const response = await fetch(`/api/track?${qs.toString()}`, { signal: controller.signal });
      const data = await response.json();
      if (seq !== searchSeqRef.current || controller.signal.aborted) return;
      if (response.ok && data.shipment) {
        setShipment(data.shipment);
        setRecipient(data.recipient);
        onOrganizationLoaded?.(data.organization);
        toast.success("Shipment found!");
      } else {
        setShipment(null); setRecipient(null); onOrganizationLoaded?.(null);
        toast.error(data.error || "No shipment found with this booking ID");
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      if (seq !== searchSeqRef.current) return;
      toast.error("An error occurred while searching. Please try again.");
      setShipment(null); setRecipient(null); onOrganizationLoaded?.(null);
    } finally {
      if (seq === searchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [bookingId, orgSlug, onOrganizationLoaded]);

  useEffect(() => {
    if (!asPage && !open) return;
    const q = initialBookingId.trim();
    if (!q) return;
    setBookingId(q);
    if (autoSearch) void handleSearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asPage, open, initialBookingId, autoSearch]);

  const effectiveStatus = shipment ? getEffectiveTrackingStatus(shipment) : "Booked";
  const activeIndex = STAGES.indexOf(shipment ? getActiveStage(effectiveStatus) : "Booked");
  const countryName = shipment ? (getCountryNameFromCode(shipment.destination) || shipment.destination || "—").toUpperCase() : "—";
  const destLabel = shipment && recipient?.City ? `${recipient.City.toUpperCase()}, ${countryName}` : countryName;

  const allEvents = useMemo(() => {
    if (!shipment) return [];
    return getTrackingHistory(shipment)
      .map((ev, index) => ({ ev, index }))
      .sort((a, b) => {
        const ta = new Date(a.ev.date).getTime();
        const tb = new Date(b.ev.date).getTime();
        return !isNaN(ta) && !isNaN(tb) && tb !== ta ? tb - ta : b.index - a.index;
      })
      .map((x) => x.ev);
  }, [shipment]);

  const latestEvent = allEvents[0] ?? null;
  const statusHeader = (() => {
    const title = latestEvent?.title ?? effectiveStatus;
    if ((title || "").toLowerCase().includes("delivered") && destLabel && destLabel !== "—") return `Delivered to ${destLabel}`;
    return latestEvent?.location ? `${title} at ${latestEvent.location.toUpperCase()}` : title;
  })();
  const statusSubtitle = latestEvent
    ? `${safeFormat(latestEvent.date, "EEEE d MMMM yyyy")} at ${formatTimeWithTz(latestEvent.date)}, ${latestEvent.location?.toUpperCase() ?? ""}`.replace(/,\s*$/, "")
    : safeFormat(shipment?.shipmentDate ?? shipment?.createdAt, "MMM dd, yyyy 'at' hh:mm a");

  const trackingUrl = shipment ? getTrackingUrl(shipment) : null;
  const detailItems = shipment ? [
    { dt: "Type", dd: shipment.packaging || "—" },
    { dt: "Weight", dd: (shipment.totalWeight ?? shipment.weight) != null ? `${Number(shipment.totalWeight ?? shipment.weight).toFixed(2)} kg` : "—" },
    { dt: "Pcs", dd: getPcsDisplay(shipment) },
    { dt: "Service Mode", dd: getParentCarrierName(shipment.serviceMode) },
    {
      dt: "Tracking No",
      dd: shipment.trackingId
        ? trackingUrl
          ? <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">{shipment.trackingId}</a>
          : shipment.trackingId
        : "—",
    },
  ] : [];

  const content = (
    <>
      {asPage ? (
        <motion.div className="w-full max-w-xl mx-auto text-center" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          {!embedded && (
            <div className="sm:hidden flex justify-center mb-5">
              <Link href="/" aria-label="Proxima Smart Solutions Home">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/SaaS-Logo.png" alt="Proxima Smart Solutions (PSS) Logo" className="h-20 w-auto object-contain" />
              </Link>
            </div>
          )}
          <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight mb-2.5">
            <span className="bg-linear-to-r from-sky-400 to-blue-600 bg-clip-text text-transparent">Track Your</span>{" "}
            <span className="text-[#1d1b26] dark:text-white">Shipment</span>
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm sm:text-base max-w-md mx-auto mb-8 leading-relaxed">
            Enter your booking or tracking ID for live parcel milestones, carrier routing, and delivery updates.
          </p>
          <form onSubmit={(e) => { e.preventDefault(); void handleSearch(); }} className="relative pb-7">
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-[0_8px_30px_rgb(0,0,0,0.04)] px-6 pt-8 pb-14 sm:px-8">
              <div className="flex items-center rounded-xl bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-700/80 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 h-12 px-3.5 transition-all">
                <Input id="tracking-booking-id" type="text" placeholder="Enter booking / Shipment ID (e.g., 600001)" value={bookingId} onChange={(e) => setBookingId(e.target.value)} className="flex-1 min-w-0 h-full border-0 bg-transparent text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus-visible:ring-0 focus-visible:ring-offset-0 text-sm px-1" />
              </div>
            </div>
            <div className="absolute left-1/2 -translate-x-1/2 bottom-0">
              <button type="submit" disabled={loading} className="group h-13 px-14 sm:px-18 rounded-full bg-linear-to-r from-sky-400 to-blue-600 hover:from-sky-500 hover:to-blue-700 text-white font-semibold text-base shadow-lg shadow-blue-500/25 hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-xl hover:shadow-blue-500/35 active:translate-y-0 active:scale-[0.96] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 inline-flex items-center justify-center whitespace-nowrap">
                {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Searching...</> : <>Search<ArrowRight className="w-4 h-4 ml-2 transition-transform duration-200 group-hover:translate-x-1" /></>}
              </button>
            </div>
          </form>
        </motion.div>
      ) : (
        <div className="mb-4 flex flex-col sm:flex-row gap-3">
          <Input type="text" placeholder="Enter booking ID (e.g., 420001)" value={bookingId} onChange={(e) => setBookingId(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void handleSearch()} className="flex-1" />
          <Button onClick={() => void handleSearch()} disabled={loading} className="bg-blue-600 hover:bg-blue-700 text-white shrink-0">
            {loading ? "Searching..." : <><Search className="w-5 h-5 mr-2 inline" />Track</>}
          </Button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {searched && (
          <motion.div key={shipment ? "found" : "not-found"} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }} className={asPage ? "mt-6 text-left" : "mt-2"}>
            {shipment ? (
              <div className="space-y-4">
                <Card className="border border-gray-200/50 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                  <CardContent className="p-6 pt-1 pb-0">
                    <div className="mb-6">
                      <div className="flex flex-row items-center justify-between gap-4">
                        <div className="flex flex-col gap-1 min-w-0 text-sm text-gray-700 dark:text-gray-300">
                          <p>Booking ID: <span className="font-bold text-gray-900 dark:text-white">{shipment.invoiceNumber}</span></p>
                          <p>This shipment is handled by: <span className="font-bold text-gray-900 dark:text-white">{getParentCarrierName(shipment.serviceMode)}</span></p>
                        </div>
                        <Button variant="outline" onClick={() => window.print()} className="shrink-0 border-red-500 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-500 dark:text-red-500 dark:hover:bg-red-950/30">
                          Print<Printer className="w-4 h-4 ml-2" />
                        </Button>
                      </div>
                      <div className="mt-5">
                        <h3 className="text-xl font-bold text-gray-900 dark:text-white">{statusHeader}</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{statusSubtitle}</p>
                      </div>
                    </div>

                    <div className="pt-2 pb-1 relative">
                      <div className="absolute left-0 right-0 top-6 h-0.5 flex pointer-events-none px-[8%]" aria-hidden>
                        {[1, 2, 3, 4, 5].map((step) => (
                          <div key={step} className={`h-full flex-1 ${activeIndex >= step ? "bg-green-500" : "bg-gray-200 dark:bg-gray-600"}`} />
                        ))}
                      </div>
                      <div className="grid grid-cols-6 gap-0 w-full items-start relative z-10">
                        {STAGES.map((stage, i) => {
                          const done = i < activeIndex;
                          const isCurrent = i === activeIndex;
                          return (
                            <div key={stage} className="group flex flex-col items-center min-w-0 cursor-pointer select-none">
                              <span className="flex shrink-0 items-center justify-center w-8 h-8 transition-transform duration-200 group-hover:scale-110 group-active:scale-95">
                                {done ? (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-500 text-white transition-all duration-200 group-hover:bg-green-600 group-hover:ring-4 group-hover:ring-green-500/25"><CheckCircle2 className="h-4 w-4" /></span>
                                ) : isCurrent ? (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-500 transition-all duration-200 group-hover:bg-blue-600 group-hover:ring-4 group-hover:ring-blue-500/25"><span className="h-2 w-2 rounded-full bg-white" /></span>
                                ) : (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-gray-300 dark:border-gray-500 bg-white dark:bg-gray-800 transition-all duration-200 group-hover:border-blue-400 group-hover:ring-4 group-hover:ring-blue-400/20" />
                                )}
                              </span>
                              <span className={`mt-2 text-center text-xs font-medium whitespace-nowrap transition-colors duration-200 ${isCurrent ? "text-blue-600 dark:text-blue-400" : done ? "text-gray-700 dark:text-gray-300 group-hover:text-green-600 dark:group-hover:text-green-400" : "text-gray-500 dark:text-gray-400 group-hover:text-blue-600 dark:group-hover:text-blue-400"}`}>{stage}</span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between mt-6 text-xs text-gray-800 dark:text-gray-400">
                        <span>Origin: <span className="font-bold">LAHORE, PAKISTAN</span></span>
                        <span>Destination: <span className="font-bold">{destLabel}</span></span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="bg-gray-100 dark:bg-gray-800/50 rounded-lg p-1">
                  <div className="bg-white dark:bg-gray-800 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 shadow-sm">
                    <AccordionSection title="More Shipment Details" expanded={detailsExpanded} onToggle={() => setDetailsExpanded((e) => !e)}>
                      <dl className="pt-4 grid grid-cols-2 md:grid-cols-5 gap-4">
                        {detailItems.map((item) => (
                          <div key={item.dt}>
                            <dt className="text-xs font-semibold text-gray-900 dark:text-white tracking-wide">{item.dt}</dt>
                            <dd className="text-sm font-medium text-gray-500 dark:text-gray-400 mt-1">{item.dd}</dd>
                          </div>
                        ))}
                      </dl>
                    </AccordionSection>
                    <div className="border-t border-gray-200 dark:border-gray-600" />
                    <AccordionSection title="All Shipment Updates" expanded={updatesExpanded} onToggle={() => setUpdatesExpanded((e) => !e)}>
                      <div className="pt-4 w-full overflow-x-auto">
                        <div className="grid grid-cols-4 gap-4 py-2 border-b border-gray-200 dark:border-gray-600 text-xs font-semibold text-gray-500 dark:text-gray-400 tracking-wide">
                          <div className="min-w-0">Time</div>
                          <div className="col-span-2 min-w-0">Status Update</div>
                          <div className="min-w-0">Location</div>
                        </div>
                        {allEvents.map((event, i) => {
                          const isDelivered = (event.status || "").toLowerCase().includes("delivered");
                          return (
                            <div key={i} className="grid grid-cols-4 gap-4 py-4 border-b border-gray-100 dark:border-gray-700/70 last:border-b-0">
                              <div className="flex items-start gap-2 min-w-0">
                                {isDelivered && <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500 mt-0.5"><CheckCircle2 className="h-3 w-3 text-white" /></span>}
                                <div className="min-w-0">
                                  <p className="text-sm text-gray-900 dark:text-white">{safeFormat(event.date, "d MMMM yyyy")}</p>
                                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{formatTimeWithTz(event.date)}</p>
                                </div>
                              </div>
                              <div className="col-span-2 min-w-0">
                                <p className={isDelivered ? "text-sm font-semibold text-green-600 dark:text-green-400" : "text-sm text-gray-900 dark:text-white"}>{event.detail || event.title}</p>
                              </div>
                              <div className="min-w-0">
                                {event.location ? <p className="text-sm text-gray-600 dark:text-gray-400">{event.location}</p> : <span className="text-xs text-gray-400 dark:text-gray-500">—</span>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </AccordionSection>
                  </div>
                </div>
              </div>
            ) : (
              <Card className="max-w-[500px] mx-auto border border-gray-200/50 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                <CardContent className="p-8 text-center">
                  <Package className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">No Shipment Found</h3>
                  <p className="text-gray-600 dark:text-gray-400">We couldn&apos;t find a shipment with that booking ID. Please check and try again.</p>
                </CardContent>
              </Card>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );

  if (asPage) return content;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[95vw] max-h-[90vh] overflow-y-auto" size="4xl">
        <DialogHeader><DialogTitle className="text-xl font-bold">Track Shipment</DialogTitle></DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
