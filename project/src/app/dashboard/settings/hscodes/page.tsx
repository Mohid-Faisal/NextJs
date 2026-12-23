"use client";

import { useState, useEffect, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { toast } from "sonner";
import {
  Search,
  Plus,
  MoreVertical,
  Edit3,
  Trash2,
  Check,
  ArrowLeft,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";

const DEFAULT_CATEGORIES = [
  "Food & Beverage",
  "Pharmaceuticals",
  "Cosmetics",
  "Packaging",
  "Apparel",
  "General",
];

export default function HsCodesPage() {
  const router = useRouter();
  const [hscodes, setHscodes] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  // Selection
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Modal / Form States
  const [openModal, setOpenModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    code: "",
    description: "",
    category: "General",
    active: true,
  });

  const fetchHsCodes = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/hscodes");
      if (res.ok) {
        const data = await res.json();
        setHscodes(Array.isArray(data) ? data : []);
      } else {
        toast.error("Failed to load HS codes");
      }
    } catch {
      toast.error("Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHsCodes();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    hscodes.forEach((h) => {
      if (h.category) set.add(h.category);
    });
    return Array.from(set);
  }, [hscodes]);

  const filteredCodes = useMemo(() => {
    let res = hscodes;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      res = res.filter(
        (h) =>
          h.code.toLowerCase().includes(q) ||
          h.description.toLowerCase().includes(q) ||
          (h.category || "").toLowerCase().includes(q)
      );
    }
    if (categoryFilter !== "all") {
      res = res.filter((h) => (h.category || "General") === categoryFilter);
    }
    if (statusFilter === "active") {
      res = res.filter((h) => Boolean(h.active));
    } else if (statusFilter === "inactive") {
      res = res.filter((h) => !h.active);
    }
    return res;
  }, [hscodes, search, categoryFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [search, categoryFilter, statusFilter, pageSize]);

  const total = filteredCodes.length;
  const totalPages =
    pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const paginatedCodes = useMemo(() => {
    if (pageSize === "all") return filteredCodes;
    const start = (page - 1) * pageSize;
    return filteredCodes.slice(start, start + pageSize);
  }, [filteredCodes, page, pageSize]);

  const allPageSelected =
    paginatedCodes.length > 0 &&
    paginatedCodes.every((h) => selectedIds.includes(h.id));

  const handleToggleSelectAll = () => {
    if (allPageSelected) {
      const pageIds = new Set(paginatedCodes.map((h) => h.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...paginatedCodes.map((h) => h.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleToggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Add / Update HS Code
  const handleSaveHsCode = async () => {
    if (!form.code.trim() || !form.description.trim()) {
      toast.error("Please fill in HS Code and Description");
      return;
    }
    try {
      const url = "/api/settings/hscodes";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingId ? { id: editingId, ...form } : form),
      });

      if (res.ok) {
        toast.success(editingId ? "HS Code updated" : "HS Code created");
        setOpenModal(false);
        setEditingId(null);
        fetchHsCodes();
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || "Failed to save HS Code");
      }
    } catch {
      toast.error("Something went wrong");
    }
  };

  // Delete HS Code
  const handleDeleteHsCode = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this HS Code?")) return;
    try {
      const res = await fetch(`/api/settings/hscodes?id=${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("HS Code deleted successfully");
        setSelectedIds((prev) => prev.filter((item) => item !== id));
        fetchHsCodes();
      } else {
        toast.error("Failed to delete HS Code");
      }
    } catch {
      toast.error("Something went wrong");
    }
  };

  // Bulk Actions
  const handleBulkToggleActive = async (activeValue: boolean) => {
    if (selectedIds.length === 0) return;
    setBulkProcessing(true);
    try {
      const selectedRows = hscodes.filter((h) => selectedIds.includes(h.id));
      await Promise.all(
        selectedRows.map((h) =>
          fetch("/api/settings/hscodes", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: h.id,
              code: h.code,
              description: h.description,
              category: h.category || "General",
              active: activeValue,
            }),
          })
        )
      );
      toast.success(
        `${selectedRows.length} HS code${selectedRows.length === 1 ? "" : "s"} ${
          activeValue ? "activated" : "deactivated"
        }`
      );
      setSelectedIds([]);
      fetchHsCodes();
    } catch {
      toast.error("Failed to update selected HS codes");
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (
      !window.confirm(
        `Are you sure you want to delete ${selectedIds.length} selected HS code(s)?`
      )
    )
      return;
    setBulkProcessing(true);
    try {
      await Promise.all(
        selectedIds.map((id) =>
          fetch(`/api/settings/hscodes?id=${id}`, { method: "DELETE" })
        )
      );
      toast.success(
        `Deleted ${selectedIds.length} HS code${selectedIds.length === 1 ? "" : "s"}`
      );
      setSelectedIds([]);
      fetchHsCodes();
    } catch {
      toast.error("Failed to delete selected HS codes");
    } finally {
      setBulkProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] w-full text-sm text-gray-500">
        Loading HS Codes...
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full min-w-0 max-w-full overflow-x-hidden bg-gray-50 dark:bg-zinc-950 transition-all duration-300 ml-0 min-h-[calc(100vh-64px)]">
      {/* Header section with back button */}
      <div className="flex items-center gap-3 mb-6">
        <Button
          variant="outline"
          size="icon"
          onClick={() => router.back()}
          className="h-9 w-9 rounded-lg border-gray-250 hover:bg-gray-100"
        >
          <ArrowLeft className="w-4 h-4 text-gray-650" />
        </Button>
        <div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">
            HS Codes Configuration
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Manage HS codes for international shipments and customs clearance.
          </p>
        </div>
      </div>

      <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
        <CardContent className="pt-6 space-y-5">
          {/* Single-row Search, Filters & Add HS Code */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="Search HS codes or descriptions..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-10 text-xs rounded-lg border-gray-200 dark:border-zinc-700"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-full sm:w-[170px] h-10 text-xs rounded-lg border-gray-200 dark:border-zinc-700">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-[140px] h-10 text-xs rounded-lg border-gray-200 dark:border-zinc-700">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active Only</SelectItem>
                  <SelectItem value="inactive">Inactive Only</SelectItem>
                </SelectContent>
              </Select>

              <Button
                onClick={() => {
                  setEditingId(null);
                  setForm({
                    code: "",
                    description: "",
                    category: "General",
                    active: true,
                  });
                  setOpenModal(true);
                }}
                className="h-10 bg-[#4F46E5] hover:bg-[#4338CA] text-white flex items-center gap-1.5 text-xs font-semibold px-4 rounded-lg shadow-sm shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add HS Code
              </Button>
            </div>
          </div>

          {/* Bulk Selection Actions Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 text-xs">
              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                {selectedIds.length} item{selectedIds.length === 1 ? "" : "s"} selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkProcessing}
                  onClick={() => handleBulkToggleActive(true)}
                  className="h-8 text-xs border-green-300 text-green-700 hover:bg-green-50 dark:border-green-800 dark:text-green-400 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                  Activate
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkProcessing}
                  onClick={() => handleBulkToggleActive(false)}
                  className="h-8 text-xs border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-400 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5 mr-1" />
                  Deactivate
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkProcessing}
                  onClick={handleBulkDelete}
                  className="h-8 text-xs border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Delete
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={bulkProcessing}
                  onClick={() => setSelectedIds([])}
                  className="h-8 text-xs text-gray-600 dark:text-gray-300 cursor-pointer"
                >
                  Clear
                </Button>
              </div>
            </div>
          )}

          {/* Table with auto-fitted column widths */}
          <div className="overflow-x-auto border border-gray-100 dark:border-zinc-850 rounded-xl">
            <table className="w-full table-auto text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 dark:bg-zinc-800/40 text-[11px] font-bold text-gray-500 dark:text-zinc-400 border-b border-gray-100 dark:border-zinc-800">
                  <th className="w-12 px-4 py-4">
                    <input
                      type="checkbox"
                      aria-label="Select all HS codes on page"
                      className="rounded border-gray-300 dark:border-gray-700 text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer"
                      checked={allPageSelected}
                      onChange={handleToggleSelectAll}
                    />
                  </th>
                  <th className="w-36 px-4 py-4 whitespace-nowrap">HS Code</th>
                  <th className="min-w-[260px] px-4 py-4">Description</th>
                  <th className="w-44 px-4 py-4 whitespace-nowrap">Category</th>
                  <th className="w-28 px-4 py-4 whitespace-nowrap">Active</th>
                  <th className="w-20 px-4 py-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-zinc-800 text-xs text-gray-700 dark:text-zinc-300">
                {paginatedCodes.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-sm text-gray-400"
                    >
                      No HS codes match your filters.
                    </td>
                  </tr>
                ) : (
                  paginatedCodes.map((h) => (
                    <tr
                      key={h.id}
                      className={`hover:bg-gray-50/50 dark:hover:bg-zinc-800/20 ${
                        selectedIds.includes(h.id)
                          ? "bg-indigo-50/40 dark:bg-indigo-950/20"
                          : ""
                      }`}
                    >
                      <td className="w-12 px-4 py-4">
                        <input
                          type="checkbox"
                          aria-label={`Select HS code ${h.code}`}
                          className="rounded border-gray-300 dark:border-gray-700 text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer"
                          checked={selectedIds.includes(h.id)}
                          onChange={() => handleToggleSelect(h.id)}
                        />
                      </td>
                      <td className="px-4 py-4 font-mono font-bold text-gray-900 dark:text-white whitespace-nowrap">
                        {h.code}
                      </td>
                      <td
                        className="px-4 py-4 text-gray-650 dark:text-zinc-400"
                        title={h.description}
                      >
                        {h.description}
                      </td>
                      <td className="px-4 py-4 font-medium whitespace-nowrap">
                        {h.category || "General"}
                      </td>
                      <td className="px-4 py-4">
                        {h.active ? (
                          <span className="inline-flex items-center gap-1 text-green-600 font-bold text-xs bg-green-50 dark:bg-green-950/20 px-2 py-0.5 rounded border border-green-200/20">
                            <Check className="w-3.5 h-3.5" />
                            Yes
                          </span>
                        ) : (
                          <span className="text-gray-400">No</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-gray-400 hover:text-gray-700 dark:hover:text-white"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => {
                                setEditingId(h.id);
                                setForm({
                                  code: h.code,
                                  description: h.description,
                                  category: h.category || "General",
                                  active: h.active,
                                });
                                setOpenModal(true);
                              }}
                              className="flex items-center gap-2"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDeleteHsCode(h.id)}
                              className="flex items-center gap-2 text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            entityName="HS codes"
          />
        </CardContent>
      </Card>

      {/* Add / Edit HS Code Modal */}
      <Dialog open={openModal} onOpenChange={(open) => !open && setOpenModal(false)}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit HS Code" : "Add HS Code"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-xs">HS Code</Label>
              <Input
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                placeholder="e.g. 0901.21"
                className="text-xs rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Description</Label>
              <Input
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="e.g. Roasted coffee"
                className="text-xs rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Category</Label>
              <Select
                value={form.category}
                onValueChange={(val) =>
                  setForm((prev) => ({ ...prev, category: val }))
                }
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="Select Category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between pt-2">
              <Label className="text-xs">Active Status</Label>
              <Switch
                checked={form.active}
                onCheckedChange={(val) =>
                  setForm((prev) => ({ ...prev, active: val }))
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpenModal(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveHsCode} className="bg-[#4F46E5] text-white">
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
