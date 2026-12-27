"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { TablePageSize } from "@/components/TablePagination";

export type SortOrder = "asc" | "desc";

export interface UseTableStateOptions<TSort extends string = string> {
  initialPage?: number;
  initialPageSize?: TablePageSize;
  initialSortField?: TSort;
  initialSortOrder?: SortOrder;
  initialColumns?: Record<string, boolean>;
  debounceMs?: number;
}

export interface UseTableStateResult<
  TSort extends string = string,
  TId extends string | number = number,
> {
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  pageSize: TablePageSize;
  setPageSize: (size: TablePageSize) => void;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  debouncedSearch: string;
  sortField: TSort;
  sortOrder: SortOrder;
  setSortField: Dispatch<SetStateAction<TSort>>;
  setSortOrder: Dispatch<SetStateAction<SortOrder>>;
  handleSort: (field: TSort) => void;
  visibleColumns: Record<string, boolean>;
  setVisibleColumns: Dispatch<SetStateAction<Record<string, boolean>>>;
  toggleColumn: (columnId: string) => void;
  selectedIds: TId[];
  setSelectedIds: Dispatch<SetStateAction<TId[]>>;
  toggleSelect: (id: TId) => void;
  toggleSelectAll: (ids: TId[]) => void;
  isAllSelected: (ids: TId[]) => boolean;
  clearSelection: () => void;
  getTotalPages: (total: number) => number;
  paginate: <TRow>(rows: TRow[]) => TRow[];
}

/**
 * Shared state controller for dashboard tables: pagination, debounced search,
 * column sorting, column visibility toggles, and row multi-selection.
 */
export function useTableState<
  TSort extends string = string,
  TId extends string | number = number,
>(
  options: UseTableStateOptions<TSort> = {}
): UseTableStateResult<TSort, TId> {
  const {
    initialPage = 1,
    initialPageSize = 10,
    initialSortField = "" as TSort,
    initialSortOrder = "desc",
    initialColumns = {},
    debounceMs = 300,
  } = options;

  const [page, setPage] = useState<number>(initialPage);
  const [pageSize, setPageSizeRaw] = useState<TablePageSize>(initialPageSize);
  const [searchTerm, setSearchTermRaw] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [sortField, setSortField] = useState<TSort>(initialSortField);
  const [sortOrder, setSortOrder] = useState<SortOrder>(initialSortOrder);
  const [visibleColumns, setVisibleColumns] =
    useState<Record<string, boolean>>(initialColumns);
  const [selectedIds, setSelectedIds] = useState<TId[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [searchTerm, debounceMs]);

  const setSearchTerm = useCallback((value: string) => {
    setSearchTermRaw(value);
    setPage(1);
  }, []);

  const setPageSize = useCallback((size: TablePageSize) => {
    setPageSizeRaw(size);
    setPage(1);
  }, []);

  const handleSort = useCallback(
    (field: TSort) => {
      if (sortField === field) {
        setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortField(field);
        setSortOrder("asc");
      }
      setPage(1);
    },
    [sortField]
  );

  const toggleColumn = useCallback((columnId: string) => {
    setVisibleColumns((prev) => ({
      ...prev,
      [columnId]: prev[columnId] === false,
    }));
  }, []);

  const toggleSelect = useCallback((id: TId) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const isAllSelected = useCallback(
    (ids: TId[]) => ids.length > 0 && ids.every((id) => selectedIds.includes(id)),
    [selectedIds]
  );

  const toggleSelectAll = useCallback((ids: TId[]) => {
    setSelectedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.includes(id));
      if (allSelected) {
        const drop = new Set<TId>(ids);
        return prev.filter((id) => !drop.has(id));
      }
      const next = new Set<TId>(prev);
      ids.forEach((id) => next.add(id));
      return Array.from(next);
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const getTotalPages = useCallback(
    (total: number) =>
      pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / pageSize)),
    [pageSize]
  );

  const paginate = useCallback(
    <TRow,>(rows: TRow[]): TRow[] => {
      if (pageSize === "all") return rows;
      const start = (page - 1) * pageSize;
      return rows.slice(start, start + pageSize);
    },
    [page, pageSize]
  );

  return useMemo(
    () => ({
      page,
      setPage,
      pageSize,
      setPageSize,
      searchTerm,
      setSearchTerm,
      debouncedSearch,
      sortField,
      sortOrder,
      setSortField,
      setSortOrder,
      handleSort,
      visibleColumns,
      setVisibleColumns,
      toggleColumn,
      selectedIds,
      setSelectedIds,
      toggleSelect,
      toggleSelectAll,
      isAllSelected,
      clearSelection,
      getTotalPages,
      paginate,
    }),
    [
      page,
      setPage,
      pageSize,
      setPageSize,
      searchTerm,
      setSearchTerm,
      debouncedSearch,
      sortField,
      sortOrder,
      setSortField,
      setSortOrder,
      handleSort,
      visibleColumns,
      setVisibleColumns,
      toggleColumn,
      selectedIds,
      setSelectedIds,
      toggleSelect,
      toggleSelectAll,
      isAllSelected,
      clearSelection,
      getTotalPages,
      paginate,
    ]
  );
}
