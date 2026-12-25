"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Building2, CheckCircle2, Mail, Pencil, Phone, Plus, RefreshCw,
  Search, ShieldAlert, ShieldCheck, Trash2, UserCheck, Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MKT_BTN_PRIMARY, MktPagination, MktSelect, mktFetch } from "./shared";

type AdminQuoteSummary = {
  id: number; vendorName: string; vendorEmail: string; vendorAccountSource: string;
  price: number; currency: string; transitDaysMin: number; transitDaysMax: number; serviceIncluded: string; status: string;
};
type AdminInquiry = {
  id: number; referenceCode: string; accountSource: "SAAS" | "GUEST";
  saasUser: { id: number; name: string; email: string; organizationName: string | null; organizationStatus: string | null } | null;
  customerType: string; customerName: string; companyName: string | null; customerEmail: string; customerPhone: string | null;
  serviceMode: string; cargoType: string; originCountry: string; originCity: string; destinationCountry: string; destinationCity: string;
  weightKg: number; volumeCbm: number | null; pieces: number; incoterm: string; targetDate: string | null;
  budgetMax: number | null; currency: string; notes: string; status: string; emailVerified: boolean;
  quoteCount: number; messageCount: number; createdAt: string; quotes: AdminQuoteSummary[];
};
type AdminVendor = {
  id: number; accountSource: "SAAS" | "GUEST"; organizationId: number | null;
  saasOrganizationName: string | null; saasOrganizationStatus: string | null;
  companyName: string; providerType: string; country: string; city: string;
  contactEmail: string; contactPhone: string | null; website: string | null; description: string;
  verified: boolean; emailVerified: boolean; isActive: boolean; rating: number;
  completedShipments: number; quoteCount: number; createdAt: string;
};
type AdminStats = {
  totalInquiries: number; saasInquiries: number; guestInquiries: number; pendingVerificationInquiries: number;
  totalVendors: number; saasVendors: number; guestVendors: number; pendingVerificationVendors: number;
};
type EditForm = {
  customerName: string; companyName: string; customerEmail: string; customerPhone: string;
  originCity: string; destinationCity: string; weightKg: string; budgetMax: string;
  status: string; emailVerified: boolean; notes: string;
};

const EMPTY_EDIT: EditForm = {
  customerName: "", companyName: "", customerEmail: "", customerPhone: "",
  originCity: "", destinationCity: "", weightKg: "", budgetMax: "", status: "OPEN", emailVerified: true, notes: "",
};
const ADMIN_STATUS_OPTIONS = ["PENDING_VERIFICATION", "OPEN", "QUOTED", "AWARDED", "CLOSED"];
const CARD_CLS = "border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900";
const SELECT_CLS = "w-full sm:w-44 h-9 bg-[#F8FBFF] dark:bg-zinc-950 border-blue-200 dark:border-zinc-700";

function AccountSourceCell({ source, saasLabel, subText }: { source: "SAAS" | "GUEST"; saasLabel: string; subText?: string | null }) {
  return source === "SAAS" ? (
    <div className="space-y-1">
      <Badge className="bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border-0 text-[10px]">{saasLabel}</Badge>
      {subText && <div className="text-[11px] text-muted-foreground">{subText}</div>}
    </div>
  ) : (
    <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-0 text-[10px]">Marketplace Guest</Badge>
  );
}

function AdminRegistryCard({
  title, headers, emptyText, isEmpty, onAdd, totalItems, page, pageSize, onPageChange, onPageSizeChange, noun, children,
}: {
  title: string; headers: string[]; emptyText: string; isEmpty: boolean; onAdd?: () => void;
  totalItems: number; page: number; pageSize: number;
  onPageChange: (p: number) => void; onPageSizeChange: (s: number) => void; noun: string; children: React.ReactNode;
}) {
  return (
    <>
      <Card className={CARD_CLS}>
        <CardHeader className="pb-3 flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-base">{title}</CardTitle>
          {onAdd && (
            <Button type="button" size="sm" onClick={onAdd} className={`h-8 rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>
              <Plus className="w-3.5 h-3.5 mr-1.5" />Add New
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {headers.map((h, i) => <TableHead key={h} className={i === headers.length - 1 ? "text-right" : undefined}>{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isEmpty ? (
                <TableRow><TableCell colSpan={headers.length} className="text-center py-8 text-muted-foreground">{emptyText}</TableCell></TableRow>
              ) : children}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <MktPagination totalItems={totalItems} page={page} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} noun={noun} className="pt-3" outline />
    </>
  );
}

export default function MarketplaceAdminPanel({
  onMutated, onAddInquiry, onAddVendor,
}: {
  onMutated?: () => Promise<void> | void; onAddInquiry?: () => void; onAddVendor?: () => void;
}) {
  const [view, setView] = useState<"inquiries" | "vendors">("inquiries");
  const [inqPage, setInqPage] = useState(1);
  const [inqPageSize, setInqPageSize] = useState(10);
  const [vendorPage, setVendorPage] = useState(1);
  const [vendorPageSize, setVendorPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [inquiries, setInquiries] = useState<AdminInquiry[]>([]);
  const [vendors, setVendors] = useState<AdminVendor[]>([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "SAAS" | "GUEST">("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingInquiry, setEditingInquiry] = useState<AdminInquiry | null>(null);
  const [editForm, setEditForm] = useState<EditForm>(EMPTY_EDIT);
  const [botStatus, setBotStatus] = useState<{ enabled: boolean; lastRun: string | null; totalCreated: number } | null>(null);
  const [botBusy, setBotBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await mktFetch<{ stats?: AdminStats; inquiries?: AdminInquiry[]; vendors?: AdminVendor[] }>(
      "/api/saas/marketplace", { fallbackError: "Failed to load marketplace admin data", silent: true }
    );
    if (res.status === 401 || res.status === 403) { setForbidden(true); setLoading(false); return; }
    if (!res.ok) { toast.error(typeof res.data.error === "string" ? res.data.error : "Failed to load admin data"); setLoading(false); return; }
    setForbidden(false);
    if (res.data.stats) setStats(res.data.stats);
    setInquiries(res.data.inquiries ?? []);
    setVendors(res.data.vendors ?? []);
    const autoRes = await mktFetch<{ botStatus?: { enabled: boolean; lastRun: string | null; totalCreated: number } }>("/api/marketplace/automation", { silent: true });
    if (autoRes.ok && autoRes.data.botStatus) setBotStatus(autoRes.data.botStatus);
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => { setInqPage(1); setVendorPage(1); }, [search, sourceFilter, statusFilter, view]);

  const filteredInquiries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (sourceFilter !== "ALL" && inq.accountSource !== sourceFilter) return false;
      if (statusFilter !== "ALL" && inq.status !== statusFilter) return false;
      return !q || [inq.referenceCode, inq.customerName, inq.customerEmail, inq.companyName, inq.originCity, inq.destinationCity, inq.saasUser?.organizationName].some((v) => (v ?? "").toLowerCase().includes(q));
    });
  }, [inquiries, search, sourceFilter, statusFilter]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vendors.filter((v) => (sourceFilter === "ALL" || v.accountSource === sourceFilter) && (!q || [v.companyName, v.contactEmail, v.country, v.city, v.saasOrganizationName].some((s) => (s ?? "").toLowerCase().includes(q))));
  }, [vendors, search, sourceFilter]);

  const syncAfterMutation = async () => { await loadData(); await onMutated?.(); };

  const runAction = async (key: string, url: string, method: "PATCH" | "DELETE", body: unknown, successMsg: string, fallbackError: string) => {
    setBusyKey(key);
    const res = await mktFetch(url, { method, body, fallbackError });
    setBusyKey(null);
    if (!res.ok) return false;
    toast.success(successMsg);
    await syncAfterMutation();
    return true;
  };

  const openEditDialog = (inq: AdminInquiry) => {
    setEditingInquiry(inq);
    setEditForm({
      customerName: inq.customerName, companyName: inq.companyName ?? "", customerEmail: inq.customerEmail,
      customerPhone: inq.customerPhone ?? "", originCity: inq.originCity, destinationCity: inq.destinationCity,
      weightKg: String(inq.weightKg), budgetMax: inq.budgetMax ? String(inq.budgetMax) : "",
      status: inq.status, emailVerified: inq.emailVerified, notes: inq.notes,
    });
  };

  const handleSaveInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInquiry) return;
    const ok = await runAction(
      `edit-${editingInquiry.id}`, `/api/saas/marketplace/inquiries/${editingInquiry.id}`, "PATCH",
      {
        customerName: editForm.customerName, companyName: editForm.companyName || null, customerEmail: editForm.customerEmail,
        customerPhone: editForm.customerPhone || null, originCity: editForm.originCity, destinationCity: editForm.destinationCity,
        weightKg: Number(editForm.weightKg), budgetMax: editForm.budgetMax.trim() ? Number(editForm.budgetMax) : null,
        status: editForm.status, emailVerified: editForm.emailVerified, notes: editForm.notes,
      },
      `Inquiry ${editingInquiry.referenceCode} updated`, "Failed to update inquiry"
    );
    if (ok) setEditingInquiry(null);
  };

  const handleBotAction = async (action: "toggle_bot" | "run_bot") => {
    if (action === "toggle_bot" && !botStatus) return;
    setBotBusy(true);
    const res = await mktFetch<{ botStatus?: { enabled: boolean; lastRun: string | null; totalCreated: number }; createdCount?: number; pakistanCount?: number; globalCount?: number }>("/api/marketplace/automation", {
      method: "POST",
      body: action === "toggle_bot" ? { action, enabled: !botStatus!.enabled } : { action },
      fallbackError: action === "toggle_bot" ? "Unable to update bot status" : "Bot run failed",
    });
    setBotBusy(false);
    if (!res.ok) return;
    if (res.data.botStatus) setBotStatus(res.data.botStatus);
    if (action === "toggle_bot") toast.success(res.data.botStatus?.enabled ? "Marketplace Inquiry Bot resumed." : "Marketplace Inquiry Bot paused.");
    else {
      toast.success(`Bot added ${res.data.createdCount} inquiries (${res.data.pakistanCount} Pakistan, ${res.data.globalCount} Global).`);
      await syncAfterMutation();
    }
  };

  if (forbidden) {
    return (
      <Card className={`max-w-lg mx-auto ${CARD_CLS}`}>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <ShieldAlert className="h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Super Admin Access Required</h2>
          <p className="text-sm text-muted-foreground">Only platform super administrators can view the Marketplace Admin Dashboard.</p>
        </CardContent>
      </Card>
    );
  }

  const kpis = [
    { label: "Total Inquiries (All)", val: stats?.totalInquiries ?? 0, sub: `${stats?.saasInquiries ?? 0} SaaS · ${stats?.guestInquiries ?? 0} Marketplace Guest`, cls: "" },
    { label: "Pending Verification", val: (stats?.pendingVerificationInquiries ?? 0) + (stats?.pendingVerificationVendors ?? 0), sub: `${stats?.pendingVerificationInquiries ?? 0} inquiries · ${stats?.pendingVerificationVendors ?? 0} vendors`, cls: "text-amber-600 dark:text-amber-400" },
    { label: "Registered Vendors (All)", val: stats?.totalVendors ?? 0, sub: `${stats?.saasVendors ?? 0} SaaS Org · ${stats?.guestVendors ?? 0} Marketplace Guest`, cls: "" },
    { label: "Platform Fee Policy", val: "0% Commission", sub: "Free introductions (payment hook ready)", cls: "text-emerald-600 dark:text-emerald-400" },
  ];

  const safeInqPage = Math.min(inqPage, Math.max(1, Math.ceil(filteredInquiries.length / inqPageSize)));
  const paginatedInquiries = filteredInquiries.slice((safeInqPage - 1) * inqPageSize, safeInqPage * inqPageSize);
  const safeVendorPage = Math.min(vendorPage, Math.max(1, Math.ceil(filteredVendors.length / vendorPageSize)));
  const paginatedVendors = filteredVendors.slice((safeVendorPage - 1) * vendorPageSize, safeVendorPage * vendorPageSize);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <Card key={k.label} className={CARD_CLS}>
            <CardContent className="p-4 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{k.label}</p>
              <p className={`text-2xl font-extrabold tabular-nums ${k.cls}`}>{k.val}</p>
              <p className="text-xs text-muted-foreground">{k.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className={CARD_CLS}>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">Automated Inquiry Bot (60% Pakistan / 40% Global)</p>
              <Badge variant={botStatus?.enabled ? "default" : "secondary"} className={botStatus?.enabled ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-slate-300"}>
                {botStatus?.enabled ? "Active (2-3 RFQs/day)" : "Paused"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Automatically posts 2–3 daily shipping inquiries (60% Pakistan, 40% International) using dummy contacts until you pause it.
              {botStatus ? ` Total bot RFQs: ${botStatus.totalCreated}` : ""}
              {botStatus?.lastRun ? ` · Last run: ${new Date(botStatus.lastRun).toLocaleString()}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={botBusy || !botStatus} onClick={() => void handleBotAction("toggle_bot")} className="h-8 text-xs cursor-pointer">{botStatus?.enabled ? "Pause Bot" : "Resume Bot"}</Button>
            <Button type="button" size="sm" disabled={botBusy} onClick={() => void handleBotAction("run_bot")} className={`h-8 text-xs ${MKT_BTN_PRIMARY}`}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${botBusy ? "animate-spin" : ""}`} />Generate 2–3 RFQs Now
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={view === "inquiries" ? "default" : "outline"} onClick={() => setView("inquiries")} className="cursor-pointer"><Users className="w-4 h-4 mr-1.5" />All Inquiries ({inquiries.length})</Button>
          <Button type="button" size="sm" variant={view === "vendors" ? "default" : "outline"} onClick={() => setView("vendors")} className="cursor-pointer"><Building2 className="w-4 h-4 mr-1.5" />All Vendors ({vendors.length})</Button>
          <Button type="button" size="sm" variant="outline" onClick={loadData} disabled={loading} className="cursor-pointer"><RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />Refresh</Button>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1 justify-end">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search email, name, RFQ code, company, or route..." className="w-full pl-9 h-9 bg-white dark:bg-zinc-900 border border-blue-200 dark:border-zinc-700" />
          </div>
          <MktSelect value={sourceFilter} onValueChange={(v) => setSourceFilter(v as "ALL" | "SAAS" | "GUEST")} options={[{ value: "ALL", label: "All Account Types" }, { value: "SAAS", label: "PSS SaaS Members" }, { value: "GUEST", label: "Marketplace Guests" }]} triggerClassName={SELECT_CLS} />
          {view === "inquiries" && (
            <MktSelect value={statusFilter} onValueChange={setStatusFilter} options={[{ value: "ALL", label: "All Statuses" }, { value: "PENDING_VERIFICATION", label: "Pending Verification" }, { value: "OPEN", label: "Open" }, { value: "QUOTED", label: "Quoted" }, { value: "AWARDED", label: "Awarded" }, { value: "CLOSED", label: "Closed" }]} triggerClassName={SELECT_CLS} />
          )}
        </div>
      </div>

      {view === "inquiries" ? (
        <AdminRegistryCard
          title={`All Marketplace Shipping Inquiries & Customer Details (${filteredInquiries.length})`}
          headers={["RFQ & Date", "Account Type", "Customer & Contact", "Corridor & Cargo", "Verification & Status", "Bids / Chat", "Actions"]}
          emptyText="No matching marketplace inquiries found."
          isEmpty={paginatedInquiries.length === 0}
          onAdd={onAddInquiry}
          totalItems={filteredInquiries.length} page={safeInqPage} pageSize={inqPageSize}
          onPageChange={setInqPage} onPageSizeChange={setInqPageSize} noun="inquiries"
        >
          {paginatedInquiries.map((inq) => (
            <TableRow key={inq.id}>
              <TableCell className="align-top whitespace-nowrap">
                <div className="font-bold text-xs text-[#0057FF] dark:text-sky-400">{inq.referenceCode}</div>
                <div className="text-[11px] text-muted-foreground">{inq.customerType} · {new Date(inq.createdAt).toLocaleDateString()}</div>
              </TableCell>
              <TableCell className="align-top">
                <AccountSourceCell source={inq.accountSource} saasLabel="PSS SaaS Customer" subText={inq.saasUser?.organizationName || inq.saasUser?.name} />
              </TableCell>
              <TableCell className="align-top">
                <div className="font-semibold text-xs">{inq.companyName || inq.customerName}</div>
                {inq.companyName && <div className="text-[11px] text-muted-foreground">{inq.customerName}</div>}
                <div className="text-[11px] flex items-center gap-1 text-muted-foreground mt-0.5"><Mail className="w-3 h-3" />{inq.customerEmail}</div>
                {inq.customerPhone && <div className="text-[11px] flex items-center gap-1 text-muted-foreground"><Phone className="w-3 h-3" />{inq.customerPhone}</div>}
              </TableCell>
              <TableCell className="align-top">
                <div className="font-medium text-xs">{inq.originCity}, {inq.originCountry} → {inq.destinationCity}, {inq.destinationCountry}</div>
                <div className="text-[11px] text-muted-foreground">{inq.weightKg} kg · {inq.pieces} pcs · {inq.cargoType}</div>
              </TableCell>
              <TableCell className="align-top space-y-1">
                <div><Badge variant={inq.emailVerified ? "default" : "secondary"} className="text-[10px]">{inq.status}</Badge></div>
                <div className="text-[11px]">
                  {inq.emailVerified ? <span className="text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Email Verified</span> : <span className="text-amber-600 dark:text-amber-400 font-medium">Awaiting Email OTP</span>}
                </div>
              </TableCell>
              <TableCell className="align-top text-xs font-semibold tabular-nums">
                {inq.quoteCount} quotes
                <div className="text-[11px] font-normal text-muted-foreground">{inq.messageCount} msgs</div>
              </TableCell>
              <TableCell className="align-top text-right whitespace-nowrap">
                <div className="inline-flex items-center gap-1.5">
                  {!inq.emailVerified && (
                    <Button size="sm" variant="outline" disabled={busyKey === `approve-inq-${inq.id}`} onClick={() => void runAction(`approve-inq-${inq.id}`, `/api/saas/marketplace/inquiries/${inq.id}`, "PATCH", { emailVerified: true, status: inq.status === "PENDING_VERIFICATION" ? "OPEN" : inq.status }, `${inq.referenceCode} verified and published live`, "Failed to verify inquiry")} className="h-7 px-2 text-xs text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 cursor-pointer" title="Verify & Publish Live">
                      <UserCheck className="w-3.5 h-3.5 mr-1" />Verify
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openEditDialog(inq)} className="h-7 px-2 text-xs cursor-pointer"><Pencil className="w-3.5 h-3.5 mr-1" />Review / Edit</Button>
                  <Button size="sm" variant="outline" disabled={busyKey === `del-inq-${inq.id}`} onClick={() => { if (window.confirm(`Delete inquiry ${inq.referenceCode} (${inq.customerEmail}) permanently?`)) void runAction(`del-inq-${inq.id}`, `/api/saas/marketplace/inquiries/${inq.id}`, "DELETE", undefined, `Inquiry ${inq.referenceCode} deleted`, "Failed to delete inquiry"); }} className="h-7 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900/60 dark:hover:bg-rose-950/30 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </AdminRegistryCard>
      ) : (
        <AdminRegistryCard
          title={`All Logistics Vendors & Account Sources (${filteredVendors.length})`}
          headers={["Company & Hub", "Account Type", "Contact", "Status & Trust", "Activity", "Actions"]}
          emptyText="No matching logistics vendors found."
          isEmpty={paginatedVendors.length === 0}
          onAdd={onAddVendor}
          totalItems={filteredVendors.length} page={safeVendorPage} pageSize={vendorPageSize}
          onPageChange={setVendorPage} onPageSizeChange={setVendorPageSize} noun="vendors"
        >
          {paginatedVendors.map((v) => (
            <TableRow key={v.id}>
              <TableCell className="align-top">
                <div className="font-bold text-xs">{v.companyName}</div>
                <div className="text-[11px] text-muted-foreground">{v.providerType.replace(/_/g, " ")} · {v.city}, {v.country}</div>
              </TableCell>
              <TableCell className="align-top">
                <AccountSourceCell source={v.accountSource} saasLabel="PSS SaaS Company" subText={v.saasOrganizationName ? `Org: ${v.saasOrganizationName}` : null} />
              </TableCell>
              <TableCell className="align-top">
                <div className="text-[11px] flex items-center gap-1"><Mail className="w-3 h-3 text-muted-foreground" />{v.contactEmail}</div>
                {v.contactPhone && <div className="text-[11px] flex items-center gap-1 text-muted-foreground"><Phone className="w-3 h-3" />{v.contactPhone}</div>}
              </TableCell>
              <TableCell className="align-top space-y-1 text-[11px]">
                <div className="flex flex-wrap gap-1">
                  <Badge variant={v.isActive ? "default" : "destructive"} className="text-[10px]">{v.isActive ? "Active" : "Suspended / Pending"}</Badge>
                  {v.verified && <Badge className="bg-emerald-100 text-emerald-800 border-0 text-[10px]">Verified Badge</Badge>}
                </div>
                <div className="text-muted-foreground">{v.emailVerified ? "Email verified" : "Email unverified"}</div>
              </TableCell>
              <TableCell className="align-top text-xs">{v.quoteCount} bids · ★ {v.rating.toFixed(1)}</TableCell>
              <TableCell className="align-top text-right whitespace-nowrap">
                <div className="inline-flex items-center gap-1.5">
                  {!v.emailVerified && <Button size="sm" variant="outline" onClick={() => void runAction(`vend-emailVerified-${v.id}`, `/api/saas/marketplace/vendors/${v.id}`, "PATCH", { emailVerified: true, isActive: true }, `Updated ${v.companyName}`, "Failed to update vendor")} className="h-7 px-2 text-xs text-emerald-700 border-emerald-200 cursor-pointer">Verify Email</Button>}
                  <Button size="sm" variant="outline" onClick={() => void runAction(`vend-verified-${v.id}`, `/api/saas/marketplace/vendors/${v.id}`, "PATCH", { verified: !v.verified }, `Updated ${v.companyName}`, "Failed to update vendor")} className="h-7 px-2 text-xs cursor-pointer"><ShieldCheck className="w-3.5 h-3.5 mr-1" />{v.verified ? "Unverify" : "Verify Badge"}</Button>
                  <Button size="sm" variant="outline" onClick={() => void runAction(`vend-isActive-${v.id}`, `/api/saas/marketplace/vendors/${v.id}`, "PATCH", { isActive: !v.isActive }, `Updated ${v.companyName}`, "Failed to update vendor")} className="h-7 px-2 text-xs cursor-pointer">{v.isActive ? "Suspend" : "Activate"}</Button>
                  <Button size="sm" variant="outline" onClick={() => { if (window.confirm(`Delete logistics vendor "${v.companyName}" permanently?`)) void runAction(`del-vend-${v.id}`, `/api/saas/marketplace/vendors/${v.id}`, "DELETE", undefined, `${v.companyName} removed`, "Failed to delete vendor"); }} className="h-7 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </AdminRegistryCard>
      )}

      <Dialog open={Boolean(editingInquiry)} onOpenChange={(open) => !open && setEditingInquiry(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900">
          <DialogHeader>
            <DialogTitle>Review &amp; Edit Inquiry {editingInquiry?.referenceCode}</DialogTitle>
            <DialogDescription>
              Account Source: {editingInquiry?.accountSource === "SAAS" ? `PSS SaaS Account (${editingInquiry.saasUser?.organizationName || editingInquiry.saasUser?.name || "Member"})` : "Marketplace Guest"}
            </DialogDescription>
          </DialogHeader>
          {editingInquiry && (
            <form onSubmit={handleSaveInquiry} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ["customerName", "Contact Name *", "text", true], ["companyName", "Company Name", "text", false],
                  ["customerEmail", "Customer Email *", "email", true], ["customerPhone", "Customer Phone", "text", false],
                  ["originCity", "Origin City *", "text", true], ["destinationCity", "Destination City *", "text", true],
                  ["weightKg", "Weight (kg) *", "number", true], ["budgetMax", `Target Budget (${editingInquiry.currency})`, "number", false],
                ] as const).map(([key, label, type, req]) => (
                  <div key={key} className="space-y-1">
                    <Label className="text-xs">{label}</Label>
                    <Input type={type} step={key === "weightKg" ? "any" : undefined} min={key === "weightKg" ? "0.1" : key === "budgetMax" ? "1" : undefined} required={req} value={editForm[key]} onChange={(e) => setEditForm({ ...editForm, [key]: e.target.value })} />
                  </div>
                ))}
                <div className="space-y-1">
                  <Label className="text-xs">Status</Label>
                  <MktSelect value={editForm.status} onValueChange={(status) => setEditForm({ ...editForm, status })} options={ADMIN_STATUS_OPTIONS} triggerClassName="w-full" />
                </div>
                <div className="space-y-1 flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input type="checkbox" checked={editForm.emailVerified} onChange={(e) => setEditForm({ ...editForm, emailVerified: e.target.checked })} />
                    Email Verified (Visible Publicly)
                  </label>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Shipment Notes *</Label>
                <Textarea required rows={3} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
              </div>
              {editingInquiry.quotes.length > 0 && (
                <div className="rounded-lg border p-3 space-y-2 bg-slate-50 dark:bg-zinc-950/60">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Submitted Quotes ({editingInquiry.quotes.length})</p>
                  <div className="space-y-1.5 text-xs">
                    {editingInquiry.quotes.map((q) => (
                      <div key={q.id} className="flex items-center justify-between gap-2 border-b last:border-b-0 pb-1 last:pb-0">
                        <div><span className="font-semibold">{q.vendorName}</span> ({q.vendorAccountSource}) · {q.transitDaysMin}–{q.transitDaysMax}d</div>
                        <div className="font-bold">{q.currency} {q.price.toLocaleString()} [{q.status}]</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingInquiry(null)}>Cancel</Button>
                <Button type="submit" disabled={Boolean(busyKey)}>{busyKey ? "Saving..." : "Save Inquiry"}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
