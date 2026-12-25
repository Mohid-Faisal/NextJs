"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowUpRight, Award, BarChart3, Bot, DollarSign, Loader2, Star, Truck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { convertCurrency, formatMoney } from "@/lib/marketplace/currency";
import { getShipmentStageLabel, type DashboardAnalytics, type MarketplaceStats } from "@/lib/marketplace/types";
import { MKT_BTN_PRIMARY, MKT_CARD, mktFetch } from "./shared";

type AutomationStatus = {
  summary: { openNoQuotes: number; expiringSoon: number; inactiveVendorCount: number };
  logs: { id: string; action: string; actorEmail: string | null; createdAt: string }[];
};

const TREND_LEGEND = [
  { label: "RFQs", dot: "bg-[#0057FF]", txt: "text-[#0057FF]" },
  { label: "Awarded", dot: "bg-emerald-500", txt: "text-emerald-600" },
  { label: "Quotes", dot: "bg-amber-500", txt: "text-amber-600" },
];

export default function MarketplaceDashboard({
  stats, analytics, displayCurrency, isSuperAdmin = false, onSelectInquiry, onOpenBoard,
}: {
  stats: MarketplaceStats; analytics?: DashboardAnalytics; displayCurrency: string;
  isSuperAdmin?: boolean; onSelectInquiry: (inquiryId: number) => void; onOpenBoard: () => void;
}) {
  const [automation, setAutomation] = useState<AutomationStatus | null>(null);
  const [runningSweep, setRunningSweep] = useState(false);

  const loadAutomation = useCallback(async () => {
    if (!isSuperAdmin) return;
    const res = await mktFetch<{ success?: boolean; summary?: AutomationStatus["summary"]; logs?: AutomationStatus["logs"] }>("/api/marketplace/automation", { silent: true });
    if (res.ok && res.data.success && res.data.summary) setAutomation({ summary: res.data.summary, logs: res.data.logs || [] });
  }, [isSuperAdmin]);

  useEffect(() => { void loadAutomation(); }, [loadAutomation]);

  const handleRunAutomationSweep = async () => {
    setRunningSweep(true);
    const res = await mktFetch<{ expiredUpdated?: number; followUpRemindersSent?: number; inactiveVendorsDetected?: number }>("/api/marketplace/automation", { method: "POST", fallbackError: "Automation sweep failed." });
    if (res.ok) {
      toast.success(`Sweep complete: ${res.data.expiredUpdated} expired, ${res.data.followUpRemindersSent} reminders sent, ${res.data.inactiveVendorsDetected} inactive providers flagged.`);
      await loadAutomation();
    }
    setRunningSweep(false);
  };

  const openInquiry = (id: number) => { onSelectInquiry(id); onOpenBoard(); };
  const convertedFreightValue = convertCurrency(stats.totalFreightValueUsd, "USD", displayCurrency);
  const verifiedPct = stats.totalVendors > 0 ? Math.round((stats.verifiedVendors / stats.totalVendors) * 100) : 0;

  const kpiCards = [
    { label: "Shipping RFQs", value: stats.totalInquiries.toLocaleString(), hint: "Total verified inquiries", left: `Open: ${stats.openInquiries.toLocaleString()}`, right: "Live quotes", Icon: Activity, tone: "from-blue-50/90 border-blue-200/80 dark:from-blue-950/30 dark:border-blue-900/50", iconCls: "text-[#0057FF]" },
    { label: "Quotations", value: stats.totalQuotes.toLocaleString(), hint: "Competitive provider bids", left: `Pending: ${stats.pendingQuotations.toLocaleString()}`, right: `Avg ${stats.avgQuotesPerRfq.toFixed(1)} / RFQ`, Icon: BarChart3, tone: "from-amber-50/90 border-amber-200/80 dark:from-amber-950/30 dark:border-amber-900/50", iconCls: "text-amber-600" },
    { label: "Logistics Providers", value: stats.totalVendors.toLocaleString(), hint: "Registered global partners", left: `Verified: ${stats.verifiedVendors.toLocaleString()}`, right: `${verifiedPct}% KYC`, Icon: Truck, tone: "from-sky-50/90 border-sky-200/80 dark:from-sky-950/30 dark:border-sky-900/50", iconCls: "text-sky-600" },
    { label: "Customers & Hubs", value: stats.activeCustomers.toLocaleString(), hint: "Exporters, importers & B2C", left: `Hubs: ${stats.countriesCovered.toLocaleString()} countries`, right: "Global lanes", Icon: Users, tone: "from-cyan-50/90 border-cyan-200/80 dark:from-cyan-950/30 dark:border-cyan-900/50", iconCls: "text-cyan-600" },
    { label: "Shipments", value: stats.activeShipments.toLocaleString(), hint: "Awarded & in execution", left: `Completed: ${stats.completedShipments.toLocaleString()}`, right: "Delivered", Icon: Award, tone: "from-teal-50/90 border-teal-200/80 dark:from-teal-950/30 dark:border-teal-900/50", iconCls: "text-teal-600" },
    { label: "Total Freight Value", value: formatMoney(convertedFreightValue, displayCurrency), hint: "Awarded contract volume", left: `Liquidity: ${stats.avgQuotesPerRfq.toFixed(1)}`, right: `${stats.countriesCovered} hubs`, Icon: DollarSign, tone: "from-emerald-50/90 border-emerald-200/80 dark:from-emerald-950/30 dark:border-emerald-900/50", iconCls: "text-emerald-700" },
  ];

  const monthlyTrends = analytics?.monthlyTrends ?? [];
  const maxTrendVal = Math.max(1, ...monthlyTrends.flatMap((m) => [m.rfqs, m.quotes, m.awarded]));
  const maxCountryCount = Math.max(1, ...(analytics?.countryBreakdown ?? []).map((c) => c.count));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map(({ label, value, hint, left, right, Icon, tone, iconCls }) => (
          <div key={label} className={`rounded-2xl border bg-gradient-to-br ${tone} via-white to-white dark:via-zinc-900 dark:to-zinc-900 p-4 shadow-2xs transition-all hover:shadow-sm min-h-[154px] flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{label}</span>
              <Icon className={`w-4 h-4 shrink-0 ${iconCls}`} />
            </div>
            <div className="my-2">
              <p className="font-display text-xl sm:text-2xl font-extrabold text-[#0B1F3A] dark:text-white tabular-nums truncate">{value}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{hint}</p>
            </div>
            <div className="pt-2 border-t border-slate-200/70 dark:border-zinc-800/80 flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              <span className="truncate">{left}</span>
              <span className="text-slate-400 dark:text-slate-500 shrink-0">{right}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-5 ${MKT_CARD} p-5 shadow-2xs space-y-4`}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">Monthly RFQ &amp; Shipment Trends</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">RFQs published vs. quotes &amp; awarded shipments</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              {TREND_LEGEND.map((l) => <span key={l.label} className={`inline-flex items-center gap-1 ${l.txt}`}><span className={`w-2 h-2 rounded-full ${l.dot}`} /> {l.label}</span>)}
            </div>
          </div>
          {monthlyTrends.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No monthly activity recorded yet.</p>
          ) : (
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 items-end h-44 pt-4">
              {monthlyTrends.map((m) => (
                <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end min-w-0">
                  <div className="w-full flex items-end justify-center gap-0.5 sm:gap-1 h-32">
                    <div title={`RFQs: ${m.rfqs}`} style={{ height: `${Math.max(8, (m.rfqs / maxTrendVal) * 100)}%` }} className="w-1.5 sm:w-2 rounded-t bg-[#0057FF] transition-all" />
                    <div title={`Awarded: ${m.awarded}`} style={{ height: `${Math.max(6, (m.awarded / maxTrendVal) * 100)}%` }} className="w-1.5 sm:w-2 rounded-t bg-emerald-500 transition-all" />
                    <div title={`Quotes: ${m.quotes}`} style={{ height: `${Math.max(6, (m.quotes / maxTrendVal) * 100)}%` }} className="w-1.5 sm:w-2 rounded-t bg-amber-400 transition-all" />
                  </div>
                  <span className="text-[9px] sm:text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">{m.month}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`lg:col-span-4 ${MKT_CARD} p-5 shadow-2xs space-y-4`}>
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">Service-Mode Distribution</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Live share by freight &amp; logistics mode</p>
          </div>
          <div className="space-y-3">
            {(analytics?.modeDistribution ?? []).length === 0 ? <p className="text-xs text-slate-400 py-8 text-center">No mode data yet.</p> : analytics!.modeDistribution.map((item) => (
              <div key={item.mode} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0B1F3A] dark:text-slate-200 truncate">{item.label}</span>
                  <span className="font-bold text-[#0057FF] dark:text-sky-400 tabular-nums">{item.count} ({item.pct}%)</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                  <div style={{ width: `${item.pct}%` }} className="h-full rounded-full bg-gradient-to-r from-[#0057FF] to-sky-400" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`lg:col-span-3 ${MKT_CARD} p-5 shadow-2xs space-y-4`}>
          <div>
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">Country-Wise Analytics</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Top active trade hubs</p>
          </div>
          <div className="space-y-2.5">
            {(analytics?.countryBreakdown ?? []).length === 0 ? <p className="text-xs text-slate-400 py-8 text-center">No country data yet.</p> : analytics!.countryBreakdown.map((c) => (
              <div key={c.country} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#0B1F3A] dark:text-slate-200 truncate">{c.country}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                    <div style={{ width: `${(c.count / maxCountryCount) * 100}%` }} className="h-full rounded-full bg-violet-500" />
                  </div>
                  <span className="font-bold tabular-nums text-slate-600 dark:text-slate-300 w-6 text-right">{c.count}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className={`${MKT_CARD} p-4 shadow-2xs flex flex-col gap-3`}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Top Performing Providers</h3>
          <div className="flex-1 flex flex-col justify-between gap-2">
            {(analytics?.topProviders ?? []).slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-xs py-0.5">
                <div className="min-w-0">
                  <p className="font-bold text-[#0B1F3A] dark:text-white truncate">{p.companyName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{p.country} · {p.completedShipments.toLocaleString()} jobs</p>
                </div>
                <span className="inline-flex items-center gap-0.5 font-bold text-amber-600 shrink-0"><Star className="w-3 h-3 fill-amber-400 text-amber-400" />{p.rating.toFixed(1)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={`${MKT_CARD} p-4 shadow-2xs flex flex-col gap-3`}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Recent RFQ Activities</h3>
          <div className="flex-1 flex flex-col justify-between gap-1.5">
            {(analytics?.recentActivities ?? []).slice(0, 6).map((a) => (
              <button key={a.id} type="button" onClick={() => openInquiry(a.id)} className="w-full text-left flex items-center justify-between gap-2 rounded-lg p-1.5 hover:bg-blue-50/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-bold text-[#0057FF] dark:text-sky-400">{a.referenceCode}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{a.route}</p>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>

        <div className={`${MKT_CARD} p-4 shadow-2xs space-y-3`}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Latest Quotations</h3>
          <div className="space-y-2">
            {(analytics?.latestQuotes ?? []).length === 0 ? <p className="text-xs text-slate-400 py-4 text-center">No quotations yet.</p> : analytics!.latestQuotes.map((q) => (
              <button key={q.id} type="button" onClick={() => openInquiry(q.inquiryId)} className="w-full text-left flex items-center justify-between gap-2 rounded-lg p-1.5 hover:bg-blue-50/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#0B1F3A] dark:text-white truncate">{q.vendorName}</p>
                  <p className="text-[11px] text-slate-500">{q.referenceCode}</p>
                </div>
                <span className="font-bold text-[#0057FF] dark:text-sky-400 tabular-nums shrink-0">{q.currency} {q.price.toLocaleString()}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={`${MKT_CARD} p-4 shadow-2xs flex flex-col gap-3`}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Pending Actions &amp; Awards</h3>
          <div className="flex-1 flex flex-col justify-between gap-2">
            {(analytics?.pendingActions ?? []).slice(0, 3).map((p) => (
              <button key={`pend-${p.id}`} type="button" onClick={() => openInquiry(p.id)} className="w-full text-left flex items-center justify-between gap-2 rounded-lg p-1.5 bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/70 transition-colors cursor-pointer text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-amber-900 dark:text-amber-200">{p.referenceCode} · {p.quoteCount} quotes</p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 truncate">{p.route}</p>
                </div>
                <span className="text-[10px] font-bold text-amber-800 shrink-0">Review</span>
              </button>
            ))}
            {(analytics?.recentAwards ?? []).slice(0, 3).map((aw) => (
              <button key={`aw-${aw.id}`} type="button" onClick={() => openInquiry(aw.id)} className="w-full text-left flex items-center justify-between gap-2 rounded-lg p-1.5 bg-emerald-50/60 dark:bg-emerald-950/20 hover:bg-emerald-100/70 transition-colors cursor-pointer text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-emerald-900 dark:text-emerald-200">{aw.referenceCode}</p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 truncate">{aw.route}</p>
                </div>
                <span className="text-[10px] font-bold text-emerald-800 shrink-0">{getShipmentStageLabel(aw.shipmentStage)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {isSuperAdmin && automation && (
        <div className={`${MKT_CARD} p-5 shadow-2xs space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#0057FF]" />
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">Marketplace Automation &amp; Activity Logs</h3>
                <p className="text-xs text-slate-500">
                  {automation.summary.openNoQuotes} unquoted RFQs · {automation.summary.expiringSoon} expiring/due · {automation.summary.inactiveVendorCount} inactive providers detected
                </p>
              </div>
            </div>
            <Button type="button" size="sm" disabled={runningSweep} onClick={() => void handleRunAutomationSweep()} className={`rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>
              {runningSweep ? <><Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />Running Sweep...</> : "Run Automation Sweep"}
            </Button>
          </div>
          {automation.logs.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {automation.logs.slice(0, 6).map((log) => (
                <div key={log.id} className="rounded-lg border border-blue-100 dark:border-zinc-800 bg-[#F8FBFF]/60 dark:bg-zinc-950 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-[#0B1F3A] dark:text-white truncate">{log.action}</p>
                    <p className="text-[11px] text-slate-500 truncate">{log.actorEmail || "System Automation"}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
