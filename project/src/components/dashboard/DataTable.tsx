"use client";

import { useMemo, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  EllipsisVertical,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  TablePagination,
  type TablePageSize,
} from "@/components/TablePagination";
import { cn } from "@/lib/core/format";

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  sortKey?: string;
  align?: "left" | "center" | "right";
  className?: string;
  headerClassName?: string;
  cell: (row: T, index: number) => ReactNode;
  footer?: ReactNode;
}

export interface DataTableAction<T> {
  label: string;
  icon?: ReactNode;
  onClick: (row: T) => void;
  variant?: "default" | "destructive";
  hidden?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
}

export interface DataTablePaginationConfig {
  page: number;
  totalPages: number;
  total: number;
  pageSize: TablePageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: TablePageSize) => void;
  pageSizeOptions?: number[];
  showAllOption?: boolean;
  showPageSize?: boolean;
  entityName?: string;
}

export interface DataTableProps<T, TId extends string | number = number> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T, index: number) => TId;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  sortField?: string;
  sortOrder?: "asc" | "desc";
  onSort?: (field: string) => void;
  visibleColumns?: Record<string, boolean>;
  selectable?: boolean;
  selectedIds?: TId[];
  onToggleSelect?: (id: TId) => void;
  onToggleSelectAll?: (ids: TId[]) => void;
  bulkActions?: ReactNode;
  bulkSummary?: ReactNode;
  onClearSelection?: () => void;
  rowActions?: DataTableAction<T>[] | ((row: T) => ReactNode);
  actionsHeader?: string;
  onRowClick?: (row: T) => void;
  rowClassName?: string | ((row: T) => string);
  pagination?: DataTablePaginationConfig;
  className?: string;
}

const ALIGN_CLASS: Record<"left" | "center" | "right", string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

/**
 * Config-driven dashboard data table with sortable columns, visibility toggles,
 * multi-row selection + floating bulk bar, optional footer totals row, row
 * action dropdowns, loading skeletons, and built-in `TablePagination`.
 */
export function DataTable<T, TId extends string | number = number>({
  data,
  columns,
  getRowId,
  loading = false,
  skeletonRows = 6,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filter criteria.",
  emptyAction,
  sortField,
  sortOrder,
  onSort,
  visibleColumns,
  selectable = false,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  bulkActions,
  bulkSummary,
  onClearSelection,
  rowActions,
  actionsHeader = "Actions",
  onRowClick,
  rowClassName,
  pagination,
  className,
}: DataTableProps<T, TId>) {
  const activeColumns = useMemo(
    () =>
      visibleColumns
        ? columns.filter((col) => visibleColumns[col.id] !== false)
        : columns,
    [visibleColumns, columns]
  );

  const hasActionsCol =
    Boolean(rowActions) &&
    (!visibleColumns || visibleColumns.actions !== false);
  const hasFooter = useMemo(
    () => activeColumns.some((col) => col.footer !== undefined),
    [activeColumns]
  );

  const rowIds = useMemo(
    () => data.map((row, idx) => getRowId(row, idx)),
    [data, getRowId]
  );
  const allSelected = useMemo(
    () =>
      selectable &&
      rowIds.length > 0 &&
      rowIds.every((id) => selectedIds.includes(id)),
    [selectable, rowIds, selectedIds]
  );

  const totalColSpan =
    activeColumns.length + (selectable ? 1 : 0) + (hasActionsCol ? 1 : 0);

  const renderSortIcon = (key: string) => {
    if (sortField !== key) {
      return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5" />
    );
  };

  return (
    <div className={cn("w-full", className)}>
      <div className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
        <Table>
          <TableHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800">
            <TableRow className="hover:bg-transparent">
              {selectable && (
                <TableHead className="w-10 px-3">
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allSelected}
                    onChange={() => onToggleSelectAll?.(rowIds)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-zinc-600 cursor-pointer accent-blue-600"
                  />
                </TableHead>
              )}

              {activeColumns.map((col) => {
                const sortable = Boolean(col.sortKey && onSort);
                const align = col.align ?? "left";
                return (
                  <TableHead
                    key={col.id}
                    className={cn(
                      "h-10 py-2.5 px-3 text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap",
                      ALIGN_CLASS[align],
                      sortable && "cursor-pointer select-none hover:text-[#0057FF]",
                      col.headerClassName
                    )}
                    onClick={
                      sortable ? () => onSort?.(col.sortKey as string) : undefined
                    }
                  >
                    <div
                      className={cn(
                        "inline-flex items-center gap-1",
                        align === "right" && "justify-end",
                        align === "center" && "justify-center"
                      )}
                    >
                      <span>{col.header}</span>
                      {sortable && renderSortIcon(col.sortKey as string)}
                    </div>
                  </TableHead>
                );
              })}

              {hasActionsCol && (
                <TableHead className="h-10 py-2.5 px-3 text-right text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {actionsHeader}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
            {loading ? (
              Array.from({ length: skeletonRows }).map((_, rIdx) => (
                <TableRow key={`sk-${rIdx}`} className="animate-pulse">
                  {Array.from({ length: totalColSpan }).map((__, cIdx) => (
                    <TableCell key={cIdx} className="px-3 py-2.5">
                      <div className="h-4 w-full max-w-[140px] rounded bg-slate-200/80 dark:bg-zinc-800" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : data.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={Math.max(1, totalColSpan)}
                  className="py-10 text-center"
                >
                  <p className="text-sm font-medium text-slate-400">
                    {emptyTitle}
                  </p>
                  {emptyDescription && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {emptyDescription}
                    </p>
                  )}
                  {emptyAction && <div className="mt-4">{emptyAction}</div>}
                </TableCell>
              </TableRow>
            ) : (
              data.map((row, rowIdx) => {
                const id = getRowId(row, rowIdx);
                const isSelected = selectable && selectedIds.includes(id);
                const customRowCls =
                  typeof rowClassName === "function"
                    ? rowClassName(row)
                    : rowClassName;

                return (
                  <TableRow
                    key={String(id)}
                    data-state={isSelected ? "selected" : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(
                      "hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors border-blue-100/70 dark:border-zinc-800",
                      onRowClick && "cursor-pointer",
                      isSelected && "bg-blue-50/50 dark:bg-blue-950/20",
                      customRowCls
                    )}
                  >
                    {selectable && (
                      <TableCell
                        className="w-10 px-3 py-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select row ${String(id)}`}
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(id)}
                          className="h-4 w-4 rounded border-slate-300 dark:border-zinc-600 cursor-pointer accent-blue-600"
                        />
                      </TableCell>
                    )}

                    {activeColumns.map((col) => (
                      <TableCell
                        key={col.id}
                        className={cn(
                          "px-3 py-2.5 text-xs",
                          ALIGN_CLASS[col.align ?? "left"],
                          col.className
                        )}
                      >
                        {col.cell(row, rowIdx)}
                      </TableCell>
                    ))}

                    {hasActionsCol && (
                      <TableCell
                        className="px-3 py-2.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {typeof rowActions === "function" ? (
                          rowActions(row)
                        ) : (
                          <RowActionsMenu
                            row={row}
                            actions={rowActions as DataTableAction<T>[]}
                          />
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>

          {hasFooter && !loading && data.length > 0 && (
            <TableFooter>
              <TableRow>
                {selectable && <TableCell className="px-3 py-3" />}
                {activeColumns.map((col) => (
                  <TableCell
                    key={col.id}
                    className={cn(
                      "px-3 py-3 font-semibold",
                      ALIGN_CLASS[col.align ?? "left"],
                      col.className
                    )}
                  >
                    {col.footer ?? null}
                  </TableCell>
                ))}
                {hasActionsCol && <TableCell className="px-3 py-3" />}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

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

function RowActionsMenu<T>({
  row,
  actions,
}: {
  row: T;
  actions: DataTableAction<T>[];
}) {
  const visible = actions.filter((a) => !a.hidden?.(row));
  if (visible.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8">
          <EllipsisVertical className="h-4 w-4" />
          <span className="sr-only">Open row actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {visible.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled?.(row)}
            onClick={() => action.onClick(row)}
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
  );
}
