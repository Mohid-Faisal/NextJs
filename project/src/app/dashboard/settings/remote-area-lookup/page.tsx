"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Calendar,
  FileSpreadsheet,
  Globe,
  MapPin,
  Paperclip,
  Plane,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { TablePagination } from "@/components/TablePagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const RemoteAreaLookupPage = () => {
  const router = useRouter();
  const [remoteAreas, setRemoteAreas] = useState<any[] | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [companies, setCompanies] = useState<string[]>([]);
  const [formattedTime, setFormattedTime] = useState<string>("");
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  useEffect(() => {
    fetchRemoteAreas();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      toast.error("Please select a file to upload.");
      return;
    }

    setIsLoading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/remote-areas", {
        method: "POST",
        body: formData,
      });
      const result = await res.json();
      if (result.success) {
        toast.success("Remote area list uploaded successfully!");
        fetchRemoteAreas();
      } else {
        toast.error(result.message || "Upload failed");
      }
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Failed to upload file");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchRemoteAreas = async () => {
    setFetching(true);
    try {
      const res = await fetch("/api/remote-areas");
      const result = await res.json();
      if (result.success) {
        if (result.data.length > 0 && result.data[0].uploadedAt) {
          const time = String(result.data[0].uploadedAt).replace(/Z$/, "");
          const formatted = new Date(time).toLocaleString("en-PK", {
            timeZone: "Asia/Karachi",
            hour12: true,
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
          setFormattedTime(formatted);
        } else {
          setFormattedTime("");
        }
        setRemoteAreas(result.data);
        const uniqueCompanies = [
          ...new Set(
            result.data.map((area: any) => String(area.company || "")).filter(Boolean)
          ),
        ] as string[];
        setCompanies(uniqueCompanies.sort());
      } else {
        setRemoteAreas([]);
        setFormattedTime("");
        setCompanies([]);
      }
    } catch (error) {
      console.error("Failed to fetch remote areas", error);
      setRemoteAreas([]);
      setCompanies([]);
    } finally {
      setFetching(false);
    }
  };

  // Memoize summary stats so 200k+ rows don't recompute on every render/page change
  const stats = useMemo(() => {
    if (!remoteAreas || remoteAreas.length === 0) {
      return { total: 0, countries: 0, iata: 0, withCities: 0, filename: "—" };
    }
    const countrySet = new Set<string>();
    const iataSet = new Set<string>();
    let withCities = 0;
    for (let i = 0; i < remoteAreas.length; i++) {
      const a = remoteAreas[i];
      if (a.country) countrySet.add(a.country);
      if (a.iataCode) iataSet.add(a.iataCode);
      if (a.city && a.city !== "") withCities++;
    }
    return {
      total: remoteAreas.length,
      countries: countrySet.size,
      iata: iataSet.size,
      withCities,
      filename: remoteAreas[0]?.filename || "Unknown",
    };
  }, [remoteAreas]);

  const filteredAreas = useMemo(() => {
    let filtered = remoteAreas || [];
    if (selectedCompany) {
      filtered = filtered.filter((area) => area.company === selectedCompany);
    }
    if (search.trim()) {
      const term = search.toLowerCase().trim();
      const searchNumber = parseFloat(term);
      const isNumericSearch = !isNaN(searchNumber) && term === searchNumber.toString();

      filtered = filtered.filter((area) => {
        if (isNumericSearch) {
          const low = parseFloat(area.low || "0");
          const high = parseFloat(area.high || "0");
          if (!isNaN(low) && !isNaN(high) && searchNumber >= low && searchNumber <= high) {
            return true;
          }
          if (area.low?.includes(term) || area.high?.includes(term)) {
            return true;
          }
        }
        return (
          area.company?.toLowerCase().includes(term) ||
          area.country?.toLowerCase().includes(term) ||
          area.iataCode?.toLowerCase().includes(term) ||
          area.low?.toLowerCase().includes(term) ||
          area.high?.toLowerCase().includes(term) ||
          area.city?.toLowerCase().includes(term)
        );
      });
    }
    if (!sortConfig) return filtered;
    const { key, direction } = sortConfig;
    return [...filtered].sort((a, b) => {
      const av = String(a[key] ?? "");
      const bv = String(b[key] ?? "");
      return direction === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [search, selectedCompany, remoteAreas, sortConfig]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedCompany, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(filteredAreas.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * itemsPerPage;
  const paginatedAreas = filteredAreas.slice(startIndex, startIndex + itemsPerPage);

  const handleSort = (key: string) => {
    setSortConfig((prev) =>
      prev && prev.key === key && prev.direction === "asc"
        ? { key, direction: "desc" }
        : { key, direction: "asc" }
    );
  };

  const handleDelete = async () => {
    const confirmMessage = selectedCompany
      ? `Delete all remote area data for "${selectedCompany}"? This action cannot be undone.`
      : "Delete all remote area data? This action cannot be undone.";
    if (!window.confirm(confirmMessage)) return;

    try {
      const url = selectedCompany
        ? `/api/remote-areas?company=${encodeURIComponent(selectedCompany)}`
        : "/api/remote-areas";
      const response = await fetch(url, { method: "DELETE" });
      const result = await response.json();
      if (result.success) {
        toast.success(
          selectedCompany
            ? `Deleted remote area data for "${selectedCompany}"`
            : "All remote area data deleted!"
        );
        setSelectedCompany("");
        setSearch("");
        fetchRemoteAreas();
      } else {
        toast.error(result.message || "Failed to delete remote area data");
      }
    } catch (error) {
      console.error("Delete error:", error);
      toast.error("Failed to delete remote area data");
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full min-w-0 max-w-full bg-gray-50/60 dark:bg-zinc-950 min-h-[calc(100vh-64px)]">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => router.back()}
              className="h-9 w-9 rounded-lg shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                <MapPin className="w-5 h-5 text-blue-600" />
                Remote Area Catalog
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Manage carrier remote-area postal ranges, cities, and IATA zones at scale.
              </p>
            </div>
          </div>

          {formattedTime && (
            <Badge variant="secondary" className="px-3 py-1.5 text-xs font-medium gap-1.5 self-start md:self-auto">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              Last updated: {formattedTime}
            </Badge>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card className="border border-border shadow-xs rounded-xl">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Total Entries
              </p>
              <p className="text-xl font-bold text-foreground tabular-nums mt-1">
                {stats.total.toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs rounded-xl">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <Globe className="w-3 h-3 text-emerald-600" />
                Unique Countries
              </p>
              <p className="text-xl font-bold text-foreground tabular-nums mt-1">
                {stats.countries.toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs rounded-xl">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <Plane className="w-3 h-3 text-blue-600" />
                Unique IATA Codes
              </p>
              <p className="text-xl font-bold text-foreground tabular-nums mt-1">
                {stats.iata.toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs rounded-xl">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                With Cities
              </p>
              <p className="text-xl font-bold text-foreground tabular-nums mt-1">
                {stats.withCities.toLocaleString()}
              </p>
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs rounded-xl col-span-2 lg:col-span-1">
            <CardContent className="p-3.5 min-w-0">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <FileSpreadsheet className="w-3 h-3 text-amber-600" />
                Latest File
              </p>
              <p
                className="text-xs font-semibold text-foreground truncate mt-2"
                title={stats.filename}
              >
                {stats.filename}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Main Table & Controls Card */}
        <Card className="border border-border shadow-xs rounded-2xl">
          <CardHeader className="pb-3 border-b border-border/60">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold">Remote Area Details</CardTitle>
                <CardDescription className="text-xs">
                  {filteredAreas.length.toLocaleString()} matching{" "}
                  {filteredAreas.length === 1 ? "entry" : "entries"}
                  {selectedCompany ? ` • Carrier: ${selectedCompany}` : ""}
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {companies.length > 0 && (
                  <Select
                    value={selectedCompany || "all"}
                    onValueChange={(value) => {
                      setSelectedCompany(value === "all" ? "" : value);
                      setSearch("");
                    }}
                  >
                    <SelectTrigger className="w-48 h-9 text-xs">
                      <SelectValue placeholder="All Companies" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Companies</SelectItem>
                      {companies.map((company) => (
                        <SelectItem key={company} value={company}>
                          {company}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="search"
                    placeholder="Company, country, IATA, zip, city..."
                    className="pl-8 h-9 text-xs"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    disabled={!remoteAreas || remoteAreas.length === 0}
                  />
                </div>

                <label
                  htmlFor="file"
                  className={`inline-flex items-center gap-1.5 px-3.5 h-9 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer shadow-xs transition-colors ${
                    isLoading ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{isLoading ? "Uploading..." : "Upload Excel / CSV / PDF"}</span>
                </label>
                <input
                  id="file"
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf"
                  onChange={handleUpload}
                  disabled={isLoading}
                  className="hidden"
                />

                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleDelete}
                  disabled={!remoteAreas || remoteAreas.length === 0}
                  className="h-9 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  {selectedCompany ? `Delete ${selectedCompany}` : "Delete All"}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-3">
            {fetching ? (
              <p className="text-center text-xs text-muted-foreground py-8">
                Loading remote area catalog...
              </p>
            ) : paginatedAreas.length > 0 ? (
              <>
                <div className="overflow-x-auto border border-border rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-muted/60 text-muted-foreground">
                      <tr>
                        {(
                          [
                            { key: "company", label: "Company" },
                            { key: "country", label: "Country" },
                            { key: "iataCode", label: "IATA Code" },
                            { key: "low", label: "Low" },
                            { key: "high", label: "High" },
                            { key: "city", label: "City" },
                          ] as const
                        ).map((col) => (
                          <th
                            key={col.key}
                            onClick={() => handleSort(col.key)}
                            className="px-4 py-2.5 font-semibold border-b border-border cursor-pointer select-none hover:bg-muted"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              {col.label}
                              <span className="text-[10px] opacity-60">
                                {sortConfig?.key === col.key
                                  ? sortConfig.direction === "asc"
                                    ? "▲"
                                    : "▼"
                                  : "⇅"}
                              </span>
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {paginatedAreas.map((area, idx) => (
                        <tr key={`${area.id ?? idx}`} className="hover:bg-muted/40">
                          <td className="px-4 py-2 font-medium">{area.company}</td>
                          <td className="px-4 py-2">{area.country}</td>
                          <td className="px-4 py-2">
                            {area.iataCode ? (
                              <Badge variant="outline" className="font-mono text-[11px]">
                                {area.iataCode}
                              </Badge>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-4 py-2 font-mono tabular-nums">{area.low}</td>
                          <td className="px-4 py-2 font-mono tabular-nums">{area.high}</td>
                          <td className="px-4 py-2 text-muted-foreground">{area.city || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <TablePagination
                  page={safePage}
                  totalPages={totalPages}
                  total={filteredAreas.length}
                  pageSize={itemsPerPage}
                  onPageChange={(p) => setCurrentPage(p)}
                  onPageSizeChange={(s) => {
                    if (typeof s === "number") {
                      setItemsPerPage(s);
                      setCurrentPage(1);
                    }
                  }}
                  entityName="entries"
                  showAllOption={false}
                  pageSizeOptions={[10, 25, 50, 100]}
                />
              </>
            ) : (
              <p className="text-center text-xs text-muted-foreground py-8">
                {remoteAreas && remoteAreas.length > 0
                  ? "No matching remote area entries found."
                  : "No remote area data found. Upload an Excel, CSV, or PDF file to get started."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default RemoteAreaLookupPage;
