"use client";

import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { ArrowRight, Edit, Sparkles, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DataTableColumn } from "@/components/dashboard";
import { formatMoney, getInitials, getStatusBadgeClass } from "@/lib/core/format";
import { resolveCountryName } from "@/lib/core/geo";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";
import { getTrackingUrl } from "@/lib/tracking-links";

export interface ShipmentRowLike {
  id: number;
  trackingId?: string | null;
  invoiceNumber?: string | null;
  senderName?: string | null;
  recipientName?: string | null;
  destination?: string | null;
  originCity?: string | null;
  originCountry?: string | null;
  destinationCity?: string | null;
  destinationCountry?: string | null;
  totalCost?: unknown;
  deliveryStatus?: string | null;
  status?: string | null;
  invoiceStatus?: string | null;
  shippingMode?: string | null;
  serviceMode?: string | null;
  packaging?: string | null;
  deliveryTime?: string | null;
  amount?: unknown;
  totalWeight?: unknown;
  weight?: unknown;
  length?: unknown;
  width?: unknown;
  height?: unknown;
  packages?: unknown;
  calculatedValues?: unknown;
  shipmentDate?: string | Date | null;
  createdAt?: string | Date | null;
  invoices?: { id: number; status: string }[];
}

export const TRACKING_STATUSES = [
  "Booked",
  "Picked Up",
  "In Transit",
  "Arrived at Destination",
  "Out for Delivery",
  "Delivered",
] as const;

const truncateName = (name: string | null | undefined, max: number) =>
  !name ? "N/A" : name.length > max ? `${name.slice(0, max)}…` : name;

function parseIncoterm(raw: unknown): string {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return (parsed as { incoterm?: string } | null)?.incoterm || "";
  } catch {
    return "";
  }
}

export function computeShipmentCbm(s: ShipmentRowLike): number {
  const pcs = Number(s.amount || 1);
  let cbm = 0;
  try {
    const parsed = typeof s.packages === "string" ? JSON.parse(s.packages) : Array.isArray(s.packages) ? s.packages : [];
    if (Array.isArray(parsed) && parsed.length > 0) {
      cbm = parsed.reduce((sum: number, p: Record<string, unknown>) => {
        const direct = Number(p?.cbm || 0);
        if (direct > 0) return sum + direct;
        const l = Number(p?.length || 0), w = Number(p?.width || 0), h = Number(p?.height || 0);
        const pa = Math.max(1, Number(p?.amount || 1));
        return l > 0 && w > 0 && h > 0 ? sum + (l * w * h * pa) / 1_000_000 : sum;
      }, 0);
    }
  } catch {
    cbm = 0;
  }
  if (cbm <= 0) {
    const l = Number(s.length || 0), w = Number(s.width || 0), h = Number(s.height || 0);
    if (l > 0 && w > 0 && h > 0) cbm = (l * w * h * pcs) / 1_000_000;
  }
  return cbm;
}

export function formatShipmentDateParts(dateSrc: string | Date | null | undefined) {
  if (!dateSrc) return { date: "—", time: "" };
  try {
    const d = typeof dateSrc === "string" ? parseISO(dateSrc) : new Date(dateSrc);
    if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
    return { date: format(d, "dd/MM/yyyy"), time: format(d, "HH:mm") };
  } catch {
    return { date: "—", time: "" };
  }
}

export function buildShipmentColumns<T extends ShipmentRowLike>(opts: {
  onOpenShipment: (id: number) => void;
  sortable?: boolean;
  currency?: string;
  showDeliveryStatus?: boolean;
}): DataTableColumn<T>[] {
  const { onOpenShipment, sortable = false, currency, showDeliveryStatus = true } = opts;
  const sk = (key: string) => (sortable ? key : undefined);

  return [
    {
      id: "bookingNumber",
      header: "Booking & Date",
      sortKey: sk("invoiceNumber"),
      className: "whitespace-nowrap text-xs",
      cell: (s) => {
        const { date, time } = formatShipmentDateParts(s.shipmentDate || s.createdAt);
        return (
          <div>
            <button type="button" onClick={() => onOpenShipment(s.id)} className="font-bold text-[#0057FF] dark:text-sky-400 hover:underline cursor-pointer">
              {s.invoiceNumber}
            </button>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {date}{time ? ` · ${time}` : ""}
            </div>
          </div>
        );
      },
    },
    {
      id: "parties",
      header: "Sender / Recipient",
      sortKey: sk("senderName"),
      headerClassName: "min-w-[180px]",
      className: "text-xs",
      cell: (s) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-xs font-bold text-blue-600 dark:text-blue-300 shrink-0">
            {getInitials(s.senderName || "")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
              <span className="hidden sm:inline">{s.senderName || "N/A"}</span>
              <span className="sm:hidden">{truncateName(s.senderName, 14)}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground min-w-0">
              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
              <span className="truncate">
                <span className="hidden sm:inline">{s.recipientName || "N/A"}</span>
                <span className="sm:hidden">{truncateName(s.recipientName, 14)}</span>
              </span>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "country",
      header: "Route",
      sortKey: sk("destination"),
      className: "whitespace-nowrap text-xs",
      cell: (s) => {
        const orig = [s.originCity, s.originCountry].filter(Boolean).join(", ");
        const destCountry = s.destinationCountry || resolveCountryName(s.destination || "") || s.destination || "N/A";
        const dest = [s.destinationCity, destCountry].filter(Boolean).join(", ");
        return orig ? (
          <div>
            <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">{orig}</div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
              <span>{dest}</span>
            </div>
          </div>
        ) : (
          <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">{dest}</div>
        );
      },
    },
    {
      id: "modeTerm",
      header: "Mode & Term",
      sortKey: sk("shippingMode"),
      className: "whitespace-nowrap text-xs",
      cell: (s) => {
        const parts = [parseIncoterm(s.calculatedValues), s.packaging].filter(Boolean);
        const term = parts.length > 0 ? parts.join(" · ") : s.serviceMode || s.deliveryTime || "—";
        return (
          <div>
            <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">{s.shippingMode || s.serviceMode || "N/A"}</div>
            <div className="text-[11px] text-muted-foreground">{term}</div>
          </div>
        );
      },
    },
    {
      id: "weight",
      header: "Weight / CBM",
      sortKey: sk("totalWeight"),
      className: "whitespace-nowrap text-xs",
      cell: (s) => {
        const pcs = Number(s.amount || 1);
        const cbm = computeShipmentCbm(s);
        return (
          <div>
            <div className="font-semibold tabular-nums">{Number(s.totalWeight ?? s.weight ?? 0)} kg · {pcs} pcs</div>
            <div className="text-[11px] text-muted-foreground tabular-nums">{cbm.toFixed(2)} CBM</div>
          </div>
        );
      },
    },
    {
      id: "tracking",
      header: "Tracking",
      sortKey: sk("trackingId"),
      headerClassName: "min-w-[140px]",
      className: "text-xs",
      cell: (s) => {
        const displayId = s.trackingId?.replace(/^#/, "") || "";
        const trackingUrl = getTrackingUrl({ trackingId: s.trackingId ?? "", vendor: (s as { vendor?: string | null }).vendor ?? undefined });
        const delivStatus = s.deliveryStatus ?? s.status;
        const linkCls = "block max-w-full truncate font-bold text-slate-900 dark:text-white hover:text-white dark:hover:text-black hover:bg-slate-900 dark:hover:bg-white px-2 py-0.5 rounded transition-colors cursor-pointer";
        return (
          <div className="flex min-w-0 flex-col items-start gap-1">
            {trackingUrl ? (
              <a href={trackingUrl} target="_blank" rel="noopener noreferrer" className={linkCls}>
                <span className="hidden sm:inline">{displayId}</span>
                <span className="sm:hidden">{displayId.slice(0, 8)}...</span>
              </a>
            ) : (
              <button type="button" onClick={() => onOpenShipment(s.id)} className={`${linkCls} text-left`}>
                <span className="hidden sm:inline">{displayId}</span>
                <span className="sm:hidden">{displayId.slice(0, 8)}...</span>
              </button>
            )}
            {showDeliveryStatus && delivStatus && (
              <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(delivStatus)}`}>
                {delivStatus}
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: "totalValue",
      header: "Total",
      sortKey: sk("totalCost"),
      align: "right",
      className: "whitespace-nowrap text-xs",
      cell: (s) => {
        const invStatus = s.invoices?.[0]?.status || s.invoiceStatus || "N/A";
        const amountStr = currency
          ? formatMoney(Number(s.totalCost || 0), { currency, decimals: 0 })
          : Number(s.totalCost || 0).toLocaleString();
        return (
          <div>
            <div className="font-semibold tabular-nums">{amountStr}</div>
            <span className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium ${getStatusBadgeClass(invStatus)}`}>
              {invStatus}
            </span>
          </div>
        );
      },
    },
  ];
}

interface TrackingEntry {
  status: string;
  timestamp: string;
  description?: string;
  location?: string;
}

export function ManageTrackingDialog({
  shipment,
  onClose,
}: {
  shipment: { id: number; trackingId?: string | null } | null;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<TrackingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<"list" | "add" | "edit" | "delete">("list");
  const [targetIdx, setTargetIdx] = useState<number | null>(null);
  const [form, setForm] = useState({ status: "In Transit", timestamp: "", location: "", description: "" });

  useEffect(() => {
    if (!shipment) return;
    setMode("list");
    setTargetIdx(null);
    setLoading(true);
    fetch(`/api/shipments/${shipment.id}/tracking-status`)
      .then((r) => r.json())
      .then((d) => setHistory(d.success && Array.isArray(d.history) ? d.history : []))
      .catch(() => setHistory([]))
      .finally(() => setLoading(false));
  }, [shipment]);

  const openAdd = () => {
    setTargetIdx(null);
    setForm({ status: "In Transit", timestamp: toDatetimeLocalValue(new Date()), location: "", description: "" });
    setMode("add");
  };

  const openEdit = (idx: number) => {
    const entry = history[idx];
    if (!entry) return;
    setTargetIdx(idx);
    let ts = toDatetimeLocalValue(new Date());
    try { ts = toDatetimeLocalValue(new Date(entry.timestamp)); } catch { /* fallback */ }
    setForm({ status: entry.status, timestamp: ts, location: entry.location ?? "", description: entry.description ?? "" });
    setMode("edit");
  };

  const submitTracking = async (method: "PATCH" | "PUT" | "DELETE", body: Record<string, unknown>, okMsg: string) => {
    if (!shipment) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/shipments/${shipment.id}/tracking-status`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(okMsg);
        setHistory(data.history ?? []);
        setMode("list");
        setTargetIdx(null);
      } else {
        toast.error(data.error || "Tracking update failed");
      }
    } catch {
      toast.error("Failed to update tracking status");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={Boolean(shipment)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg w-full max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Edit / Delete tracking status</DialogTitle></DialogHeader>
        {shipment && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">Tracking: <strong>{shipment.trackingId}</strong></p>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading history…</p>
            ) : mode === "add" || mode === "edit" ? (
              <div className="grid gap-3 rounded-lg border p-4">
                <Label>{mode === "add" ? "Add tracking status" : "Edit status"}</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TRACKING_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
                <div className="grid gap-1.5">
                  <Label className="text-xs">Date &amp; time</Label>
                  <Input type="datetime-local" value={form.timestamp} onChange={(e) => setForm((f) => ({ ...f, timestamp: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs">Location (optional)</Label>
                  <Input placeholder="e.g. Lahore, Pakistan" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs">Description (optional)</Label>
                  <Input placeholder="e.g. En route to hub" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
                </div>
                <DialogFooter className="mt-2">
                  <Button variant="outline" onClick={() => setMode("list")}>Cancel</Button>
                  <Button
                    disabled={submitting}
                    onClick={() =>
                      void submitTracking(
                        mode === "add" ? "PATCH" : "PUT",
                        {
                          ...(mode === "edit" ? { index: targetIdx } : {}),
                          status: form.status,
                          timestamp: parseDateInputAsLocalDate(form.timestamp).toISOString(),
                          location: form.location.trim(),
                          description: form.description.trim(),
                        },
                        mode === "add" ? "Tracking status added." : "Tracking status updated."
                      )
                    }
                  >
                    {submitting ? "Saving…" : mode === "add" ? "Add status" : "Save"}
                  </Button>
                </DialogFooter>
              </div>
            ) : mode === "delete" && targetIdx !== null ? (
              <div className="rounded-lg border p-4 space-y-3">
                <p className="text-sm">Remove this tracking status?</p>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setMode("list")}>Cancel</Button>
                  <Button variant="destructive" disabled={submitting} onClick={() => void submitTracking("DELETE", { index: targetIdx }, "Tracking status removed.")}>
                    {submitting ? "Deleting…" : "Delete"}
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Label className="text-xs text-muted-foreground">
                    {history.length === 0 ? "No tracking status history yet." : "Status history (oldest first)"}
                  </Label>
                  <Button variant="outline" size="sm" onClick={openAdd}>Add</Button>
                </div>
                {history.length > 0 && (
                  <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {history.map((entry, i) => (
                      <li key={i} className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">{entry.status}</span>
                          <span className="ml-2 text-muted-foreground">{format(parseISO(entry.timestamp), "dd/MM/yyyy HH:mm")}</span>
                          {(entry.location || entry.description) && (
                            <p className="mt-1 text-muted-foreground truncate">{[entry.location, entry.description].filter(Boolean).join(" · ")}</p>
                          )}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button variant="ghost" size="sm" className="h-8" onClick={() => openEdit(i)}><Edit className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" className="h-8 text-destructive hover:text-destructive" onClick={() => { setTargetIdx(i); setMode("delete"); }}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const DOMESTIC_FEATURES = ["Same-day city delivery", "Cash on Delivery (COD)", "Bulk route optimization", "Real-time SMS alerts"];

export function DomesticComingSoon({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-160px)] w-full p-4 bg-slate-50/40 dark:bg-zinc-950/10">
      <div className="max-w-xl w-full text-center relative overflow-hidden bg-white dark:bg-zinc-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-3xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 mb-4 border border-indigo-100/50">
          <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Coming Soon
        </div>
        <div className="w-16 h-16 rounded-2xl bg-linear-to-tr from-indigo-500 to-blue-600 text-white flex items-center justify-center mx-auto mb-4 shadow-xl shadow-indigo-500/20">
          <Truck className="w-8 h-8" />
        </div>
        <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
          Domestic Shipping is <span className="bg-linear-to-r from-indigo-600 to-blue-500 bg-clip-text text-transparent">Coming Soon</span>
        </h2>
        <p className="text-sm text-muted-foreground mt-3 max-w-md mx-auto">
          We are expanding our local network to bring you super-fast, reliable domestic courier and cargo services.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md mx-auto mt-6 text-left border-t border-slate-100 dark:border-slate-800 pt-5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          {DOMESTIC_FEATURES.map((f) => <div key={f} className="flex items-center gap-2"><span className="text-emerald-600 font-bold">✓</span> {f}</div>)}
        </div>
        <div className="mt-6">
          <Button onClick={onBack} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 rounded-xl">Back to Dashboard</Button>
        </div>
      </div>
    </div>
  );
}
