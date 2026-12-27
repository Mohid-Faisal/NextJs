"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DashboardLoading, PageHeader } from "@/components/dashboard";
import { useApiQuery } from "@/hooks";

type HealthTab = "pending" | "integrity" | "reconcile" | "lock";

interface PendingCosShipment {
  id: number;
  invoiceNumber: string | null;
  vendorInvoiceNumber: string | null;
  trackingId: string | null;
  vendor: string | null;
  recipientName: string;
  destination: string;
  weight: number;
  totalCost: number;
  cos: number;
  shipmentDate: string;
}

interface InflatedCosShipment {
  id: number;
  invoiceNumber: string | null;
  trackingId: string | null;
  vendor: string | null;
  recipientName: string;
  cos: number;
  totalCost: number;
  diff: number;
  shipmentDate: string;
}

interface PartyDriftRow {
  partyType: "vendor" | "customer";
  partyId: number;
  name: string;
  storedBalance: number;
  ledgerNet: number;
  ledgerDebits: number;
  ledgerCredits: number;
  invoicesSum: number;
  paymentsSum: number;
  balanceDrift: number;
  debitDrift: number;
  creditDrift: number;
}

interface UnbalancedJe {
  id: number;
  entryNumber: string;
  date: string;
  reference: string | null;
  totalDebit: number;
  totalCredit: number;
  diff: number;
  description: string;
}

interface DuplicatePair {
  partyType: "vendor" | "customer";
  partyName: string;
  amount: number;
  reason: "same_amount_and_date" | "overlapping_reference";
  a: { id: number; date: string; reference: string | null; invoice: string | null };
  b: { id: number; date: string; reference: string | null; invoice: string | null };
}

interface InvoiceStatusMismatchRow {
  partyType: "vendor" | "customer";
  partyId: number;
  name: string;
  ledgerOwed: number;
  openCount: number;
  openSum: number;
  unpaidOnlySum: number;
}

interface HealthResponse {
  pendingCosCount: number;
  inflatedCosCount: number;
  partyDriftCount: number;
  invoiceStatusMismatchCount: number;
  unbalancedJeCount: number;
  duplicatePaymentCount: number;
  totalActionable: number;
  lockDate: string | null;
  pendingCosShipments: PendingCosShipment[];
  inflatedCosShipments: InflatedCosShipment[];
  partyDrift: PartyDriftRow[];
  invoiceStatusMismatches: InvoiceStatusMismatchRow[];
  unbalancedJournalEntries: UnbalancedJe[];
  possibleDuplicates: DuplicatePair[];
}

interface ReconcileResponse {
  vendor: { id: number; CompanyName: string; currentBalance: number };
  summary: {
    statementBillRows: number;
    statementPaymentRows: number;
    matchedCount: number;
    amountMismatchCount: number;
    missingInAppCount: number;
    extraInAppCount: number;
    statementTotalDebits: number;
    appTotalInvoices: number;
    statementTotalCredits: number;
    appTotalPayments: number;
    debitVariance: number;
    creditVariance: number;
  };
  amountMismatches: Array<{
    trackingId: string;
    invoiceNumber: string;
    statementAmount: number;
    appAmount: number;
    diff: number;
    status: string;
    cosPending?: boolean;
  }>;
  missingInApp: Array<{
    trackingId: string;
    invoiceNumber: string;
    date: string;
    amount: number;
    description: string;
  }>;
  extraInApp: Array<{
    invoiceNumber: string;
    trackingNumber: string;
    date: string;
    amount: number;
    status: string;
  }>;
  paymentComparison: {
    matchedPayments: number;
    unmatchedStatementPayments: Array<{ date: string; reference: string; amount: number }>;
    unmatchedAppPayments: Array<{ id: number; date: string; reference: string; amount: number }>;
  };
}

const fmtDate = (iso: string) => {
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? iso : dt.toLocaleDateString("en-GB");
};

const fmtNum = (n: number) => Math.round(n || 0).toLocaleString();

export default function AccountingHealthPage() {
  const [tab, setTab] = useState<HealthTab>("pending");
  const [cosDrafts, setCosDrafts] = useState<Record<number, string>>({});
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [lockInput, setLockInput] = useState<string>("");
  const [lockInitialized, setLockInitialized] = useState(false);
  const [savingLock, setSavingLock] = useState(false);
  const [syncingKey, setSyncingKey] = useState<string | null>(null);

  // Statement Reconciler state
  const [reconcileVendorId, setReconcileVendorId] = useState("");
  const [reconcileFrom, setReconcileFrom] = useState("");
  const [reconcileTo, setReconcileTo] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<ReconcileResponse | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const { data, loading, refetch } = useApiQuery<HealthResponse>("/api/accounts/health", undefined, {
    toastError: "Failed to load accounting health data",
  });
  const { data: vendorsData } = useApiQuery<{ vendors?: Array<{ id: number; CompanyName: string }> }>(
    "/api/vendors",
    { limit: "all" },
    { enabled: tab === "reconcile", staleTimeMs: 5 * 60_000 }
  );
  const vendors = useMemo(() => vendorsData?.vendors ?? [], [vendorsData]);

  if (data && !lockInitialized) {
    setLockInitialized(true);
    setLockInput(data.lockDate ?? "");
  }

  const notifySidebar = () => {
    window.dispatchEvent(new Event("accounting-health-updated"));
  };

  const handleConfirmCos = async (row: PendingCosShipment) => {
    const raw = (cosDrafts[row.id] ?? "").trim();
    const cosNum = parseFloat(raw);
    if (!Number.isFinite(cosNum) || cosNum <= 0) {
      toast.error("Please enter a valid positive vendor cost (CoS).");
      return;
    }
    setConfirmingId(row.id);
    try {
      const res = await fetch(`/api/shipments/${row.id}/confirm-cos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cos: Math.round(cosNum) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to confirm vendor cost.");
        return;
      }
      toast.success(`Confirmed CoS PKR ${Math.round(cosNum).toLocaleString()} for ${row.invoiceNumber || row.trackingId}`);
      setCosDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      await refetch();
      notifySidebar();
    } finally {
      setConfirmingId(null);
    }
  };

  const handleSaveLock = async (nextLockDate: string | null) => {
    setSavingLock(true);
    try {
      const res = await fetch("/api/accounts/period-lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lockDate: nextLockDate }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to update period lock.");
        return;
      }
      setLockInput(json.lockDate ?? "");
      toast.success(json.message || "Period lock updated.");
      await refetch();
      notifySidebar();
    } finally {
      setSavingLock(false);
    }
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!reconcileVendorId) {
      toast.error("Please select a vendor.");
      return;
    }
    if (!file) {
      toast.error("Please upload an Excel or CSV statement file.");
      return;
    }
    setReconciling(true);
    try {
      const fd = new FormData();
      fd.append("vendorId", reconcileVendorId);
      fd.append("file", file);
      if (reconcileFrom) fd.append("fromDate", reconcileFrom);
      if (reconcileTo) fd.append("toDate", reconcileTo);
      const res = await fetch("/api/accounts/reconcile-statement", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to reconcile statement.");
        return;
      }
      setReconcileResult(json as ReconcileResponse);
      toast.success("Statement reconciled.");
    } finally {
      setReconciling(false);
    }
  };

  const handleSyncParty = async (partyType: "vendor" | "customer" | "all", partyId?: number) => {
    const key = partyId != null ? `${partyType}:${partyId}` : partyType;
    setSyncingKey(key);
    try {
      const res = await fetch("/api/accounts/sync-invoice-statuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partyId != null ? { partyType, partyId } : { partyType }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to sync invoice statuses.");
        return;
      }
      if (partyId != null) {
        toast.success(
          `Synced ${json.invoicesEvaluated ?? 0} invoices (${json.statusChangedCount ?? 0} updated: ${json.paidCount ?? 0} Paid, ${json.partialCount ?? 0} Partial, ${json.unpaidCount ?? 0} Unpaid).`
        );
      } else {
        toast.success(
          `Synced ${json.partiesSynced ?? 0} parties (${json.invoicesUpdated ?? 0} invoices updated: ${json.paidCount ?? 0} Paid, ${json.partialCount ?? 0} Partial, ${json.unpaidCount ?? 0} Unpaid).`
        );
      }
      await refetch();
      notifySidebar();
    } catch {
      toast.error("Failed to sync invoice statuses.");
    } finally {
      setSyncingKey(null);
    }
  };

  const tabItems: Array<{ id: HealthTab; label: string; count?: number }> = [
    { id: "pending", label: "Pending Vendor Costs", count: data?.pendingCosCount ?? 0 },
    {
      id: "integrity",
      label: "Integrity Checks",
      count:
        (data?.partyDriftCount ?? 0) +
        (data?.invoiceStatusMismatchCount ?? 0) +
        (data?.unbalancedJeCount ?? 0) +
        (data?.duplicatePaymentCount ?? 0) +
        (data?.inflatedCosCount ?? 0),
    },
    { id: "reconcile", label: "Statement Reconciler" },
    { id: "lock", label: "Period Lock" },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-4 bg-white dark:bg-zinc-900 min-h-[calc(100vh-64px)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <PageHeader
          title="Accounting Health"
          description="Confirm pending vendor costs, catch drift or duplicates, reconcile vendor statements, and lock closed periods."
          icon={<ShieldCheck className="w-8 h-8 text-emerald-600" />}
          className="mb-0"
        />
        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={loading} className="gap-1.5 self-start sm:self-auto">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh Checks
        </Button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Pending Vendor Costs", value: data?.pendingCosCount ?? 0, tone: "text-amber-600", sub: "Waiting for real CoS" },
          { label: "Check CoS >= Total", value: data?.inflatedCosCount ?? 0, tone: "text-rose-600", sub: "Last 18 months" },
          { label: "Party Ledger Drift", value: data?.partyDriftCount ?? 0, tone: "text-indigo-600", sub: "Invoices/Payments mismatch" },
          { label: "Possible Duplicates", value: data?.duplicatePaymentCount ?? 0, tone: "text-orange-600", sub: "Last 12 months" },
          {
            label: "Period Lock",
            value: data?.lockDate ? data.lockDate : "Unlocked",
            tone: data?.lockDate ? "text-emerald-600" : "text-slate-500",
            sub: data?.lockDate ? "Closed history protected" : "Set lock date",
          },
        ].map((kpi) => (
          <Card key={kpi.label} className="rounded-xl border border-slate-200 dark:border-zinc-800 shadow-xs">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">{kpi.label}</p>
              <p className={`text-xl font-bold tabular-nums mt-0.5 ${kpi.tone}`}>{kpi.value}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">{kpi.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Segmented Tab Bar */}
      <div className="flex flex-wrap gap-1.5 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 w-fit">
        {tabItems.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
              tab === t.id
                ? "bg-white dark:bg-zinc-900 text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
            {t.count != null && t.count > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-white">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <DashboardLoading variant="cards" cards={3} />
      ) : (
        <>
          {/* TAB 1: PENDING VENDOR COSTS */}
          {tab === "pending" && (
            <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Pending Vendor Costs (Option A Queue)</CardTitle>
                <CardDescription>
                  These shipments were booked with <strong>Vendor Cost Pending</strong>. Enter the actual vendor bill cost below to post the vendor bill, payable ledger, and journal entry atomically.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {(data?.pendingCosShipments.length ?? 0) === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                    All shipments have confirmed vendor costs.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Date</th>
                        <th className="text-left px-3 py-2 font-semibold">Invoice / Bill</th>
                        <th className="text-left px-3 py-2 font-semibold">Tracking</th>
                        <th className="text-left px-3 py-2 font-semibold">Vendor</th>
                        <th className="text-left px-3 py-2 font-semibold">Consignee</th>
                        <th className="text-right px-3 py-2 font-semibold">Customer Total</th>
                        <th className="text-right px-3 py-2 font-semibold">Actual CoS (PKR)</th>
                        <th className="text-right px-3 py-2 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.pendingCosShipments.map((row) => (
                        <tr key={row.id} className="border-b border-border/60 hover:bg-muted/30">
                          <td className="px-3 py-2 whitespace-nowrap">{fmtDate(row.shipmentDate)}</td>
                          <td className="px-3 py-2 whitespace-nowrap font-medium">
                            {row.invoiceNumber || "-"}
                            {row.vendorInvoiceNumber && <span className="text-muted-foreground"> / {row.vendorInvoiceNumber}</span>}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-mono">{row.trackingId || "-"}</td>
                          <td className="px-3 py-2">{row.vendor || "-"}</td>
                          <td className="px-3 py-2">{row.recipientName}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtNum(row.totalCost)}</td>
                          <td className="px-3 py-2 text-right">
                            <Input
                              type="number"
                              min="1"
                              placeholder="Enter CoS"
                              value={cosDrafts[row.id] ?? ""}
                              onChange={(e) => setCosDrafts((p) => ({ ...p, [row.id]: e.target.value }))}
                              className="h-7 w-28 ml-auto text-right text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <Button
                              size="sm"
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              disabled={confirmingId === row.id}
                              onClick={() => void handleConfirmCos(row)}
                            >
                              {confirmingId === row.id ? "Posting..." : "Confirm & Post"}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          )}

          {/* TAB 2: INTEGRITY CHECKS */}
          {tab === "integrity" && (
            <div className="space-y-4">
              {/* Invoice Status Sync (FIFO) */}
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Invoice Status Sync (FIFO) ({data?.invoiceStatusMismatchCount ?? 0})</CardTitle>
                    <CardDescription>
                      Rebuilds <code>PaymentAllocation</code> and <code>Invoice.status</code> strictly oldest-first from real payments. Never alters ledger balances, payments, or journal entries.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={syncingKey !== null}
                    onClick={() => void handleSyncParty("all")}
                    className="gap-1.5 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingKey === "all" ? "animate-spin" : ""}`} />
                    {syncingKey === "all" ? "Syncing..." : "Sync All Parties (FIFO)"}
                  </Button>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {(data?.invoiceStatusMismatches.length ?? 0) === 0 ? (
                    <p className="p-4 text-sm text-emerald-600 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" /> All party invoice statuses match their ledger net balances.
                    </p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                        <tr>
                          <th className="text-left px-3 py-2">Party</th>
                          <th className="text-left px-3 py-2">Type</th>
                          <th className="text-right px-3 py-2">Net Owed</th>
                          <th className="text-right px-3 py-2">Open Invoices</th>
                          <th className="text-right px-3 py-2">Unpaid Total</th>
                          <th className="text-right px-3 py-2">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.invoiceStatusMismatches.map((m) => {
                          const rowKey = `${m.partyType}:${m.partyId}`;
                          return (
                            <tr key={rowKey} className="border-b border-border/60">
                              <td className="px-3 py-2 font-medium">{m.name}</td>
                              <td className="px-3 py-2 capitalize">{m.partyType}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{fmtNum(m.ledgerOwed)}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{m.openCount}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-amber-600 font-semibold">{fmtNum(m.unpaidOnlySum)}</td>
                              <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                                <Button
                                  size="sm"
                                  className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                  disabled={syncingKey !== null}
                                  onClick={() => void handleSyncParty(m.partyType, m.partyId)}
                                >
                                  {syncingKey === rowKey ? "Syncing..." : "Sync FIFO"}
                                </Button>
                                <Link className="text-blue-600 hover:underline" href={`/dashboard/accounts/transactions/${m.partyType}/${m.partyId}`}>
                                  Open Ledger
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>

              {/* Party Drift */}
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Party Ledger Drift ({data?.partyDriftCount ?? 0})</CardTitle>
                  <CardDescription>Parties where stored balance, ledger debits/credits, invoices, or payments disagree.</CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {(data?.partyDrift.length ?? 0) === 0 ? (
                    <p className="p-4 text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> All vendor and customer ledgers match 100%.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                        <tr>
                          <th className="text-left px-3 py-2">Party</th>
                          <th className="text-left px-3 py-2">Type</th>
                          <th className="text-right px-3 py-2">Stored Bal</th>
                          <th className="text-right px-3 py-2">Ledger Net</th>
                          <th className="text-right px-3 py-2">Debit Drift</th>
                          <th className="text-right px-3 py-2">Credit Drift</th>
                          <th className="text-right px-3 py-2">Link</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.partyDrift.map((p) => (
                          <tr key={`${p.partyType}-${p.partyId}`} className="border-b border-border/60">
                            <td className="px-3 py-2 font-medium">{p.name}</td>
                            <td className="px-3 py-2 capitalize">{p.partyType}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(p.storedBalance)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(p.ledgerNet)}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-rose-600">{fmtNum(p.debitDrift)}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-amber-600">{fmtNum(p.creditDrift)}</td>
                            <td className="px-3 py-2 text-right">
                              <Link className="text-blue-600 hover:underline" href={`/dashboard/accounts/transactions/${p.partyType}/${p.partyId}`}>
                                Open Ledger
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>

              {/* Inflated CoS */}
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Shipments Where CoS &ge; Customer Total ({data?.inflatedCosCount ?? 0})</CardTitle>
                  <CardDescription>Likely forgot to replace a placeholder CoS with the real vendor cost.</CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {(data?.inflatedCosShipments.length ?? 0) === 0 ? (
                    <p className="p-4 text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> No recent shipments have CoS &ge; Customer Total.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                        <tr>
                          <th className="text-left px-3 py-2">Date</th>
                          <th className="text-left px-3 py-2">Invoice</th>
                          <th className="text-left px-3 py-2">Vendor</th>
                          <th className="text-left px-3 py-2">Consignee</th>
                          <th className="text-right px-3 py-2">Saved CoS</th>
                          <th className="text-right px-3 py-2">Customer Total</th>
                          <th className="text-right px-3 py-2">Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.inflatedCosShipments.slice(0, 50).map((s) => (
                          <tr key={s.id} className="border-b border-border/60">
                            <td className="px-3 py-2 whitespace-nowrap">{fmtDate(s.shipmentDate)}</td>
                            <td className="px-3 py-2 font-medium">{s.invoiceNumber || "-"}</td>
                            <td className="px-3 py-2">{s.vendor || "-"}</td>
                            <td className="px-3 py-2">{s.recipientName}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-rose-600 font-semibold">{fmtNum(s.cos)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(s.totalCost)}</td>
                            <td className="px-3 py-2 text-right">
                              <Link className="text-blue-600 hover:underline" href={`/dashboard/add-shipment?id=${s.id}`}>Fix CoS</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>

              {/* Possible Duplicate Payments */}
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Possible Duplicate Payments ({data?.duplicatePaymentCount ?? 0})</CardTitle>
                  <CardDescription>Payments sharing same party/amount within 2 days or overlapping reference numbers.</CardDescription>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {(data?.possibleDuplicates.length ?? 0) === 0 ? (
                    <p className="p-4 text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> No likely duplicate payments detected in the last 12 months.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                        <tr>
                          <th className="text-left px-3 py-2">Party</th>
                          <th className="text-right px-3 py-2">Amount</th>
                          <th className="text-left px-3 py-2">Reason</th>
                          <th className="text-left px-3 py-2">Payment A</th>
                          <th className="text-left px-3 py-2">Payment B</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.possibleDuplicates.map((d, idx) => (
                          <tr key={idx} className="border-b border-border/60">
                            <td className="px-3 py-2 font-medium">{d.partyName}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(d.amount)}</td>
                            <td className="px-3 py-2">
                              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                {d.reason === "overlapping_reference" ? "Overlapping Ref" : "Same Amount & Date"}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono">#{d.a.id} · {d.a.date} · {d.a.reference || "-"}</td>
                            <td className="px-3 py-2 font-mono">#{d.b.id} · {d.b.date} · {d.b.reference || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>

              {/* Unbalanced Journal Entries */}
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Unbalanced Journal Entries ({data?.unbalancedJeCount ?? 0})</CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {(data?.unbalancedJournalEntries.length ?? 0) === 0 ? (
                    <p className="p-4 text-sm text-emerald-600 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> All journal entries balance (Debit = Credit).</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                        <tr>
                          <th className="text-left px-3 py-2">Entry #</th>
                          <th className="text-left px-3 py-2">Date</th>
                          <th className="text-left px-3 py-2">Ref</th>
                          <th className="text-right px-3 py-2">Debit</th>
                          <th className="text-right px-3 py-2">Credit</th>
                          <th className="text-right px-3 py-2">Diff</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data?.unbalancedJournalEntries.map((je) => (
                          <tr key={je.id} className="border-b border-border/60">
                            <td className="px-3 py-2 font-mono">{je.entryNumber}</td>
                            <td className="px-3 py-2">{fmtDate(je.date)}</td>
                            <td className="px-3 py-2">{je.reference || "-"}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(je.totalDebit)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{fmtNum(je.totalCredit)}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-rose-600 font-semibold">{fmtNum(je.diff)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 3: STATEMENT RECONCILER */}
          {tab === "reconcile" && (
            <div className="space-y-4">
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2"><FileSpreadsheet className="w-5 h-5 text-emerald-600" /> Vendor Statement Reconciler</CardTitle>
                  <CardDescription>
                    Upload a vendor&apos;s Excel or CSV statement (columns like <code>Date</code>, <code>Tracking</code> / <code>AWB</code>, <code>Debit</code>, <code>Credit</code>, <code>Reference</code>) to instantly find missing bills, amount mismatches, and unmatched payments.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleReconcile(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div>
                      <Label className="text-xs mb-1 block">Vendor</Label>
                      <Select value={reconcileVendorId} onValueChange={setReconcileVendorId}>
                        <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                        <SelectContent>
                          {vendors.map((v) => <SelectItem key={v.id} value={String(v.id)}>{v.CompanyName}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">From Date (optional)</Label>
                      <Input type="date" value={reconcileFrom} onChange={(e) => setReconcileFrom(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">To Date (optional)</Label>
                      <Input type="date" value={reconcileTo} onChange={(e) => setReconcileTo(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">Statement File (.xlsx / .csv)</Label>
                      <Input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" />
                    </div>
                    <Button type="submit" disabled={reconciling} className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white">
                      <Upload className="w-4 h-4" /> {reconciling ? "Reconciling..." : "Reconcile"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {reconcileResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Matched Bills</p><p className="text-lg font-bold text-emerald-600">{reconcileResult.summary.matchedCount}</p></CardContent></Card>
                    <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Amount Mismatches</p><p className="text-lg font-bold text-amber-600">{reconcileResult.summary.amountMismatchCount}</p></CardContent></Card>
                    <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Missing in App</p><p className="text-lg font-bold text-rose-600">{reconcileResult.summary.missingInAppCount}</p></CardContent></Card>
                    <Card><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">Debit Variance (Stmt − App)</p><p className="text-lg font-bold tabular-nums">{fmtNum(reconcileResult.summary.debitVariance)}</p></CardContent></Card>
                  </div>

                  {reconcileResult.amountMismatches.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">Amount Mismatches ({reconcileResult.amountMismatches.length})</CardTitle></CardHeader>
                      <CardContent className="p-0 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                            <tr>
                              <th className="text-left px-3 py-2">Invoice</th>
                              <th className="text-left px-3 py-2">Tracking</th>
                              <th className="text-right px-3 py-2">Vendor Statement</th>
                              <th className="text-right px-3 py-2">App Amount</th>
                              <th className="text-right px-3 py-2">Diff</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reconcileResult.amountMismatches.map((m, i) => (
                              <tr key={i} className="border-b border-border/60">
                                <td className="px-3 py-2 font-medium">{m.invoiceNumber}</td>
                                <td className="px-3 py-2 font-mono">{m.trackingId}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{fmtNum(m.statementAmount)}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{fmtNum(m.appAmount)}</td>
                                <td className="px-3 py-2 text-right tabular-nums text-rose-600 font-semibold">{fmtNum(m.diff)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </CardContent>
                    </Card>
                  )}

                  {reconcileResult.missingInApp.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-sm">Bills in Vendor Statement Missing in App ({reconcileResult.missingInApp.length})</CardTitle></CardHeader>
                      <CardContent className="p-0 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                            <tr>
                              <th className="text-left px-3 py-2">Date</th>
                              <th className="text-left px-3 py-2">Tracking</th>
                              <th className="text-left px-3 py-2">Description</th>
                              <th className="text-right px-3 py-2">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reconcileResult.missingInApp.map((m, i) => (
                              <tr key={i} className="border-b border-border/60">
                                <td className="px-3 py-2">{m.date}</td>
                                <td className="px-3 py-2 font-mono">{m.trackingId}</td>
                                <td className="px-3 py-2">{m.description || "-"}</td>
                                <td className="px-3 py-2 text-right tabular-nums">{fmtNum(m.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PERIOD LOCK */}
          {tab === "lock" && (
            <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs max-w-xl">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  {data?.lockDate ? <Lock className="w-5 h-5 text-emerald-600" /> : <Unlock className="w-5 h-5 text-slate-500" />}
                  Accounting Period Lock
                </CardTitle>
                <CardDescription>
                  Once a month or year is reconciled, lock it below. No shipment pricing edits, deletes, payments, notes, imports, or Auto-Pay runs can alter entries on or before the lock date.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="periodLockDate" className="text-xs font-medium">Lock all accounting entries through (inclusive)</Label>
                  <Input
                    id="periodLockDate"
                    type="date"
                    value={lockInput}
                    onChange={(e) => setLockInput(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={savingLock || !lockInput}
                    onClick={() => void handleSaveLock(lockInput)}
                    className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Lock className="w-4 h-4" /> Save Period Lock
                  </Button>
                  {data?.lockDate && (
                    <Button
                      variant="outline"
                      disabled={savingLock}
                      onClick={() => void handleSaveLock(null)}
                      className="gap-1.5"
                    >
                      <Unlock className="w-4 h-4" /> Remove Lock
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
