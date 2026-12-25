"use client";

import { useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Laptop, MapPin, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DataTable, FilterBar, PageHeader, type DataTableColumn } from "@/components/dashboard";
import { SegmentedToggle } from "@/components/dashboard/settings";
import { useApiQuery, useTableState } from "@/hooks";

interface LoginActivityItem {
  id: string; action: string; actorEmail: string | null; ipAddress: string | null;
  userAgent: string | null; location: string; countryCode: string | null;
  countryName: string | null; macAddress: string | null; createdAt: string;
}
interface ActivityResponse { logs?: LoginActivityItem[]; canViewOrg?: boolean; total?: number; totalPages?: number }

function parseDeviceInfo(ua: string | null) {
  if (!ua) return { kind: "desktop" as const, label: "Unknown Device" };
  const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const browser = ua.includes("Edg/") ? "Edge" : ua.includes("Chrome/") ? "Chrome" : ua.includes("Firefox/") ? "Firefox" : ua.includes("Safari/") ? "Safari" : "Browser";
  const os = ua.includes("Windows") ? "Windows" : ua.includes("Mac OS") ? "macOS" : ua.includes("Android") ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : ua.includes("Linux") ? "Linux" : "Unknown OS";
  return { kind: mobile ? ("mobile" as const) : ("desktop" as const), label: `${mobile ? "Mobile" : "Desktop"} · ${browser} (${os})` };
}

export default function AccountActivityPage() {
  const [scope, setScope] = useState<"me" | "org">("me");
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "failure">("all");
  const table = useTableState<string, string>({ initialPageSize: 10, debounceMs: 250 });

  const params = useMemo(
    () => ({ scope, status: statusFilter, page: table.page, pageSize: table.pageSize === "all" ? 100 : table.pageSize, q: table.debouncedSearch || undefined }),
    [scope, statusFilter, table.page, table.pageSize, table.debouncedSearch]
  );

  const { data, loading, refreshing, refetch } = useApiQuery<ActivityResponse>("/api/account/activity", params, {
    cache: "no-store", toastError: "Failed to load login activity.",
  });

  const logs = data?.logs ?? [];
  const total = Number(data?.total ?? 0);
  const totalPages = Math.max(1, Number(data?.totalPages ?? 1));

  const columns: DataTableColumn<LoginActivityItem>[] = [
    {
      id: "status", header: "Status", className: "whitespace-nowrap",
      cell: (item) => item.action === "login.success" ? (
        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[11px] font-semibold"><CheckCircle2 className="w-3 h-3 mr-1" />Successful</Badge>
      ) : (
        <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-0 text-[11px] font-semibold"><AlertTriangle className="w-3 h-3 mr-1" />Failed</Badge>
      ),
    },
    { id: "email", header: "Account", className: "text-xs font-medium whitespace-nowrap", cell: (item) => item.actorEmail || "—" },
    {
      id: "device", header: "Device", className: "text-xs whitespace-nowrap",
      cell: (item) => {
        const d = parseDeviceInfo(item.userAgent);
        const Icon = d.kind === "mobile" ? Smartphone : Laptop;
        return (
          <div className="flex flex-col gap-0.5" title={item.userAgent || undefined}>
            <span className="inline-flex items-center gap-1.5"><Icon className="w-3.5 h-3.5 text-blue-600 shrink-0" />{d.label}</span>
            <span className="text-[11px] font-mono text-muted-foreground pl-5">MAC: {item.macAddress || "Browser Protected"}</span>
          </div>
        );
      },
    },
    {
      id: "location", header: "Location", className: "text-xs whitespace-nowrap",
      cell: (item) => (
        <span className="inline-flex items-center gap-2">
          {item.countryCode ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`https://flagcdn.com/w40/${item.countryCode.toLowerCase()}.png`} alt={item.countryName || item.countryCode} className="w-4 h-3 object-cover rounded-[2px] border shrink-0" />
          ) : <MapPin className="w-3.5 h-3.5 text-violet-600 shrink-0" />}
          <span>{item.location}{item.countryName && !item.location.toLowerCase().includes(item.countryName.toLowerCase()) ? `, ${item.countryName}` : ""}</span>
        </span>
      ),
    },
    { id: "ip", header: "IP Address", className: "text-xs text-muted-foreground tabular-nums whitespace-nowrap", cell: (item) => item.ipAddress || "—" },
    { id: "time", header: "Last Login / Time", align: "right", className: "text-xs text-muted-foreground tabular-nums whitespace-nowrap", cell: (item) => new Date(item.createdAt).toLocaleString() },
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 sm:p-8 space-y-5">
      <PageHeader
        showBackButton backHref="/dashboard"
        title="Account Login Activity"
        description={`Track sign-ins, device details, locations, and last login timestamps · ${total} ${total === 1 ? "event" : "events"} recorded.`}
        icon={<Activity className="w-6 h-6 text-blue-600" />}
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        actions={data?.canViewOrg ? (
          <SegmentedToggle value={scope} onChange={(s) => { setScope(s); table.setPage(1); }} options={[{ id: "me", label: "My Logins" }, { id: "org", label: "Organization" }]} />
        ) : undefined}
      />

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search email, IP, or device..."
        extraLeft={
          <SegmentedToggle
            value={statusFilter}
            onChange={(s) => { setStatusFilter(s); table.setPage(1); }}
            options={[{ id: "all", label: "All" }, { id: "success", label: "Successful" }, { id: "failure", label: "Failed" }]}
          />
        }
      />

      <DataTable
        data={logs}
        columns={columns}
        getRowId={(item) => item.id}
        loading={loading}
        emptyTitle="No login events found matching your filters."
        pagination={{
          page: table.page, totalPages, total, pageSize: table.pageSize,
          onPageChange: table.setPage, onPageSizeChange: table.setPageSize,
          pageSizeOptions: [10, 20, 50, 100], showAllOption: false, entityName: "login events",
        }}
      />
    </div>
  );
}
