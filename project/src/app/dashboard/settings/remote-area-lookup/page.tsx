"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { Calendar, FileSpreadsheet, Globe, MapPin, Paperclip, Plane, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, FilterBar, KpiGrid, PageHeader, type DataTableColumn, type KpiItem } from "@/components/dashboard";
import { useApiMutation, useApiQuery, useTableState } from "@/hooks";

interface RemoteAreaEntry {
  id?: number | string; company?: string; country?: string; iataCode?: string;
  low?: string; high?: string; city?: string; filename?: string; uploadedAt?: string;
}
interface RemoteAreaRes { success?: boolean; data?: RemoteAreaEntry[]; message?: string }

export default function RemoteAreaLookupPage() {
  const [selectedCompany, setSelectedCompany] = useState("");
  const table = useTableState<keyof RemoteAreaEntry, string>({ initialPageSize: 25, initialSortOrder: "asc", debounceMs: 200 });

  const { data: areas = [], loading, refetch } = useApiQuery<RemoteAreaEntry[], RemoteAreaRes>("/api/remote-areas", undefined, {
    select: (r) => (r.success && Array.isArray(r.data) ? r.data : []),
  });
  const { mutate: uploadFile, loading: uploading } = useApiMutation<FormData, RemoteAreaRes>("/api/remote-areas", { method: "POST" });
  const { mutate: deleteAreas, loading: deleting } = useApiMutation<undefined, RemoteAreaRes>("/api/remote-areas", { method: "DELETE" });

  const { stats, companies, formattedTime } = useMemo(() => {
    const countrySet = new Set<string>(), iataSet = new Set<string>(), companySet = new Set<string>();
    let withCities = 0;
    for (const a of areas) {
      if (a.country) countrySet.add(a.country);
      if (a.iataCode) iataSet.add(a.iataCode);
      if (a.company) companySet.add(a.company);
      if (a.city) withCities++;
    }
    const rawTime = areas[0]?.uploadedAt;
    const time = rawTime
      ? new Date(String(rawTime).replace(/Z$/, "")).toLocaleString("en-PK", {
          timeZone: "Asia/Karachi", hour12: true, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
        })
      : "";
    return {
      companies: Array.from(companySet).sort(),
      formattedTime: time,
      stats: { total: areas.length, countries: countrySet.size, iata: iataSet.size, withCities, filename: areas[0]?.filename || "—" },
    };
  }, [areas]);

  const filtered = useMemo(() => {
    let rows = selectedCompany ? areas.filter((a) => a.company === selectedCompany) : areas;
    const term = table.debouncedSearch.toLowerCase();
    if (term) {
      const num = parseFloat(term);
      const isNum = !Number.isNaN(num) && term === num.toString();
      rows = rows.filter((a) => {
        if (isNum) {
          const lo = parseFloat(a.low || "0"), hi = parseFloat(a.high || "0");
          if ((!Number.isNaN(lo) && !Number.isNaN(hi) && num >= lo && num <= hi) || a.low?.includes(term) || a.high?.includes(term)) return true;
        }
        return [a.company, a.country, a.iataCode, a.low, a.high, a.city].some((v) => v?.toLowerCase().includes(term));
      });
    }
    if (!table.sortField) return rows;
    const k = table.sortField;
    return [...rows].sort((a, b) => (table.sortOrder === "asc" ? String(a[k] ?? "").localeCompare(String(b[k] ?? "")) : String(b[k] ?? "").localeCompare(String(a[k] ?? ""))));
  }, [areas, selectedCompany, table.debouncedSearch, table.sortField, table.sortOrder]);

  const totalPages = table.getTotalPages(filtered.length);
  const safePage = Math.min(table.page, totalPages);
  const paginated = useMemo(
    () => (table.pageSize === "all" ? filtered : filtered.slice((safePage - 1) * table.pageSize, safePage * table.pageSize)),
    [filtered, safePage, table.pageSize]
  );

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await uploadFile(fd);
    if (res?.success) { toast.success("Remote area list uploaded successfully!"); await refetch(); }
    else if (res) toast.error(res.message || "Upload failed");
  };

  const handleDelete = async () => {
    const msg = selectedCompany ? `Delete all remote area data for "${selectedCompany}"? This action cannot be undone.` : "Delete all remote area data? This action cannot be undone.";
    if (!window.confirm(msg)) return;
    const url = selectedCompany ? `/api/remote-areas?company=${encodeURIComponent(selectedCompany)}` : "/api/remote-areas";
    const res = await deleteAreas(undefined, { url, method: "DELETE" });
    if (res?.success) {
      toast.success(selectedCompany ? `Deleted remote area data for "${selectedCompany}"` : "All remote area data deleted!");
      setSelectedCompany("");
      table.setSearchTerm("");
      await refetch();
    } else if (res) toast.error(res.message || "Failed to delete remote area data");
  };

  const kpis: KpiItem[] = [
    { id: "total", title: "Total Entries", value: stats.total.toLocaleString() },
    { id: "countries", title: "Unique Countries", value: stats.countries.toLocaleString(), icon: <Globe className="w-4 h-4" />, iconBgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" },
    { id: "iata", title: "Unique IATA Codes", value: stats.iata.toLocaleString(), icon: <Plane className="w-4 h-4" />, iconBgClass: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" },
    { id: "cities", title: "With Cities", value: stats.withCities.toLocaleString() },
    { id: "file", title: "Latest File", value: stats.filename, icon: <FileSpreadsheet className="w-4 h-4" />, iconBgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400", valueClassName: "text-sm font-semibold" },
  ];

  const columns: DataTableColumn<RemoteAreaEntry>[] = [
    { id: "company", header: "Company", sortKey: "company", className: "font-medium", cell: (a) => a.company || "—" },
    { id: "country", header: "Country", sortKey: "country", cell: (a) => a.country || "—" },
    { id: "iataCode", header: "IATA Code", sortKey: "iataCode", cell: (a) => (a.iataCode ? <Badge variant="outline" className="font-mono text-[11px]">{a.iataCode}</Badge> : "—") },
    { id: "low", header: "Low", sortKey: "low", className: "font-mono tabular-nums", cell: (a) => a.low || "—" },
    { id: "high", header: "High", sortKey: "high", className: "font-mono tabular-nums", cell: (a) => a.high || "—" },
    { id: "city", header: "City", sortKey: "city", className: "text-muted-foreground", cell: (a) => a.city || "—" },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full min-w-0 max-w-full bg-gray-50/60 dark:bg-zinc-950 min-h-[calc(100vh-64px)]">
      <div className="max-w-7xl mx-auto">
        <PageHeader
          showBackButton backHref="/dashboard/settings"
          title="Remote Area Catalog"
          description="Manage carrier remote-area postal ranges, cities, and IATA zones at scale."
          icon={<MapPin className="w-6 h-6 text-blue-600" />}
          badge={formattedTime ? <Badge variant="secondary" className="px-3 py-1 text-xs gap-1.5"><Calendar className="w-3.5 h-3.5 text-blue-600" />Last updated: {formattedTime}</Badge> : undefined}
        />
        <KpiGrid items={kpis} columns={5} loading={loading} />
        <FilterBar
          search={table.searchTerm}
          onSearchChange={table.setSearchTerm}
          searchPlaceholder="Company, country, IATA, zip, city..."
          filters={companies.length > 0 ? [{
            id: "company", value: selectedCompany || "all", placeholder: "All Companies", className: "w-48",
            onChange: (v) => { setSelectedCompany(v === "all" ? "" : v); table.setSearchTerm(""); },
            options: [{ value: "all", label: "All Companies" }, ...companies.map((c) => ({ value: c, label: c }))],
          }] : []}
          extraRight={
            <>
              <label htmlFor="remote-area-file" className={`inline-flex items-center gap-1.5 px-3.5 h-9 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer ${uploading ? "pointer-events-none opacity-50" : ""}`}>
                <Paperclip className="w-3.5 h-3.5" />{uploading ? "Uploading..." : "Upload Excel / CSV / PDF"}
              </label>
              <input id="remote-area-file" type="file" accept=".xlsx,.xls,.csv,.pdf" onChange={(e) => void handleUpload(e)} disabled={uploading} className="hidden" />
              <Button type="button" variant="destructive" size="sm" onClick={() => void handleDelete()} disabled={areas.length === 0 || deleting} className="h-9 text-xs">
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />{selectedCompany ? `Delete ${selectedCompany}` : "Delete All"}
              </Button>
            </>
          }
        />
        <DataTable
          data={paginated}
          columns={columns}
          getRowId={(a, i) => String(a.id ?? `${a.company}-${a.low}-${i}`)}
          loading={loading}
          sortField={table.sortField}
          sortOrder={table.sortOrder}
          onSort={(f) => table.handleSort(f as keyof RemoteAreaEntry)}
          emptyTitle={areas.length > 0 ? "No matching remote area entries found." : "No remote area data found"}
          emptyDescription={areas.length > 0 ? "Try adjusting your search or carrier filter." : "Upload an Excel, CSV, or PDF file to get started."}
          pagination={filtered.length > 0 ? {
            page: safePage, totalPages, total: filtered.length, pageSize: table.pageSize,
            onPageChange: table.setPage, onPageSizeChange: table.setPageSize,
            pageSizeOptions: [10, 25, 50, 100], showAllOption: false, entityName: "entries",
          } : undefined}
        />
      </div>
    </div>
  );
}
