"use client";

import { cn } from "@/lib/core/format";

export interface HeaderStatTabItem {
  id: string;
  label: string;
  value: string | number;
  active?: boolean;
  onClick?: () => void;
  valueClassName?: string;
  activeClassName?: string;
  hoverClassName?: string;
  containerClassName?: string;
  minWidthClass?: string;
}

export interface HeaderStatTabsProps {
  items: HeaderStatTabItem[];
  className?: string;
}

/**
 * Compact top-right segmented tab / stat pill selector matching the original
 * dashboard header bar across Customers, Vendors, Recipients, Shipments,
 * Invoices/Bills, Payments, and Balances pages.
 */
export function HeaderStatTabs({ items, className }: HeaderStatTabsProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 sm:gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 flex-wrap sm:flex-nowrap",
        className
      )}
    >
      {items.map((item) => {
        const minW = item.minWidthClass ?? "min-w-[110px]";
        const body = (
          <>
            <span
              className={cn(
                "text-lg sm:text-xl font-bold tabular-nums",
                item.valueClassName ?? "text-blue-600 dark:text-blue-300"
              )}
            >
              {item.value}
            </span>
            <span className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5 whitespace-nowrap">
              {item.label}
            </span>
          </>
        );

        if (!item.onClick) {
          return (
            <div
              key={item.id}
              className={cn(
                "px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center select-none",
                minW,
                item.containerClassName ??
                  "bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-sm border border-gray-200/40 dark:border-zinc-700/40"
              )}
            >
              {body}
            </div>
          );
        }

        return (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={cn(
              "px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md flex flex-col items-center justify-center transition-all cursor-pointer",
              minW,
              item.active
                ? (item.activeClassName ??
                    "bg-white dark:bg-zinc-700 shadow-sm border border-gray-200/70 dark:border-zinc-600 text-indigo-600 dark:text-indigo-400")
                : cn(
                    "bg-transparent text-gray-600 dark:text-gray-300",
                    item.hoverClassName ??
                      "hover:bg-blue-50/60 dark:hover:bg-blue-900/20"
                  )
            )}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}
