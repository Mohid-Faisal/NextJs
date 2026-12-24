"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  CircleDot,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit,
  ExternalLink,
  FileText,
  Globe,
  Lightbulb,
  Link2,
  Mail,
  MapPin,
  Package,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  Route,
  Scale,
  Search,
  Send,
  ShieldAlert,
  Tag,
  Truck,
  User,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { TRACKING_MILESTONES } from "@/lib/shipments/shipment360";
import { toDatetimeLocalValue, parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  BenchmarkCompareChart,
  ChargeBreakdownDonut,
  LaneTrendChart,
  ShipmentHealthGauge,
  UnitEconomicsChart,
} from "./Shipment360Charts";
import {
  type Shipment360Data,
  formatCompact,
  formatDateShort,
  formatDateTime,
  formatDwellHours,
  formatMoney,
} from "./shipment360Types";

interface Shipment360ViewProps {
  shipmentId: number;
}

const DELIVERY_BADGE: Record<string, string> = {
  Delivered: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  "Out for Delivery": "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800",
  "Arrived at Destination": "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800",
  "In Transit": "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  "Picked Up": "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  Booked: "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800",
  Processed: "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  Pending: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  "On Hold": "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800",
  Returned: "bg-pink-100 text-pink-800 border-pink-300 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-800",
  Cancelled: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700",
  LOST: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
};

const INVOICE_BADGE: Record<string, string> = {
  Paid: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  Partial: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  Unpaid: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  Pending: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  Overdue: "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  Cancelled: "bg-slate-100 text-slate-600 border-slate-300 dark:bg-zinc-800 dark:text-slate-400 dark:border-zinc-700",
};

function DeltaPill({ value, suffix = "%" }: { value: number | null; suffix?: string }) {
  if (value == null) return null;
  const positive = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
        positive
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
          : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
      }`}
    >
      {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {positive ? `+${value}${suffix}` : `${value}${suffix}`}
    </span>
  );
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function paginateRows<T>(rows: T[], page: number, pageSize: TablePageSize) {
  if (pageSize === "all") return { items: rows, totalPages: 1, safePage: 1 };
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { items: rows.slice(start, start + pageSize), totalPages, safePage };
}

function LoadingSkeleton() {
  return (
    <div className="p-2 sm:p-3 lg:p-4 max-w-[1600px] mx-auto space-y-2.5 animate-pulse">
      <div className="h-24 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-20 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        <div className="lg:col-span-2 h-64 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
        <div className="h-64 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
      </div>
    </div>
  );
}

export default function Shipment360View({ shipmentId }: Shipment360ViewProps) {
  const router = useRouter();
  const [data, setData] = useState<Shipment360Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);

  // Live tracking status update state
  const [updateStatus, setUpdateStatus] = useState<string>("In Transit");
  const [updateTimestamp, setUpdateTimestamp] = useState(() => toDatetimeLocalValue(new Date()));
  const [updateLocation, setUpdateLocation] = useState("");
  const [updateDescription, setUpdateDescription] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);

  // Pagination & search state
  const [pkgPage, setPkgPage] = useState(1);
  const [pkgPageSize, setPkgPageSize] = useState<TablePageSize>(10);
  const [payPage, setPayPage] = useState(1);
  const [payPageSize, setPayPageSize] = useState<TablePageSize>(10);
  const [relatedSearch, setRelatedSearch] = useState("");
  const [relatedPage, setRelatedPage] = useState(1);
  const [relatedPageSize, setRelatedPageSize] = useState<TablePageSize>(10);

  const fetchProfile = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/shipments/${shipmentId}/360`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Failed to load Shipment 360° profile");
        setData(json as Shipment360Data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load shipment");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [shipmentId]
  );

  useEffect(() => {
    if (shipmentId > 0) fetchProfile();
  }, [shipmentId, fetchProfile]);

  useEffect(() => {
    setRelatedPage(1);
  }, [relatedSearch]);

  const copyText = async (label: string, value: string | null | undefined) => {
    if (!value) {
      toast.info(`No ${label.toLowerCase()} available`);
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleCopyTrackingLink = async () => {
    setCopyingLink(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentId}/tracking-link`);
      const json = await res.json();
      if (!res.ok || !json?.url) {
        throw new Error(json?.error || "Unable to generate tracking link");
      }
      await navigator.clipboard.writeText(json.url);
      toast.success("Public tracking link copied");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to copy tracking link");
    } finally {
      setCopyingLink(false);
    }
  };

  const handleAddTrackingUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStatus(true);
    try {
      const iso = updateTimestamp
        ? parseDateInputAsLocalDate(updateTimestamp).toISOString()
        : new Date().toISOString();
      const res = await fetch(`/api/shipments/${shipmentId}/tracking-status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: updateStatus,
          timestamp: iso,
          location: updateLocation.trim(),
          description: updateDescription.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || "Failed to update tracking status");
      }
      toast.success(`Tracking updated to ${updateStatus}`);
      setUpdateLocation("");
      setUpdateDescription("");
      setUpdateTimestamp(toDatetimeLocalValue(new Date()));
      await fetchProfile(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const { shipment, kpis, health, organization, charges, packages } = data;
    const cur = organization.currency;

    const rows: string[][] = [
      ["Shipment 360° Business Intelligence Report"],
      ["Tracking ID", shipment.trackingId],
      ["Invoice #", shipment.invoiceNumber || ""],
      ["Reference #", shipment.referenceNumber],
      ["Sender", shipment.senderName],
      ["Recipient", shipment.recipientName],
      ["Destination", shipment.destinationName],
      ["Carrier / Vendor", shipment.vendor],
      ["Service Mode", shipment.serviceMode],
      ["Status", shipment.trackingStatus],
      ["Invoice Status", shipment.invoiceStatus],
      ["Health Score", `${health.score}/100 (${health.tier})`],
      ["Currency", cur],
      [],
      ["METRIC", "VALUE"],
      ["Billed Revenue", String(kpis.revenue)],
      ["Vendor Cost", String(kpis.vendorCost)],
      ["Gross Profit", String(kpis.grossProfit)],
      ["Gross Margin %", `${kpis.grossMarginPct}%`],
      ["Actual Weight (kg)", String(kpis.actualWeightKg)],
      ["Volumetric Weight (kg)", String(kpis.volumetricWeightKg)],
      ["Chargeable Weight (kg)", String(kpis.chargeableWeightKg)],
      ["Total CBM", String(kpis.totalCbm)],
      ["Revenue / kg", String(kpis.revPerKg)],
      ["Cost / kg", String(kpis.costPerKg)],
      [],
      ["CHARGE BREAKDOWN"],
      ["Charge", "Amount", "Share %"],
      ...charges.map((c) => [c.label, String(c.amount), `${c.sharePct}%`]),
      [],
      ["PACKAGES"],
      ["#", "Description", "Qty", "Weight (kg)", "L x W x H", "Vol Weight", "CBM", "Declared Value"],
      ...packages.map((p) => [
        String(p.index),
        p.description,
        String(p.quantity),
        String(p.weight),
        `${p.length} x ${p.width} x ${p.height}`,
        String(p.volWeight),
        String(p.cbm),
        String(p.declaredValue),
      ]),
    ];

    const csv = rows
      .map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shipment_360_${(shipment.trackingId || String(shipment.id)).replace(/[^a-z0-9]+/gi, "_")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Shipment 360° CSV exported");
  };

  const handlePrintBrief = () => {
    if (!data) return;
    const win = window.open("", "_blank");
    if (!win) {
      toast.error("Please allow pop-ups to print report");
      return;
    }
    const { shipment, kpis, health, organization, charges, packages } = data;
    const cur = organization.currency;

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Shipment #${escapeHtml(shipment.trackingId)} — 360° Brief</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 24px; }
    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 20px; }
    .muted { color: #64748b; font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .val { font-size: 15px; font-weight: 800; margin-top: 3px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
    th, td { border: 1px solid #e2e8f0; padding: 5px 8px; text-align: left; }
    th { background: #f8fafc; font-weight: 700; }
    h2 { font-size: 13px; margin: 14px 0 4px; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <h1>Tracking #${escapeHtml(shipment.trackingId)}</h1>
      <div class="muted">${escapeHtml(shipment.senderName)} → ${escapeHtml(shipment.recipientName)} (${escapeHtml(shipment.destinationName)})</div>
      <div class="muted">Carrier: ${escapeHtml(shipment.vendor)} · Mode: ${escapeHtml(shipment.serviceMode)} · Invoice: #${escapeHtml(shipment.invoiceNumber || "N/A")}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:12px;font-weight:700">${escapeHtml(shipment.trackingStatus)} · Health ${escapeHtml(health.score)}/100</div>
      <div class="muted">Shipped: ${escapeHtml(formatDateShort(shipment.shipmentDate))}</div>
      <div class="muted">Generated: ${escapeHtml(formatDateShort(data.generatedAt))}</div>
    </div>
  </div>
  <div class="grid">
    <div class="card"><div class="label">Billed Revenue</div><div class="val">${escapeHtml(formatMoney(kpis.revenue, cur))}</div></div>
    <div class="card"><div class="label">Vendor Cost</div><div class="val">${escapeHtml(formatMoney(kpis.vendorCost, cur))}</div></div>
    <div class="card"><div class="label">Gross Profit</div><div class="val">${escapeHtml(formatMoney(kpis.grossProfit, cur))} (${escapeHtml(kpis.grossMarginPct)}%)</div></div>
    <div class="card"><div class="label">Chargeable Wt</div><div class="val">${escapeHtml(kpis.chargeableWeightKg)} kg</div></div>
  </div>
  <h2>Charge Breakdown</h2>
  <table>
    <thead><tr><th>Component</th><th>Amount</th><th>Share</th></tr></thead>
    <tbody>${charges.map((c) => `<tr><td>${escapeHtml(c.label)}</td><td>${escapeHtml(formatMoney(c.amount, cur))}</td><td>${escapeHtml(c.sharePct)}%</td></tr>`).join("")}</tbody>
  </table>
  <h2>Packages (${escapeHtml(packages.length)})</h2>
  <table>
    <thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Actual Wt</th><th>Dims (cm)</th><th>Vol Wt</th><th>CBM</th></tr></thead>
    <tbody>${packages.map((p) => `<tr><td>${escapeHtml(p.index)}</td><td>${escapeHtml(p.description)}</td><td>${escapeHtml(p.quantity)}</td><td>${escapeHtml(p.weight)} kg</td><td>${escapeHtml(p.length)}×${escapeHtml(p.width)}×${escapeHtml(p.height)}</td><td>${escapeHtml(p.volWeight)} kg</td><td>${escapeHtml(p.cbm)}</td></tr>`).join("")}</tbody>
  </table>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  const filteredRelated = useMemo(() => {
    if (!data) return [];
    const q = relatedSearch.trim().toLowerCase();
    if (!q) return data.relatedShipments;
    return data.relatedShipments.filter(
      (r) =>
        r.trackingId.toLowerCase().includes(q) ||
        r.senderName.toLowerCase().includes(q) ||
        r.recipientName.toLowerCase().includes(q) ||
        r.vendor.toLowerCase().includes(q)
    );
  }, [data, relatedSearch]);

  const paginatedPackages = useMemo(
    () => paginateRows(data?.packages ?? [], pkgPage, pkgPageSize),
    [data?.packages, pkgPage, pkgPageSize]
  );
  const paginatedPayments = useMemo(
    () => paginateRows(data?.payments ?? [], payPage, payPageSize),
    [data?.payments, payPage, payPageSize]
  );
  const paginatedRelated = useMemo(
    () => paginateRows(filteredRelated, relatedPage, relatedPageSize),
    [filteredRelated, relatedPage, relatedPageSize]
  );

  if (loading && !data) return <LoadingSkeleton />;

  if (error || !data) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <XCircle className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Could not load Shipment 360° profile
          </h3>
          <p className="text-xs text-slate-500 mt-1">{error || "Shipment not found."}</p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => router.push("/dashboard/shipments")}>
            <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Back to Shipments
          </Button>
          <Button size="sm" onClick={() => fetchProfile()}>
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const { shipment, health, kpis, deltas, organization, invoices, parties, benchmarks, insights } = data;
  const currency = organization.currency || "PKR";
  const receiptInvoiceId = invoices.customer?.id ?? invoices.vendor?.id ?? null;

  const insightGridClass =
    insights.length === 1
      ? "grid-cols-1"
      : insights.length === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : insights.length === 3
      ? "grid-cols-1 md:grid-cols-3"
      : insights.length === 4
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

  return (
    <div className="p-2 sm:p-3 lg:p-4 w-full max-w-[1600px] mx-auto space-y-2.5 bg-white dark:bg-zinc-900 min-h-screen">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push("/dashboard/shipments")}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Shipments
          </Button>
          <span className="text-xs text-slate-400">/</span>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[240px]">
            Shipment 360° · #{shipment.trackingId}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyTrackingLink}
            disabled={copyingLink}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
            title="Copy public tracking link"
          >
            <Link2 className="w-3.5 h-3.5 mr-1" />
            {copyingLink ? "Copying..." : "Share Link"}
          </Button>

          <Link href={`/dashboard/shipment-invoice/${shipment.id}`}>
            <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs font-semibold rounded-lg">
              <FileText className="w-3.5 h-3.5 mr-1" />
              Invoice
            </Button>
          </Link>

          {receiptInvoiceId && (
            <Link href={`/dashboard/receipt/${receiptInvoiceId}`}>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs font-semibold rounded-lg">
                <Receipt className="w-3.5 h-3.5 mr-1" />
                Receipt
              </Button>
            </Link>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/dashboard/add-shipment?id=${shipment.id}`)}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <Edit className="w-3.5 h-3.5 mr-1" />
            Edit
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <Download className="w-3.5 h-3.5 mr-1" />
            CSV
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintBrief}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <Printer className="w-3.5 h-3.5 mr-1" />
            Print
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchProfile(true)}
            disabled={refreshing}
            className="h-8 w-8 p-0 rounded-lg"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </Button>

          {(invoices.customer || invoices.vendor) && (
            <Button
              size="sm"
              onClick={() => setShowPaymentModal(true)}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white"
            >
              <CreditCard className="w-3.5 h-3.5 mr-1" />
              Pay
            </Button>
          )}
        </div>
      </div>

      {/* Hero Executive Identity Card */}
      <Card className="py-0 gap-0 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/70 dark:from-sky-950/30 dark:via-zinc-900 dark:to-indigo-950/30 shadow-xs overflow-hidden">
        <CardContent className="p-3 sm:px-4 sm:py-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <Package className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText("Tracking ID", shipment.trackingId)}
                    className="inline-flex items-center gap-1.5 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    #{shipment.trackingId}
                    <Copy className="w-3.5 h-3.5 opacity-50" />
                  </button>
                  <Badge className={`border text-[11px] font-bold ${DELIVERY_BADGE[shipment.trackingStatus] || "bg-slate-100 text-slate-700"}`}>
                    {shipment.trackingStatus}
                  </Badge>
                  <Badge className={`border text-[11px] font-bold ${INVOICE_BADGE[shipment.invoiceStatus] || "bg-slate-100 text-slate-700"}`}>
                    Invoice: {shipment.invoiceStatus}
                  </Badge>
                  {shipment.manualRate && (
                    <Badge variant="outline" className="text-[10px] font-bold border-violet-300 text-violet-700 dark:text-violet-300">
                      Manual Rate
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                    {parties.customer ? (
                      <Link
                        href={`/dashboard/customers/${parties.customer.id}`}
                        className="hover:text-[#0057FF] hover:underline"
                      >
                        {shipment.senderName}
                      </Link>
                    ) : (
                      shipment.senderName
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{shipment.recipientName}</span>
                    <span className="text-slate-400 font-normal">({shipment.destinationName})</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-slate-400" />
                    {shipment.vendor} · {shipment.serviceMode}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatDateShort(shipment.shipmentDate)}
                  </span>
                  {shipment.invoiceNumber && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Tag className="w-3.5 h-3.5 text-slate-400" />
                      Inv #{shipment.invoiceNumber}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Health Gauge + Integrated Transit/Delay Alert */}
            <div className="flex items-center gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-200/70 dark:border-zinc-700/70 lg:pl-4">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Shipment Health
                </p>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {health.isDelivered
                    ? kpis.transitDays != null
                      ? `Delivered in ${kpis.transitDays}d`
                      : "Delivered"
                    : `Elapsed: ${health.ageDays}d`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Density: <strong>{kpis.densityLabel}</strong>
                </p>
                {(health.isDelayed || health.isException) && (
                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    {health.isException ? shipment.trackingStatus : `Delayed (${health.ageDays}d)`}
                  </span>
                )}
              </div>
              <ShipmentHealthGauge score={health.score} tier={health.tier} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 6-Card Compact KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Revenue</span>
              <DeltaPill value={deltas.vsCustomerCostPct} />
            </div>
            <p className="text-lg font-black text-slate-900 dark:text-white mt-1 tabular-nums truncate" title={formatMoney(kpis.revenue, currency)}>
              {currency} {formatCompact(kpis.revenue)}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {benchmarks.customer.sampleSize > 0 ? `Cust avg ${formatCompact(benchmarks.customer.avgCost)}` : `${kpis.totalPieces} pc`}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Vendor Cost</span>
              <Truck className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <p className="text-lg font-black text-orange-600 dark:text-orange-400 mt-1 tabular-nums truncate" title={formatMoney(kpis.vendorCost, currency)}>
              {kpis.vendorCost > 0 ? `${currency} ${formatCompact(kpis.vendorCost)}` : "Not set"}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {kpis.costPerKg > 0 ? `${currency} ${kpis.costPerKg}/kg` : "Link vendor bill"}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Gross Profit</span>
              <DeltaPill value={deltas.vsLaneMarginPct} suffix="pt" />
            </div>
            <p
              className={`text-lg font-black mt-1 tabular-nums truncate ${
                kpis.vendorCost === 0
                  ? "text-slate-400"
                  : kpis.grossProfit >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
              title={formatMoney(kpis.grossProfit, currency)}
            >
              {kpis.vendorCost > 0 ? `${currency} ${formatCompact(kpis.grossProfit)}` : "—"}
            </p>
            <p className="text-[11px] text-slate-500">
              Margin: <strong className="tabular-nums">{kpis.vendorCost > 0 ? `${kpis.grossMarginPct}%` : "—"}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Chargeable</span>
              <Scale className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
              {kpis.chargeableWeightKg} kg
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Act {kpis.actualWeightKg} · Vol {kpis.volumetricWeightKg} kg
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Yield / kg</span>
              <DeltaPill value={deltas.vsLaneRevPerKgPct} />
            </div>
            <p className="text-lg font-black text-slate-900 dark:text-white mt-1 tabular-nums truncate">
              {kpis.revPerKg > 0 ? `${currency} ${formatCompact(kpis.revPerKg)}` : "—"}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {benchmarks.lane.avgRevPerKg > 0 ? `Lane avg ${formatCompact(benchmarks.lane.avgRevPerKg)}` : `${kpis.totalCbm} CBM`}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Payment</span>
              <Wallet className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {kpis.customerPaymentPct}%
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              Due: {currency} {formatCompact(kpis.customerDueAmount)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabbed Workspace */}
      <Tabs defaultValue="overview" className="w-full space-y-2.5">
        <div className="overflow-x-auto pb-0.5">
          <TabsList className="h-9 bg-slate-100 dark:bg-zinc-800/80 p-0.5 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 w-max sm:w-auto">
            <TabsTrigger value="overview" className="px-3 text-xs font-bold rounded-md">
              <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
              Overview &amp; BI
            </TabsTrigger>
            <TabsTrigger value="tracking" className="px-3 text-xs font-bold rounded-md">
              <Clock className="w-3.5 h-3.5 mr-1.5" />
              Tracking &amp; SLA ({data.trackingHistory.length})
            </TabsTrigger>
            <TabsTrigger value="financials" className="px-3 text-xs font-bold rounded-md">
              <Receipt className="w-3.5 h-3.5 mr-1.5" />
              Financials &amp; Margin
            </TabsTrigger>
            <TabsTrigger value="packages" className="px-3 text-xs font-bold rounded-md">
              <Package className="w-3.5 h-3.5 mr-1.5" />
              Packages ({data.packages.length})
            </TabsTrigger>
            <TabsTrigger value="parties" className="px-3 text-xs font-bold rounded-md">
              <Route className="w-3.5 h-3.5 mr-1.5" />
              Parties &amp; Corridor ({data.relatedShipments.length})
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: OVERVIEW & BI */}
        <TabsContent value="overview" className="space-y-2.5 mt-0">
          {insights.length > 0 && (
            <div className={`grid ${insightGridClass} gap-2 items-stretch`}>
              {insights.map((ins) => {
                const styleMap = {
                  positive: "border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200",
                  info: "border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 text-blue-800 dark:text-blue-200",
                  warning: "border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200",
                  critical: "border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 text-rose-800 dark:text-rose-200",
                };
                const Icon =
                  ins.severity === "positive"
                    ? CheckCircle2
                    : ins.severity === "critical"
                    ? ShieldAlert
                    : ins.severity === "warning"
                    ? AlertTriangle
                    : Lightbulb;
                return (
                  <div
                    key={ins.id}
                    className={`h-full rounded-lg border px-2.5 py-2 flex items-start gap-2 ${styleMap[ins.severity]}`}
                  >
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold truncate">{ins.title}</p>
                        {ins.metric && (
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/70 dark:bg-black/25 shrink-0 tabular-nums">
                            {ins.metric}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] opacity-90 mt-0.5 leading-snug">{ins.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Row 1: Unit Economics + Health Score Drivers */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 xl:col-span-8 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <UnitEconomicsChart
                  revenue={kpis.revenue}
                  vendorCost={kpis.vendorCost}
                  grossProfit={kpis.grossProfit}
                  discount={kpis.discount}
                  currency={currency}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 xl:col-span-4 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 flex flex-col justify-between h-full gap-2">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">Health Score Drivers</h4>
                      <p className="text-[11px] text-slate-500">Weighted composite (0–100)</p>
                    </div>
                    <Badge variant="outline" className="text-xs font-black tabular-nums">
                      {health.score}/100
                    </Badge>
                  </div>
                  <div className="space-y-2">
                    {health.factors.map((f) => {
                      const barClass =
                        f.status === "strong"
                          ? "bg-emerald-500"
                          : f.status === "moderate"
                          ? "bg-amber-500"
                          : "bg-rose-500";
                      return (
                        <div key={f.key} className="space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {f.label} <span className="text-[10px] text-slate-400">({f.weight}%)</span>
                            </span>
                            <span className="font-extrabold tabular-nums">{f.score}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                            <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.max(4, f.score)}%` }} />
                          </div>
                          <p className="text-[11px] text-slate-500">{f.detail}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Row 2: Benchmarks + Charge Composition + Compact Milestone Tracker */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 md:col-span-12 xl:col-span-5 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <BenchmarkCompareChart
                  currentCost={kpis.revenue}
                  currentRevPerKg={kpis.revPerKg}
                  lane={benchmarks.lane}
                  customer={benchmarks.customer}
                  vendor={benchmarks.vendor}
                  currency={currency}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 md:col-span-6 xl:col-span-4 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <ChargeBreakdownDonut charges={data.charges} currency={currency} />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 md:col-span-6 xl:col-span-3 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full flex flex-col">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Transit Progress</h4>
                <div className="space-y-1 flex-1 flex flex-col justify-center">
                  {data.milestones.map((m) => (
                    <div
                      key={m.status}
                      className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs ${
                        m.state === "current"
                          ? "bg-indigo-600 text-white font-bold"
                          : m.state === "completed"
                          ? "text-slate-700 dark:text-slate-200 font-medium"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {m.state === "current" ? (
                          <CircleDot className="w-3.5 h-3.5 shrink-0" />
                        ) : m.state === "completed" ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 opacity-50 shrink-0" />
                        )}
                        <span className="truncate">{m.status}</span>
                      </span>
                      {m.dwellHoursFromPrev != null && (
                        <span className={`text-[10px] tabular-nums shrink-0 ${m.state === "current" ? "text-indigo-100" : "text-slate-400"}`}>
                          +{formatDwellHours(m.dwellHoursFromPrev)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Row 3: Lane Trend + Route & Party Summary (50/50 equal split) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <LaneTrendChart
                  data={data.laneTrend}
                  destinationName={shipment.destinationName}
                  currency={currency}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full flex flex-col justify-between space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-200/70 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-2.5 space-y-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                      <Send className="w-3 h-3" /> Sender / Shipper
                    </span>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {parties.customer ? (
                        <Link href={`/dashboard/customers/${parties.customer.id}`} className="hover:underline text-[#0057FF] dark:text-sky-400">
                          {shipment.senderName}
                        </Link>
                      ) : (
                        shipment.senderName
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{shipment.senderAddress || "—"}</p>
                  </div>

                  <div className="rounded-lg border border-slate-200/70 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-2.5 space-y-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                      <MapPin className="w-3 h-3" /> Recipient / Consignee
                    </span>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{shipment.recipientName}</p>
                    <p className="text-[11px] text-slate-500 line-clamp-2">
                      {shipment.recipientAddress || shipment.destinationName}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-zinc-800">
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">Mode</span>
                    <span className="font-bold truncate block">{shipment.shippingMode}</span>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">Packaging</span>
                    <span className="font-bold truncate block">{shipment.packaging}</span>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">Declared</span>
                    <span className="font-bold tabular-nums truncate block">
                      {kpis.declaredValue > 0 ? `${currency} ${formatCompact(kpis.declaredValue)}` : "—"}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">Lane Avg Transit</span>
                    <span className="font-bold tabular-nums block">
                      {benchmarks.lane.avgTransitDays != null ? `${benchmarks.lane.avgTransitDays}d` : "—"}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: TRACKING & SLA */}
        <TabsContent value="tracking" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            {/* Timeline */}
            <Card className="py-0 gap-0 xl:col-span-8 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Checkpoint Timeline &amp; Dwell Times
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Elapsed: {health.elapsedDays}d
                      {benchmarks.lane.avgTransitDays != null
                        ? ` · Lane avg: ${benchmarks.lane.avgTransitDays}d`
                        : ""}
                    </p>
                  </div>
                  <Badge className={`border text-[11px] font-bold ${DELIVERY_BADGE[shipment.trackingStatus] || "bg-slate-100 text-slate-700"}`}>
                    {shipment.trackingStatus}
                  </Badge>
                </div>

                {/* Horizontal Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                  {data.milestones.map((m) => (
                    <div
                      key={m.status}
                      className={`rounded-lg border px-2 py-1.5 text-center ${
                        m.state === "current"
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : m.state === "completed"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800"
                          : "bg-slate-50 text-slate-400 border-slate-200 dark:bg-zinc-900 dark:border-zinc-800"
                      }`}
                    >
                      <p className="text-[10px] font-bold truncate">{m.status}</p>
                      <p className={`text-[9px] mt-0.5 tabular-nums ${m.state === "current" ? "text-indigo-100" : "opacity-80"}`}>
                        {m.timestamp ? formatDateShort(m.timestamp) : "Pending"}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Event log */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                  {[...data.trackingHistory].reverse().map((ev, idx) => (
                    <div key={`${ev.timestamp}-${idx}`} className="flex items-start gap-2.5 text-xs">
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                          idx === 0 ? "bg-indigo-600 ring-4 ring-indigo-100 dark:ring-indigo-950" : "bg-emerald-500"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{ev.status}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(ev.timestamp)}</span>
                        </div>
                        {(ev.location || ev.description) && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                            {[ev.location, ev.description].filter(Boolean).join(" — ")}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="flex items-start gap-2.5 text-xs">
                    <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0 bg-slate-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Shipment Created</span>
                        <span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(shipment.createdAt)}</span>
                      </div>
                      {shipment.senderAddress && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{shipment.senderAddress}</p>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Live Update Status Panel */}
            <Card className="py-0 gap-0 xl:col-span-4 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-4">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2.5">
                  Add Tracking Checkpoint
                </h4>
                <form onSubmit={handleAddTrackingUpdate} className="space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Status</Label>
                    <select
                      value={updateStatus}
                      onChange={(e) => setUpdateStatus(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    >
                      {TRACKING_MILESTONES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Timestamp</Label>
                    <Input
                      type="datetime-local"
                      value={updateTimestamp}
                      onChange={(e) => setUpdateTimestamp(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Location</Label>
                    <Input
                      value={updateLocation}
                      onChange={(e) => setUpdateLocation(e.target.value)}
                      placeholder="e.g. Dubai Hub, DXB"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Notes / Description</Label>
                    <Input
                      value={updateDescription}
                      onChange={(e) => setUpdateDescription(e.target.value)}
                      placeholder="Cleared customs, departed facility..."
                      className="h-9 text-xs"
                    />
                  </div>
                  <Button type="submit" disabled={savingStatus} size="sm" className="w-full h-9 text-xs font-bold bg-[#0057FF] hover:bg-[#0046CC] text-white">
                    {savingStatus ? "Updating..." : "Save Tracking Update"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: FINANCIALS & MARGIN */}
        <TabsContent value="financials" className="space-y-2.5 mt-0">
          {/* Customer Invoice & Vendor Bill Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-indigo-600">Customer Invoice (AR)</p>
                    <h4 className="text-sm font-extrabold">
                      {invoices.customer ? `#${invoices.customer.invoiceNumber}` : "Not Generated"}
                    </h4>
                  </div>
                  {invoices.customer && (
                    <Badge className={`border text-[10px] font-bold ${INVOICE_BADGE[invoices.customer.status] || ""}`}>
                      {invoices.customer.status}
                    </Badge>
                  )}
                </div>
                {invoices.customer ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Total</span>
                        <span className="font-bold tabular-nums">{formatMoney(invoices.customer.totalAmount, currency)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Paid</span>
                        <span className="font-bold tabular-nums text-emerald-600">{formatMoney(invoices.customer.paidAmount, currency)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Due</span>
                        <span className="font-bold tabular-nums text-rose-600">{formatMoney(invoices.customer.dueAmount, currency)}</span>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${invoices.customer.paymentPct}%` }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <Link href={`/dashboard/invoices/edit/${invoices.customer.id}`} className="text-xs font-semibold text-[#0057FF] hover:underline">
                        View / Edit Invoice →
                      </Link>
                      {invoices.customer.dueAmount > 0.01 && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => router.push(`/dashboard/income/revenue?invoice=${invoices.customer!.invoiceNumber}`)}>
                          Record Payment
                        </Button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">No linked customer invoice yet.</p>
                )}
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-orange-600">Vendor Bill (AP / COS)</p>
                    <h4 className="text-sm font-extrabold">
                      {invoices.vendor ? `#${invoices.vendor.invoiceNumber}` : "Not Generated"}
                    </h4>
                  </div>
                  {invoices.vendor && (
                    <Badge className={`border text-[10px] font-bold ${INVOICE_BADGE[invoices.vendor.status] || ""}`}>
                      {invoices.vendor.status}
                    </Badge>
                  )}
                </div>
                {invoices.vendor ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Total</span>
                        <span className="font-bold tabular-nums">{formatMoney(invoices.vendor.totalAmount, currency)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Paid</span>
                        <span className="font-bold tabular-nums text-emerald-600">{formatMoney(invoices.vendor.paidAmount, currency)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Due</span>
                        <span className="font-bold tabular-nums text-rose-600">{formatMoney(invoices.vendor.dueAmount, currency)}</span>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                      <div className="h-full bg-orange-500 rounded-full" style={{ width: `${invoices.vendor.paymentPct}%` }} />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <Link href={`/dashboard/invoices/edit/${invoices.vendor.id}`} className="text-xs font-semibold text-[#0057FF] hover:underline">
                        View / Edit Bill →
                      </Link>
                      {invoices.vendor.dueAmount > 0.01 && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => router.push(`/dashboard/expense/payments?invoice=${invoices.vendor!.invoiceNumber}`)}>
                          Pay Vendor
                        </Button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">No linked vendor bill found.</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charge Table + Unit Economics Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 lg:col-span-7 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Charge &amp; Surcharge Breakdown</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Component</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Share</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {data.charges.length === 0 ? (
                      <tr><td colSpan={3} className="py-6 text-center text-slate-400">No itemized charges recorded.</td></tr>
                    ) : (
                      data.charges.map((c) => (
                        <tr key={c.key}>
                          <td className="py-1.5 px-2.5 font-medium">{c.label}</td>
                          <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-500">{c.sharePct.toFixed(1)}%</td>
                          <td className="py-1.5 px-2.5 text-right tabular-nums font-bold">{formatMoney(c.amount, currency)}</td>
                        </tr>
                      ))
                    )}
                    {kpis.discount > 0 && (
                      <tr className="text-rose-600">
                        <td className="py-1.5 px-2.5 font-medium">Discount</td>
                        <td className="py-1.5 px-2.5 text-right">—</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold">-{formatMoney(kpis.discount, currency)}</td>
                      </tr>
                    )}
                    <tr className="bg-slate-50 dark:bg-zinc-900 font-extrabold">
                      <td className="py-2 px-2.5" colSpan={2}>Total Billed Revenue</td>
                      <td className="py-2 px-2.5 text-right tabular-nums">{formatMoney(kpis.revenue, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="py-0 gap-0 lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5 space-y-2 text-xs">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Unit Economics Matrix</h4>
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {[
                    ["Revenue per kg (chargeable)", kpis.revPerKg > 0 ? formatMoney(kpis.revPerKg, currency) : "—"],
                    ["Vendor Cost per kg", kpis.costPerKg > 0 ? formatMoney(kpis.costPerKg, currency) : "—"],
                    ["Profit per kg", kpis.vendorCost > 0 ? formatMoney(kpis.profitPerKg, currency) : "—"],
                    ["Revenue per Piece", kpis.revPerPiece > 0 ? formatMoney(kpis.revPerPiece, currency) : "—"],
                    ["Gross Margin %", kpis.vendorCost > 0 ? `${kpis.grossMarginPct}%` : "—"],
                    ["Markup on Cost %", kpis.vendorCost > 0 ? `${kpis.markupPct}%` : "—"],
                    ["Lane Avg Margin %", benchmarks.lane.avgMarginPct > 0 ? `${benchmarks.lane.avgMarginPct}%` : "—"],
                  ].map(([lbl, val]) => (
                    <div key={lbl} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-500">{lbl}</span>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white">{val}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Linked Payments Table (paginated) */}
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Linked Payments ({data.payments.length})
              </h4>
            </div>
            <div className="overflow-x-auto">
              {data.payments.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No payments linked to this shipment yet.</div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Date</th>
                      <th className="py-1.5 px-2.5 font-bold">Type</th>
                      <th className="py-1.5 px-2.5 font-bold">Reference</th>
                      <th className="py-1.5 px-2.5 font-bold">Invoice</th>
                      <th className="py-1.5 px-2.5 font-bold">Mode</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {paginatedPayments.items.map((p) => (
                      <tr key={p.id}>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(p.date)}</td>
                        <td className="py-1.5 px-2.5">
                          <Badge className={`text-[10px] font-bold ${p.transactionType === "INCOME" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                            {p.transactionType}
                          </Badge>
                        </td>
                        <td className="py-1.5 px-2.5 font-medium whitespace-nowrap">{p.reference || "—"}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{p.invoice ? `#${p.invoice}` : "—"}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{p.mode}</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold">{formatMoney(p.amount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {data.payments.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedPayments.safePage}
                  totalPages={paginatedPayments.totalPages}
                  total={data.payments.length}
                  pageSize={payPageSize}
                  onPageChange={setPayPage}
                  onPageSizeChange={setPayPageSize}
                  entityName="payments"
                />
              </div>
            )}
          </Card>

          {data.notes.length > 0 && (
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Credit / Debit Notes ({data.notes.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Number</th>
                      <th className="py-1.5 px-2.5 font-bold">Kind</th>
                      <th className="py-1.5 px-2.5 font-bold">Date</th>
                      <th className="py-1.5 px-2.5 font-bold">Description</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {data.notes.map((n) => (
                      <tr key={`${n.kind}-${n.id}`}>
                        <td className="py-1.5 px-2.5 font-bold">{n.number}</td>
                        <td className="py-1.5 px-2.5">{n.kind === "CREDIT_NOTE" ? "Credit Note" : "Debit Note"}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(n.date)}</td>
                        <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">{n.description || "—"}</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold">{formatMoney(n.amount, n.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>

        {/* TAB 4: PACKAGES & CARGO */}
        <TabsContent value="packages" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {[
              ["Total Pieces", `${kpis.totalPieces}`],
              ["Actual Weight", `${kpis.actualWeightKg} kg`],
              ["Volumetric Weight", `${kpis.volumetricWeightKg} kg`],
              ["Total Volume", `${kpis.totalCbm} CBM`],
            ].map(([lbl, val]) => (
              <Card key={lbl} className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <CardContent className="px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase text-slate-500">{lbl}</p>
                  <p className="text-lg font-black tabular-nums mt-0.5">{val}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Packages Manifest ({data.packages.length})
              </h4>
              <Badge variant="outline" className="text-[10px] font-bold">
                {kpis.isVolumetricBilled ? "Billed on Volumetric Wt" : "Billed on Actual Wt"}
              </Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-1.5 px-2.5 font-bold">#</th>
                    <th className="py-1.5 px-2.5 font-bold">Description</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">Qty</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">Weight</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">Dimensions (cm)</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">Vol Wt</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">CBM</th>
                    <th className="py-1.5 px-2.5 font-bold text-right">Declared</th>
                    <th className="py-1.5 px-2.5 font-bold">HS Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {paginatedPackages.items.map((pkg) => (
                    <tr key={pkg.index}>
                      <td className="py-1.5 px-2.5 font-bold text-slate-500">{pkg.index}</td>
                      <td className="py-1.5 px-2.5 font-medium max-w-[240px] truncate">{pkg.description}</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">{pkg.quantity}</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">{pkg.weight} kg</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                        {pkg.length || pkg.width || pkg.height
                          ? `${pkg.length} × ${pkg.width} × ${pkg.height}`
                          : "—"}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">{pkg.volWeight} kg</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">{pkg.cbm}</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums">
                        {pkg.declaredValue > 0 ? formatMoney(pkg.declaredValue, currency) : "—"}
                      </td>
                      <td className="py-1.5 px-2.5">{pkg.hsCode || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.packages.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedPackages.safePage}
                  totalPages={paginatedPackages.totalPages}
                  total={data.packages.length}
                  pageSize={pkgPageSize}
                  onPageChange={setPkgPage}
                  onPageSizeChange={setPkgPageSize}
                  entityName="packages"
                />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 5: PARTIES & CORRIDOR */}
        <TabsContent value="parties" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
            {/* Customer */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-indigo-600">
                    <User className="w-3.5 h-3.5" /> Sender / Customer
                  </span>
                  {parties.customer && (
                    <Link href={`/dashboard/customers/${parties.customer.id}`} className="text-[11px] font-bold text-[#0057FF] hover:underline inline-flex items-center gap-0.5">
                      360° <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.senderName}</p>
                {parties.customer?.PersonName && <p className="text-slate-600 dark:text-slate-300">Attn: {parties.customer.PersonName}</p>}
                <p className="text-slate-500">{parties.customer?.Address || shipment.senderAddress || "—"}</p>
                {parties.customer?.Phone && (
                  <button type="button" onClick={() => copyText("Sender phone", parties.customer!.Phone)} className="flex items-center gap-1.5 text-indigo-600 hover:underline cursor-pointer">
                    <Phone className="w-3 h-3" /> {parties.customer.Phone}
                  </button>
                )}
                {parties.customer?.Email && (
                  <button type="button" onClick={() => copyText("Sender email", parties.customer!.Email)} className="flex items-center gap-1.5 text-slate-600 hover:underline cursor-pointer">
                    <Mail className="w-3 h-3" /> {parties.customer.Email}
                  </button>
                )}
              </CardContent>
            </Card>

            {/* Recipient */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-600">
                    <MapPin className="w-3.5 h-3.5" /> Recipient / Consignee
                  </span>
                  {parties.recipient?.isRemoteArea && (
                    <Badge className="text-[10px] bg-amber-100 text-amber-800 border-amber-300">Remote Area</Badge>
                  )}
                </div>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.recipientName}</p>
                {parties.recipient?.PersonName && <p className="text-slate-600 dark:text-slate-300">Attn: {parties.recipient.PersonName}</p>}
                <p className="text-slate-500">
                  {parties.recipient
                    ? [parties.recipient.Address, parties.recipient.City, parties.recipient.State, parties.recipient.Zip, shipment.destinationName].filter(Boolean).join(", ")
                    : shipment.recipientAddress || shipment.destinationName}
                </p>
                {parties.recipient?.Phone && (
                  <button type="button" onClick={() => copyText("Recipient phone", parties.recipient!.Phone)} className="flex items-center gap-1.5 text-indigo-600 hover:underline cursor-pointer">
                    <Phone className="w-3 h-3" /> {parties.recipient.Phone}
                  </button>
                )}
                {parties.recipient?.Email && (
                  <button type="button" onClick={() => copyText("Recipient email", parties.recipient!.Email)} className="flex items-center gap-1.5 text-slate-600 hover:underline cursor-pointer">
                    <Mail className="w-3 h-3" /> {parties.recipient.Email}
                  </button>
                )}
              </CardContent>
            </Card>

            {/* Carrier / Vendor */}
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-orange-600">
                    <Building2 className="w-3.5 h-3.5" /> Carrier / Vendor
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <Globe className="w-3 h-3" /> {shipment.destinationName}
                  </span>
                </div>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.vendor}</p>
                <p className="text-slate-600 dark:text-slate-300">
                  Service: <strong>{shipment.serviceMode}</strong> · Mode: <strong>{shipment.shippingMode}</strong>
                </p>
                {parties.vendor?.Phone && (
                  <p className="flex items-center gap-1.5 text-slate-600">
                    <Phone className="w-3 h-3" /> {parties.vendor.Phone}
                  </p>
                )}
                {parties.vendor?.Email && (
                  <p className="flex items-center gap-1.5 text-slate-600">
                    <Mail className="w-3 h-3" /> {parties.vendor.Email}
                  </p>
                )}
                {benchmarks.vendor.sampleSize > 0 && (
                  <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-zinc-800">
                    Carrier avg margin: <strong>{benchmarks.vendor.avgMarginPct}%</strong> ({benchmarks.vendor.sampleSize} peers)
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Related Corridor Shipments (paginated) */}
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" />
                Related {shipment.destinationName} Corridor Shipments ({filteredRelated.length})
              </h4>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={relatedSearch}
                  onChange={(e) => setRelatedSearch(e.target.value)}
                  placeholder="Search tracking, party, carrier..."
                  className="h-8 pl-8 text-xs rounded-lg"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              {filteredRelated.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">No peer shipments on this corridor yet.</div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Tracking ID</th>
                      <th className="py-1.5 px-2.5 font-bold">Date</th>
                      <th className="py-1.5 px-2.5 font-bold">Sender</th>
                      <th className="py-1.5 px-2.5 font-bold">Recipient</th>
                      <th className="py-1.5 px-2.5 font-bold">Carrier</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Weight</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Revenue</th>
                      <th className="py-1.5 px-2.5 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {paginatedRelated.items.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40">
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          <Link href={`/dashboard/shipments/${r.id}`} className="font-bold text-[#0057FF] hover:underline inline-flex items-center gap-1">
                            {r.trackingId}
                            <ExternalLink className="w-3 h-3 opacity-60" />
                          </Link>
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(r.shipmentDate)}</td>
                        <td className="py-1.5 px-2.5 truncate max-w-[160px]">{r.senderName}</td>
                        <td className="py-1.5 px-2.5 truncate max-w-[160px]">{r.recipientName}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">{r.vendor}</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums">{r.weight} kg</td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold">{formatMoney(r.totalCost, currency)}</td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          <Badge className={`border text-[10px] font-bold ${DELIVERY_BADGE[r.deliveryStatus] || "bg-slate-100 text-slate-700"}`}>
                            {r.deliveryStatus}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {filteredRelated.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedRelated.safePage}
                  totalPages={paginatedRelated.totalPages}
                  total={filteredRelated.length}
                  pageSize={relatedPageSize}
                  onPageChange={setRelatedPage}
                  onPageSizeChange={setRelatedPageSize}
                  entityName="shipments"
                />
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Payment Choice Modal */}
      <Dialog open={showPaymentModal} onOpenChange={setShowPaymentModal}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-slate-800 p-5 rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Register Payment</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Select which invoice to record a payment for.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 mt-2">
            {invoices.customer && (
              <Button
                variant="outline"
                onClick={() => {
                  setShowPaymentModal(false);
                  router.push(`/dashboard/income/revenue?invoice=${invoices.customer!.invoiceNumber}`);
                }}
                className="w-full justify-between p-3 h-auto rounded-lg"
              >
                <div className="text-left">
                  <div className="text-sm font-semibold">Customer Payment (AR)</div>
                  <div className="text-xs text-indigo-600">
                    Invoice #{invoices.customer.invoiceNumber} · Due {formatMoney(invoices.customer.dueAmount, currency)}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Button>
            )}
            {invoices.vendor && (
              <Button
                variant="outline"
                onClick={() => {
                  setShowPaymentModal(false);
                  router.push(`/dashboard/expense/payments?invoice=${invoices.vendor!.invoiceNumber}`);
                }}
                className="w-full justify-between p-3 h-auto rounded-lg"
              >
                <div className="text-left">
                  <div className="text-sm font-semibold">Vendor Payment (AP)</div>
                  <div className="text-xs text-orange-600">
                    Bill #{invoices.vendor.invoiceNumber} · Due {formatMoney(invoices.vendor.dueAmount, currency)}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
