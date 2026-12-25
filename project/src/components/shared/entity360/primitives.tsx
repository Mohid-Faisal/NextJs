"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, RefreshCw, Search, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { HealthScoreGauge } from "@/components/ui/radial-gauge";
import { cn } from "@/lib/core/format";
import { DELIVERY_BADGE_MAP, INVOICE_BADGE_MAP, paginateRows } from "./utils";

export const CARD_SURFACE = "py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs";

export function useEntity360Fetch<T>(url: string | null, fallbackError: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedRef = useRef(false);

  const fetchData = useCallback(async (isRefresh = false) => {
    if (!url) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || fallbackError);
      setData(json as T);
      loadedRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [url, fallbackError]);

  useEffect(() => {
    if (url) fetchData(loadedRef.current);
  }, [url, fetchData]);

  return { data, loading, refreshing, error, refetch: fetchData };
}

export function SectionCard({ className, contentClassName, children }: { className?: string; contentClassName?: string; children: React.ReactNode }) {
  return (
    <Card className={cn(CARD_SURFACE, className)}>
      <CardContent className={cn("p-3 sm:p-3.5", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

export function Entity360TopBar({ leftButton, breadcrumb, actions }: { leftButton: React.ReactNode; breadcrumb: string; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {leftButton}
        <span className="text-xs text-slate-400">/</span>
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[260px]">{breadcrumb}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">{actions}</div>
    </div>
  );
}

export function Entity360Hero({
  gradientClassName, avatarClassName, avatar, titleRow, metaRow, healthLabel, healthDetails, healthScore, healthTier,
}: {
  gradientClassName: string; avatarClassName: string; avatar: React.ReactNode;
  titleRow: React.ReactNode; metaRow: React.ReactNode;
  healthLabel: string; healthDetails: React.ReactNode; healthScore: number; healthTier: string;
}) {
  return (
    <Card className={cn("py-0 gap-0 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 shadow-xs overflow-hidden", gradientClassName)}>
      <CardContent className="p-3 sm:px-4 sm:py-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className={cn("w-11 h-11 sm:w-12 sm:h-12 rounded-xl text-white flex items-center justify-center shadow-sm shrink-0", avatarClassName)}>
              {avatar}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">{titleRow}</div>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 mt-1.5 text-xs text-slate-600 dark:text-slate-300">{metaRow}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-200/70 dark:border-zinc-700/70 lg:pl-4">
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{healthLabel}</p>
              {healthDetails}
            </div>
            <HealthScoreGauge score={healthScore} tier={healthTier} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function DeltaPill({ value, suffix = "%" }: { value: number | null; suffix?: string }) {
  if (value == null) return null;
  const positive = value >= 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums", positive ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300")}>
      {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {positive ? `+${value}${suffix}` : `${value}${suffix}`}
    </span>
  );
}

export function StatusBadge({ status, kind, prefix, className }: { status: string; kind: "delivery" | "invoice"; prefix?: string; className?: string }) {
  const map = kind === "delivery" ? DELIVERY_BADGE_MAP : INVOICE_BADGE_MAP;
  return (
    <Badge className={cn("border text-[10px] font-bold", map[status] || "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-slate-300", className)}>
      {prefix ? `${prefix}${status}` : status}
    </Badge>
  );
}

export function Entity360Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-2.5 animate-pulse", className)}>
      <div className="h-24 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-20 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        <div className="lg:col-span-2 h-64 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
        <div className="h-64 rounded-xl bg-slate-100 dark:bg-zinc-800/70" />
      </div>
    </div>
  );
}

export function Entity360Error({ title, message, onBack, backLabel, onRetry }: { title: string; message: string; onBack?: () => void; backLabel?: string; onRetry: () => void }) {
  return (
    <div className="p-8 text-center space-y-3.5">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center"><XCircle className="w-6 h-6" /></div>
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">{message}</p>
      </div>
      <div className="flex items-center justify-center gap-2">
        {onBack && backLabel && <Button variant="outline" size="sm" onClick={onBack}><ArrowLeft className="w-3.5 h-3.5 mr-1.5" />{backLabel}</Button>}
        <Button size="sm" onClick={onRetry}><RefreshCw className="w-3.5 h-3.5 mr-1.5" />Retry</Button>
      </div>
    </div>
  );
}

export interface KpiStripItem {
  label: string; value: React.ReactNode; valueTitle?: string; valueClassName?: string;
  subtext: React.ReactNode; subtextTitle?: string; right?: React.ReactNode;
}

export function Entity360KpiStrip({ items, compactValue = false }: { items: KpiStripItem[]; compactValue?: boolean }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
      {items.map((item) => (
        <Card key={item.label} className={CARD_SURFACE}>
          <CardContent className="p-2.5 sm:px-3 sm:py-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{item.label}</span>
              {item.right}
            </div>
            <p className={cn(compactValue ? "text-base xl:text-[17px] mt-1" : "text-lg sm:text-xl mt-1.5", "font-black text-slate-900 dark:text-white tabular-nums truncate", item.valueClassName)} title={item.valueTitle}>
              {item.value}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate" title={item.subtextTitle}>{item.subtext}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export interface HealthDriverFactor { key: string; label: string; weight: number; score: number; status: string; detail: string; }

export function HealthScoreDriversCard({ score, factors, footer, className }: { score: number; factors: HealthDriverFactor[]; footer?: React.ReactNode; className?: string }) {
  return (
    <SectionCard className={cn("h-full", className)} contentClassName="flex flex-col justify-between h-full gap-2">
      <div>
        <div className="flex items-center justify-between mb-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">Health Score Drivers</h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Weighted composite (0–100)</p>
          </div>
          <Badge variant="outline" className="text-xs font-black tabular-nums">{score}/100</Badge>
        </div>
        <div className="space-y-2">
          {factors.map((f) => (
            <div key={f.key} className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{f.label} <span className="text-[10px] text-slate-400 font-medium">({f.weight}%)</span></span>
                <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">{f.score}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-500", f.status === "strong" ? "bg-emerald-500" : f.status === "moderate" ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${Math.max(4, f.score)}%` }} />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{f.detail}</p>
            </div>
          ))}
        </div>
      </div>
      {footer}
    </SectionCard>
  );
}

export function KeyValueRows({ rows, divided = false }: { rows: Array<[string, React.ReactNode, string?]>; divided?: boolean }) {
  return (
    <div className={divided ? "divide-y divide-slate-100 dark:divide-zinc-800 text-xs" : "space-y-1.5 text-xs"}>
      {rows.map(([label, val, valClass]) => (
        <div key={label} className={cn("flex items-center justify-between gap-2", divided && "py-1.5")}>
          <span className="text-slate-500">{label}</span>
          <span className={cn("font-semibold tabular-nums text-slate-900 dark:text-white", valClass)}>{val}</span>
        </div>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder, className = "w-full sm:w-64" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-8 pl-8 text-xs rounded-lg" />
    </div>
  );
}

export function SegmentedSwitch<T extends string>({
  value, onChange, options, size = "md", className,
}: {
  value: T; onChange: (val: T) => void;
  options: Array<{ key: T; label: React.ReactNode; activeClassName?: string }>;
  size?: "sm" | "md"; className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center bg-slate-100 dark:bg-zinc-800 p-0.5 rounded-lg border border-slate-200/80 dark:border-zinc-700/80 flex-wrap", className)}>
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChange(opt.key)}
          className={cn(
            size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs",
            "font-bold rounded-md transition-all inline-flex items-center gap-1.5 cursor-pointer",
            value === opt.key ? cn("bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-xs", opt.activeClassName) : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export interface ClientPager<T> {
  items: T[]; total: number; safePage: number; totalPages: number;
  pageSize: TablePageSize; setPage: (p: number) => void; setPageSize: (s: TablePageSize) => void;
}

export function useClientPagination<T>(rows: T[], resetKey: string, initialSize: TablePageSize = 10): ClientPager<T> {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(initialSize);
  useEffect(() => { setPage(1); }, [resetKey]);
  const paged = useMemo(() => paginateRows(rows, page, pageSize), [rows, page, pageSize]);
  return { ...paged, total: rows.length, pageSize, setPage, setPageSize };
}

export interface EntityTableColumn<T> {
  key: string; header: React.ReactNode; align?: "left" | "right"; cellClassName?: string; render: (row: T) => React.ReactNode;
}

export function EntityTable<T>({
  rows, columns, rowKey, rowClassName, emptyContent, footerRows, pager, entityName,
}: {
  rows: T[]; columns: EntityTableColumn<T>[]; rowKey: (row: T) => string | number;
  rowClassName?: (row: T) => string | undefined; emptyContent: React.ReactNode;
  footerRows?: React.ReactNode; pager?: ClientPager<T>; entityName?: string;
}) {
  const displayRows = pager ? pager.items : rows;
  const totalCount = pager ? pager.total : rows.length;
  return (
    <>
      <div className="overflow-x-auto">
        {totalCount === 0 && !footerRows ? (
          <div className="py-10 text-center text-xs text-slate-400">{emptyContent}</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
              <tr>
                {columns.map((col) => (
                  <th key={col.key} className={cn("py-1.5 px-2.5 font-bold", col.align === "right" && "text-right")}>{col.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {displayRows.length === 0 ? (
                <tr><td colSpan={columns.length} className="py-6 text-center text-slate-400">{emptyContent}</td></tr>
              ) : (
                displayRows.map((row) => (
                  <tr key={rowKey(row)} className={cn("hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors", rowClassName?.(row))}>
                    {columns.map((col) => (
                      <td key={col.key} className={cn("py-1.5 px-2.5", col.align === "right" && "text-right tabular-nums", col.cellClassName)}>
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
              {footerRows}
            </tbody>
          </table>
        )}
      </div>
      {pager && pager.total > 0 && (
        <div className="px-3 pb-2.5 pt-2 border-t border-slate-100 dark:border-zinc-800">
          <TablePagination className="mt-0 sm:mt-0" page={pager.safePage} totalPages={pager.totalPages} total={pager.total} pageSize={pager.pageSize} onPageChange={pager.setPage} onPageSizeChange={pager.setPageSize} entityName={entityName} />
        </div>
      )}
    </>
  );
}

export function TableCard({ header, className, children }: { header: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <Card className={cn(CARD_SURFACE, "overflow-hidden", className)}>
      <div className="px-3 py-2 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">{header}</div>
      {children}
    </Card>
  );
}
