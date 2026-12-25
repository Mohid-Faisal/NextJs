"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Lock, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/format";

export interface DeltaBadgeProps {
  pct: number | null | undefined;
  invertGood?: boolean;
  suffix?: string;
  emptyLabel?: string;
  className?: string;
}

export function DeltaBadge({
  pct,
  invertGood = false,
  suffix = "vs prior",
  emptyLabel = "No prior data",
  className,
}: DeltaBadgeProps) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) {
    return (
      <span
        className={cn(
          "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400",
          className
        )}
      >
        {emptyLabel}
      </span>
    );
  }

  const isPositive = pct >= 0;
  const isGood = invertGood ? !isPositive : isPositive;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold",
        isGood
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
        className
      )}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {Math.abs(pct).toFixed(1)}%{suffix ? ` ${suffix}` : ""}
    </span>
  );
}

export interface AccessOverlayProps {
  type: "permission" | "upgrade";
  message: string;
  title?: string;
  upgradeHref?: string;
  className?: string;
}

export function AccessOverlay({
  type,
  message,
  title = "Access Restricted",
  upgradeHref = "/dashboard/settings/billing",
  className,
}: AccessOverlayProps) {
  return (
    <div
      className={cn(
        "absolute inset-0 bg-white/80 dark:bg-slate-900/85 backdrop-blur-[6px] rounded-xl flex flex-col items-center justify-center text-center p-5 z-10 border border-slate-100 dark:border-slate-800",
        className
      )}
    >
      <div
        className={cn(
          "w-11 h-11 rounded-xl flex items-center justify-center mb-2.5",
          type === "permission"
            ? "bg-red-50 dark:bg-red-950/30 text-red-500"
            : "bg-indigo-50 dark:bg-indigo-950/30 text-indigo-500"
        )}
      >
        {type === "permission" ? (
          <Lock className="w-5 h-5" />
        ) : (
          <Sparkles className="w-5 h-5" />
        )}
      </div>
      <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
        {title}
      </h4>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-[240px] leading-relaxed">
        {message}
      </p>
      {type === "upgrade" && (
        <Link href={upgradeHref}>
          <Button
            size="sm"
            className="mt-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs h-8 px-3 gap-1"
          >
            Upgrade Plan <ArrowUpRight className="w-3.5 h-3.5" />
          </Button>
        </Link>
      )}
    </div>
  );
}

export interface KpiItem {
  id?: string;
  title: string;
  value: string | number;
  subtitle?: string;
  secondaryLabel?: string;
  secondaryValue?: string;
  changePct?: number | null;
  invertDelta?: boolean;
  deltaSuffix?: string;
  icon?: ReactNode;
  iconBgClass?: string;
  valueClassName?: string;
  active?: boolean;
  onClick?: () => void;
  restricted?: {
    type: "permission" | "upgrade";
    title?: string;
    message: string;
  };
}

export interface KpiGridProps {
  items: KpiItem[];
  columns?: 2 | 3 | 4 | 5 | 6;
  loading?: boolean;
  skeletonCount?: number;
  className?: string;
}

const GRID_COLS: Record<NonNullable<KpiGridProps["columns"]>, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5",
  6: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6",
};

/**
 * Responsive KPI stat card grid with optional delta badges, interactive click
 * states, permission/upgrade overlays, and loading skeletons.
 */
export function KpiGrid({
  items,
  columns = 4,
  loading = false,
  skeletonCount,
  className,
}: KpiGridProps) {
  const colClass = GRID_COLS[columns];

  if (loading) {
    const count = skeletonCount ?? (items.length || columns);
    return (
      <div className={cn("grid gap-4 mb-6", colClass, className)}>
        {Array.from({ length: count }).map((_, idx) => (
          <Card key={idx} className="border-slate-200/80 dark:border-zinc-800">
            <CardContent className="p-5 space-y-3 animate-pulse">
              <div className="flex items-center justify-between">
                <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-zinc-800" />
                <div className="h-9 w-9 rounded-lg bg-slate-200 dark:bg-zinc-800" />
              </div>
              <div className="h-7 w-32 rounded bg-slate-200 dark:bg-zinc-800" />
              <div className="h-3 w-20 rounded bg-slate-100 dark:bg-zinc-800/70" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-4 mb-6 items-stretch", colClass, className)}>
      {items.map((item, idx) => (
        <div
          key={item.id ?? `${item.title}-${idx}`}
          className="relative overflow-hidden rounded-xl h-full"
        >
          <Card
            onClick={item.restricted ? undefined : item.onClick}
            className={cn(
              "h-full border-slate-200/80 dark:border-zinc-800 transition-all",
              item.onClick &&
                !item.restricted &&
                "cursor-pointer hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-700",
              item.active &&
                "ring-2 ring-indigo-500 border-indigo-500 dark:border-indigo-400"
            )}
          >
            <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full gap-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground truncate">
                    {item.title}
                  </p>
                  <p
                    className={cn(
                      "text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1 truncate",
                      item.valueClassName
                    )}
                  >
                    {item.value}
                  </p>
                </div>
                {item.icon && (
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex items-center justify-center shrink-0",
                      item.iconBgClass ||
                        "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400"
                    )}
                  >
                    {item.icon}
                  </div>
                )}
              </div>

              {(item.subtitle ||
                item.secondaryValue ||
                item.changePct !== undefined) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                  <div className="truncate">
                    {item.secondaryValue ? (
                      <span>
                        {item.secondaryLabel ? `${item.secondaryLabel}: ` : ""}
                        <span className="font-semibold text-foreground">
                          {item.secondaryValue}
                        </span>
                      </span>
                    ) : (
                      item.subtitle
                    )}
                  </div>
                  {item.changePct !== undefined && (
                    <DeltaBadge
                      pct={item.changePct}
                      invertGood={item.invertDelta}
                      suffix={item.deltaSuffix}
                    />
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {item.restricted && (
            <AccessOverlay
              type={item.restricted.type}
              title={item.restricted.title}
              message={item.restricted.message}
            />
          )}
        </div>
      ))}
    </div>
  );
}
