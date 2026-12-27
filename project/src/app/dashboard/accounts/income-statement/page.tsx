"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, CheckCircle2, DollarSign, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ExportMenu, PageHeader } from "@/components/dashboard";
import { useApiMutation } from "@/hooks";
import { resolvePeriodDateRange } from "@/lib/accounts/periodDateRange";
import {
  accountDelta,
  buildComparativeSlices,
  combineAccountBalances,
  formatLongDate,
  formatWholeMoney,
  StatementLoading,
  StatementSection,
  summarizeIncomePeriod,
  type AccountBalance,
  type ChartOfAccount,
  type PeriodResult,
  type StatementPeriodColumn,
} from "@/components/dashboard/reports";

type PeriodType = "month" | "last3month" | "last6month" | "year" | "financialyear" | "custom";

interface StatementState {
  revenues: AccountBalance[];
  expenses: AccountBalance[];
  totalRevenue: number;
  costOfService: number;
  totalExpenses: number;
  grossProfit: number;
  netIncome: number;
  periods: PeriodResult[];
}

const EMPTY_STATE: StatementState = {
  revenues: [], expenses: [], totalRevenue: 0, costOfService: 0, totalExpenses: 0, grossProfit: 0, netIncome: 0, periods: [],
};

const PERIOD_SELECT_OPTIONS: Array<[PeriodType, string]> = [
  ["month", "Current Month"],
  ["last3month", "Last 3 Months"],
  ["last6month", "Last 6 Months"],
  ["year", "Last 12 Months"],
  ["financialyear", "Financial Year"],
  ["custom", "Custom Period"],
];

export default function IncomeStatementPage() {
  const initialRange = useMemo(() => resolvePeriodDateRange("month", { endOfMonth: true }), []);
  const [periodType, setPeriodType] = useState<PeriodType>("month");
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [statement, setStatement] = useState<StatementState>(EMPTY_STATE);
  const [fetching, setFetching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const slices = useMemo(() => buildComparativeSlices(periodType, startDate, endDate), [periodType, startDate, endDate]);

  const handlePeriodChange = (next: PeriodType) => {
    setPeriodType(next);
    if (next !== "custom") {
      const r = resolvePeriodDateRange(next, { endOfMonth: true });
      setStartDate(r.startDate);
      setEndDate(r.endDate);
    }
  };

  const loadStatement = useCallback(async () => {
    if (!startDate || !endDate) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFetching(true);
    try {
      const isMonthly = ["last3month", "last6month", "year", "financialyear"].includes(periodType);
      const groupBy = slices.length > 0 ? (isMonthly ? "month" : "year") : "none";
      const params = new URLSearchParams({
        mode: "income-statement",
        dateFrom: startDate,
        dateTo: endDate,
        groupBy,
      });
      const res = await fetch(`/api/accounts/gl-summary?${params.toString()}`, { signal: controller.signal });
      const json = (await res.json()) as {
        success?: boolean;
        accounts?: ChartOfAccount[];
        aggregates?: Array<{ accountId: number; bucket: string; totalDebit: number; totalCredit: number }>;
      };
      if (controller.signal.aborted) return;
      if (!res.ok || !json.success || !Array.isArray(json.accounts)) {
        toast.error("Failed to load account balances");
        return;
      }

      const accounts = json.accounts;
      const aggregates = json.aggregates ?? [];

      const buildBalancesForBucket = (bucketFilter?: string): AccountBalance[] => {
        const map = new Map<number, AccountBalance>();
        for (const acc of accounts) {
          map.set(acc.id, {
            accountId: acc.id,
            accountCode: acc.code,
            accountName: acc.accountName,
            category: acc.category,
            type: acc.type,
            balance: 0,
            debitAmount: 0,
            creditAmount: 0,
          });
        }
        for (const agg of aggregates) {
          if (bucketFilter !== undefined && agg.bucket !== bucketFilter) continue;
          const row = map.get(agg.accountId);
          if (!row) continue;
          const d = Number(agg.totalDebit) || 0;
          const c = Number(agg.totalCredit) || 0;
          row.balance += accountDelta(row.category, d, c);
          row.debitAmount += d;
          row.creditAmount += c;
        }
        return Array.from(map.values());
      };

      if (slices.length > 0) {
        const periods = slices.map((s) => {
          const bucketKey = isMonthly ? s.startDate.slice(0, 7) : s.label;
          return summarizeIncomePeriod(buildBalancesForBucket(bucketKey), s.label, s.startDate, s.endDate);
        });
        setStatement({
          revenues: combineAccountBalances(periods.map((p) => p.revenues)),
          expenses: combineAccountBalances(periods.map((p) => p.expenses)),
          totalRevenue: periods.reduce((s, p) => s + p.totalRevenue, 0),
          costOfService: periods.reduce((s, p) => s + p.costOfService, 0),
          totalExpenses: periods.reduce((s, p) => s + p.totalExpenses, 0),
          grossProfit: periods.reduce((s, p) => s + p.grossProfit, 0),
          netIncome: periods.reduce((s, p) => s + p.netIncome, 0),
          periods,
        });
      } else {
        const single = summarizeIncomePeriod(buildBalancesForBucket(), "", startDate, endDate);
        setStatement({ ...single, periods: [] });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast.error("Error loading account balances");
    } finally {
      if (!controller.signal.aborted) setFetching(false);
    }
  }, [periodType, startDate, endDate, slices]);

  useEffect(() => {
    void loadStatement();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadStatement]);

  const reconcileMutation = useApiMutation<{ dateFrom: string; dateTo: string }, { message?: string }>(
    "/api/accounts/reconcile",
    {
      method: "POST",
      successMessage: (r) => r.message || "Ledger reconciled successfully",
      errorMessage: "Failed to reconcile ledger",
      onSuccess: () => void loadStatement(),
    }
  );

  const periodLabel = useMemo(() => {
    const endFmt = formatLongDate(endDate);
    const map: Record<string, string> = {
      year: `for last 12 months ended ${endFmt}`,
      month: `for month ended ${endFmt}`,
      last3month: `for last 3 months ended ${endFmt}`,
      last6month: `for last 6 months ended ${endFmt}`,
      financialyear: `for financial year ${formatLongDate(startDate)} to ${endFmt}`,
    };
    return map[periodType] ?? `for period ${formatLongDate(startDate)} to ${endFmt}`;
  }, [periodType, startDate, endDate]);

  const toCols = (key: "revenues" | "expenses", totalKey: "totalRevenue" | "totalExpenses"): StatementPeriodColumn[] | undefined =>
    statement.periods.length > 0
      ? statement.periods.map((p) => ({
          label: p.periodLabel,
          total: p[totalKey],
          getAccountValue: (id) => p[key].find((a) => a.accountId === id)?.balance ?? 0,
        }))
      : undefined;

  const loading = fetching;
  const opExp = statement.totalExpenses - statement.costOfService;
  const pctOfRev = (v: number) => (statement.totalRevenue > 0 ? `${((v / statement.totalRevenue) * 100).toFixed(1)}%` : "N/A");

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 space-y-4">
      <PageHeader
        title="Income Statement"
        description={periodLabel}
        onRefresh={() => void loadStatement()}
        refreshing={loading}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Label htmlFor="periodType" className="text-xs font-medium">Period:</Label>
              <Select value={periodType} onValueChange={(v) => handlePeriodChange(v as PeriodType)}>
                <SelectTrigger id="periodType" className="w-[155px] h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PERIOD_SELECT_OPTIONS.map(([val, lbl]) => <SelectItem key={val} value={val}>{lbl}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {periodType === "custom" && (
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-36 h-9 text-xs" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-36 h-9 text-xs" />
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void reconcileMutation.mutate({ dateFrom: startDate, dateTo: endDate })}
              disabled={loading || reconcileMutation.loading}
              className="h-9 gap-1.5"
            >
              <CheckCircle2 className={`h-4 w-4 text-emerald-600 ${reconcileMutation.loading ? "animate-spin" : ""}`} />
              {reconcileMutation.loading ? "Reconciling..." : "Reconcile"}
            </Button>
            <ExportMenu
              disabled={loading}
              getExportOptions={() => ({
                title: "Income Statement",
                filename: `income_statement_${startDate}_to_${endDate}`,
                total: periodLabel,
                headers: ["Category", "Account Code", "Account Name", "Amount"],
                rightAlignColumns: [3],
                rows: [
                  ...statement.revenues.map((a) => ["Revenue", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ["", "", "Total Revenues", statement.totalRevenue.toLocaleString()],
                  ["", "", "", ""],
                  ...statement.expenses.map((a) => ["Expense", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ["", "", "Total Expenses", statement.totalExpenses.toLocaleString()],
                  ["", "", "", ""],
                  ["", "", "Gross Profit", statement.grossProfit.toLocaleString()],
                  ["", "", "Net Income", statement.netIncome.toLocaleString()],
                ],
              })}
            />
          </>
        }
      />

      {loading ? (
        <StatementLoading message="Loading income statement..." />
      ) : (
        <div className="space-y-4 sm:space-y-6">
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 overflow-hidden">
            <CardHeader className="bg-green-50 dark:bg-green-900/20">
              <CardTitle className="text-lg sm:text-xl font-bold text-green-800 dark:text-green-200 flex items-center gap-2">
                <TrendingUp className="w-5 h-5" /> Revenues
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4">
              <StatementSection title="Revenues" accounts={statement.revenues} total={statement.totalRevenue} colorClass="text-green-600" icon={<TrendingUp className="w-5 h-5 text-green-600" />} positiveGreen periods={toCols("revenues", "totalRevenue")} />
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 overflow-hidden">
            <CardHeader className="bg-red-50 dark:bg-red-900/20">
              <CardTitle className="text-lg sm:text-xl font-bold text-red-800 dark:text-red-200 flex items-center gap-2">
                <TrendingDown className="w-5 h-5" /> Expenses
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4">
              <StatementSection title="Expenses" accounts={statement.expenses} total={statement.totalExpenses} colorClass="text-red-600" icon={<TrendingDown className="w-5 h-5 text-red-600" />} positiveGreen periods={toCols("expenses", "totalExpenses")} />
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 overflow-hidden">
            <CardHeader className={statement.netIncome >= 0 ? "bg-blue-50 dark:bg-blue-900/20" : "bg-orange-50 dark:bg-orange-900/20"}>
              <CardTitle className={`text-lg sm:text-xl font-bold flex items-center gap-2 ${statement.netIncome >= 0 ? "text-blue-800 dark:text-blue-200" : "text-orange-800 dark:text-orange-200"}`}>
                <DollarSign className="w-5 h-5" /> Net Income (Current Year Earnings)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4">
              {statement.periods.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Item</th>
                        {statement.periods.map((p, i) => <th key={i} className="py-2.5 px-3 text-right font-bold min-w-[100px]">{p.periodLabel}</th>)}
                        <th className="py-2.5 px-3 text-right font-bold min-w-[100px]">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="px-3 py-2 text-sm font-medium">Net Income</td>
                        {statement.periods.map((p, i) => (
                          <td key={i} className={`px-3 py-2 text-sm text-right font-bold tabular-nums ${p.netIncome >= 0 ? "text-green-600" : "text-red-600"}`}>
                            {formatWholeMoney(p.netIncome)}
                          </td>
                        ))}
                        <td className={`px-3 py-2 text-sm text-right font-bold tabular-nums ${statement.netIncome >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {formatWholeMoney(statement.netIncome)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex justify-between items-center py-3">
                  <span className="text-lg font-bold">Net Income</span>
                  <span className={`text-xl font-bold tabular-nums ${statement.netIncome >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {formatWholeMoney(statement.netIncome)}
                  </span>
                </div>
              )}
              <div className={`text-xs sm:text-sm p-3 rounded-lg mt-4 ${statement.netIncome >= 0 ? "text-green-600 bg-green-50 dark:bg-green-900/20" : "text-red-600 bg-red-50 dark:bg-red-900/20"}`}>
                {statement.netIncome >= 0 ? "✅ Profitable period with positive net income" : "⚠️ Net loss for this period"}
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800">
            <CardHeader className="bg-gray-50 dark:bg-gray-800">
              <CardTitle className="text-lg sm:text-xl font-bold">Performance Summary</CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-center">
                {[
                  { label: "Total Revenue", val: statement.totalRevenue, cls: "text-green-600" },
                  { label: "Cost of Service", val: statement.costOfService, cls: "text-red-600" },
                  { label: "Gross Profit", val: statement.grossProfit, cls: statement.grossProfit >= 0 ? "text-green-600" : "text-red-600" },
                  { label: "Total Expenses", val: opExp, cls: "text-red-600" },
                  { label: "Net Income", val: statement.netIncome, cls: statement.netIncome >= 0 ? "text-green-600" : "text-red-600" },
                ].map((m) => (
                  <div key={m.label}>
                    <div className="text-xs sm:text-sm text-muted-foreground">{m.label}</div>
                    <div className={`text-lg sm:text-2xl font-bold tabular-nums ${m.cls}`}>{formatWholeMoney(m.val)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 pt-5 border-t border-gray-200 dark:border-gray-700 grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                {[
                  { label: "Gross Profit Margin", value: pctOfRev(statement.grossProfit) },
                  { label: "Net Profit Margin", value: pctOfRev(statement.netIncome) },
                  { label: "Expense Ratio", value: pctOfRev(opExp) },
                ].map((r) => (
                  <div key={r.label}>
                    <div className="text-xs sm:text-sm font-medium text-muted-foreground mb-1">{r.label}</div>
                    <div className="text-lg font-bold tabular-nums">{r.value}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
