"use client";

import type { ReactNode } from "react";
import { ArrowRight, EllipsisVertical, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TablePagination } from "@/components/TablePagination";
import type {
  DataTableAction,
  DataTablePaginationConfig,
} from "@/components/dashboard";
import {
  computeShipmentCbm,
  formatShipmentDateParts,
  type ShipmentRowLike,
} from "@/components/dashboard/shipments/ShipmentColumns";
import {
  cn,
  getInitials,
  getStatusBadgeClass,
  resolveCountryName,
} from "@/lib/core/format";
import { getTrackingUrl } from "@/lib/tracking-links";

function parseIncoterm(raw: unknown): string {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return (parsed as { incoterm?: string } | null)?.incoterm || "";
  } catch {
    return "";
  }
}

export interface ShipmentCardsViewProps<T extends ShipmentRowLike> {
  data: T[];
  loading?: boolean;
  skeletonCards?: number;
  showDeliveryStatus?: boolean;
  onOpenShipment: (id: number) => void;
  rowActions: DataTableAction<T>[];
  selectable?: boolean;
  selectedIds?: number[];
  onToggleSelect?: (id: number) => void;
  onToggleSelectAll?: (ids: number[]) => void;
  onClearSelection?: () => void;
  bulkSummary?: ReactNode;
  bulkActions?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  pagination?: DataTablePaginationConfig;
}

export function ShipmentCardsView<T extends ShipmentRowLike>({
  data,
  loading = false,
  skeletonCards = 6,
  showDeliveryStatus = true,
  onOpenShipment,
  rowActions,
  selectable = false,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  bulkSummary,
  bulkActions,
  emptyTitle = "No shipments found",
  emptyDescription = "Create a new shipment or adjust your period, branch, or status filters.",
  pagination,
}: ShipmentCardsViewProps<T>) {
  const rowIds = data.map((row) => row.id);
  const allSelected =
    selectable &&
    rowIds.length > 0 &&
    rowIds.every((id) => selectedIds.includes(id));

  return (
    <div className="w-full space-y-3">
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {Array.from({ length: skeletonCards }).map((_, idx) => (
            <div
              key={`sk-card-${idx}`}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-28 rounded bg-slate-200/80 dark:bg-zinc-800" />
                <div className="h-5 w-16 rounded bg-slate-200/80 dark:bg-zinc-800" />
              </div>
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full bg-slate-200/80 dark:bg-zinc-800 shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-3/4 rounded bg-slate-200/80 dark:bg-zinc-800" />
                  <div className="h-3 w-1/2 rounded bg-slate-200/80 dark:bg-zinc-800" />
                </div>
              </div>
              <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-zinc-800/60" />
              <div className="grid grid-cols-2 gap-2">
                <div className="h-8 rounded bg-slate-100 dark:bg-zinc-800/60" />
                <div className="h-8 rounded bg-slate-100 dark:bg-zinc-800/60" />
              </div>
              <div className="h-7 w-full rounded bg-slate-100 dark:bg-zinc-800/60" />
            </div>
          ))}
        </div>
      ) : data.length === 0 ? (
        <div className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 py-10 px-4 text-center shadow-xs">
          <p className="text-sm font-medium text-slate-400">{emptyTitle}</p>
          {emptyDescription && (
            <p className="text-xs text-muted-foreground mt-1">
              {emptyDescription}
            </p>
          )}
        </div>
      ) : (
        <>
          {selectable && (
            <div className="flex items-center justify-between px-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  aria-label="Select all shipments"
                  checked={allSelected}
                  onChange={() => onToggleSelectAll?.(rowIds)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-zinc-600 cursor-pointer accent-blue-600"
                />
                <span>Select all ({data.length})</span>
              </label>
              {pagination && (
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Showing {data.length} of {pagination.total} shipments
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {data.map((s) => {
              const isSelected = selectable && selectedIds.includes(s.id);
              const { date, time } = formatShipmentDateParts(
                s.shipmentDate || s.createdAt
              );
              const orig = [s.originCity, s.originCountry]
                .filter(Boolean)
                .join(", ");
              const destCountry =
                s.destinationCountry ||
                resolveCountryName(s.destination || "") ||
                s.destination ||
                "N/A";
              const dest = [s.destinationCity, destCountry]
                .filter(Boolean)
                .join(", ");
              const termParts = [
                parseIncoterm(s.calculatedValues),
                s.packaging,
              ].filter(Boolean);
              const term =
                termParts.length > 0
                  ? termParts.join(" · ")
                  : s.serviceMode || s.deliveryTime || "—";
              const pcs = Number(s.amount || 1);
              const cbm = computeShipmentCbm(s);
              const weight = Number(s.totalWeight ?? s.weight ?? 0);
              const displayTrackingId = s.trackingId?.replace(/^#/, "") || "";
              const trackingUrl = getTrackingUrl({
                trackingId: s.trackingId ?? "",
                vendor: (s as { vendor?: string | null }).vendor ?? undefined,
              });
              const delivStatus = s.deliveryStatus ?? s.status;
              const invStatus =
                s.invoices?.[0]?.status || s.invoiceStatus || "N/A";
              const visibleActions = rowActions.filter((a) => !a.hidden?.(s));

              return (
                <div
                  key={s.id}
                  data-state={isSelected ? "selected" : undefined}
                  className={cn(
                    "rounded-2xl border bg-white dark:bg-zinc-900 shadow-xs hover:shadow-md transition-all p-3.5 flex flex-col gap-3 min-w-0",
                    isSelected
                      ? "border-[#0057FF] dark:border-sky-500 ring-2 ring-[#0057FF]/20 dark:ring-sky-500/20"
                      : "border-blue-200/80 dark:border-zinc-800 hover:border-blue-300 dark:hover:border-zinc-700"
                  )}
                >
                  {/* Header: Checkbox + Booking & Date + Status + Actions */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {selectable && (
                        <input
                          type="checkbox"
                          aria-label={`Select shipment ${s.invoiceNumber || s.id}`}
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(s.id)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-zinc-600 cursor-pointer accent-blue-600 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenShipment(s.id)}
                          className="font-bold text-sm text-[#0057FF] dark:text-sky-400 hover:underline cursor-pointer truncate block"
                        >
                          {s.invoiceNumber || `#${s.id}`}
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {date}
                          {time ? ` · ${time}` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {showDeliveryStatus && delivStatus && (
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${getStatusBadgeClass(
                            delivStatus
                          )}`}
                        >
                          {delivStatus}
                        </span>
                      )}
                      {visibleActions.length > 0 && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                            >
                              <EllipsisVertical className="h-4 w-4" />
                              <span className="sr-only">Open row actions</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            {visibleActions.map((action) => (
                              <DropdownMenuItem
                                key={action.label}
                                disabled={action.disabled?.(s)}
                                onClick={() => action.onClick(s)}
                                className={cn(
                                  "gap-2 cursor-pointer",
                                  action.variant === "destructive" &&
                                    "text-rose-600 focus:text-rose-600 dark:text-rose-400"
                                )}
                              >
                                {action.icon}
                                <span>{action.label}</span>
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>

                  {/* Sender -> Recipient */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-xs font-bold text-blue-600 dark:text-blue-300 shrink-0">
                      {getInitials(s.senderName || "")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                        {s.senderName || "N/A"}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground min-w-0">
                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="truncate">
                          {s.recipientName || "N/A"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Route & Mode Box */}
                  <div className="rounded-xl bg-[#F5F9FF]/80 dark:bg-zinc-950/60 border border-blue-100/80 dark:border-zinc-800 px-3 py-2 space-y-1.5">
                    {orig ? (
                      <div className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100">
                        <span className="truncate">{orig}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="truncate">{dest}</span>
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {dest}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        {s.shippingMode || s.serviceMode || "N/A"}
                      </span>
                      <span className="truncate">{term}</span>
                    </div>
                  </div>

                  {/* Weight / Tracking */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        Weight / CBM
                      </div>
                      <div className="font-semibold tabular-nums mt-0.5 truncate">
                        {weight} kg · {pcs} pcs
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {cbm.toFixed(2)} CBM
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                        Tracking
                      </div>
                      <div className="mt-0.5">
                        {trackingUrl ? (
                          <a
                            href={trackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block max-w-full truncate font-bold text-slate-900 dark:text-white hover:text-[#0057FF] dark:hover:text-sky-400 hover:underline cursor-pointer"
                          >
                            {displayTrackingId || "N/A"}
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenShipment(s.id)}
                            className="inline-block max-w-full truncate text-left font-bold text-slate-900 dark:text-white hover:text-[#0057FF] dark:hover:text-sky-400 hover:underline cursor-pointer"
                          >
                            {displayTrackingId || "N/A"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Footer: Total Value + Invoice Status + View Button */}
                  <div className="mt-auto pt-2.5 border-t border-blue-100/70 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                        {Number(s.totalCost || 0).toLocaleString()}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${getStatusBadgeClass(
                          invStatus
                        )}`}
                      >
                        {invStatus}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenShipment(s.id)}
                      className="h-7 px-2.5 text-[11px] font-medium border-gray-200 dark:border-zinc-700 hover:bg-blue-50 dark:hover:bg-zinc-800 rounded-lg shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3 h-3 mr-1" />
                      View
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {selectable && selectedIds.length > 0 && (bulkActions || bulkSummary) && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-3 rounded-full border border-slate-200 dark:border-zinc-700 bg-slate-900 dark:bg-zinc-900 text-white px-5 py-2.5 shadow-xl">
          <span className="text-xs sm:text-sm font-semibold">
            {selectedIds.length} selected
          </span>
          {bulkSummary && (
            <span className="text-xs sm:text-sm text-slate-300 border-l border-slate-700 pl-3">
              {bulkSummary}
            </span>
          )}
          {bulkActions && (
            <div className="flex items-center gap-2 border-l border-slate-700 pl-3">
              {bulkActions}
            </div>
          )}
          {onClearSelection && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearSelection}
              className="h-7 px-2 text-xs text-slate-300 hover:text-white hover:bg-slate-800"
            >
              Clear
            </Button>
          )}
        </div>
      )}

      {pagination && (
        <TablePagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
          pageSizeOptions={pagination.pageSizeOptions}
          showAllOption={pagination.showAllOption}
          showPageSize={pagination.showPageSize}
          entityName={pagination.entityName}
        />
      )}
    </div>
  );
}
