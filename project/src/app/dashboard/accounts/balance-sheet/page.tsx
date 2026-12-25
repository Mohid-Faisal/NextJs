"use client";

import { useMemo, useState } from "react";
import { Calendar, Scale, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportMenu, PageHeader } from "@/components/dashboard";
import { useApiQuery } from "@/hooks";
import {
  computeBalanceSheet,
  formatWholeMoney,
  StatementAccountRow,
  StatementLoading,
  StatementSection,
  sumBalances,
  type AccountBookEntry,
  type ChartOfAccount,
} from "@/components/dashboard/reports";

export default function BalanceSheetPage() {
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));

  const { data: accountsRes, loading: accountsLoading } = useApiQuery<{ data?: ChartOfAccount[] }>(
    "/api/chart-of-accounts",
    { limit: 1000 },
    { toastError: "Failed to load chart of accounts" }
  );
  const accounts = useMemo(() => accountsRes?.data ?? [], [accountsRes]);

  const entriesParams = useMemo(() => ({ limit: "all", dateTo: asOfDate }), [asOfDate]);
  const { data: entriesRes, loading: entriesLoading, refreshing, refetch } = useApiQuery<{
    payments?: AccountBookEntry[];
  }>("/api/account-books", entriesParams, {
    enabled: accounts.length > 0 && Boolean(asOfDate),
    toastError: "Failed to load account balances",
  });

  const bs = useMemo(
    () => computeBalanceSheet(accounts, entriesRes?.payments ?? [], asOfDate),
    [accounts, entriesRes, asOfDate]
  );

  const loading = accountsLoading || entriesLoading;
  const isBalanced = Math.abs(bs.assets.total - bs.totalLiabilitiesAndEquity) <= 0.01;

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full bg-white dark:bg-zinc-900 space-y-4">
      <PageHeader
        title="Balance Sheet"
        description="Company's financial position as of a specific date"
        icon={<Scale className="w-8 h-8 text-blue-600 dark:text-blue-400" />}
        onRefresh={() => void refetch()}
        refreshing={loading || refreshing}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <Label htmlFor="asOfDate" className="text-xs font-medium">As of:</Label>
              <Input id="asOfDate" type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} className="w-40 h-9 text-xs" />
            </div>
            <ExportMenu
              disabled={loading}
              getExportOptions={() => ({
                title: "Balance Sheet",
                filename: `balance_sheet_${asOfDate}`,
                total: `As of ${asOfDate}`,
                headers: ["Category", "Account Code", "Account Name", "Balance"],
                rightAlignColumns: [3],
                rows: [
                  ...bs.assets.current.map((a) => ["Current Assets", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ...bs.assets.fixed.map((a) => ["Fixed Assets", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ["", "", "Total Assets", bs.assets.total.toLocaleString()],
                  ["", "", "", ""],
                  ...bs.liabilities.current.map((a) => ["Current Liabilities", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ...bs.liabilities.nonCurrent.map((a) => ["Non-Current Liabilities", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ["", "", "Total Liabilities", bs.liabilities.total.toLocaleString()],
                  ["", "", "", ""],
                  ...bs.equity.map((a) => ["Equity", a.accountCode, a.accountName, a.balance.toLocaleString()]),
                  ["", "", "Total Equity", bs.totalEquity.toLocaleString()],
                  ["", "", "Total Liabilities & Equity", bs.totalLiabilitiesAndEquity.toLocaleString()],
                ],
              })}
            />
          </>
        }
      />

      {loading ? (
        <StatementLoading message="Loading balance sheet..." />
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 items-start">
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800">
              <CardHeader className="bg-green-50 dark:bg-green-900/20 border-b border-green-100 dark:border-green-800/30">
                <CardTitle className="text-lg sm:text-xl font-bold text-green-800 dark:text-green-200 flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Assets
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 space-y-4">
                <StatementSection title="Current Assets" accounts={bs.assets.current} total={sumBalances(bs.assets.current)} colorClass="text-green-600" compactHeader indent />
                <StatementSection title="Fixed Assets" accounts={bs.assets.fixed} total={sumBalances(bs.assets.fixed)} colorClass="text-green-600" compactHeader indent />
                <div className="flex justify-between items-center pt-4 border-t-2 border-green-300 dark:border-green-700">
                  <span className="text-xl font-bold text-green-900 dark:text-green-100">Total Assets</span>
                  <span className="text-xl font-bold text-green-700 dark:text-green-300 tabular-nums">{formatWholeMoney(bs.assets.total)}</span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800">
              <CardHeader className="bg-blue-50 dark:bg-blue-900/20 border-b border-blue-100 dark:border-blue-800/30">
                <CardTitle className="text-lg sm:text-xl font-bold text-blue-900 dark:text-blue-200">Liabilities &amp; Equity</CardTitle>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 space-y-4">
                <div className="space-y-4 pb-4 border-b border-gray-200 dark:border-gray-700">
                  <h3 className="text-base font-bold text-red-800 dark:text-red-300 uppercase tracking-wide border-b pb-1 border-red-100 dark:border-red-900/30">Liabilities</h3>
                  <StatementSection title="Current Liabilities" accounts={bs.liabilities.current} total={sumBalances(bs.liabilities.current)} colorClass="text-red-600" compactHeader indent />
                  <StatementSection title="Non-Current Liabilities" accounts={bs.liabilities.nonCurrent} total={sumBalances(bs.liabilities.nonCurrent)} colorClass="text-red-600" compactHeader indent />
                  <div className="flex justify-between items-center py-2 border-t border-red-200 dark:border-red-800">
                    <span className="font-bold text-red-900 dark:text-red-200">Total Liabilities</span>
                    <span className="font-bold text-lg text-red-700 dark:text-red-400 tabular-nums">{formatWholeMoney(bs.liabilities.total)}</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-base font-bold text-blue-800 dark:text-blue-300 uppercase tracking-wide border-b pb-1 border-blue-100 dark:border-blue-900/30">Equity</h3>
                  {bs.equity.length > 0 ? (
                    <>
                      {bs.equity.map((acc) => <StatementAccountRow key={acc.accountId} account={acc} indent />)}
                      <div className="flex justify-between items-center py-2 border-t border-blue-200 dark:border-blue-800">
                        <span className="font-bold text-blue-900 dark:text-blue-200">Total Equity</span>
                        <span className="font-bold text-lg text-blue-700 dark:text-blue-400 tabular-nums">{formatWholeMoney(bs.totalEquity)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-muted-foreground italic ml-6">No equity accounts found</div>
                  )}
                </div>

                <div className="flex justify-between items-center pt-4 border-t-2 border-blue-300 dark:border-blue-700">
                  <span className="text-xl font-bold text-blue-900 dark:text-blue-100">Total Liabilities &amp; Equity</span>
                  <span className="text-xl font-bold text-blue-700 dark:text-blue-300 tabular-nums">{formatWholeMoney(bs.totalLiabilitiesAndEquity)}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800">
            <CardHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800">
              <CardTitle className="text-lg sm:text-xl font-bold">Financial Balance Summary</CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                {[
                  { label: "Total Assets", value: bs.assets.total, box: "bg-green-50 dark:bg-green-900/10", text: "text-green-600" },
                  { label: "Total Liabilities", value: bs.liabilities.total, box: "bg-red-50 dark:bg-red-900/10", text: "text-red-600" },
                  { label: "Total Equity", value: bs.totalEquity, box: "bg-blue-50 dark:bg-blue-900/10", text: "text-blue-600" },
                ].map((c) => (
                  <div key={c.label} className={`p-3 rounded-xl ${c.box}`}>
                    <div className="text-xs sm:text-sm text-muted-foreground">{c.label}</div>
                    <div className={`text-xl sm:text-2xl font-bold tabular-nums ${c.text}`}>{formatWholeMoney(c.value)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex justify-between items-center">
                  <span className="text-base sm:text-lg font-bold">Total Liabilities &amp; Equity</span>
                  <span className="text-base sm:text-lg font-bold text-blue-700 dark:text-blue-400 tabular-nums">{formatWholeMoney(bs.totalLiabilitiesAndEquity)}</span>
                </div>
                <div className={`mt-3 text-xs sm:text-sm p-3 rounded-xl border ${isBalanced ? "text-green-700 bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 font-medium" : "text-orange-700 bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800"}`}>
                  {isBalanced
                    ? "✓ Balance sheet is balanced (Assets = Liabilities + Equity)"
                    : `⚠️ Balance sheet is not balanced. Difference: ${formatWholeMoney(bs.assets.total - bs.totalLiabilitiesAndEquity)}`}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
