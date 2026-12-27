"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Building2, Calendar, CheckCircle2, ChevronRight,
  Circle, CircleDot, Clock, Copy, CreditCard, Download, Edit, ExternalLink, FileText, Globe, Link2,
  Mail, MapPin, Package, Phone, Printer, Receipt, RefreshCw, Route, Scale, Send, Tag, Truck, User,
  Users, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TRACKING_MILESTONES, type ChargeComponent, type ParsedPackage } from "@/lib/shipments/shipment360";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";
const ChartBoxSkeleton = ({ heightClass = "h-[210px]" }: { heightClass?: string }) => (
  <div className={`w-full ${heightClass} rounded-lg bg-slate-100/80 dark:bg-zinc-800/50 animate-pulse`} />
);

const UnitEconomicsChart = dynamic(
  () => import("./Shipment360Charts").then((m) => m.UnitEconomicsChart),
  { ssr: false, loading: () => <ChartBoxSkeleton heightClass="h-[220px]" /> }
);
const BenchmarkCompareChart = dynamic(
  () => import("./Shipment360Charts").then((m) => m.BenchmarkCompareChart),
  { ssr: false, loading: () => <ChartBoxSkeleton heightClass="h-[220px]" /> }
);
const ChargeBreakdownDonut = dynamic(
  () => import("./Shipment360Charts").then((m) => m.ChargeBreakdownDonut),
  { ssr: false, loading: () => <ChartBoxSkeleton heightClass="h-[220px]" /> }
);
const LaneTrendChart = dynamic(
  () => import("./Shipment360Charts").then((m) => m.LaneTrendChart),
  { ssr: false, loading: () => <ChartBoxSkeleton heightClass="h-[220px]" /> }
);
import {
  type Shipment360Data, type Shipment360Invoice, type Shipment360Note, type Shipment360Payment,
  type Shipment360Related, formatDateShort, formatDateTime, formatDwellHours, formatMoney,
} from "./shipment360Types";
import {
  DeltaPill, Entity360Error, Entity360Hero, Entity360KpiStrip, Entity360Skeleton, Entity360TopBar,
  EntityTable, type EntityTableColumn, HealthScoreDriversCard, KeyValueRows, type KpiStripItem,
  SearchField, SectionCard, StatusBadge, TableCard, useClientPagination, useEntity360Fetch,
} from "@/components/shared/entity360/primitives";
import { copyToClipboard, downloadCsvReport, printEntity360Brief } from "@/components/shared/entity360/utils";

interface Shipment360ViewProps { shipmentId: number; }

const BTN_CLS = "h-8 px-2.5 text-xs font-semibold rounded-lg";

function InvoiceLedgerCard({ eyebrow, eyebrowClass, invoice, currency, barClass, editLabel, emptyLabel, payLabel, onPay }: {
  eyebrow: string; eyebrowClass: string; invoice: Shipment360Invoice | null; currency: string;
  barClass: string; editLabel: string; emptyLabel: string; payLabel: string; onPay: () => void;
}) {
  return (
    <SectionCard contentClassName="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <p className={`text-[10px] font-bold uppercase ${eyebrowClass}`}>{eyebrow}</p>
          <h4 className="text-sm font-extrabold">{invoice ? `#${invoice.invoiceNumber}` : "Not Generated"}</h4>
        </div>
        {invoice && <StatusBadge kind="invoice" status={invoice.status} />}
      </div>
      {invoice ? (
        <>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {[
              ["Total", formatMoney(invoice.totalAmount, currency), ""],
              ["Paid", formatMoney(invoice.paidAmount, currency), "text-emerald-600"],
              ["Due", formatMoney(invoice.dueAmount, currency), "text-rose-600"],
            ].map(([l, v, c]) => (
              <div key={l}><span className="text-[10px] text-slate-400 block">{l}</span><span className={`font-bold tabular-nums ${c}`}>{v}</span></div>
            ))}
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div className={`h-full ${barClass} rounded-full`} style={{ width: `${invoice.paymentPct}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Link href={`/dashboard/invoices/edit/${invoice.id}`} className="text-xs font-semibold text-[#0057FF] hover:underline">{editLabel}</Link>
            {invoice.dueAmount > 0.01 && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onPay}>{payLabel}</Button>}
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400">{emptyLabel}</p>
      )}
    </SectionCard>
  );
}

export default function Shipment360View({ shipmentId }: Shipment360ViewProps) {
  const router = useRouter();
  const { data, loading, refreshing, error, refetch } = useEntity360Fetch<Shipment360Data>(
    shipmentId > 0 ? `/api/shipments/${shipmentId}/360` : null,
    "Failed to load Shipment 360° profile"
  );

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string>("In Transit");
  const [updateTimestamp, setUpdateTimestamp] = useState(() => toDatetimeLocalValue(new Date()));
  const [updateLocation, setUpdateLocation] = useState("");
  const [updateDescription, setUpdateDescription] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [syncingCarrier, setSyncingCarrier] = useState(false);
  const [relatedSearch, setRelatedSearch] = useState("");

  const handleSyncCarrier = async () => {
    setSyncingCarrier(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentId}/sync-carrier`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json?.error || "Failed to sync from carrier");
      toast.success(
        json.addedEvents > 0
          ? `Synced ${json.addedEvents} new ${json.carrierName || "carrier"} event(s) — ${json.latestStatus}`
          : `Already up to date (${json.latestStatus})`
      );
      await refetch(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Carrier sync failed");
    } finally {
      setSyncingCarrier(false);
    }
  };

  const handleCopyTrackingLink = async () => {
    setCopyingLink(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentId}/tracking-link`);
      const json = await res.json();
      if (!res.ok || !json?.url) throw new Error(json?.error || "Unable to generate tracking link");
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
      const iso = updateTimestamp ? parseDateInputAsLocalDate(updateTimestamp).toISOString() : new Date().toISOString();
      const res = await fetch(`/api/shipments/${shipmentId}/tracking-status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: updateStatus, timestamp: iso, location: updateLocation.trim(), description: updateDescription.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error || "Failed to update tracking status");
      toast.success(`Tracking updated to ${updateStatus}`);
      setUpdateLocation(""); setUpdateDescription(""); setUpdateTimestamp(toDatetimeLocalValue(new Date()));
      await refetch(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingStatus(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const { shipment, kpis, health, organization, charges, packages } = data;
    downloadCsvReport(
      `shipment_360_${(shipment.trackingId || String(shipment.id)).replace(/[^a-z0-9]+/gi, "_")}.csv`,
      [
        ["Shipment 360° Business Intelligence Report"],
        ["Tracking ID", shipment.trackingId], ["Invoice #", shipment.invoiceNumber || ""], ["Reference #", shipment.referenceNumber],
        ["Sender", shipment.senderName], ["Recipient", shipment.recipientName], ["Destination", shipment.destinationName],
        ["Carrier / Vendor", shipment.vendor], ["Service Mode", shipment.serviceMode], ["Status", shipment.trackingStatus],
        ["Invoice Status", shipment.invoiceStatus], ["Health Score", `${health.score}/100 (${health.tier})`], ["Currency", organization.currency], [],
        ["METRIC", "VALUE"],
        ["Billed Revenue", kpis.revenue], ["Vendor Cost", kpis.vendorCost], ["Gross Profit", kpis.grossProfit],
        ["Gross Margin %", `${kpis.grossMarginPct}%`], ["Actual Weight (kg)", kpis.actualWeightKg],
        ["Volumetric Weight (kg)", kpis.volumetricWeightKg], ["Chargeable Weight (kg)", kpis.chargeableWeightKg],
        ["Total CBM", kpis.totalCbm], ["Revenue / kg", kpis.revPerKg], ["Cost / kg", kpis.costPerKg], [],
        ["CHARGE BREAKDOWN"], ["Charge", "Amount", "Share %"],
        ...charges.map((c) => [c.label, c.amount, `${c.sharePct}%`]), [],
        ["PACKAGES"], ["#", "Description", "Qty", "Weight (kg)", "L x W x H", "Vol Weight", "CBM", "Declared Value (USD)"],
        ...packages.map((p) => [p.index, p.description, p.quantity, p.weight, `${p.length} x ${p.width} x ${p.height}`, p.volWeight, p.cbm, p.declaredValue]),
      ],
      "Shipment 360° CSV exported"
    );
  };

  const handlePrintBrief = () => {
    if (!data) return;
    const { shipment, kpis, health, organization, charges, packages } = data;
    const cur = organization.currency;
    printEntity360Brief({
      title: `Shipment #${shipment.trackingId} — 360° Brief`,
      heading: `Tracking #${shipment.trackingId}`,
      subtitleLines: [
        `${shipment.senderName} → ${shipment.recipientName} (${shipment.destinationName})`,
        `Carrier: ${shipment.vendor} · Mode: ${shipment.serviceMode} · Invoice: #${shipment.invoiceNumber || "N/A"}`,
      ],
      rightBadge: `${shipment.trackingStatus} · Health ${health.score}/100`,
      rightLines: [`Shipped: ${formatDateShort(shipment.shipmentDate)}`, `Generated: ${formatDateShort(data.generatedAt)}`],
      kpis: [
        { label: "Billed Revenue", value: formatMoney(kpis.revenue, cur) },
        { label: "Vendor Cost", value: formatMoney(kpis.vendorCost, cur) },
        { label: "Gross Profit", value: `${formatMoney(kpis.grossProfit, cur)} (${kpis.grossMarginPct}%)` },
        { label: "Chargeable Wt", value: `${kpis.chargeableWeightKg} kg` },
      ],
      tables: [
        { title: "Charge Breakdown", headers: ["Component", "Amount", "Share"], rows: charges.map((c) => [c.label, formatMoney(c.amount, cur), `${c.sharePct}%`]) },
        { title: `Packages (${packages.length})`, headers: ["#", "Description", "Qty", "Actual Wt", "Dims (cm)", "Vol Wt", "CBM"], rows: packages.map((p) => [p.index, p.description, p.quantity, `${p.weight} kg`, `${p.length}×${p.width}×${p.height}`, `${p.volWeight} kg`, p.cbm]) },
      ],
    });
  };

  const filteredRelated = useMemo(() => {
    if (!data) return [];
    const q = relatedSearch.trim().toLowerCase();
    return !q ? data.relatedShipments : data.relatedShipments.filter((r) => [r.trackingId, r.senderName, r.recipientName, r.vendor].some((v) => v.toLowerCase().includes(q)));
  }, [data, relatedSearch]);

  const payPager = useClientPagination(data?.payments ?? [], String(shipmentId));
  const relatedPager = useClientPagination(filteredRelated, `${shipmentId}|${relatedSearch}`);

  if (loading && !data) return <Entity360Skeleton className="p-2 sm:p-3 lg:p-4 max-w-[1600px] mx-auto" />;
  if (error || !data) {
    return (
      <Entity360Error
        title="Could not load Shipment 360° profile"
        message={error || "Shipment not found."}
        onBack={() => router.push("/dashboard/shipments")}
        backLabel="Back to Shipments"
        onRetry={() => refetch(false)}
      />
    );
  }

  const { shipment, health, kpis, deltas, organization, invoices, parties, benchmarks } = data;
  const currency = organization.currency || "PKR";
  const receiptInvoiceId = invoices.customer?.id ?? invoices.vendor?.id ?? null;

  const kpiItems: KpiStripItem[] = [
    {
      label: "Revenue", right: <DeltaPill value={deltas.vsCustomerCostPct} />,
      value: formatMoney(kpis.revenue, currency), valueTitle: formatMoney(kpis.revenue, currency),
      subtext: benchmarks.customer.sampleSize > 0 ? `Cust avg ${formatMoney(benchmarks.customer.avgCost, currency)}` : `${kpis.totalPieces} pc`,
      subtextTitle: benchmarks.customer.sampleSize > 0 ? `Cust avg ${formatMoney(benchmarks.customer.avgCost, currency)}` : undefined,
    },
    {
      label: "Vendor Cost", right: <Truck className="w-3.5 h-3.5 text-slate-400" />,
      value: kpis.vendorCost > 0 ? formatMoney(kpis.vendorCost, currency) : "Not set",
      valueTitle: formatMoney(kpis.vendorCost, currency), valueClassName: "text-orange-600 dark:text-orange-400",
      subtext: kpis.costPerKg > 0 ? `${formatMoney(kpis.costPerKg, currency)}/kg` : "Link vendor bill",
    },
    {
      label: "Gross Profit", right: <DeltaPill value={deltas.vsLaneMarginPct} suffix="pt" />,
      value: kpis.vendorCost > 0 ? formatMoney(kpis.grossProfit, currency) : "—", valueTitle: formatMoney(kpis.grossProfit, currency),
      valueClassName: kpis.vendorCost === 0 ? "text-slate-400" : kpis.grossProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
      subtext: <>Margin: <strong className="tabular-nums">{kpis.vendorCost > 0 ? `${kpis.grossMarginPct}%` : "—"}</strong></>,
    },
    { label: "Chargeable", right: <Scale className="w-3.5 h-3.5 text-slate-400" />, value: `${kpis.chargeableWeightKg} kg`, valueClassName: "text-indigo-600 dark:text-indigo-400", subtext: `Act ${kpis.actualWeightKg} · Vol ${kpis.volumetricWeightKg} kg` },
    {
      label: "Yield / kg", right: <DeltaPill value={deltas.vsLaneRevPerKgPct} />,
      value: kpis.revPerKg > 0 ? formatMoney(kpis.revPerKg, currency) : "—", valueTitle: kpis.revPerKg > 0 ? formatMoney(kpis.revPerKg, currency) : undefined,
      subtext: benchmarks.lane.avgRevPerKg > 0 ? `Lane avg ${formatMoney(benchmarks.lane.avgRevPerKg, currency)}` : `${kpis.totalCbm} CBM`,
      subtextTitle: benchmarks.lane.avgRevPerKg > 0 ? `Lane avg ${formatMoney(benchmarks.lane.avgRevPerKg, currency)}` : undefined,
    },
    { label: "Payment", right: <Wallet className="w-3.5 h-3.5 text-slate-400" />, value: `${kpis.customerPaymentPct}%`, valueClassName: "text-emerald-600 dark:text-emerald-400", subtext: `Due: ${formatMoney(kpis.customerDueAmount, currency)}`, subtextTitle: `Due: ${formatMoney(kpis.customerDueAmount, currency)}` },
  ];

  const chargeColumns: EntityTableColumn<ChargeComponent>[] = [
    { key: "label", header: "Component", cellClassName: "font-medium", render: (c) => c.label },
    { key: "share", header: "Share", align: "right", cellClassName: "text-slate-500", render: (c) => `${c.sharePct.toFixed(1)}%` },
    { key: "amount", header: "Amount", align: "right", cellClassName: "font-bold", render: (c) => formatMoney(c.amount, currency) },
  ];

  const paymentColumns: EntityTableColumn<Shipment360Payment>[] = [
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (p) => formatDateShort(p.date) },
    { key: "type", header: "Type", render: (p) => <Badge className={`text-[10px] font-bold ${p.transactionType === "INCOME" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>{p.transactionType}</Badge> },
    { key: "ref", header: "Reference", cellClassName: "font-medium whitespace-nowrap", render: (p) => p.reference || "—" },
    { key: "inv", header: "Invoice", cellClassName: "whitespace-nowrap", render: (p) => (p.invoice ? `#${p.invoice}` : "—") },
    { key: "mode", header: "Mode", cellClassName: "whitespace-nowrap", render: (p) => p.mode },
    { key: "amt", header: "Amount", align: "right", cellClassName: "font-bold", render: (p) => formatMoney(p.amount, currency) },
  ];

  const noteColumns: EntityTableColumn<Shipment360Note>[] = [
    { key: "num", header: "Number", cellClassName: "font-bold", render: (n) => n.number },
    { key: "kind", header: "Kind", render: (n) => (n.kind === "CREDIT_NOTE" ? "Credit Note" : "Debit Note") },
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (n) => formatDateShort(n.date) },
    { key: "desc", header: "Description", cellClassName: "text-slate-600 dark:text-slate-300", render: (n) => n.description || "—" },
    { key: "amt", header: "Amount", align: "right", cellClassName: "font-bold", render: (n) => formatMoney(n.amount, n.currency) },
  ];

  const packageColumns: EntityTableColumn<ParsedPackage>[] = [
    { key: "idx", header: "#", cellClassName: "font-bold text-slate-500", render: (p) => p.index },
    { key: "desc", header: "Description", cellClassName: "font-medium max-w-[240px] truncate", render: (p) => p.description },
    { key: "qty", header: "Qty", align: "right", render: (p) => p.quantity },
    { key: "wt", header: "Weight", align: "right", render: (p) => `${p.weight} kg` },
    { key: "dims", header: "Dimensions (cm)", align: "right", cellClassName: "whitespace-nowrap", render: (p) => (p.length || p.width || p.height ? `${p.length} × ${p.width} × ${p.height}` : "—") },
    { key: "vol", header: "Vol Wt", align: "right", render: (p) => `${p.volWeight} kg` },
    { key: "cbm", header: "CBM", align: "right", render: (p) => p.cbm },
    { key: "decl", header: "Declared", align: "right", render: (p) => (p.declaredValue > 0 ? formatMoney(p.declaredValue, "USD") : "—") },
    { key: "hs", header: "HS Code", render: (p) => p.hsCode || "—" },
  ];

  const relatedColumns: EntityTableColumn<Shipment360Related>[] = [
    { key: "tid", header: "Tracking ID", cellClassName: "whitespace-nowrap", render: (r) => <Link href={`/dashboard/shipments/${r.id}`} className="font-bold text-[#0057FF] hover:underline inline-flex items-center gap-1">{r.trackingId}<ExternalLink className="w-3 h-3 opacity-60" /></Link> },
    { key: "date", header: "Date", cellClassName: "whitespace-nowrap", render: (r) => formatDateShort(r.shipmentDate) },
    { key: "sender", header: "Sender", cellClassName: "truncate max-w-[160px]", render: (r) => r.senderName },
    { key: "recip", header: "Recipient", cellClassName: "truncate max-w-[160px]", render: (r) => r.recipientName },
    { key: "vendor", header: "Carrier", cellClassName: "whitespace-nowrap", render: (r) => r.vendor },
    { key: "wt", header: "Weight", align: "right", render: (r) => `${r.weight} kg` },
    { key: "rev", header: "Revenue", align: "right", cellClassName: "font-bold", render: (r) => formatMoney(r.totalCost, currency) },
    { key: "st", header: "Status", cellClassName: "whitespace-nowrap", render: (r) => <StatusBadge kind="delivery" status={r.deliveryStatus} /> },
  ];

  return (
    <div className="p-2 sm:p-3 lg:p-4 w-full max-w-[1600px] mx-auto space-y-2.5 bg-white dark:bg-zinc-900 min-h-screen">
      <Entity360TopBar
        breadcrumb={`Shipment 360° · #${shipment.trackingId}`}
        leftButton={<Button variant="outline" size="sm" onClick={() => router.push("/dashboard/shipments")} className={BTN_CLS}><ArrowLeft className="w-3.5 h-3.5 mr-1" />Shipments</Button>}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleCopyTrackingLink} disabled={copyingLink} className={BTN_CLS} title="Copy public tracking link"><Link2 className="w-3.5 h-3.5 mr-1" />{copyingLink ? "Copying..." : "Share Link"}</Button>
            <Link href={`/dashboard/shipment-invoice/${shipment.id}`}><Button variant="outline" size="sm" className={BTN_CLS}><FileText className="w-3.5 h-3.5 mr-1" />Invoice</Button></Link>
            {receiptInvoiceId && <Link href={`/dashboard/receipt/${receiptInvoiceId}`}><Button variant="outline" size="sm" className={BTN_CLS}><Receipt className="w-3.5 h-3.5 mr-1" />Receipt</Button></Link>}
            <Button variant="outline" size="sm" onClick={() => router.push(`/dashboard/add-shipment?id=${shipment.id}`)} className={BTN_CLS}><Edit className="w-3.5 h-3.5 mr-1" />Edit</Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv} className={BTN_CLS}><Download className="w-3.5 h-3.5 mr-1" />CSV</Button>
            <Button variant="outline" size="sm" onClick={handlePrintBrief} className={BTN_CLS}><Printer className="w-3.5 h-3.5 mr-1" />Print</Button>
            <Button variant="outline" size="sm" onClick={() => refetch(true)} disabled={refreshing} className="h-8 w-8 p-0 rounded-lg" title="Refresh"><RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} /></Button>
            {(invoices.customer || invoices.vendor) && (
              <Button size="sm" onClick={() => setShowPaymentModal(true)} className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white">
                <CreditCard className="w-3.5 h-3.5 mr-1" /> Pay
              </Button>
            )}
          </>
        }
      />

      <Entity360Hero
        gradientClassName="bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/70 dark:from-sky-950/30 dark:via-zinc-900 dark:to-indigo-950/30"
        avatarClassName="bg-gradient-to-br from-blue-600 to-indigo-600"
        avatar={<Package className="w-5 h-5 sm:w-6 sm:h-6" />}
        healthLabel="Shipment Health"
        healthScore={health.score}
        healthTier={health.tier}
        titleRow={
          <>
            <button type="button" onClick={() => copyToClipboard("Tracking ID", shipment.trackingId)} className="inline-flex items-center gap-1.5 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer">
              #{shipment.trackingId} <Copy className="w-3.5 h-3.5 opacity-50" />
            </button>
            <StatusBadge kind="delivery" status={shipment.trackingStatus} className="text-[11px]" />
            <StatusBadge kind="invoice" status={shipment.invoiceStatus} prefix="Invoice: " className="text-[11px]" />
            {shipment.manualRate && <Badge variant="outline" className="text-[10px] font-bold border-violet-300 text-violet-700 dark:text-violet-300">Manual Rate</Badge>}
          </>
        }
        metaRow={
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              {parties.customer ? <Link href={`/dashboard/customers/${parties.customer.id}`} className="hover:text-[#0057FF] hover:underline">{shipment.senderName}</Link> : shipment.senderName}
              <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />
              <span>{shipment.recipientName}</span>
              <span className="text-slate-400 font-normal">({shipment.destinationName})</span>
            </span>
            <span className="inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5 text-slate-400" />{shipment.vendor} · {shipment.serviceMode}</span>
            <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-slate-400" />{formatDateShort(shipment.shipmentDate)}</span>
            {shipment.invoiceNumber && <span className="inline-flex items-center gap-1 tabular-nums"><Tag className="w-3.5 h-3.5 text-slate-400" />Inv #{shipment.invoiceNumber}</span>}
          </>
        }
        healthDetails={
          <>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              {health.isDelivered ? (kpis.transitDays != null ? `Delivered in ${kpis.transitDays}d` : "Delivered") : `Elapsed: ${health.ageDays}d`}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Density: <strong>{kpis.densityLabel}</strong></p>
            {(health.isDelayed || health.isException) && (
              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {health.isException ? shipment.trackingStatus : `Delayed (${health.ageDays}d)`}
              </span>
            )}
          </>
        }
      />

      <Entity360KpiStrip items={kpiItems} compactValue />

      <Tabs defaultValue="overview" className="w-full space-y-2.5">
        <TabsList className="w-full h-auto grid grid-cols-2 sm:grid-cols-5 bg-slate-100 dark:bg-zinc-800/80 p-1 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 gap-1">
          <TabsTrigger value="overview" className="w-full h-8 px-2 text-xs font-bold rounded-md"><BarChart3 className="w-3.5 h-3.5 mr-1.5 shrink-0" /><span className="truncate">Overview &amp; BI</span></TabsTrigger>
          <TabsTrigger value="tracking" className="w-full h-8 px-2 text-xs font-bold rounded-md"><Clock className="w-3.5 h-3.5 mr-1.5 shrink-0" /><span className="truncate">Tracking &amp; SLA ({data.trackingHistory.length})</span></TabsTrigger>
          <TabsTrigger value="financials" className="w-full h-8 px-2 text-xs font-bold rounded-md"><Receipt className="w-3.5 h-3.5 mr-1.5 shrink-0" /><span className="truncate">Financials &amp; Margin</span></TabsTrigger>
          <TabsTrigger value="packages" className="w-full h-8 px-2 text-xs font-bold rounded-md"><Package className="w-3.5 h-3.5 mr-1.5 shrink-0" /><span className="truncate">Packages ({data.packages.length})</span></TabsTrigger>
          <TabsTrigger value="parties" className="w-full h-8 px-2 text-xs font-bold rounded-md col-span-2 sm:col-span-1"><Route className="w-3.5 h-3.5 mr-1.5 shrink-0" /><span className="truncate">Parties &amp; Corridor ({data.relatedShipments.length})</span></TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
            <SectionCard className="h-full" contentClassName="h-full"><UnitEconomicsChart revenue={kpis.revenue} vendorCost={kpis.vendorCost} grossProfit={kpis.grossProfit} discount={kpis.discount} currency={currency} /></SectionCard>
            <HealthScoreDriversCard score={health.score} factors={health.factors} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
            <SectionCard className="h-full" contentClassName="h-full"><BenchmarkCompareChart currentCost={kpis.revenue} currentRevPerKg={kpis.revPerKg} lane={benchmarks.lane} customer={benchmarks.customer} vendor={benchmarks.vendor} currency={currency} /></SectionCard>
            <SectionCard className="h-full" contentClassName="h-full"><ChargeBreakdownDonut charges={data.charges} currency={currency} /></SectionCard>
            <SectionCard className="h-full" contentClassName="h-full flex flex-col">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Transit Progress</h4>
              <div className="space-y-1 flex-1 flex flex-col justify-center">
                {data.milestones.map((m) => (
                  <div key={m.status} className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs ${m.state === "current" ? "bg-indigo-600 text-white font-bold" : m.state === "completed" ? "text-slate-700 dark:text-slate-200 font-medium" : "text-slate-400 dark:text-slate-500"}`}>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      {m.state === "current" ? <CircleDot className="w-3.5 h-3.5 shrink-0" /> : m.state === "completed" ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <Circle className="w-3.5 h-3.5 opacity-50 shrink-0" />}
                      <span className="truncate">{m.status}</span>
                    </span>
                    {m.dwellHoursFromPrev != null && <span className={`text-[10px] tabular-nums shrink-0 ${m.state === "current" ? "text-indigo-100" : "text-slate-400"}`}>+{formatDwellHours(m.dwellHoursFromPrev)}</span>}
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-stretch">
            <SectionCard className="h-full" contentClassName="h-full"><LaneTrendChart data={data.laneTrend} destinationName={shipment.destinationName} currency={currency} /></SectionCard>
            <SectionCard className="h-full" contentClassName="h-full flex flex-col justify-between space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded-lg border border-slate-200/70 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-2.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400"><Send className="w-3 h-3" />Sender / Shipper</span>
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {parties.customer ? <Link href={`/dashboard/customers/${parties.customer.id}`} className="hover:underline text-[#0057FF] dark:text-sky-400">{shipment.senderName}</Link> : shipment.senderName}
                  </p>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{shipment.senderAddress || "—"}</p>
                </div>
                <div className="rounded-lg border border-slate-200/70 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/50 p-2.5 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400"><MapPin className="w-3 h-3" />Recipient / Consignee</span>
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{shipment.recipientName}</p>
                  <p className="text-[11px] text-slate-500 line-clamp-2">{shipment.recipientAddress || shipment.destinationName}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-zinc-800">
                {[["Mode", shipment.shippingMode], ["Packaging", shipment.packaging], ["Declared", kpis.declaredValue > 0 ? formatMoney(kpis.declaredValue, "USD") : "—"], ["Lane Avg Transit", benchmarks.lane.avgTransitDays != null ? `${benchmarks.lane.avgTransitDays}d` : "—"]].map(([lbl, val]) => (
                  <div key={lbl} className="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">{lbl}</span>
                    <span className="font-bold tabular-nums truncate block">{val}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="tracking" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            <SectionCard className="xl:col-span-8" contentClassName="p-3 sm:p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Checkpoint Timeline &amp; Dwell Times</h4>
                  <p className="text-[11px] text-slate-500">Elapsed: {health.elapsedDays}d{benchmarks.lane.avgTransitDays != null ? ` · Lane avg: ${benchmarks.lane.avgTransitDays}d` : ""}</p>
                </div>
                <StatusBadge kind="delivery" status={shipment.trackingStatus} className="text-[11px]" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                {data.milestones.map((m) => (
                  <div key={m.status} className={`rounded-lg border px-2 py-1.5 text-center ${m.state === "current" ? "bg-indigo-600 text-white border-indigo-600" : m.state === "completed" ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800" : "bg-slate-50 text-slate-400 border-slate-200 dark:bg-zinc-900 dark:border-zinc-800"}`}>
                    <p className="text-[10px] font-bold truncate">{m.status}</p>
                    <p className={`text-[9px] mt-0.5 tabular-nums ${m.state === "current" ? "text-indigo-100" : "opacity-80"}`}>{m.timestamp ? formatDateShort(m.timestamp) : "Pending"}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
                {[...data.trackingHistory].reverse().map((ev, idx) => (
                  <div key={`${ev.timestamp}-${idx}`} className="flex items-start gap-2.5 text-xs">
                    <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${idx === 0 ? "bg-indigo-600 ring-4 ring-indigo-100 dark:ring-indigo-950" : "bg-emerald-500"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold text-slate-900 dark:text-white">{ev.status}</span><span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(ev.timestamp)}</span></div>
                      {(ev.location || ev.description) && <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{[ev.location, ev.description].filter(Boolean).join(" — ")}</p>}
                    </div>
                  </div>
                ))}
                <div className="flex items-start gap-2.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0 bg-slate-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-slate-700 dark:text-slate-200">Shipment Created</span><span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(shipment.createdAt)}</span></div>
                    {shipment.senderAddress && <p className="text-[11px] text-slate-500 mt-0.5">{shipment.senderAddress}</p>}
                  </div>
                </div>
              </div>
            </SectionCard>

            <SectionCard className="xl:col-span-4" contentClassName="p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Add Tracking Checkpoint</h4>
                {shipment.trackingId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={syncingCarrier}
                    onClick={() => void handleSyncCarrier()}
                    className="h-7 px-2 text-[11px] font-semibold gap-1 shrink-0"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingCarrier ? "animate-spin" : ""}`} />
                    {syncingCarrier ? "Syncing..." : "Sync Carrier"}
                  </Button>
                )}
              </div>
              <form onSubmit={handleAddTrackingUpdate} className="space-y-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">Status</Label>
                  <select value={updateStatus} onChange={(e) => setUpdateStatus(e.target.value)} className="w-full h-9 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900">
                    {TRACKING_MILESTONES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                <div className="space-y-1"><Label className="text-xs">Timestamp</Label><Input type="datetime-local" value={updateTimestamp} onChange={(e) => setUpdateTimestamp(e.target.value)} className="h-9 text-xs" required /></div>
                <div className="space-y-1"><Label className="text-xs">Location</Label><Input value={updateLocation} onChange={(e) => setUpdateLocation(e.target.value)} placeholder="e.g. Dubai Hub, DXB" className="h-9 text-xs" /></div>
                <div className="space-y-1"><Label className="text-xs">Notes / Description</Label><Input value={updateDescription} onChange={(e) => setUpdateDescription(e.target.value)} placeholder="Cleared customs, departed facility..." className="h-9 text-xs" /></div>
                <Button type="submit" disabled={savingStatus} size="sm" className="w-full h-9 text-xs font-bold bg-[#0057FF] hover:bg-[#0046CC] text-white">{savingStatus ? "Updating..." : "Save Tracking Update"}</Button>
              </form>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="financials" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <InvoiceLedgerCard eyebrow="Customer Invoice (AR)" eyebrowClass="text-indigo-600" invoice={invoices.customer} currency={currency} barClass="bg-emerald-500" editLabel="View / Edit Invoice →" emptyLabel="No linked customer invoice yet." payLabel="Record Payment" onPay={() => router.push(`/dashboard/income/revenue?invoice=${invoices.customer!.invoiceNumber}`)} />
            <InvoiceLedgerCard eyebrow="Vendor Bill (AP / COS)" eyebrowClass="text-orange-600" invoice={invoices.vendor} currency={currency} barClass="bg-orange-500" editLabel="View / Edit Bill →" emptyLabel="No linked vendor bill found." payLabel="Pay Vendor" onPay={() => router.push(`/dashboard/expense/payments?invoice=${invoices.vendor!.invoiceNumber}`)} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            <TableCard className="lg:col-span-7" header={<h4 className="text-sm font-bold text-slate-900 dark:text-white">Charge &amp; Surcharge Breakdown</h4>}>
              <EntityTable
                rows={data.charges} columns={chargeColumns} rowKey={(c) => c.key} emptyContent="No itemized charges recorded."
                footerRows={
                  <>
                    {kpis.discount > 0 && (
                      <tr className="text-rose-600"><td className="py-1.5 px-2.5 font-medium">Discount</td><td className="py-1.5 px-2.5 text-right">—</td><td className="py-1.5 px-2.5 text-right tabular-nums font-bold">-{formatMoney(kpis.discount, currency)}</td></tr>
                    )}
                    <tr className="bg-slate-50 dark:bg-zinc-900 font-extrabold"><td className="py-2 px-2.5" colSpan={2}>Total Billed Revenue</td><td className="py-2 px-2.5 text-right tabular-nums">{formatMoney(kpis.revenue, currency)}</td></tr>
                  </>
                }
              />
            </TableCard>
            <SectionCard className="lg:col-span-5" contentClassName="space-y-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Unit Economics Matrix</h4>
              <KeyValueRows divided rows={[
                ["Revenue per kg (chargeable)", kpis.revPerKg > 0 ? formatMoney(kpis.revPerKg, currency) : "—", "font-bold"],
                ["Vendor Cost per kg", kpis.costPerKg > 0 ? formatMoney(kpis.costPerKg, currency) : "—", "font-bold"],
                ["Profit per kg", kpis.vendorCost > 0 ? formatMoney(kpis.profitPerKg, currency) : "—", "font-bold"],
                ["Revenue per Piece", kpis.revPerPiece > 0 ? formatMoney(kpis.revPerPiece, currency) : "—", "font-bold"],
                ["Gross Margin %", kpis.vendorCost > 0 ? `${kpis.grossMarginPct}%` : "—", "font-bold"],
                ["Markup on Cost %", kpis.vendorCost > 0 ? `${kpis.markupPct}%` : "—", "font-bold"],
                ["Lane Avg Margin %", benchmarks.lane.avgMarginPct > 0 ? `${benchmarks.lane.avgMarginPct}%` : "—", "font-bold"],
              ]} />
            </SectionCard>
          </div>

          <TableCard header={<h4 className="text-sm font-bold text-slate-900 dark:text-white">Linked Payments ({data.payments.length})</h4>}>
            <EntityTable rows={data.payments} columns={paymentColumns} rowKey={(p) => p.id} pager={payPager} entityName="payments" emptyContent="No payments linked to this shipment yet." />
          </TableCard>
          {data.notes.length > 0 && (
            <TableCard header={<h4 className="text-sm font-bold text-slate-900 dark:text-white">Credit / Debit Notes ({data.notes.length})</h4>}>
              <EntityTable rows={data.notes} columns={noteColumns} rowKey={(n) => `${n.kind}-${n.id}`} emptyContent="No notes." />
            </TableCard>
          )}
        </TabsContent>

        <TabsContent value="packages" className="space-y-2.5 mt-0">
          <TableCard
            header={
              <>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">Packages Manifest ({data.packages.length})</h4>
                <Badge variant="outline" className="text-[10px] font-bold">{kpis.isVolumetricBilled ? "Billed on Volumetric Wt" : "Billed on Actual Wt"}</Badge>
              </>
            }
          >
            <EntityTable rows={data.packages} columns={packageColumns} rowKey={(p) => p.index} emptyContent="No packages recorded." />
          </TableCard>
        </TabsContent>

        <TabsContent value="parties" className="space-y-2.5 mt-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
            <SectionCard className="h-full" contentClassName="p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-indigo-600"><User className="w-3.5 h-3.5" />Sender / Customer</span>
                {parties.customer && <Link href={`/dashboard/customers/${parties.customer.id}`} className="text-[11px] font-bold text-[#0057FF] hover:underline inline-flex items-center gap-0.5">360° <ExternalLink className="w-3 h-3" /></Link>}
              </div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.senderName}</p>
              {parties.customer?.PersonName && <p className="text-slate-600 dark:text-slate-300">Attn: {parties.customer.PersonName}</p>}
              <p className="text-slate-500">{parties.customer?.Address || shipment.senderAddress || "—"}</p>
              {parties.customer?.Phone && <button type="button" onClick={() => copyToClipboard("Sender phone", parties.customer!.Phone)} className="flex items-center gap-1.5 text-indigo-600 hover:underline cursor-pointer"><Phone className="w-3 h-3" />{parties.customer.Phone}</button>}
              {parties.customer?.Email && <button type="button" onClick={() => copyToClipboard("Sender email", parties.customer!.Email)} className="flex items-center gap-1.5 text-slate-600 hover:underline cursor-pointer"><Mail className="w-3 h-3" />{parties.customer.Email}</button>}
            </SectionCard>

            <SectionCard className="h-full" contentClassName="p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-600"><MapPin className="w-3.5 h-3.5" />Recipient / Consignee</span>
                {parties.recipient?.isRemoteArea && <Badge className="text-[10px] bg-amber-100 text-amber-800 border-amber-300">Remote Area</Badge>}
              </div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.recipientName}</p>
              {parties.recipient?.PersonName && <p className="text-slate-600 dark:text-slate-300">Attn: {parties.recipient.PersonName}</p>}
              <p className="text-slate-500">
                {parties.recipient ? [parties.recipient.Address, parties.recipient.City, parties.recipient.State, parties.recipient.Zip, shipment.destinationName].filter(Boolean).join(", ") : shipment.recipientAddress || shipment.destinationName}
              </p>
              {parties.recipient?.Phone && <button type="button" onClick={() => copyToClipboard("Recipient phone", parties.recipient!.Phone)} className="flex items-center gap-1.5 text-indigo-600 hover:underline cursor-pointer"><Phone className="w-3 h-3" />{parties.recipient.Phone}</button>}
              {parties.recipient?.Email && <button type="button" onClick={() => copyToClipboard("Recipient email", parties.recipient!.Email)} className="flex items-center gap-1.5 text-slate-600 hover:underline cursor-pointer"><Mail className="w-3 h-3" />{parties.recipient.Email}</button>}
            </SectionCard>

            <SectionCard className="h-full" contentClassName="p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-orange-600"><Building2 className="w-3.5 h-3.5" />Carrier / Vendor</span>
                <span className="inline-flex items-center gap-1 text-[10px] text-slate-500"><Globe className="w-3 h-3" />{shipment.destinationName}</span>
              </div>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">{shipment.vendor}</p>
              <p className="text-slate-600 dark:text-slate-300">Service: <strong>{shipment.serviceMode}</strong> · Mode: <strong>{shipment.shippingMode}</strong></p>
              {parties.vendor?.Phone && <p className="flex items-center gap-1.5 text-slate-600"><Phone className="w-3 h-3" />{parties.vendor.Phone}</p>}
              {parties.vendor?.Email && <p className="flex items-center gap-1.5 text-slate-600"><Mail className="w-3 h-3" />{parties.vendor.Email}</p>}
              {benchmarks.vendor.sampleSize > 0 && (
                <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100 dark:border-zinc-800">
                  Carrier avg margin: <strong>{benchmarks.vendor.avgMarginPct}%</strong> ({benchmarks.vendor.sampleSize} peers)
                </p>
              )}
            </SectionCard>
          </div>

          <TableCard
            header={
              <>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5"><Users className="w-4 h-4 text-indigo-600" />Related {shipment.destinationName} Corridor Shipments ({filteredRelated.length})</h4>
                <SearchField value={relatedSearch} onChange={setRelatedSearch} placeholder="Search tracking, party, carrier..." />
              </>
            }
          >
            <EntityTable rows={filteredRelated} columns={relatedColumns} rowKey={(r) => r.id} pager={relatedPager} entityName="shipments" emptyContent="No peer shipments on this corridor yet." />
          </TableCard>
        </TabsContent>
      </Tabs>

      <Dialog open={showPaymentModal} onOpenChange={setShowPaymentModal}>
        <DialogContent className="max-w-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-slate-800 p-5 rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Register Payment</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">Select which invoice to record a payment for.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 mt-2">
            {[
              invoices.customer && { title: "Customer Payment (AR)", sub: `Invoice #${invoices.customer.invoiceNumber} · Due ${formatMoney(invoices.customer.dueAmount, currency)}`, cls: "text-indigo-600", href: `/dashboard/income/revenue?invoice=${invoices.customer.invoiceNumber}` },
              invoices.vendor && { title: "Vendor Payment (AP)", sub: `Bill #${invoices.vendor.invoiceNumber} · Due ${formatMoney(invoices.vendor.dueAmount, currency)}`, cls: "text-orange-600", href: `/dashboard/expense/payments?invoice=${invoices.vendor.invoiceNumber}` },
            ].filter((x): x is NonNullable<typeof x> => Boolean(x)).map((opt) => (
              <Button key={opt.title} variant="outline" onClick={() => { setShowPaymentModal(false); router.push(opt.href); }} className="w-full justify-between p-3 h-auto rounded-lg">
                <div className="text-left">
                  <div className="text-sm font-semibold">{opt.title}</div>
                  <div className={`text-xs ${opt.cls}`}>{opt.sub}</div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
