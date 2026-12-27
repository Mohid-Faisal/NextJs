"use client";

import { useState, type ReactNode } from "react";
import {
  Calendar,
  Download,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  Table as TableIcon,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  TableViewOptions,
  type ColumnOption,
} from "@/components/TableViewOptions";
import type { ExportTableOptions } from "@/lib/exportReports";
import { cn } from "@/lib/core/format";
import {
  STANDARD_PERIOD_OPTIONS,
  type PeriodOptionItem,
} from "@/hooks/usePeriodFilter";

export type ExportFormat = "csv" | "pdf" | "print";

export interface ExportMenuProps {
  onExport?: (format: ExportFormat) => void | Promise<void>;
  getExportOptions?: () => Omit<ExportTableOptions, "format"> | Promise<Omit<ExportTableOptions, "format">>;
  formats?: ExportFormat[];
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  className?: string;
}

/**
 * Unified CSV/Excel, Print, and PDF export dropdown powered by `exportTable`.
 */
export function ExportMenu({
  onExport,
  getExportOptions,
  formats = ["csv", "print", "pdf"],
  disabled = false,
  loading: externalLoading = false,
  label = "Export",
  className,
}: ExportMenuProps) {
  const [busy, setBusy] = useState(false);
  const isLoading = externalLoading || busy;

  const trigger = async (format: ExportFormat) => {
    try {
      setBusy(true);
      if (onExport) {
        await onExport(format);
      } else if (getExportOptions) {
        const [opts, { exportTable }] = await Promise.all([
          getExportOptions(),
          import("@/lib/exportReports"),
        ]);
        await exportTable({ ...opts, format } as ExportTableOptions);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || isLoading}
          className={cn(
            "h-9 px-3 bg-white text-gray-800 hover:bg-gray-100 border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 gap-1.5 rounded-lg text-xs font-semibold shadow-sm shrink-0",
            className
          )}
        >
          {isLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          <span>{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {formats.includes("csv") && (
          <DropdownMenuItem
            onClick={() => void trigger("csv")}
            className="gap-2 cursor-pointer"
          >
            <TableIcon className="h-4 w-4 text-emerald-600" />
            <span>Export Excel / CSV</span>
          </DropdownMenuItem>
        )}
        {formats.includes("print") && (
          <DropdownMenuItem
            onClick={() => void trigger("print")}
            className="gap-2 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-blue-600" />
            <span>Print Report</span>
          </DropdownMenuItem>
        )}
        {formats.includes("pdf") && (
          <DropdownMenuItem
            onClick={() => void trigger("pdf")}
            className="gap-2 cursor-pointer"
          >
            <FileText className="h-4 w-4 text-rose-600" />
            <span>Export PDF</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface FilterSelectConfig {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  className?: string;
}

export interface PeriodFilterBarConfig {
  value: string;
  onChange: (value: string) => void;
  options?: PeriodOptionItem[];
  customStartDate?: string;
  onCustomStartChange?: (value: string) => void;
  customEndDate?: string;
  onCustomEndChange?: (value: string) => void;
  className?: string;
}

export interface FilterBarProps {
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  period?: PeriodFilterBarConfig;
  filters?: FilterSelectConfig[];
  columns?: ColumnOption[];
  visibleColumns?: Record<string, boolean>;
  onToggleColumn?: (columnId: string) => void;
  onExport?: (format: ExportFormat) => void | Promise<void>;
  getExportOptions?: () => Omit<ExportTableOptions, "format"> | Promise<Omit<ExportTableOptions, "format">>;
  exportFormats?: ExportFormat[];
  exportLoading?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  onImport?: () => void;
  importLabel?: string;
  onReset?: () => void;
  hasActiveFilters?: boolean;
  primaryAction?: ReactNode;
  extraLeft?: ReactNode;
  extraRight?: ReactNode;
  className?: string;
}

/**
 * Reusable dashboard toolbar combining search input, period/custom date pickers,
 * select filters, column visibility toggle, ExportMenu, Import, Refresh, and CTA.
 */
export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  period,
  filters = [],
  columns,
  visibleColumns,
  onToggleColumn,
  onExport,
  getExportOptions,
  exportFormats,
  exportLoading,
  onRefresh,
  refreshing = false,
  onImport,
  importLabel = "Import",
  onReset,
  hasActiveFilters = false,
  primaryAction,
  extraLeft,
  extraRight,
  className,
}: FilterBarProps) {
  const periodOptions = period?.options ?? STANDARD_PERIOD_OPTIONS;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 mb-4 lg:flex-row lg:items-center lg:justify-between",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="pl-9 h-9 bg-white dark:bg-zinc-900"
            />
          </div>
        )}

        {filters.map((f) => (
          <Select key={f.id} value={f.value} onValueChange={f.onChange}>
            <SelectTrigger
              className={cn(
                "h-9 w-[150px] bg-white dark:bg-zinc-900",
                f.className
              )}
            >
              <SelectValue placeholder={f.placeholder} />
            </SelectTrigger>
            <SelectContent>
              {f.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}

        {period && (
          <>
            <Select value={period.value} onValueChange={period.onChange}>
              <SelectTrigger
                className={cn(
                  "h-9 w-[165px] bg-white dark:bg-zinc-900",
                  period.className
                )}
              >
                <Calendar className="h-3.5 w-3.5 mr-1.5 text-muted-foreground shrink-0" />
                <SelectValue placeholder="Select period" />
              </SelectTrigger>
              <SelectContent>
                {periodOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {period.value === "custom" &&
              period.onCustomStartChange &&
              period.onCustomEndChange && (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="date"
                    value={period.customStartDate ?? ""}
                    onChange={(e) => period.onCustomStartChange?.(e.target.value)}
                    className="h-9 w-[142px] bg-white dark:bg-zinc-900"
                    aria-label="Start date"
                  />
                  <span className="text-xs text-muted-foreground">to</span>
                  <Input
                    type="date"
                    value={period.customEndDate ?? ""}
                    onChange={(e) => period.onCustomEndChange?.(e.target.value)}
                    className="h-9 w-[142px] bg-white dark:bg-zinc-900"
                    aria-label="End date"
                  />
                </div>
              )}
          </>
        )}

        {hasActiveFilters && onReset && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="h-9 gap-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reset</span>
          </Button>
        )}

        {extraLeft}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {extraRight}

        {columns && visibleColumns && onToggleColumn && (
          <TableViewOptions
            columns={columns}
            visibleColumns={visibleColumns}
            onToggleColumn={onToggleColumn}
          />
        )}

        {onRefresh && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            title="Refresh"
            className="h-9 w-9 p-0 bg-white text-gray-800 hover:bg-gray-100 border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 rounded-lg shadow-sm cursor-pointer"
          >
            <RefreshCw
              className={cn("h-4 w-4", refreshing && "animate-spin")}
            />
          </Button>
        )}

        {onImport && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onImport}
            className="h-9 px-3 bg-white text-gray-800 hover:bg-gray-100 border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 gap-1.5 rounded-lg text-xs font-semibold shadow-sm shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{importLabel}</span>
          </Button>
        )}

        {(onExport || getExportOptions) && (
          <ExportMenu
            onExport={onExport}
            getExportOptions={getExportOptions}
            formats={exportFormats}
            loading={exportLoading}
          />
        )}

        {primaryAction}
      </div>
    </div>
  );
}
