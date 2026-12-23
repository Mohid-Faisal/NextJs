"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Laptop,
  MapPin,
  RefreshCw,
  Search,
  Smartphone,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";

type LoginActivityItem = {
  id: string;
  action: string;
  actorEmail: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  location: string;
  countryCode: string | null;
  countryName: string | null;
  macAddress: string | null;
  createdAt: string;
};

function parseDeviceInfo(ua: string | null): {
  kind: "mobile" | "desktop";
  label: string;
} {
  if (!ua) return { kind: "desktop", label: "Unknown Device" };
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Safari/")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac OS")
      ? "macOS"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("iPhone") || ua.includes("iPad")
          ? "iOS"
          : ua.includes("Linux")
            ? "Linux"
            : "Unknown OS";
  return {
    kind: isMobile ? "mobile" : "desktop",
    label: `${isMobile ? "Mobile" : "Desktop"} · ${browser} (${os})`,
  };
}

export default function AccountActivityPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<LoginActivityItem[]>([]);
  const [canViewOrg, setCanViewOrg] = useState(false);
  const [scope, setScope] = useState<"me" | "org">("me");
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "failure">("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        scope,
        status: statusFilter,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch) params.set("q", debouncedSearch);

      const res = await fetch(`/api/account/activity?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to load login activity.");
        return;
      }
      setLogs(data.logs || []);
      setCanViewOrg(Boolean(data.canViewOrg));
      setTotal(Number(data.total || 0));
      setTotalPages(Math.max(1, Number(data.totalPages || 1)));
      if (typeof data.page === "number" && data.page !== page) {
        setPage(data.page);
      }
    } catch {
      toast.error("Unable to load login activity.");
    } finally {
      setLoading(false);
    }
  }, [scope, statusFilter, page, pageSize, debouncedSearch]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

  return (
    <div className="max-w-6xl mx-auto p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.back()}
            className="rounded-xl"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
              <Activity className="w-6 h-6 text-blue-600" />
              Account Login Activity
            </h1>
            <p className="text-sm text-muted-foreground">
              Track sign-ins, device details, locations, and last login timestamps.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewOrg && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setScope("me");
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  scope === "me"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                My Logins
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("org");
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  scope === "org"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Organization
              </button>
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchLogs()}
            disabled={loading}
            className="cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Column-wise Login Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Sign-In History</CardTitle>
              <CardDescription>
                {total} total login {total === 1 ? "event" : "events"} recorded
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-0.5">
                {[
                  { id: "all" as const, label: "All" },
                  { id: "success" as const, label: "Successful" },
                  { id: "failure" as const, label: "Failed" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.id);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                      statusFilter === opt.id
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search email, IP, or device..."
                  className="pl-9 h-9"
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Loading login activity...
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No login events found matching your filters.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 dark:border-zinc-800 overflow-x-auto">
              <Table>
                <TableHeader className="bg-slate-50/80 dark:bg-zinc-900/80">
                  <TableRow>
                    <TableHead className="text-xs font-semibold">Status</TableHead>
                    <TableHead className="text-xs font-semibold">Account</TableHead>
                    <TableHead className="text-xs font-semibold">Device</TableHead>
                    <TableHead className="text-xs font-semibold">Location</TableHead>
                    <TableHead className="text-xs font-semibold">IP Address</TableHead>
                    <TableHead className="text-xs font-semibold text-right">Last Login / Time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((item) => {
                    const isSuccess = item.action === "login.success";
                    const device = parseDeviceInfo(item.userAgent);
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="whitespace-nowrap">
                          {isSuccess ? (
                            <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 mr-1" />
                              Successful
                            </Badge>
                          ) : (
                            <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-0 text-[11px] font-semibold">
                              <AlertTriangle className="w-3 h-3 mr-1" />
                              Failed
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {item.actorEmail || "—"}
                        </TableCell>
                        <TableCell
                          className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"
                          title={item.userAgent || undefined}
                        >
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1.5">
                              {device.kind === "mobile" ? (
                                <Smartphone className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              ) : (
                                <Laptop className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              )}
                              {device.label}
                            </span>
                            <span className="text-[11px] font-mono text-muted-foreground pl-5">
                              MAC: {item.macAddress || "Browser Protected"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            {item.countryCode ? (
                              <>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={`https://flagcdn.com/w40/${item.countryCode.toLowerCase()}.png`}
                                  alt={item.countryName || item.countryCode}
                                  className="w-4 h-3 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
                                />
                              </>
                            ) : (
                              <MapPin className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                            )}
                            <span>
                              {item.location}
                              {item.countryName &&
                              !item.location
                                .toLowerCase()
                                .includes(item.countryName.toLowerCase())
                                ? `, ${item.countryName}`
                                : ""}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {item.ipAddress || "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums text-right whitespace-nowrap">
                          {new Date(item.createdAt).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination Bar */}
          <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
            <div>
              Showing{" "}
              <span className="font-semibold text-foreground tabular-nums">{startItem}</span>{" "}
              to{" "}
              <span className="font-semibold text-foreground tabular-nums">{endItem}</span>{" "}
              of{" "}
              <span className="font-semibold text-foreground tabular-nums">{total}</span>{" "}
              login events
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span>Rows per page</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(val) => {
                    setPageSize(Number(val));
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-[70px] text-xs font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 20, 50, 100].map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <span className="tabular-nums font-medium text-foreground">
                Page {page} of {totalPages}
              </span>

              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setPage(1)}
                  disabled={page <= 1 || loading}
                  aria-label="First page"
                  className="h-8 w-8 cursor-pointer"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || loading}
                  aria-label="Previous page"
                  className="h-8 w-8 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || loading}
                  aria-label="Next page"
                  className="h-8 w-8 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setPage(totalPages)}
                  disabled={page >= totalPages || loading}
                  aria-label="Last page"
                  className="h-8 w-8 cursor-pointer"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
