import { cn } from "@/lib/core/format";

export interface DashboardLoadingProps {
  variant?: "default" | "table" | "cards";
  cards?: number;
  rows?: number;
  className?: string;
}

/**
 * Shared route-level loading skeleton replacing duplicated `loading.tsx` files
 * across `src/app/dashboard`.
 */
export function DashboardLoading({
  variant = "table",
  cards = 4,
  rows = 7,
  className,
}: DashboardLoadingProps) {
  return (
    <div
      className={cn(
        "p-4 sm:p-6 lg:p-8 space-y-6 animate-pulse",
        className
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-52 rounded-md bg-slate-200 dark:bg-zinc-800" />
          <div className="h-4 w-72 rounded-md bg-slate-100 dark:bg-zinc-800/70" />
        </div>
        <div className="h-9 w-28 rounded-md bg-slate-200 dark:bg-zinc-800" />
      </div>

      {(variant === "default" || variant === "cards" || variant === "table") && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: cards }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl border border-slate-200/70 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-zinc-800" />
              <div className="h-6 w-32 rounded bg-slate-200 dark:bg-zinc-800" />
            </div>
          ))}
        </div>
      )}

      {variant !== "cards" && (
        <div className="rounded-xl border border-slate-200/70 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <div className="flex flex-wrap gap-2 pb-2">
            <div className="h-9 w-64 rounded-md bg-slate-100 dark:bg-zinc-800" />
            <div className="h-9 w-36 rounded-md bg-slate-100 dark:bg-zinc-800" />
            <div className="h-9 w-36 rounded-md bg-slate-100 dark:bg-zinc-800" />
          </div>
          {Array.from({ length: rows }).map((_, idx) => (
            <div
              key={idx}
              className="h-10 w-full rounded-md bg-slate-100/80 dark:bg-zinc-800/60"
            />
          ))}
        </div>
      )}
    </div>
  );
}
