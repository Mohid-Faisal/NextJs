"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Award,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Inbox,
  Lightbulb,
  Mail,
  MapPin,
  Package,
  Phone,
  PlusCircle,
  Printer,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
  Users,
  Wallet,
  AlertTriangle,
  BarChart3,
  Receipt,
  Route,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import type { Customer360Period } from "@/lib/customers/customer360";
import {
  AgingChart,
  HealthScoreGauge,
  HorizontalMixBars,
  RevenueTrendChart,
  StatusDonutChart,
  VendorBarChart,
} from "./Customer360Charts";
import {
  type Customer360Data,
  formatCompact,
  formatDateShort,
  formatMoney,
  formatRelativeDays,
  getInitials,
} from "./customer360Types";

interface Customer360ViewProps {
  customerId: number;
  mode?: "page" | "modal";
  onEditCustomer?: (customer: Customer360Data["customer"]) => void;
  onCloseModal?: () => void;
}

const PERIOD_OPTIONS: Array<{ key: Customer360Period; label: string }> = [
  { key: "30d", label: "30D" },
  { key: "90d", label: "90D" },
  { key: "6m", label: "6M" },
  { key: "12m", label: "12M" },
  { key: "ytd", label: "YTD" },
  { key: "all", label: "All" },
];

const SEGMENT_STYLES: Record<string, string> = {
  VIP: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  Growth: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  Steady: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  "At Risk": "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  Dormant: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700",
  New: "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800",
};

const DELIVERY_BADGE_MAP: Record<string, string> = {
  Delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  "Out for Delivery": "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300",
  "Arrived at Destination": "bg-teal-100 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300",
  "In Transit": "bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300",
  Processed: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300",
  Pending: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  "On Hold": "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300",
  Returned: "bg-pink-100 text-pink-800 dark:bg-pink-950/50 dark:text-pink-300",
  Cancelled: "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-slate-300",
  LOST: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
  Failed: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
};

const INVOICE_BADGE_MAP: Record<string, string> = {
  Paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  Partial: "bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300",
  Unpaid: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  Pending: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  Overdue: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
  Cancelled: "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-slate-400",
};

function DeltaPill({ value }: { value: number | null }) {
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
      {positive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {positive ? `+${value}%` : `${value}%`}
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

function paginateRows<T>(rows: T[], page: number, pageSize: TablePageSize): {
  items: T[];
  totalPages: number;
  safePage: number;
} {
  if (pageSize === "all") {
    return { items: rows, totalPages: 1, safePage: 1 };
  }
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: rows.slice(start, start + pageSize),
    totalPages,
    safePage,
  };
}

function LoadingSkeleton() {
  return (
    <div className="space-y-2.5 animate-pulse">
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

export default function Customer360View({
  customerId,
  mode = "page",
  onEditCustomer,
  onCloseModal,
}: Customer360ViewProps) {
  const router = useRouter();
  const [period, setPeriod] = useState<Customer360Period>("12m");
  const [data, setData] = useState<Customer360Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive filter states inside tabs
  const [shipmentDirection, setShipmentDirection] = useState<"sent" | "received">("sent");
  const [shipmentSearch, setShipmentSearch] = useState("");
  const [shipmentStatusFilter, setShipmentStatusFilter] = useState("ALL");
  const [shipmentPage, setShipmentPage] = useState(1);
  const [shipmentPageSize, setShipmentPageSize] = useState<TablePageSize>(10);

  const [financialTab, setFinancialTab] = useState<"invoices" | "payments" | "notes" | "ledger">("invoices");
  const [invoiceFilter, setInvoiceFilter] = useState<"ALL" | "OVERDUE" | "OPEN" | "PAID">("ALL");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicePageSize, setInvoicePageSize] = useState<TablePageSize>(10);
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentPageSize, setPaymentPageSize] = useState<TablePageSize>(10);
  const [notePage, setNotePage] = useState(1);
  const [notePageSize, setNotePageSize] = useState<TablePageSize>(10);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState<TablePageSize>(10);

  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipientPage, setRecipientPage] = useState(1);
  const [recipientPageSize, setRecipientPageSize] = useState<TablePageSize>(10);

  const fetchProfile = useCallback(
    async (selectedPeriod: Customer360Period, isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/customers/${customerId}/360?period=${selectedPeriod}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || "Unable to load Customer 360° profile");
        }
        setData(json as Customer360Data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load profile");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [customerId]
  );

  useEffect(() => {
    if (customerId > 0) {
      fetchProfile(period, Boolean(data));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, period]);

  const copyValue = async (label: string, value: string | null | undefined) => {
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

  const handleExportCsv = () => {
    if (!data) return;
    const { customer, kpis, organization, records, period: p } = data;
    const cur = organization.currency;

    const lines: string[][] = [
      ["Customer 360° Business Intelligence Report"],
      ["Customer", customer.CompanyName],
      ["Customer ID", String(customer.id)],
      ["Contact", customer.PersonName || ""],
      ["Email", customer.Email || ""],
      ["Phone", customer.Phone || ""],
      ["Status", customer.ActiveStatus],
      ["Segment", data.health.segment],
      ["Health Score", `${data.health.score}/100 (${data.health.tier})`],
      ["Timeframe", p.label],
      ["Currency", cur],
      ["Generated At", new Date().toISOString()],
      [],
      ["KEY METRICS", "VALUE"],
      ["Billed Revenue", String(kpis.revenue)],
      ["Estimated Cost", String(kpis.cost)],
      ["Gross Profit", String(kpis.grossProfit)],
      ["Gross Margin %", `${kpis.grossMarginPct}%`],
      ["Shipments Sent", String(kpis.sentShipments)],
      ["Shipments Received", String(kpis.receivedShipments)],
      ["Avg Order Value", String(kpis.avgOrderValue)],
      ["Total Weight (kg)", String(kpis.totalWeightKg)],
      ["Delivery Rate %", `${kpis.deliveryRatePct}%`],
      ["Total Collected", String(kpis.totalCollected)],
      ["Collection Rate %", `${kpis.collectionRatePct}%`],
      ["Outstanding Receivable", String(kpis.outstandingReceivable)],
      ["Credit Balance", String(kpis.creditBalance)],
      ["Credit Limit", String(kpis.creditLimit)],
      [],
      ["RECENT SENT SHIPMENTS"],
      ["Tracking ID", "Date", "Recipient", "Destination", "Vendor", "Service", "Weight (kg)", "Revenue", "Delivery Status", "Invoice Status"],
      ...records.sentShipments.map((s) => [
        s.trackingId,
        formatDateShort(s.shipmentDate),
        s.recipientName,
        s.destinationName,
        s.vendor,
        s.serviceMode,
        String(s.weight),
        String(s.totalCost),
        s.deliveryStatus,
        s.invoiceStatus,
      ]),
    ];

    const csv = lines
      .map((row) =>
        row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = customer.CompanyName.replace(/[^a-z0-9]+/gi, "_").toLowerCase();
    a.download = `customer_360_${safeName}_${p.key}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Customer 360° CSV exported");
  };

  const handlePrintReport = () => {
    if (!data) return;
    const win = window.open("", "_blank");
    if (!win) {
      toast.error("Please allow pop-ups to print report");
      return;
    }
    const { customer, kpis, health, organization, period: p, aging, insights } = data;
    const cur = organization.currency;

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(customer.CompanyName)} — Customer 360° Brief</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; margin: 28px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; }
    h1 { margin: 0; font-size: 22px; }
    .muted { color: #64748b; font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; }
    .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700; }
    .val { font-size: 17px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f8fafc; font-weight: 700; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 10px; font-weight: 700; background: #eef2ff; color: #3730a3; }
    h2 { font-size: 14px; margin: 18px 0 6px; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${escapeHtml(customer.CompanyName)}</h1>
      <div class="muted">Customer #${escapeHtml(customer.id)} · ${escapeHtml(customer.PersonName || "—")} · ${escapeHtml(customer.Phone || "—")} · ${escapeHtml(customer.Email || "—")}</div>
      <div class="muted">${escapeHtml([customer.Address, customer.City, customer.CountryName].filter(Boolean).join(", "))}</div>
    </div>
    <div style="text-align:right">
      <div class="badge">${escapeHtml(health.segment)} · Health ${escapeHtml(health.score)}/100 (${escapeHtml(health.tier)})</div>
      <div class="muted" style="margin-top:6px">Period: ${escapeHtml(p.label)}</div>
      <div class="muted">Generated: ${escapeHtml(formatDateShort(data.generatedAt))}</div>
    </div>
  </div>
  <div class="grid">
    <div class="card"><div class="label">Billed Revenue</div><div class="val">${escapeHtml(formatMoney(kpis.revenue, cur))}</div></div>
    <div class="card"><div class="label">Gross Profit</div><div class="val">${escapeHtml(formatMoney(kpis.grossProfit, cur))} (${escapeHtml(kpis.grossMarginPct)}%)</div></div>
    <div class="card"><div class="label">Shipments (Sent / Recv)</div><div class="val">${escapeHtml(kpis.sentShipments)} / ${escapeHtml(kpis.receivedShipments)}</div></div>
    <div class="card"><div class="label">Receivable Due</div><div class="val">${escapeHtml(formatMoney(kpis.outstandingReceivable, cur))}</div></div>
    <div class="card"><div class="label">Total Collected</div><div class="val">${escapeHtml(formatMoney(kpis.totalCollected, cur))} (${escapeHtml(kpis.collectionRatePct)}%)</div></div>
    <div class="card"><div class="label">Avg Order Value</div><div class="val">${escapeHtml(formatMoney(kpis.avgOrderValue, cur))}</div></div>
    <div class="card"><div class="label">Total Weight</div><div class="val">${escapeHtml(kpis.totalWeightKg.toFixed(1))} kg</div></div>
    <div class="card"><div class="label">Overdue AR (&gt;30d)</div><div class="val">${escapeHtml(formatMoney(aging.overdueAmount, cur))} (${escapeHtml(aging.overdueCount)})</div></div>
  </div>
  ${
    insights.length > 0
      ? `<h2>Executive Insights</h2><ul>${insights
          .map(
            (i) =>
              `<li style="font-size:12px;margin-bottom:4px"><strong>${escapeHtml(i.title)}:</strong> ${escapeHtml(i.description)}</li>`
          )
          .join("")}</ul>`
      : ""
  }
  <h2>Recent Shipments</h2>
  <table>
    <thead><tr><th>Tracking #</th><th>Date</th><th>Recipient</th><th>Destination</th><th>Vendor</th><th>Weight</th><th>Revenue</th><th>Status</th></tr></thead>
    <tbody>
      ${data.records.sentShipments
        .slice(0, 20)
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.trackingId)}</td><td>${escapeHtml(formatDateShort(s.shipmentDate))}</td><td>${escapeHtml(s.recipientName)}</td><td>${escapeHtml(s.destinationName)}</td><td>${escapeHtml(s.vendor)}</td><td>${escapeHtml(s.weight)} kg</td><td>${escapeHtml(formatMoney(s.totalCost, cur))}</td><td>${escapeHtml(s.deliveryStatus)}</td></tr>`
        )
        .join("")}
    </tbody>
  </table>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  // Filtered shipments
  const filteredShipments = useMemo(() => {
    if (!data) return [];
    const source =
      shipmentDirection === "sent"
        ? data.records.sentShipments
        : data.records.receivedShipments;
    const q = shipmentSearch.trim().toLowerCase();
    return source.filter((s) => {
      if (
        shipmentStatusFilter !== "ALL" &&
        s.deliveryStatus !== shipmentStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const party =
        shipmentDirection === "sent"
          ? (s as { recipientName: string }).recipientName
          : (s as { senderName: string }).senderName;
      return (
        s.trackingId.toLowerCase().includes(q) ||
        (s.invoiceNumber || "").toLowerCase().includes(q) ||
        (party || "").toLowerCase().includes(q) ||
        s.destinationName.toLowerCase().includes(q) ||
        s.vendor.toLowerCase().includes(q)
      );
    });
  }, [data, shipmentDirection, shipmentSearch, shipmentStatusFilter]);

  // Distinct delivery statuses for filter select
  const availableDeliveryStatuses = useMemo(() => {
    if (!data) return [];
    const list =
      shipmentDirection === "sent"
        ? data.records.sentShipments
        : data.records.receivedShipments;
    return Array.from(new Set(list.map((s) => s.deliveryStatus).filter(Boolean))).sort();
  }, [data, shipmentDirection]);

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    if (!data) return [];
    const q = invoiceSearch.trim().toLowerCase();
    return data.records.invoices.filter((inv) => {
      if (invoiceFilter === "OVERDUE" && !inv.isOverdue) return false;
      if (
        invoiceFilter === "OPEN" &&
        (inv.status === "Cancelled" || inv.dueAmount <= 0.01)
      ) {
        return false;
      }
      if (invoiceFilter === "PAID" && inv.status !== "Paid") return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        (inv.trackingNumber || "").toLowerCase().includes(q) ||
        inv.destinationName.toLowerCase().includes(q)
      );
    });
  }, [data, invoiceFilter, invoiceSearch]);

  // Filtered recipients
  const filteredRecipients = useMemo(() => {
    if (!data) return [];
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return data.recipients;
    return data.recipients.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.destinations.some((d) => d.toLowerCase().includes(q))
    );
  }, [data, recipientSearch]);

  // Reset pagination when timeframe or filters change
  useEffect(() => {
    setShipmentPage(1);
  }, [period, shipmentDirection, shipmentSearch, shipmentStatusFilter]);

  useEffect(() => {
    setInvoicePage(1);
  }, [period, invoiceFilter, invoiceSearch]);

  useEffect(() => {
    setPaymentPage(1);
    setNotePage(1);
    setLedgerPage(1);
  }, [period]);

  useEffect(() => {
    setRecipientPage(1);
  }, [period, recipientSearch]);

  const paginatedShipments = useMemo(
    () => paginateRows(filteredShipments, shipmentPage, shipmentPageSize),
    [filteredShipments, shipmentPage, shipmentPageSize]
  );
  const paginatedInvoices = useMemo(
    () => paginateRows(filteredInvoices, invoicePage, invoicePageSize),
    [filteredInvoices, invoicePage, invoicePageSize]
  );
  const paginatedPayments = useMemo(
    () => paginateRows(data?.records.payments ?? [], paymentPage, paymentPageSize),
    [data?.records.payments, paymentPage, paymentPageSize]
  );
  const paginatedNotes = useMemo(
    () => paginateRows(data?.records.creditNotes ?? [], notePage, notePageSize),
    [data?.records.creditNotes, notePage, notePageSize]
  );
  const paginatedLedger = useMemo(
    () => paginateRows(data?.records.transactions ?? [], ledgerPage, ledgerPageSize),
    [data?.records.transactions, ledgerPage, ledgerPageSize]
  );
  const paginatedRecipients = useMemo(
    () => paginateRows(filteredRecipients, recipientPage, recipientPageSize),
    [filteredRecipients, recipientPage, recipientPageSize]
  );

  if (loading && !data) {
    return (
      <div className={mode === "page" ? "p-2 sm:p-3 max-w-[1600px] mx-auto" : "p-0.5"}>
        <LoadingSkeleton />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <XCircle className="w-7 h-7" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            Could not load Customer 360° profile
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {error || "Customer record not found or inaccessible."}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2">
          {mode === "page" && (
            <Button variant="outline" onClick={() => router.push("/dashboard/customers")}>
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Customers
            </Button>
          )}
          <Button onClick={() => fetchProfile(period)}>
            <RefreshCw className="w-4 h-4 mr-1.5" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const { customer, organization, health, kpis, deltas, lifetime, aging, insights } = data;
  const currency = organization.currency || "PKR";
  const balanceIsDue = kpis.netBalance < -0.01;
  const balanceIsCredit = kpis.netBalance > 0.01;

  const creditBarColor =
    kpis.creditUtilizationPct > 100
      ? "bg-rose-500"
      : kpis.creditUtilizationPct >= 80
      ? "bg-amber-500"
      : "bg-emerald-500";

  return (
    <div
      className={
        mode === "page"
          ? "p-2 sm:p-3 lg:p-4 w-full max-w-[1600px] mx-auto space-y-2.5 bg-white dark:bg-zinc-900 min-h-screen"
          : "space-y-2.5"
      }
    >
      {/* Top Breadcrumb / Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          {mode === "page" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/dashboard/customers")}
              className="h-8 px-2.5 text-xs font-semibold rounded-lg"
            >
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />
              Customers
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onCloseModal?.();
                router.push(`/dashboard/customers/${customer.id}`);
              }}
              className="h-8 px-2.5 text-xs font-semibold rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5 mr-1" />
              Open Full 360° Page
            </Button>
          )}
          <span className="text-xs text-slate-400">/</span>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[260px]">
            Customer 360° · #{customer.id}
          </span>
        </div>

        {/* Timeframe Switcher + Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-slate-100 dark:bg-zinc-800 p-0.5 rounded-lg border border-slate-200/80 dark:border-zinc-700/80">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                  period === opt.key
                    ? "bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchProfile(period, true)}
            disabled={refreshing}
            className="h-8 w-8 p-0 rounded-lg"
            title="Refresh Intelligence"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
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
            onClick={handlePrintReport}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg"
          >
            <Printer className="w-3.5 h-3.5 mr-1" />
            Print
          </Button>

          <Link href={`/dashboard/accounts/transactions/customer/${customer.id}`}>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs font-semibold rounded-lg"
            >
              <Wallet className="w-3.5 h-3.5 mr-1" />
              Ledger
            </Button>
          </Link>

          <Link href="/dashboard/add-shipment">
            <Button
              size="sm"
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white"
            >
              <PlusCircle className="w-3.5 h-3.5 mr-1" />
              New Shipment
            </Button>
          </Link>
        </div>
      </div>

      {/* Hero Executive Identity Card */}
      <Card className="py-0 gap-0 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/70 dark:from-indigo-950/35 dark:via-zinc-900 dark:to-sky-950/25 shadow-xs overflow-hidden">
        <CardContent className="p-3 sm:px-4 sm:py-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            {/* Left Identity */}
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white font-black text-base sm:text-lg flex items-center justify-center shadow-sm shadow-indigo-500/20 shrink-0">
                {getInitials(customer.CompanyName)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                    {customer.CompanyName}
                  </h1>
                  <Badge
                    className={`border text-[11px] font-bold ${
                      customer.ActiveStatus === "Active"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
                        : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"
                    }`}
                  >
                    {customer.ActiveStatus}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[11px] font-bold ${SEGMENT_STYLES[health.segment] || ""}`}
                  >
                    <Sparkles className="w-3 h-3 mr-1" />
                    {health.segment}
                  </Badge>
                  {kpis.orgRank != null && (
                    <Badge
                      variant="secondary"
                      className="text-[11px] font-bold bg-white/90 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700"
                    >
                      <Award className="w-3 h-3 mr-1 text-amber-500" />
                      Rank #{kpis.orgRank} of {kpis.orgCustomerCount}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs text-slate-600 dark:text-slate-300">
                  {customer.PersonName && (
                    <span className="inline-flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      {customer.PersonName}
                    </span>
                  )}
                  {customer.Phone && (
                    <button
                      type="button"
                      onClick={() => copyValue("Phone", customer.Phone)}
                      className="inline-flex items-center gap-1.5 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {customer.Phone}
                      <Copy className="w-3 h-3 opacity-50" />
                    </button>
                  )}
                  {customer.Email && (
                    <button
                      type="button"
                      onClick={() => copyValue("Email", customer.Email)}
                      className="inline-flex items-center gap-1.5 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {customer.Email}
                      <Copy className="w-3 h-3 opacity-50" />
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {[customer.City, customer.CountryName].filter(Boolean).join(", ") || "Location not set"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Last order: <strong className="text-slate-800 dark:text-slate-100">{formatRelativeDays(lifetime.daysSinceLastShipment)}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Right Health Gauge & Quick Edit */}
            <div className="flex items-center gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-200/70 dark:border-zinc-700/70 lg:pl-4">
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Account Health
                </p>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  Churn Risk:{" "}
                  <span
                    className={
                      health.churnRisk === "Low"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : health.churnRisk === "Medium"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-rose-600 dark:text-rose-400"
                    }
                  >
                    {health.churnRisk}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Share: <strong className="tabular-nums">{kpis.revenueSharePct}%</strong> of org rev
                </p>
                {lifetime.daysSinceLastShipment != null &&
                  lifetime.daysSinceLastShipment > 45 &&
                  customer.ActiveStatus !== "Inactive" && (
                    <span
                      className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        lifetime.daysSinceLastShipment > 90
                          ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                          : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                      }`}
                      title="Re-engagement outreach recommended to prevent churn to competing forwarders."
                    >
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      No shipments in {lifetime.daysSinceLastShipment}d
                    </span>
                  )}
                {onEditCustomer && (
                  <button
                    type="button"
                    onClick={() => onEditCustomer(customer)}
                    className="block ml-auto mt-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Edit Profile →
                  </button>
                )}
              </div>
              <HealthScoreGauge score={health.score} tier={health.tier} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 6-Card Executive KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Revenue
              </span>
              <DeltaPill value={deltas.revenuePct} />
            </div>
            <p
              className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1.5 tabular-nums truncate"
              title={formatMoney(kpis.revenue, currency)}
            >
              {currency} {formatCompact(kpis.revenue)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              LTV: {currency} {formatCompact(lifetime.totalRevenue)}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Gross Profit
              </span>
              <DeltaPill value={deltas.profitPct} />
            </div>
            <p
              className={`text-lg sm:text-xl font-black mt-1.5 tabular-nums truncate ${
                kpis.grossProfit >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
              title={formatMoney(kpis.grossProfit, currency)}
            >
              {currency} {formatCompact(kpis.grossProfit)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Margin: <strong className="tabular-nums">{kpis.grossMarginPct}%</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Shipments
              </span>
              <DeltaPill value={deltas.shipmentsPct} />
            </div>
            <p className="text-lg sm:text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1.5 tabular-nums">
              {kpis.sentShipments.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {kpis.receivedShipments} recv · {kpis.deliveryRatePct}% deliv
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {balanceIsCredit ? "Credit Bal" : "Receivable"}
              </span>
              <Wallet className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <p
              className={`text-lg sm:text-xl font-black mt-1.5 tabular-nums truncate ${
                balanceIsDue
                  ? "text-rose-600 dark:text-rose-400"
                  : balanceIsCredit
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-700 dark:text-slate-200"
              }`}
              title={formatMoney(kpis.netBalance, currency)}
            >
              {balanceIsDue
                ? `${currency} ${formatCompact(kpis.outstandingReceivable)}`
                : balanceIsCredit
                ? `${currency} ${formatCompact(kpis.creditBalance)}`
                : "Settled"}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {aging.overdueCount > 0
                ? `${aging.overdueCount} overdue (${formatCompact(aging.overdueAmount)})`
                : kpis.creditLimit > 0
                ? `${kpis.creditUtilizationPct}% of limit`
                : "No overdue invoices"}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Collected
              </span>
              <DeltaPill value={deltas.collectedPct} />
            </div>
            <p
              className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 tabular-nums truncate"
              title={formatMoney(kpis.totalCollected, currency)}
            >
              {currency} {formatCompact(kpis.totalCollected)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {kpis.collectionRatePct}% rate
              {kpis.avgDaysToPay != null ? ` · ${kpis.avgDaysToPay}d avg` : ""}
            </p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Avg Order
              </span>
              <DeltaPill value={deltas.avgOrderValuePct} />
            </div>
            <p
              className="text-lg sm:text-xl font-black text-slate-900 dark:text-white mt-1.5 tabular-nums truncate"
              title={formatMoney(kpis.avgOrderValue, currency)}
            >
              {currency} {formatCompact(kpis.avgOrderValue)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {kpis.totalWeightKg.toFixed(1)} kg ({kpis.avgWeightKg.toFixed(1)} avg)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabbed Workspace */}
      <Tabs defaultValue="overview" className="w-full space-y-2.5">
        <div className="overflow-x-auto pb-0.5">
          <TabsList className="h-9 bg-slate-100 dark:bg-zinc-800/80 p-0.5 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 w-max sm:w-auto">
            <TabsTrigger value="overview" className="px-3.5 text-xs font-bold rounded-lg">
              <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
              Overview &amp; BI
            </TabsTrigger>
            <TabsTrigger value="shipments" className="px-3.5 text-xs font-bold rounded-lg">
              <Truck className="w-3.5 h-3.5 mr-1.5" />
              Shipments ({kpis.totalShipments})
            </TabsTrigger>
            <TabsTrigger value="financials" className="px-3.5 text-xs font-bold rounded-lg">
              <Receipt className="w-3.5 h-3.5 mr-1.5" />
              Financials &amp; Ledger
            </TabsTrigger>
            <TabsTrigger value="network" className="px-3.5 text-xs font-bold rounded-lg">
              <Route className="w-3.5 h-3.5 mr-1.5" />
              Network &amp; Routes ({kpis.uniqueDestinations})
            </TabsTrigger>
            <TabsTrigger value="profile" className="px-3.5 text-xs font-bold rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
              Profile &amp; KYC
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: OVERVIEW & BUSINESS INTELLIGENCE */}
        <TabsContent value="overview" className="space-y-2.5 mt-0">
          {/* Executive BI Insights Bar (equally distributed for remaining alerts) */}
          {(() => {
            const visibleInsights = insights.filter(
              (ins) =>
                ins.id !== "clean-ar" &&
                ins.id !== "revenue-growth" &&
                ins.id !== "recency-gap"
            );
            if (visibleInsights.length === 0) return null;
            const gridColsClass =
              visibleInsights.length === 1
                ? "grid-cols-1"
                : visibleInsights.length === 2
                ? "grid-cols-1 sm:grid-cols-2"
                : visibleInsights.length === 3
                ? "grid-cols-1 md:grid-cols-3"
                : visibleInsights.length === 4
                ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";
            return (
              <div className={`grid ${gridColsClass} gap-2 items-stretch`}>
                {visibleInsights.map((ins) => {
                  const styleMap = {
                    positive:
                      "border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200",
                    info:
                      "border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 text-blue-800 dark:text-blue-200",
                    warning:
                      "border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200",
                    critical:
                      "border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 text-rose-800 dark:text-rose-200",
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
                        <p className="text-[11px] opacity-90 mt-0.5 leading-snug">
                          {ins.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Trend Chart + Health Factor Breakdown */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 xl:col-span-8 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <RevenueTrendChart data={data.timeSeries} currency={currency} />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 xl:col-span-4 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 flex flex-col justify-between h-full gap-2">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        Health Score Drivers
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Weighted composite (0–100)
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className="text-xs font-black tabular-nums"
                    >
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
                        <div key={f.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {f.label}{" "}
                              <span className="text-[10px] text-slate-400 font-medium">
                                ({f.weight}%)
                              </span>
                            </span>
                            <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                              {f.score}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${barClass}`}
                              style={{ width: `${Math.max(4, f.score)}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {f.detail}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-slate-400 block">Order Cadence</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {lifetime.avgOrderCadenceDays != null
                        ? `Every ${lifetime.avgOrderCadenceDays}d`
                        : "—"}
                    </span>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-slate-400 block">Next Expected</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {formatDateShort(lifetime.nextExpectedOrderDate)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Aging + Status Donuts */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 md:col-span-12 xl:col-span-6 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full flex flex-col justify-center">
                <AgingChart buckets={aging.buckets} currency={currency} />
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 md:col-span-6 xl:col-span-3 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <StatusDonutChart
                  title="Delivery Status Mix"
                  items={data.breakdowns.deliveryStatuses}
                  variant="delivery"
                  currency={currency}
                />
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 md:col-span-6 xl:col-span-3 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full">
                <StatusDonutChart
                  title="Invoice Status Mix"
                  items={data.breakdowns.invoiceStatuses}
                  variant="invoice"
                  currency={currency}
                />
              </CardContent>
            </Card>
          </div>

          {/* Top Lanes & Top Recipients Quick Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full flex flex-col justify-between">
                <HorizontalMixBars
                  title="Top Destination Corridors"
                  subtitle="Revenue and weight concentration by country"
                  items={data.breakdowns.destinations}
                  currency={currency}
                  maxItems={5}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs h-full">
              <CardContent className="p-3 sm:p-3.5 h-full space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Top Consignees / Recipients
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {data.recipients.length} total unique recipients
                    </p>
                  </div>
                </div>
                {data.recipients.length === 0 ? (
                  <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
                    No recipients recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {data.recipients.slice(0, 5).map((r) => (
                      <div
                        key={r.name}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {r.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {r.destinations.slice(0, 2).join(", ") || "—"} · Last:{" "}
                            {formatDateShort(r.lastShippedAt)}
                          </p>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="font-extrabold text-slate-900 dark:text-white">
                            {currency} {formatCompact(r.revenue)}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {r.shipments} shpmt · {r.weight.toFixed(1)}kg
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: SHIPMENTS */}
        <TabsContent value="shipments" className="space-y-2.5 mt-0">
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="inline-flex bg-slate-100 dark:bg-zinc-800 p-0.5 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setShipmentDirection("sent");
                    setShipmentStatusFilter("ALL");
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    shipmentDirection === "sent"
                      ? "bg-white dark:bg-zinc-700 text-blue-600 dark:text-blue-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  Sent ({data.records.sentShipments.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShipmentDirection("received");
                    setShipmentStatusFilter("ALL");
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    shipmentDirection === "received"
                      ? "bg-white dark:bg-zinc-700 text-purple-600 dark:text-purple-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  <Inbox className="w-3.5 h-3.5" />
                  Received ({data.records.receivedShipments.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={shipmentSearch}
                    onChange={(e) => setShipmentSearch(e.target.value)}
                    placeholder="Search tracking, party, route..."
                    className="h-8 pl-8 text-xs rounded-lg"
                  />
                </div>
                <select
                  value={shipmentStatusFilter}
                  onChange={(e) => setShipmentStatusFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-slate-200"
                >
                  <option value="ALL">All Statuses</option>
                  {availableDeliveryStatuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              {filteredShipments.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No {shipmentDirection} shipments match your filter.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Tracking ID</th>
                      <th className="py-1.5 px-2.5 font-bold">Date</th>
                      <th className="py-1.5 px-2.5 font-bold">
                        {shipmentDirection === "sent" ? "Recipient" : "Sender"}
                      </th>
                      <th className="py-1.5 px-2.5 font-bold">Destination</th>
                      <th className="py-1.5 px-2.5 font-bold">Carrier / Mode</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Weight</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                      <th className="py-1.5 px-2.5 font-bold">Delivery</th>
                      <th className="py-1.5 px-2.5 font-bold">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {paginatedShipments.items.map((s) => {
                      const party =
                        shipmentDirection === "sent"
                          ? (s as { recipientName: string }).recipientName
                          : (s as { senderName: string }).senderName;
                      return (
                        <tr
                          key={s.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <Link
                              href={`/dashboard/shipments/${s.id}`}
                              className="font-bold text-[#0057FF] dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                            >
                              {s.trackingId}
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </Link>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {formatDateShort(s.shipmentDate)}
                          </td>
                          <td className="py-1.5 px-2.5 font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                            {party || "—"}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-700 dark:text-slate-200">
                            {s.destinationName}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            <span className="font-medium">{s.vendor}</span>
                            {s.serviceMode !== "—" && (
                              <span className="text-[10px] text-slate-400 block">
                                {s.serviceMode}
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap tabular-nums">
                            {s.weight.toFixed(1)} kg
                          </td>
                          <td className="py-1.5 px-2.5 text-right whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatMoney(s.totalCost, currency)}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <Badge
                              className={`text-[10px] font-bold ${
                                DELIVERY_BADGE_MAP[s.deliveryStatus] ||
                                "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {s.deliveryStatus}
                            </Badge>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <Badge
                              className={`text-[10px] font-bold ${
                                INVOICE_BADGE_MAP[s.invoiceStatus] ||
                                "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {s.invoiceStatus}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            {filteredShipments.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedShipments.safePage}
                  totalPages={paginatedShipments.totalPages}
                  total={filteredShipments.length}
                  pageSize={shipmentPageSize}
                  onPageChange={setShipmentPage}
                  onPageSizeChange={setShipmentPageSize}
                  entityName="shipments"
                />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 3: FINANCIALS & LEDGER */}
        <TabsContent value="financials" className="space-y-2.5 mt-0">
          {/* Credit Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Total Billed</p>
                <p className="text-lg font-black tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(kpis.revenue, currency)}
                </p>
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Total Collected</p>
                <p className="text-lg font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatMoney(kpis.totalCollected, currency)}
                </p>
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Open Receivable</p>
                <p className="text-lg font-black tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                  {formatMoney(aging.totalOpen, currency)}
                </p>
              </CardContent>
            </Card>
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">Credit Notes (Cr / Dr)</p>
                <p className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                  <span className="text-emerald-600">{formatCompact(kpis.creditNotesCredit)}</span>
                  {" / "}
                  <span className="text-rose-600">{formatCompact(kpis.creditNotesDebit)}</span>
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="inline-flex bg-slate-100 dark:bg-zinc-800 p-0.5 rounded-lg flex-wrap">
                {(
                  [
                    ["invoices", `Invoices (${data.records.invoices.length})`],
                    ["payments", `Payments (${data.records.payments.length})`],
                    ["notes", `Notes (${data.records.creditNotes.length})`],
                    ["ledger", `Ledger Preview (${data.records.transactions.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFinancialTab(key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                      financialTab === key
                        ? "bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {financialTab === "invoices" && (
                  <>
                    <div className="relative w-44 sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <Input
                        value={invoiceSearch}
                        onChange={(e) => setInvoiceSearch(e.target.value)}
                        placeholder="Search invoice #..."
                        className="h-8 pl-8 text-xs rounded-lg"
                      />
                    </div>
                    <select
                      value={invoiceFilter}
                      onChange={(e) =>
                        setInvoiceFilter(e.target.value as typeof invoiceFilter)
                      }
                      className="h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                    >
                      <option value="ALL">All</option>
                      <option value="OPEN">Open Due</option>
                      <option value="OVERDUE">Overdue (&gt;30d)</option>
                      <option value="PAID">Paid</option>
                    </select>
                  </>
                )}
                <Link href={`/dashboard/accounts/transactions/customer/${customer.id}`}>
                  <Button variant="outline" size="sm" className="h-8 text-xs font-semibold">
                    Open Full Ledger
                    <ExternalLink className="w-3 h-3 ml-1" />
                  </Button>
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto">
              {financialTab === "invoices" &&
                (filteredInvoices.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No matching invoices found.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-1.5 px-2.5 font-bold">Invoice #</th>
                        <th className="py-1.5 px-2.5 font-bold">Date</th>
                        <th className="py-1.5 px-2.5 font-bold">Destination</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Total</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Paid</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Due</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Profit</th>
                        <th className="py-1.5 px-2.5 font-bold">Status</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Age</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {paginatedInvoices.items.map((inv) => {
                        const pctPaid =
                          inv.totalAmount > 0
                            ? Math.min(100, Math.round((inv.paidAmount / inv.totalAmount) * 100))
                            : 0;
                        return (
                          <tr
                            key={inv.id}
                            className={`hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 ${
                              inv.isOverdue ? "bg-rose-50/30 dark:bg-rose-950/10" : ""
                            }`}
                          >
                            <td className="py-1.5 px-2.5 font-bold text-[#0057FF] dark:text-sky-400 whitespace-nowrap">
                              <Link
                                href={`/dashboard/invoices/edit/${inv.id}`}
                                className="hover:underline"
                              >
                                #{inv.invoiceNumber}
                              </Link>
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              {formatDateShort(inv.invoiceDate)}
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              {inv.destinationName}
                            </td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                              {formatMoney(inv.totalAmount, currency)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                              <div>{formatMoney(inv.paidAmount, currency)}</div>
                              <div className="w-16 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full ml-auto mt-1 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{ width: `${pctPaid}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums font-bold text-rose-600 dark:text-rose-400">
                              {inv.dueAmount > 0 ? formatMoney(inv.dueAmount, currency) : "—"}
                            </td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {inv.vendorCost > 0
                                ? formatMoney(inv.profit, currency)
                                : "—"}
                            </td>
                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                              <Badge
                                className={`text-[10px] font-bold ${
                                  INVOICE_BADGE_MAP[inv.status] || "bg-slate-100 text-slate-700"
                                }`}
                              >
                                {inv.status}
                              </Badge>
                            </td>
                            <td className="py-1.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  inv.isOverdue
                                    ? "font-bold text-rose-600 dark:text-rose-400"
                                    : "text-slate-500"
                                }
                              >
                                {inv.ageDays}d
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ))}

              {financialTab === "payments" &&
                (data.records.payments.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No payments received yet.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-1.5 px-2.5 font-bold">Date</th>
                        <th className="py-1.5 px-2.5 font-bold">Reference</th>
                        <th className="py-1.5 px-2.5 font-bold">Invoice</th>
                        <th className="py-1.5 px-2.5 font-bold">Mode</th>
                        <th className="py-1.5 px-2.5 font-bold">Description</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {paginatedPayments.items.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40">
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(p.date)}</td>
                          <td className="py-1.5 px-2.5 font-semibold whitespace-nowrap">{p.reference || "—"}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{p.invoice ? `#${p.invoice}` : "—"}</td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <Badge variant="outline" className="text-[10px]">
                              {p.mode.replace(/_/g, " ")}
                            </Badge>
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300 max-w-[280px] truncate">
                            {p.description || "—"}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatMoney(p.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}

              {financialTab === "notes" &&
                (data.records.creditNotes.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No credit or debit notes issued.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-1.5 px-2.5 font-bold">Note #</th>
                        <th className="py-1.5 px-2.5 font-bold">Type</th>
                        <th className="py-1.5 px-2.5 font-bold">Date</th>
                        <th className="py-1.5 px-2.5 font-bold">Description</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {paginatedNotes.items.map((cn) => (
                        <tr key={cn.id}>
                          <td className="py-1.5 px-2.5 font-bold">{cn.creditNoteNumber}</td>
                          <td className="py-1.5 px-2.5">
                            <Badge
                              className={`text-[10px] font-bold ${
                                cn.type === "DEBIT"
                                  ? "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                              }`}
                            >
                              {cn.type}
                            </Badge>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(cn.date)}</td>
                          <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                            {cn.description || "—"}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold tabular-nums">
                            {formatMoney(cn.amount, cn.currency || currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}

              {financialTab === "ledger" &&
                (data.records.transactions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No ledger transactions recorded.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-1.5 px-2.5 font-bold">Date</th>
                        <th className="py-1.5 px-2.5 font-bold">Type</th>
                        <th className="py-1.5 px-2.5 font-bold">Reference</th>
                        <th className="py-1.5 px-2.5 font-bold">Description</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Amount</th>
                        <th className="py-1.5 px-2.5 font-bold text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {paginatedLedger.items.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDateShort(tx.createdAt)}</td>
                          <td className="py-1.5 px-2.5">
                            <Badge
                              className={`text-[10px] font-bold ${
                                tx.type === "CREDIT"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                  : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                              }`}
                            >
                              {tx.type}
                            </Badge>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap font-medium">{tx.reference || tx.invoice || "—"}</td>
                          <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300 max-w-[300px] truncate">
                            {tx.description}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-bold tabular-nums">
                            {formatMoney(tx.amount, currency)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                            {formatMoney(tx.newBalance, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}
            </div>
            {financialTab === "invoices" && filteredInvoices.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedInvoices.safePage}
                  totalPages={paginatedInvoices.totalPages}
                  total={filteredInvoices.length}
                  pageSize={invoicePageSize}
                  onPageChange={setInvoicePage}
                  onPageSizeChange={setInvoicePageSize}
                  entityName="invoices"
                />
              </div>
            )}
            {financialTab === "payments" && data.records.payments.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedPayments.safePage}
                  totalPages={paginatedPayments.totalPages}
                  total={data.records.payments.length}
                  pageSize={paymentPageSize}
                  onPageChange={setPaymentPage}
                  onPageSizeChange={setPaymentPageSize}
                  entityName="payments"
                />
              </div>
            )}
            {financialTab === "notes" && data.records.creditNotes.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedNotes.safePage}
                  totalPages={paginatedNotes.totalPages}
                  total={data.records.creditNotes.length}
                  pageSize={notePageSize}
                  onPageChange={setNotePage}
                  onPageSizeChange={setNotePageSize}
                  entityName="notes"
                />
              </div>
            )}
            {financialTab === "ledger" && data.records.transactions.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedLedger.safePage}
                  totalPages={paginatedLedger.totalPages}
                  total={data.records.transactions.length}
                  pageSize={ledgerPageSize}
                  onPageChange={setLedgerPage}
                  onPageSizeChange={setLedgerPageSize}
                  entityName="transactions"
                />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 4: NETWORK & ROUTES */}
        <TabsContent value="network" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5">
                <HorizontalMixBars
                  title="Destination Corridors"
                  subtitle="Full country share breakdown"
                  items={data.breakdowns.destinations}
                  currency={currency}
                  maxItems={10}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5 space-y-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Carrier / Vendor Utilization
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Revenue shipped by carrier partner
                  </p>
                </div>
                <VendorBarChart items={data.breakdowns.vendors} currency={currency} />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5">
                <HorizontalMixBars
                  title="Service Modes"
                  subtitle="Express, economy, air, or sea preference"
                  items={data.breakdowns.serviceModes}
                  currency={currency}
                  maxItems={6}
                />
              </CardContent>
            </Card>

            <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5">
                <HorizontalMixBars
                  title="Packaging & Payment Mode Mix"
                  subtitle="Operational packaging types used"
                  items={data.breakdowns.packagingTypes}
                  currency={currency}
                  maxItems={6}
                />
                {data.breakdowns.paymentModes.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                      Preferred Payment Channels
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.breakdowns.paymentModes.map((pm) => (
                        <Badge
                          key={pm.key}
                          variant="secondary"
                          className="text-[11px] font-semibold"
                        >
                          <CreditCard className="w-3 h-3 mr-1" />
                          {pm.label}: {pm.sharePct.toFixed(0)}%
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Searchable Recipients Table */}
          <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-600" />
                  Recipients Directory ({filteredRecipients.length})
                </h4>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Search recipient or country..."
                  className="h-8 pl-8 text-xs rounded-lg"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              {filteredRecipients.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No recipients match your search.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-1.5 px-2.5 font-bold">Recipient / Consignee</th>
                      <th className="py-1.5 px-2.5 font-bold">Destinations</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Shipments</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Weight</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Revenue</th>
                      <th className="py-1.5 px-2.5 font-bold text-right">Last Shipped</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {paginatedRecipients.items.map((r) => (
                      <tr key={r.name} className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40">
                        <td className="py-1.5 px-2.5 font-bold text-slate-900 dark:text-white">
                          {r.name}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-600 dark:text-slate-300">
                          {r.destinations.join(", ") || "—"}
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                          {r.shipments}
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums">
                          {r.weight.toFixed(1)} kg
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                          {formatMoney(r.revenue, currency)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right whitespace-nowrap text-slate-500">
                          {formatDateShort(r.lastShippedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {filteredRecipients.length > 0 && (
              <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                <TablePagination
                  className="mt-0 sm:mt-0"
                  page={paginatedRecipients.safePage}
                  totalPages={paginatedRecipients.totalPages}
                  total={filteredRecipients.length}
                  pageSize={recipientPageSize}
                  onPageChange={setRecipientPage}
                  onPageSizeChange={setRecipientPageSize}
                  entityName="recipients"
                />
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 5: PROFILE & KYC */}
        <TabsContent value="profile" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
            {/* Contact & Address */}
            <Card className="py-0 gap-0 lg:col-span-2 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
              <CardContent className="p-3 sm:p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    Contact &amp; Billing Address
                  </h4>
                  {onEditCustomer && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onEditCustomer(customer)}
                      className="h-7 text-xs font-semibold"
                    >
                      Edit Details
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  {[
                    { icon: Building2, label: "Company Name", value: customer.CompanyName },
                    { icon: User, label: "Contact Person", value: customer.PersonName },
                    { icon: Phone, label: "Phone", value: customer.Phone },
                    { icon: Mail, label: "Email", value: customer.Email },
                    { icon: Globe, label: "Country", value: customer.CountryName },
                    { icon: MapPin, label: "State / City / Zip", value: [customer.State, customer.City, customer.Zip].filter(Boolean).join(", ") },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="rounded-lg border border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <row.icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {row.label}
                          </p>
                          <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                            {row.value || "Not specified"}
                          </p>
                        </div>
                      </div>
                      {row.value && (
                        <button
                          type="button"
                          onClick={() => copyValue(row.label, row.value)}
                          className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          title={`Copy ${row.label}`}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="sm:col-span-2 rounded-lg border border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 px-3 py-2 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Street Address
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                          {customer.Address || "Not specified"}
                        </p>
                      </div>
                    </div>
                    {customer.Address && (
                      <button
                        type="button"
                        onClick={() => copyValue("Address", customer.Address)}
                        className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Right Column: KYC + Credit + Lifecycle */}
            <div className="space-y-2.5">
              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <CardContent className="p-3 sm:p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      KYC &amp; Documents
                    </h4>
                    <Badge
                      className={`text-[10px] font-bold ${
                        customer.documentHealth.status === "valid"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : customer.documentHealth.status === "expiring_soon"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                          : customer.documentHealth.status === "expired"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                          : "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-slate-300"
                      }`}
                    >
                      {customer.documentHealth.label}
                    </Badge>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Document Type</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {customer.DocumentType || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Document Number</span>
                      <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                        {customer.DocumentNumber || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Expiry Date</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {customer.DocumentExpiry
                          ? formatDateShort(customer.DocumentExpiry)
                          : "—"}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <CardContent className="p-3 sm:p-3.5 space-y-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    Credit Facility
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Credit Limit</span>
                      <span className="font-bold tabular-nums">
                        {kpis.creditLimit > 0
                          ? formatMoney(kpis.creditLimit, currency)
                          : "Unlimited / Not Set"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Current Receivable</span>
                      <span className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        {formatMoney(kpis.outstandingReceivable, currency)}
                      </span>
                    </div>
                    {kpis.creditLimit > 0 && (
                      <>
                        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1">
                          <div
                            className={`h-full rounded-full ${creditBarColor}`}
                            style={{
                              width: `${Math.min(100, Math.max(2, kpis.creditUtilizationPct))}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 text-right tabular-nums">
                          {kpis.creditUtilizationPct.toFixed(1)}% utilized
                        </p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <CardContent className="p-3 sm:p-3.5 space-y-1.5 text-xs">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1">
                    <Calendar className="w-4 h-4 text-violet-600" />
                    Relationship Lifecycle
                  </h4>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Onboarded</span>
                    <span className="font-semibold">{formatDateShort(customer.createdAt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">First Shipment</span>
                    <span className="font-semibold">{formatDateShort(lifetime.firstShipmentDate)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Last Shipment</span>
                    <span className="font-semibold">{formatDateShort(lifetime.lastShipmentDate)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Last Payment</span>
                    <span className="font-semibold">
                      {lifetime.lastPaymentDate
                        ? `${formatCompact(lifetime.lastPaymentAmount || 0)} · ${formatDateShort(lifetime.lastPaymentDate)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Lifetime Orders</span>
                    <span className="font-bold tabular-nums">
                      {lifetime.totalSentShipments} sent / {lifetime.totalReceivedShipments} recv
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
