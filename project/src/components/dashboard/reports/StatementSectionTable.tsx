"use client";

import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/core/format";
import { formatWholeMoney, type AccountBalance } from "./glAccountMath";

export interface StatementPeriodColumn {
  label: string;
  getAccountValue: (accountId: number) => number;
  total: number;
}

export function StatementAccountRow({
  account,
  indent = false,
  positiveGreen = false,
}: {
  account: AccountBalance;
  indent?: boolean;
  positiveGreen?: boolean;
}) {
  const valueClass =
    account.balance < 0 ? "text-red-600" : positiveGreen ? "text-green-600" : "text-gray-800 dark:text-gray-200";
  return (
    <div className={cn("flex justify-between items-center py-1.5", indent && "ml-6")}>
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-sm text-gray-500 dark:text-gray-400 font-mono w-16 shrink-0">{account.accountCode}</span>
        <span className="text-sm font-medium truncate">{account.accountName}</span>
      </div>
      <span className={cn("text-sm font-bold tabular-nums shrink-0", valueClass)}>
        {formatWholeMoney(account.balance)}
      </span>
    </div>
  );
}

export function StatementSection({
  title,
  accounts,
  total,
  colorClass,
  icon,
  indent = false,
  positiveGreen = false,
  compactHeader = false,
  emptyText,
  periods,
}: {
  title: string;
  accounts: AccountBalance[];
  total: number;
  colorClass: string;
  icon?: ReactNode;
  indent?: boolean;
  positiveGreen?: boolean;
  compactHeader?: boolean;
  emptyText?: string;
  periods?: StatementPeriodColumn[];
}) {
  if (periods && periods.length > 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          {icon}
          <h3 className={cn("text-xl font-bold", colorClass)}>{title}</h3>
        </div>
        {accounts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead>
                <tr className="border-b-2 border-gray-300 dark:border-gray-600">
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-400">Code</th>
                  <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600 dark:text-gray-400">Account Name</th>
                  {periods.map((p, idx) => (
                    <th key={`${p.label}-${idx}`} className="px-3 py-2 text-right text-xs font-semibold text-gray-600 dark:text-gray-400 min-w-[100px]">
                      {p.label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600 dark:text-gray-400 min-w-[100px]">Total</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => {
                  const rowTotal = periods.reduce((s, p) => s + p.getAccountValue(acc.accountId), 0);
                  return (
                    <tr key={acc.accountId} className="border-b border-gray-200 dark:border-gray-700">
                      <td className="px-3 py-2 text-sm font-mono text-gray-600 dark:text-gray-400 w-16">{acc.accountCode}</td>
                      <td className="px-3 py-2 text-sm font-medium">{acc.accountName}</td>
                      {periods.map((p, idx) => {
                        const v = p.getAccountValue(acc.accountId);
                        return (
                          <td key={idx} className={cn("px-3 py-2 text-sm text-right font-medium tabular-nums", v >= 0 ? "text-green-600" : "text-red-600")}>
                            {formatWholeMoney(v)}
                          </td>
                        );
                      })}
                      <td className={cn("px-3 py-2 text-sm text-right font-bold tabular-nums", rowTotal >= 0 ? "text-green-600" : "text-red-600")}>
                        {formatWholeMoney(rowTotal)}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-gray-300 dark:border-gray-600 font-bold">
                  <td colSpan={2} className="px-3 py-3 text-sm">Total {title}</td>
                  {periods.map((p, idx) => (
                    <td key={idx} className={cn("px-3 py-3 text-sm text-right tabular-nums", colorClass)}>
                      {formatWholeMoney(p.total)}
                    </td>
                  ))}
                  <td className={cn("px-3 py-3 text-sm text-right tabular-nums", colorClass)}>
                    {formatWholeMoney(total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-sm text-gray-500 italic py-4">{emptyText ?? `No ${title.toLowerCase()} found for this period`}</div>
        )}
      </div>
    );
  }

  return (
    <div className={compactHeader ? "space-y-2" : "space-y-4"}>
      {compactHeader ? (
        <h4 className={cn("text-sm font-bold uppercase tracking-wider", colorClass)}>{title}</h4>
      ) : (
        <div className="flex items-center gap-2">
          {icon}
          <h3 className={cn("text-xl font-bold", colorClass)}>{title}</h3>
        </div>
      )}
      {accounts.length > 0 ? (
        <>
          <div className="space-y-0.5">
            {accounts.map((acc) => (
              <StatementAccountRow key={acc.accountId} account={acc} indent={indent} positiveGreen={positiveGreen} />
            ))}
          </div>
          <div className={cn("flex justify-between items-center border-gray-200 dark:border-gray-700", compactHeader ? "py-2 border-t" : "py-3 border-t-2")}>
            <span className={compactHeader ? "font-semibold text-sm" : "text-lg font-bold"}>Total {title}</span>
            <span className={cn("font-bold tabular-nums", !compactHeader && "text-lg", colorClass)}>
              {formatWholeMoney(total)}
            </span>
          </div>
        </>
      ) : (
        <div className={cn("text-gray-500 italic", compactHeader ? "text-xs ml-6 py-1" : "text-sm py-4")}>
          {emptyText ?? `No ${title.toLowerCase()} found`}
        </div>
      )}
    </div>
  );
}

export function StatementLoading({ message }: { message: string }) {
  return (
    <div className="text-center py-12">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto" />
      <p className="mt-4 text-muted-foreground">{message}</p>
    </div>
  );
}

export function ReportChartCard({
  title,
  subtitle,
  icon,
  action,
  loading,
  empty,
  emptyText,
  heightClass = "h-[240px]",
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyText: string;
  heightClass?: string;
  children: ReactNode;
}) {
  return (
    <Card className="border-slate-200/80 dark:border-zinc-800">
      <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            {icon}
            {title}
          </CardTitle>
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="pt-2">
        {loading || empty ? (
          <div className={cn(heightClass, "flex items-center justify-center text-sm text-muted-foreground")}>
            {loading ? "Loading..." : emptyText}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
