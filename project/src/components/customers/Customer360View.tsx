"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, Award, BarChart3, Building2, Calendar, CheckCircle2, Clock, Copy,
  CreditCard, Download, ExternalLink, FileText, Globe, Inbox, Lightbulb, Mail, MapPin, Package,
  Phone, PlusCircle, Printer, Receipt, RefreshCw, Route, Send, ShieldAlert, ShieldCheck, Sparkles,
  Truck, User, Users, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Customer360Period } from "@/lib/customers/customer360";
import { AgingChart, HorizontalMixBars, RevenueTrendChart, StatusDonutChart, VendorBarChart } from "./Customer360Charts";
import {
  type Customer360CreditNote, type Customer360Data, type Customer360Invoice, type Customer360Payment,
  type Customer360ShipmentReceived, type Customer360ShipmentSent, type Customer360Transaction,
  formatCompact, formatDateShort, formatMoney, formatRelativeDays, getInitials,
} from "./customer360Types";
import {
  DeltaPill, Entity360Error, Entity360Hero, Entity360KpiStrip, Entity360Skeleton, Entity360TopBar,
  EntityTable, type EntityTableColumn, HealthScoreDriversCard, KeyValueRows, type KpiStripItem,
  SearchField, SectionCard, SegmentedSwitch, StatusBadge, TableCard, useClientPagination, useEntity360Fetch,
} from "@/components/shared/entity360/primitives";
import { copyToClipboard, downloadCsvReport, printEntity360Brief } from "@/components/shared/entity360/utils";

interface Customer360ViewProps {
  customerId: number; mode?: "page" | "modal";
  onEditCustomer?: (customer: Customer360Data["customer"]) => void;
  onCloseModal?: () => void;
}

type CustomerShipmentRow = Customer360ShipmentSent | Customer360ShipmentReceived;

const PERIOD_OPTIONS: Array<{ key: Customer360Period; label: string }> = [
  { key: "30d", label: "30D" }, { key: "90d", label: "90D" }, { key: "6m", label: "6M" },
  { key: "12m", label: "12M" }, { key: "ytd", label: "YTD" }, { key: "all", label: "All" },
];

const SEGMENT_STYLES: Record<string, string> = {
  VIP: "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  Growth: "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  Steady: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  "At Risk": "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  Dormant: "bg-slate-200 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700",
  New: "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800",
};

const INSIGHT_STYLES = {
  positive: "border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200",
  info: "border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 text-blue-800 dark:text-blue-200",
  warning: "border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200",
  critical: "border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 text-rose-800 dark:text-rose-200",
} as const;
const INSIGHT_ICONS = { positive: CheckCircle2, critical: ShieldAlert, warning: AlertTriangle, info: Lightbulb } as const;
const DOC_HEALTH_BADGE: Record<string, string> = {
  valid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  expiring_soon: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  expired: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
};
const HIDDEN_INSIGHTS = new Set(["clean-ar", "revenue-growth", "recency-gap"]);
const getShipmentParty = (s: CustomerShipmentRow) => ("recipientName" in s ? s.recipientName : s.senderName);
const BTN_CLS = "h-8 px-2.5 text-xs font-semibold rounded-lg";

export default function Customer360View({ customerId, mode = "page", onEditCustomer, onCloseModal }: Customer360ViewProps) {
  const router = useRouter();
  const [period, setPeriod] = useState<Customer360Period>("12m");
  const { data, loading, refreshing, error, refetch } = useEntity360Fetch<Customer360Data>(
    customerId > 0 ? `/api/customers/${customerId}/360?period=${period}` : null,
    "Unable to load Customer 360° profile"
  );

  const [shipmentDirection, setShipmentDirection] = useState<"sent" | "received">("sent");
  const [shipmentSearch, setShipmentSearch] = useState("");
  const [shipmentStatusFilter, setShipmentStatusFilter] = useState("ALL");
  const [financialTab, setFinancialTab] = useState<"invoices" | "payments" | "notes" | "ledger">("invoices");
  const [invoiceFilter, setInvoiceFilter] = useState<"ALL" | "OVERDUE" | "OPEN" | "PAID">("ALL");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");

  const handleExportCsv = () => {
    if (!data) return;
    const { customer, kpis, organization, records, period: p, health } = data;
    downloadCsvReport(
      `customer_360_${customer.CompanyName.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}_${p.key}.csv`,
      [
        ["Customer 360° Business Intelligence Report"],
        ["Customer", customer.CompanyName], ["Customer ID", customer.id], ["Contact", customer.PersonName || ""],
        ["Email", customer.Email || ""], ["Phone", customer.Phone || ""], ["Status", customer.ActiveStatus],
        ["Segment", health.segment], ["Health Score", `${health.score}/100 (${health.tier})`],
        ["Timeframe", p.label], ["Currency", organization.currency], ["Generated At", new Date().toISOString()], [],
        ["KEY METRICS", "VALUE"],
        ["Billed Revenue", kpis.revenue], ["Estimated Cost", kpis.cost], ["Gross Profit", kpis.grossProfit],
        ["Gross Margin %", `${kpis.grossMarginPct}%`], ["Shipments Sent", kpis.sentShipments],
        ["Shipments Received", kpis.receivedShipments], ["Avg Order Value", kpis.avgOrderValue],
        ["Total Weight (kg)", kpis.totalWeightKg], ["Delivery Rate %", `${kpis.deliveryRatePct}%`],
        ["Total Collected", kpis.totalCollected], ["Collection Rate %", `${kpis.collectionRatePct}%`],
        ["Outstanding Receivable", kpis.outstandingReceivable], ["Credit Balance", kpis.creditBalance],
        ["Credit Limit", kpis.creditLimit], [],
        ["RECENT SENT SHIPMENTS"],
        ["Tracking ID", "Date", "Recipient", "Destination", "Vendor", "Service", "Weight (kg)", "Revenue", "Delivery Status", "Invoice Status"],
        ...records.sentShipments.map((s) => [
          s.trackingId, formatDateShort(s.shipmentDate), s.recipientName, s.destinationName,
          s.vendor, s.serviceMode, s.weight, s.totalCost, s.deliveryStatus, s.invoiceStatus,
        ]),
      ],
      "Customer 360° CSV exported"
    );
  };

  const handlePrintReport = () => {
    if (!data) return;
    const { customer, kpis, health, organization, period: p, aging, insights } = data;
    const cur = organization.currency;
    printEntity360Brief({
      title: `${customer.CompanyName} — Customer 360° Brief`,
      heading: customer.CompanyName,
      subtitleLines: [
        `Customer #${customer.id} · ${customer.PersonName || "—"} · ${customer.Phone || "—"} · ${customer.Email || "—"}`,
        [customer.Address, customer.City, customer.CountryName].filter(Boolean).join(", "),
      ].filter(Boolean),
      rightBadge: `${health.segment} · Health ${health.score}/100 (${health.tier})`,
      rightLines: [`Period: ${p.label}`, `Generated: ${formatDateShort(data.generatedAt)}`],
      kpis: [
        { label: "Billed Revenue", value: formatMoney(kpis.revenue, cur) },
        { label: "Gross Profit", value: `${formatMoney(kpis.grossProfit, cur)} (${kpis.grossMarginPct}%)` },
        { label: "Shipments (Sent / Recv)", value: `${kpis.sentShipments} / ${kpis.receivedShipments}` },
        { label: "Receivable Due", value: formatMoney(kpis.outstandingReceivable, cur) },
        { label: "Total Collected", value: `${formatMoney(kpis.totalCollected, cur)} (${kpis.collectionRatePct}%)` },
        { label: "Avg Order Value", value: formatMoney(kpis.avgOrderValue, cur) },
        { label: "Total Weight", value: `${kpis.totalWeightKg.toFixed(1)} kg` },
        { label: "Overdue AR (>30d)", value: `${formatMoney(aging.overdueAmount, cur)} (${aging.overdueCount})` },
      ],
      bullets: { title: "Executive Insights", items: insights },
      tables: [{
        title: "Recent Shipments",
        headers: ["Tracking #", "Date", "Recipient", "Destination", "Vendor", "Weight", "Revenue", "Status"],
        rows: data.records.sentShipments.slice(0, 20).map((s) => [
          s.trackingId, formatDateShort(s.shipmentDate), s.recipientName, s.destinationName,
          s.vendor, `${s.weight} kg`, formatMoney(s.totalCost, cur), s.deliveryStatus,
        ]),
      }],
    });
  };

  const sourceShipments = useMemo<CustomerShipmentRow[]>(
    () => (data ? (shipmentDirection === "sent" ? data.records.sentShipments : data.records.receivedShipments) : []),
    [data, shipmentDirection]
  );
  const filteredShipments = useMemo(() => {
    const q = shipmentSearch.trim().toLowerCase();
    return sourceShipments.filter((s) =>
      (shipmentStatusFilter === "ALL" || s.deliveryStatus === shipmentStatusFilter) &&
      (!q || [s.trackingId, s.invoiceNumber, getShipmentParty(s), s.destinationName, s.vendor].some((v) => (v || "").toLowerCase().includes(q)))
    );
  }, [sourceShipments, shipmentSearch, shipmentStatusFilter]);
  const availableDeliveryStatuses = useMemo(
    () => Array.from(new Set(sourceShipments.map((s) => s.deliveryStatus).filter(Boolean))).sort(),
    [sourceShipments]
  );
  const filteredInvoices = useMemo(() => {
    if (!data) return [];
    const q = invoiceSearch.trim().toLowerCase();
    return data.records.invoices.filter((inv) => {
      if (invoiceFilter === "OVERDUE" && !inv.isOverdue) return false;
      if (invoiceFilter === "OPEN" && (inv.status === "Cancelled" || inv.dueAmount <= 0.01)) return false;
      if (invoiceFilter === "PAID" && inv.status !== "Paid") return false;
      return !q || [inv.invoiceNumber, inv.trackingNumber, inv.destinationName].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [data, invoiceFilter, invoiceSearch]);
  const filteredRecipients = useMemo(() => {
    if (!data) return [];
    const q = recipientSearch.trim().toLowerCase();
    return !q ? data.recipients : data.recipients.filter((r) => r.name.toLowerCase().includes(q) || r.destinations.some((d) => d.toLowerCase().includes(q)));
  }, [data, recipientSearch]);

  const shipPager = useClientPagination(filteredShipments, `${period}|${shipmentDirection}|${shipmentSearch}|${shipmentStatusFilter}`);
  const invPager = useClientPagination(filteredInvoices, `${period}|${invoiceFilter}|${invoiceSearch}`);
  const payPager = useClientPagination(data?.records.payments ?? [], period);
  const notePager = useClientPagination(data?.records.creditNotes ?? [], period);
  const ledgerPager = useClientPagination(data?.records.transactions ?? [], period);
  const recipientPager = useClientPagination(filteredRecipients, `${period}|${recipientSearch}`);

  if (loading && !data) {
    return <div className={mode === "page" ? "p-2 sm:p-3 max-w-[1600px] mx-auto" : "p-0.5"}><Entity360Skeleton /></div>;
  }
  if (error || !data) {
    return (
      <Entity360Error
        title="Could not load Customer 360° profile"
        message={error || "Customer record not found or inaccessible."}
        onBack={mode === "page" ? () => router.push("/dashboard/customers") : undefined}
        backLabel="Back to Customers"
        onRetry={() => refetch(false)}
      />
    );
  }

  const { customer, organization, health, kpis, deltas, lifetime, aging, insights } = data;
  const currency = organization.currency || "PKR";
  const balanceIsDue = kpis.netBalance < -0.01;
  const balanceIsCredit = kpis.netBalance > 0.01;
  const creditBarColor = kpis.creditUtilizationPct > 100 ? "bg-rose-500" : kpis.creditUtilizationPct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  const visibleInsights = insights.filter((ins) => !HIDDEN_INSIGHTS.has(ins.id));
  const insightGridClass =
    visibleInsights.length === 1 ? "grid-cols-1"
      : visibleInsights.length === 2 ? "grid-cols-1 sm:grid-cols-2"
      : visibleInsights.length === 3 ? "grid-cols-1 md:grid-cols-3"
      : visibleInsights.length === 4 ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3";

  const kpiItems: KpiStripItem[] = [
    { label: "Revenue", right: <DeltaPill value={deltas.revenuePct} />, value: `${currency} ${formatCompact(kpis.revenue)}`, valueTitle: formatMoney(kpis.revenue, currency), subtext: `LTV: ${currency} ${formatCompact(lifetime.totalRevenue)}` },
    { label: "Gross Profit", right: <DeltaPill value={deltas.profitPct} />, value: `${currency} ${formatCompact(kpis.grossProfit)}`, valueTitle: formatMoney(kpis.grossProfit, currency), valueClassName: kpis.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400", subtext: <>Margin: <strong className="tabular-nums">{kpis.grossMarginPct}%</strong></> },
    { label: "Shipments", right: <DeltaPill value={deltas.shipmentsPct} />, value: kpis.sentShipments.toLocaleString(), valueClassName: "text-indigo-600 dark:text-indigo-400", subtext: `${kpis.receivedShipments} recv · ${kpis.deliveryRatePct}% deliv` },
    {
      label: balanceIsCredit ? "Credit Bal" : "Receivable", right: <Wallet className="w-3.5 h-3.5 text-slate-400" />,
      value: balanceIsDue ? `${currency} ${formatCompact(kpis.outstandingReceivable)}` : balanceIsCredit ? `${currency} ${formatCompact(kpis.creditBalance)}` : "Settled",
      valueTitle: formatMoney(kpis.netBalance, currency),
      valueClassName: balanceIsDue ? "text-rose-600 dark:text-rose-400" : balanceIsCredit ? "text-emerald-600 dark:text-emerald-400" : "text-slate-700 dark:text-slate-200",
      subtext: aging.overdueCount > 0 ? `${aging.overdueCount} overdue (${formatCompact(aging.overdueAmount)})` : kpis.creditLimit > 0 ? `${kpis.creditUtilizationPct}% of limit` : "No overdue invoices",
    },
    { label: "Collected", right: <DeltaPill value={deltas.collectedPct} />, value: `${currency} ${formatCompact(kpis.totalCollected)}`, valueTitle: formatMoney(kpis.totalCollected, currency), valueClassName: "text-emerald-600 dark:text-emerald-400", subtext: `${kpis.collectionRatePct}% rate${kpis.avgDaysToPay != null ? ` · ${kpis.avgDaysToPay}d avg` : ""}` },
    { label: "Avg Order", right: <DeltaPill value={deltas.avgOrderValuePct} />, value: `${currency} ${formatCompact(kpis.avgOrderValue)}`, valueTitle: formatMoney(kpis.avgOrderValue, currency), subtext: `${kpis.totalWeightKg.toFixed(1)} kg (${kpis.avgWeightKg.toFixed(1)} avg)` },
  ];

  const shipmentColumns: EntityTableColumn<CustomerShipmentRow>[] = [
    { key: "tracking", header: "Tracking ID", cellClassName: "whitespace-nowrap", render: (s) => <Link href={`/dashboard/shipments/${s.id}`} className="font-bold text-[#0057FF] dark:text-sky-400 hover:underline inline-flex items-center gap-1">{s.trackingId}<ExternalLink className="w-3 h-3 opacity-60" /></Link> },
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap text-slate-600 dark:text-slate-300", render: (s) => formatDateShort(s.shipmentDate) },
    { key: "party", header: shipmentDirection === "sent" ? "Recipient" : "Sender", cellClassName: "font-medium text-slate-900 dark:text-slate-100 max-w-[180px] truncate", render: (s) => getShipmentParty(s) || "—" },
    { key: "dest", header: "Destination", cellClassName: "whitespace-nowrap text-slate-700 dark:text-slate-200", render: (s) => s.destinationName },
    { key: "carrier", header: "Carrier / Mode", cellClassName: "whitespace-nowrap text-slate-600 dark:text-slate-300", render: (s) => <><span className="font-medium">{s.vendor}</span>{s.serviceMode !== "—" && <span className="text-[10px] text-slate-400 block">{s.serviceMode}</span>}</> },
    { key: "weight", header: "Weight", align: "right", cellClassName: "whitespace-nowrap", render: (s) => `${s.weight.toFixed(1)} kg` },
    { key: "amount", header: "Amount", align: "right", cellClassName: "whitespace-nowrap font-bold text-slate-900 dark:text-white", render: (s) => formatMoney(s.totalCost, currency) },
    { key: "delivery", header: "Delivery", cellClassName: "whitespace-nowrap", render: (s) => <StatusBadge kind="delivery" status={s.deliveryStatus} /> },
    { key: "invoice", header: "Invoice", cellClassName: "whitespace-nowrap", render: (s) => <StatusBadge kind="invoice" status={s.invoiceStatus} /> },
  ];

  const invoiceColumns: EntityTableColumn<Customer360Invoice>[] = [
    { key: "num", header: "Invoice #", cellClassName: "font-bold text-[#0057FF] dark:text-sky-400 whitespace-nowrap", render: (inv) => <Link href={`/dashboard/invoices/edit/${inv.id}`} className="hover:underline">#{inv.invoiceNumber}</Link> },
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (inv) => formatDateShort(inv.invoiceDate) },
    { key: "dest", header: "Destination", cellClassName: "whitespace-nowrap", render: (inv) => inv.destinationName },
    { key: "total", header: "Total", align: "right", cellClassName: "font-semibold", render: (inv) => formatMoney(inv.totalAmount, currency) },
    {
      key: "paid", header: "Paid", align: "right", cellClassName: "text-emerald-600 dark:text-emerald-400",
      render: (inv) => {
        const pct = inv.totalAmount > 0 ? Math.min(100, Math.round((inv.paidAmount / inv.totalAmount) * 100)) : 0;
        return <><div>{formatMoney(inv.paidAmount, currency)}</div><div className="w-16 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full ml-auto mt-1 overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} /></div></>;
      },
    },
    { key: "due", header: "Due", align: "right", cellClassName: "font-bold text-rose-600 dark:text-rose-400", render: (inv) => (inv.dueAmount > 0 ? formatMoney(inv.dueAmount, currency) : "—") },
    { key: "profit", header: "Profit", align: "right", cellClassName: "text-slate-700 dark:text-slate-300", render: (inv) => (inv.vendorCost > 0 ? formatMoney(inv.profit, currency) : "—") },
    { key: "status", header: "Status", cellClassName: "whitespace-nowrap", render: (inv) => <StatusBadge kind="invoice" status={inv.status} /> },
    { key: "age", header: "Age", align: "right", cellClassName: "whitespace-nowrap", render: (inv) => <span className={inv.isOverdue ? "font-bold text-rose-600 dark:text-rose-400" : "text-slate-500"}>{inv.ageDays}d</span> },
  ];

  const paymentColumns: EntityTableColumn<Customer360Payment>[] = [
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (p) => formatDateShort(p.date) },
    { key: "ref", header: "Reference", cellClassName: "font-semibold whitespace-nowrap", render: (p) => p.reference || "—" },
    { key: "inv", header: "Invoice", cellClassName: "whitespace-nowrap", render: (p) => (p.invoice ? `#${p.invoice}` : "—") },
    { key: "mode", header: "Mode", cellClassName: "whitespace-nowrap", render: (p) => <Badge variant="outline" className="text-[10px]">{p.mode.replace(/_/g, " ")}</Badge> },
    { key: "desc", header: "Description", cellClassName: "text-slate-600 dark:text-slate-300 max-w-[280px] truncate", render: (p) => p.description || "—" },
    { key: "amt", header: "Amount", align: "right", cellClassName: "font-bold text-emerald-600 dark:text-emerald-400", render: (p) => formatMoney(p.amount, currency) },
  ];

  const noteColumns: EntityTableColumn<Customer360CreditNote>[] = [
    { key: "num", header: "Note #", cellClassName: "font-bold", render: (cn) => cn.creditNoteNumber },
    { key: "type", header: "Type", render: (cn) => <Badge className={`text-[10px] font-bold ${cn.type === "DEBIT" ? "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"}`}>{cn.type}</Badge> },
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (cn) => formatDateShort(cn.date) },
    { key: "desc", header: "Description", cellClassName: "text-slate-600 dark:text-slate-300", render: (cn) => cn.description || "—" },
    { key: "amt", header: "Amount", align: "right", cellClassName: "font-bold", render: (cn) => formatMoney(cn.amount, cn.currency || currency) },
  ];

  const ledgerColumns: EntityTableColumn<Customer360Transaction>[] = [
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (tx) => formatDateShort(tx.createdAt) },
    { key: "type", header: "Type", render: (tx) => <Badge className={`text-[10px] font-bold ${tx.type === "CREDIT" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"}`}>{tx.type}</Badge> },
    { key: "ref", header: "Reference", cellClassName: "whitespace-nowrap font-medium", render: (tx) => tx.reference || tx.invoice || "—" },
    { key: "desc", header: "Description", cellClassName: "text-slate-600 dark:text-slate-300 max-w-[300px] truncate", render: (tx) => tx.description },
    { key: "amt", header: "Amount", align: "right", cellClassName: "font-bold", render: (tx) => formatMoney(tx.amount, currency) },
    { key: "bal", header: "Balance", align: "right", cellClassName: "font-semibold", render: (tx) => formatMoney(tx.newBalance, currency) },
  ];

  const recipientColumns: EntityTableColumn<Customer360Data["recipients"][number]>[] = [
    { key: "name", header: "Recipient / Consignee", cellClassName: "font-bold text-slate-900 dark:text-white", render: (r) => r.name },
    { key: "dest", header: "Destinations", cellClassName: "text-slate-600 dark:text-slate-300", render: (r) => r.destinations.join(", ") || "—" },
    { key: "shpmt", header: "Shipments", align: "right", cellClassName: "font-semibold", render: (r) => r.shipments },
    { key: "wt", header: "Weight", align: "right", render: (r) => `${r.weight.toFixed(1)} kg` },
    { key: "rev", header: "Revenue", align: "right", cellClassName: "font-bold text-emerald-600 dark:text-emerald-400", render: (r) => formatMoney(r.revenue, currency) },
    { key: "last", header: "Last Shipped", align: "right", cellClassName: "whitespace-nowrap text-slate-500", render: (r) => formatDateShort(r.lastShippedAt) },
  ];

  const contactRows = [
    { icon: Building2, label: "Company Name", value: customer.CompanyName },
    { icon: User, label: "Contact Person", value: customer.PersonName },
    { icon: Phone, label: "Phone", value: customer.Phone },
    { icon: Mail, label: "Email", value: customer.Email },
    { icon: Globe, label: "Country", value: customer.CountryName },
    { icon: MapPin, label: "State / City / Zip", value: [customer.State, customer.City, customer.Zip].filter(Boolean).join(", ") },
    { icon: MapPin, label: "Street Address", value: customer.Address, full: true },
  ];

  return (
    <div className={mode === "page" ? "p-2 sm:p-3 lg:p-4 w-full max-w-[1600px] mx-auto space-y-2.5 bg-white dark:bg-zinc-900 min-h-screen" : "space-y-2.5"}>
      <Entity360TopBar
        breadcrumb={`Customer 360° · #${customer.id}`}
        leftButton={
          mode === "page" ? (
            <Button variant="outline" size="sm" onClick={() => router.push("/dashboard/customers")} className={BTN_CLS}>
              <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Customers
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => { onCloseModal?.(); router.push(`/dashboard/customers/${customer.id}`); }} className={BTN_CLS}>
              <ExternalLink className="w-3.5 h-3.5 mr-1" /> Open Full 360° Page
            </Button>
          )
        }
        actions={
          <>
            <SegmentedSwitch size="sm" value={period} onChange={setPeriod} options={PERIOD_OPTIONS} />
            <Button variant="outline" size="sm" onClick={() => refetch(true)} disabled={refreshing} className="h-8 w-8 p-0 rounded-lg" title="Refresh Intelligence">
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv} className={BTN_CLS}><Download className="w-3.5 h-3.5 mr-1" />CSV</Button>
            <Button variant="outline" size="sm" onClick={handlePrintReport} className={BTN_CLS}><Printer className="w-3.5 h-3.5 mr-1" />Print</Button>
            <Link href={`/dashboard/accounts/transactions/customer/${customer.id}`}>
              <Button variant="outline" size="sm" className={BTN_CLS}><Wallet className="w-3.5 h-3.5 mr-1" />Ledger</Button>
            </Link>
            <Link href="/dashboard/add-shipment">
              <Button size="sm" className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white">
                <PlusCircle className="w-3.5 h-3.5 mr-1" /> New Shipment
              </Button>
            </Link>
          </>
        }
      />

      <Entity360Hero
        gradientClassName="bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/70 dark:from-indigo-950/35 dark:via-zinc-900 dark:to-sky-950/25"
        avatarClassName="bg-gradient-to-br from-indigo-600 to-blue-600 font-black text-base sm:text-lg shadow-indigo-500/20"
        avatar={getInitials(customer.CompanyName)}
        healthLabel="Account Health"
        healthScore={health.score}
        healthTier={health.tier}
        titleRow={
          <>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">{customer.CompanyName}</h1>
            <Badge className={`border text-[11px] font-bold ${customer.ActiveStatus === "Active" ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800" : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"}`}>
              {customer.ActiveStatus}
            </Badge>
            <Badge variant="outline" className={`text-[11px] font-bold ${SEGMENT_STYLES[health.segment] || ""}`}><Sparkles className="w-3 h-3 mr-1" />{health.segment}</Badge>
            {kpis.orgRank != null && (
              <Badge variant="secondary" className="text-[11px] font-bold bg-white/90 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700">
                <Award className="w-3 h-3 mr-1 text-amber-500" /> Rank #{kpis.orgRank} of {kpis.orgCustomerCount}
              </Badge>
            )}
          </>
        }
        metaRow={
          <>
            {customer.PersonName && <span className="inline-flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-slate-400" />{customer.PersonName}</span>}
            {customer.Phone && <button type="button" onClick={() => copyToClipboard("Phone", customer.Phone)} className="inline-flex items-center gap-1.5 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"><Phone className="w-3.5 h-3.5 text-slate-400" />{customer.Phone}<Copy className="w-3 h-3 opacity-50" /></button>}
            {customer.Email && <button type="button" onClick={() => copyToClipboard("Email", customer.Email)} className="inline-flex items-center gap-1.5 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"><Mail className="w-3.5 h-3.5 text-slate-400" />{customer.Email}<Copy className="w-3 h-3 opacity-50" /></button>}
            <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" />{[customer.City, customer.CountryName].filter(Boolean).join(", ") || "Location not set"}</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-slate-400" />Last order: <strong className="text-slate-800 dark:text-slate-100">{formatRelativeDays(lifetime.daysSinceLastShipment)}</strong></span>
          </>
        }
        healthDetails={
          <>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              Churn Risk:{" "}
              <span className={health.churnRisk === "Low" ? "text-emerald-600 dark:text-emerald-400" : health.churnRisk === "Medium" ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400"}>
                {health.churnRisk}
              </span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Share: <strong className="tabular-nums">{kpis.revenueSharePct}%</strong> of org rev</p>
            {lifetime.daysSinceLastShipment != null && lifetime.daysSinceLastShipment > 45 && customer.ActiveStatus !== "Inactive" && (
              <span
                className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${lifetime.daysSinceLastShipment > 90 ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800" : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"}`}
                title="Re-engagement outreach recommended to prevent churn to competing forwarders."
              >
                <AlertTriangle className="w-3 h-3 shrink-0" /> No shipments in {lifetime.daysSinceLastShipment}d
              </span>
            )}
            {onEditCustomer && (
              <button type="button" onClick={() => onEditCustomer(customer)} className="block ml-auto mt-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">
                Edit Profile →
              </button>
            )}
          </>
        }
      />

      <Entity360KpiStrip items={kpiItems} />

      <Tabs defaultValue="overview" className="w-full space-y-2.5">
        <div className="overflow-x-auto pb-0.5">
          <TabsList className="h-9 bg-slate-100 dark:bg-zinc-800/80 p-0.5 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 w-max sm:w-auto">
            <TabsTrigger value="overview" className="px-3.5 text-xs font-bold rounded-lg"><BarChart3 className="w-3.5 h-3.5 mr-1.5" />Overview &amp; BI</TabsTrigger>
            <TabsTrigger value="shipments" className="px-3.5 text-xs font-bold rounded-lg"><Truck className="w-3.5 h-3.5 mr-1.5" />Shipments ({kpis.totalShipments})</TabsTrigger>
            <TabsTrigger value="financials" className="px-3.5 text-xs font-bold rounded-lg"><Receipt className="w-3.5 h-3.5 mr-1.5" />Financials &amp; Ledger</TabsTrigger>
            <TabsTrigger value="network" className="px-3.5 text-xs font-bold rounded-lg"><Route className="w-3.5 h-3.5 mr-1.5" />Network &amp; Routes ({kpis.uniqueDestinations})</TabsTrigger>
            <TabsTrigger value="profile" className="px-3.5 text-xs font-bold rounded-lg"><ShieldCheck className="w-3.5 h-3.5 mr-1.5" />Profile &amp; KYC</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="space-y-2.5 mt-0">
          {visibleInsights.length > 0 && (
            <div className={`grid ${insightGridClass} gap-2 items-stretch`}>
              {visibleInsights.map((ins) => {
                const Icon = INSIGHT_ICONS[ins.severity];
                return (
                  <div key={ins.id} className={`h-full rounded-lg border px-2.5 py-2 flex items-start gap-2 ${INSIGHT_STYLES[ins.severity]}`}>
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold truncate">{ins.title}</p>
                        {ins.metric && <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/70 dark:bg-black/25 shrink-0 tabular-nums">{ins.metric}</span>}
                      </div>
                      <p className="text-[11px] opacity-90 mt-0.5 leading-snug">{ins.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            <SectionCard className="xl:col-span-8 h-full" contentClassName="h-full"><RevenueTrendChart data={data.timeSeries} currency={currency} /></SectionCard>
            <HealthScoreDriversCard
              className="xl:col-span-4" score={health.score} factors={health.factors}
              footer={
                <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2"><span className="text-slate-400 block">Order Cadence</span><span className="font-bold text-slate-800 dark:text-slate-100">{lifetime.avgOrderCadenceDays != null ? `Every ${lifetime.avgOrderCadenceDays}d` : "—"}</span></div>
                  <div className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2"><span className="text-slate-400 block">Next Expected</span><span className="font-bold text-slate-800 dark:text-slate-100">{formatDateShort(lifetime.nextExpectedOrderDate)}</span></div>
                </div>
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            <SectionCard className="md:col-span-12 xl:col-span-6 h-full" contentClassName="h-full flex flex-col justify-center"><AgingChart buckets={aging.buckets} currency={currency} /></SectionCard>
            <SectionCard className="md:col-span-6 xl:col-span-3 h-full" contentClassName="h-full"><StatusDonutChart title="Delivery Status Mix" items={data.breakdowns.deliveryStatuses} variant="delivery" currency={currency} /></SectionCard>
            <SectionCard className="md:col-span-6 xl:col-span-3 h-full" contentClassName="h-full"><StatusDonutChart title="Invoice Status Mix" items={data.breakdowns.invoiceStatuses} variant="invoice" currency={currency} /></SectionCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
            <SectionCard className="h-full" contentClassName="h-full flex flex-col justify-between">
              <HorizontalMixBars title="Top Destination Corridors" subtitle="Revenue and weight concentration by country" items={data.breakdowns.destinations} currency={currency} maxItems={5} />
            </SectionCard>
            <SectionCard className="h-full" contentClassName="h-full space-y-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Top Consignees / Recipients</h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{data.recipients.length} total unique recipients</p>
              </div>
              {data.recipients.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">No recipients recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {data.recipients.slice(0, 5).map((r) => (
                    <div key={r.name} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">{r.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.destinations.slice(0, 2).join(", ") || "—"} · Last: {formatDateShort(r.lastShippedAt)}</p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-extrabold text-slate-900 dark:text-white">{currency} {formatCompact(r.revenue)}</p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">{r.shipments} shpmt · {r.weight.toFixed(1)}kg</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="shipments" className="space-y-2.5 mt-0">
          <TableCard
            header={
              <>
                <SegmentedSwitch
                  value={shipmentDirection}
                  onChange={(dir) => { setShipmentDirection(dir); setShipmentStatusFilter("ALL"); }}
                  options={[
                    { key: "sent", activeClassName: "text-blue-600 dark:text-blue-300", label: <><Send className="w-3.5 h-3.5" />Sent ({data.records.sentShipments.length})</> },
                    { key: "received", activeClassName: "text-purple-600 dark:text-purple-300", label: <><Inbox className="w-3.5 h-3.5" />Received ({data.records.receivedShipments.length})</> },
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <SearchField value={shipmentSearch} onChange={setShipmentSearch} placeholder="Search tracking, party, route..." />
                  <select value={shipmentStatusFilter} onChange={(e) => setShipmentStatusFilter(e.target.value)} className="h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-800 dark:text-slate-200">
                    <option value="ALL">All Statuses</option>
                    {availableDeliveryStatuses.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
              </>
            }
          >
            <EntityTable rows={filteredShipments} columns={shipmentColumns} rowKey={(s) => s.id} pager={shipPager} entityName="shipments" emptyContent={<><Package className="w-8 h-8 mx-auto mb-2 opacity-40" />No {shipmentDirection} shipments match your filter.</>} />
          </TableCard>
        </TabsContent>

        <TabsContent value="financials" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { label: "Total Billed", val: formatMoney(kpis.revenue, currency), cls: "text-lg font-black text-slate-900 dark:text-white mt-0.5" },
              { label: "Total Collected", val: formatMoney(kpis.totalCollected, currency), cls: "text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5" },
              { label: "Open Receivable", val: formatMoney(aging.totalOpen, currency), cls: "text-lg font-black text-rose-600 dark:text-rose-400 mt-0.5" },
              { label: "Credit Notes (Cr / Dr)", cls: "text-sm font-extrabold text-slate-900 dark:text-white mt-1", val: <><span className="text-emerald-600">{formatCompact(kpis.creditNotesCredit)}</span>{" / "}<span className="text-rose-600">{formatCompact(kpis.creditNotesDebit)}</span></> },
            ].map((c) => (
              <SectionCard key={c.label} contentClassName="px-3 py-2.5">
                <p className="text-[11px] font-bold uppercase text-slate-500">{c.label}</p>
                <p className={`tabular-nums ${c.cls}`}>{c.val}</p>
              </SectionCard>
            ))}
          </div>

          <TableCard
            header={
              <>
                <SegmentedSwitch
                  value={financialTab} onChange={setFinancialTab}
                  options={[
                    { key: "invoices", label: `Invoices (${data.records.invoices.length})` },
                    { key: "payments", label: `Payments (${data.records.payments.length})` },
                    { key: "notes", label: `Notes (${data.records.creditNotes.length})` },
                    { key: "ledger", label: `Ledger Preview (${data.records.transactions.length})` },
                  ]}
                />
                <div className="flex items-center gap-2">
                  {financialTab === "invoices" && (
                    <>
                      <SearchField value={invoiceSearch} onChange={setInvoiceSearch} placeholder="Search invoice #..." className="w-44 sm:w-56" />
                      <select value={invoiceFilter} onChange={(e) => setInvoiceFilter(e.target.value as typeof invoiceFilter)} className="h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900">
                        <option value="ALL">All</option><option value="OPEN">Open Due</option><option value="OVERDUE">Overdue (&gt;30d)</option><option value="PAID">Paid</option>
                      </select>
                    </>
                  )}
                  <Link href={`/dashboard/accounts/transactions/customer/${customer.id}`}>
                    <Button variant="outline" size="sm" className="h-8 text-xs font-semibold">Open Full Ledger <ExternalLink className="w-3 h-3 ml-1" /></Button>
                  </Link>
                </div>
              </>
            }
          >
            {financialTab === "invoices" && <EntityTable rows={filteredInvoices} columns={invoiceColumns} rowKey={(inv) => inv.id} rowClassName={(inv) => (inv.isOverdue ? "bg-rose-50/30 dark:bg-rose-950/10" : undefined)} pager={invPager} entityName="invoices" emptyContent="No matching invoices found." />}
            {financialTab === "payments" && <EntityTable rows={data.records.payments} columns={paymentColumns} rowKey={(p) => p.id} pager={payPager} entityName="payments" emptyContent="No payments received yet." />}
            {financialTab === "notes" && <EntityTable rows={data.records.creditNotes} columns={noteColumns} rowKey={(cn) => cn.id} pager={notePager} entityName="notes" emptyContent="No credit or debit notes issued." />}
            {financialTab === "ledger" && <EntityTable rows={data.records.transactions} columns={ledgerColumns} rowKey={(tx) => tx.id} pager={ledgerPager} entityName="transactions" emptyContent="No ledger transactions recorded." />}
          </TableCard>
        </TabsContent>

        <TabsContent value="network" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <SectionCard><HorizontalMixBars title="Destination Corridors" subtitle="Full country share breakdown" items={data.breakdowns.destinations} currency={currency} maxItems={10} /></SectionCard>
            <SectionCard contentClassName="space-y-2">
              <div><h4 className="text-sm font-bold text-slate-900 dark:text-white">Carrier / Vendor Utilization</h4><p className="text-[11px] text-slate-500 dark:text-slate-400">Revenue shipped by carrier partner</p></div>
              <VendorBarChart items={data.breakdowns.vendors} currency={currency} />
            </SectionCard>
            <SectionCard><HorizontalMixBars title="Service Modes" subtitle="Express, economy, air, or sea preference" items={data.breakdowns.serviceModes} currency={currency} maxItems={6} /></SectionCard>
            <SectionCard>
              <HorizontalMixBars title="Packaging & Payment Mode Mix" subtitle="Operational packaging types used" items={data.breakdowns.packagingTypes} currency={currency} maxItems={6} />
              {data.breakdowns.paymentModes.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-zinc-800">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Preferred Payment Channels</p>
                  <div className="flex flex-wrap gap-2">
                    {data.breakdowns.paymentModes.map((pm) => <Badge key={pm.key} variant="secondary" className="text-[11px] font-semibold"><CreditCard className="w-3 h-3 mr-1" />{pm.label}: {pm.sharePct.toFixed(0)}%</Badge>)}
                  </div>
                </div>
              )}
            </SectionCard>
          </div>
          <TableCard
            header={
              <>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5"><Users className="w-4 h-4 text-indigo-600" />Recipients Directory ({filteredRecipients.length})</h4>
                <SearchField value={recipientSearch} onChange={setRecipientSearch} placeholder="Search recipient or country..." />
              </>
            }
          >
            <EntityTable rows={filteredRecipients} columns={recipientColumns} rowKey={(r) => r.name} pager={recipientPager} entityName="recipients" emptyContent="No recipients match your search." />
          </TableCard>
        </TabsContent>

        <TabsContent value="profile" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
            <SectionCard className="lg:col-span-2" contentClassName="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><Building2 className="w-4 h-4 text-indigo-600" />Contact &amp; Billing Address</h4>
                {onEditCustomer && <Button size="sm" variant="outline" onClick={() => onEditCustomer(customer)} className="h-7 text-xs font-semibold">Edit Details</Button>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                {contactRows.map((row) => (
                  <div key={row.label} className={`${row.full ? "sm:col-span-2 " : ""}rounded-lg border border-slate-100 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 px-3 py-2 flex items-start justify-between gap-2`}>
                    <div className="flex items-start gap-2.5 min-w-0">
                      <row.icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{row.label}</p>
                        <p className={`text-xs sm:text-sm font-semibold text-slate-900 dark:text-white mt-0.5 ${row.full ? "" : "truncate"}`}>{row.value || "Not specified"}</p>
                      </div>
                    </div>
                    {row.value && <button type="button" onClick={() => copyToClipboard(row.label, row.value)} className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0" title={`Copy ${row.label}`}><Copy className="w-3.5 h-3.5" /></button>}
                  </div>
                ))}
              </div>
            </SectionCard>

            <div className="space-y-2.5">
              <SectionCard contentClassName="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><FileText className="w-4 h-4 text-blue-600" />KYC &amp; Documents</h4>
                  <Badge className={`text-[10px] font-bold ${DOC_HEALTH_BADGE[customer.documentHealth.status] || "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-slate-300"}`}>{customer.documentHealth.label}</Badge>
                </div>
                <KeyValueRows rows={[["Document Type", customer.DocumentType || "—"], ["Document Number", customer.DocumentNumber || "—"], ["Expiry Date", customer.DocumentExpiry ? formatDateShort(customer.DocumentExpiry) : "—"]]} />
              </SectionCard>

              <SectionCard contentClassName="space-y-2">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2"><CreditCard className="w-4 h-4 text-emerald-600" />Credit Facility</h4>
                <KeyValueRows rows={[
                  ["Credit Limit", kpis.creditLimit > 0 ? formatMoney(kpis.creditLimit, currency) : "Unlimited / Not Set", "font-bold"],
                  ["Current Receivable", formatMoney(kpis.outstandingReceivable, currency), "font-bold text-rose-600 dark:text-rose-400"],
                ]} />
                {kpis.creditLimit > 0 && (
                  <>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden mt-1">
                      <div className={`h-full rounded-full ${creditBarColor}`} style={{ width: `${Math.min(100, Math.max(2, kpis.creditUtilizationPct))}%` }} />
                    </div>
                    <p className="text-[11px] text-slate-500 text-right tabular-nums">{kpis.creditUtilizationPct.toFixed(1)}% utilized</p>
                  </>
                )}
              </SectionCard>

              <SectionCard contentClassName="space-y-1.5">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1"><Calendar className="w-4 h-4 text-violet-600" />Relationship Lifecycle</h4>
                <KeyValueRows rows={[
                  ["Onboarded", formatDateShort(customer.createdAt)],
                  ["First Shipment", formatDateShort(lifetime.firstShipmentDate)],
                  ["Last Shipment", formatDateShort(lifetime.lastShipmentDate)],
                  ["Last Payment", lifetime.lastPaymentDate ? `${formatCompact(lifetime.lastPaymentAmount || 0)} · ${formatDateShort(lifetime.lastPaymentDate)}` : "—"],
                  ["Total Lifetime Orders", `${lifetime.totalSentShipments} sent / ${lifetime.totalReceivedShipments} recv`, "font-bold"],
                ]} />
              </SectionCard>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
