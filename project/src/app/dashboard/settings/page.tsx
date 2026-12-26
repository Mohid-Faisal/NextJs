"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Briefcase,
  Building,
  Check,
  Clock,
  CreditCard,
  Globe,
  Hash,
  Layers,
  Lock,
  Package,
  Plus,
  Sliders,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardLoading, FormDialog, PageHeader } from "@/components/dashboard";
import { Field, SelectField, SettingsCrudTable, type SettingsCrudColumn } from "@/components/dashboard/settings";
import { getClientSession } from "@/lib/clientSession";

type TabId = "statuses" | "services" | "billing" | "bookingNumbering" | "siteConfig";
type ServiceSubTab = "services" | "shippingModes" | "deliveryTimes" | "packagingTypes" | "vendorServices" | "agencies" | "offices";
type GenericSubTab = Exclude<ServiceSubTab, "services" | "vendorServices">;
type GenericModalType = "shippingMode" | "deliveryTime" | "packagingType" | "agency" | "office";
type ModalType = "status" | "service" | "vendorService" | GenericModalType;

interface SettingRow {
  id: number | string;
  name: string;
  code?: string;
  icon?: string;
  color?: string;
  order?: number;
  status?: string;
  mode?: string;
  currency?: string;
}
interface VendorServiceItem { id: number | string; vendor: string; service: string }
interface BillingSettings { currency: string; tax: string; paymentTerms: string; invoiceFooter: string; invoiceDesign: string }
interface BookingNumbering { prefix: string; suffix: string; padding: number; nextNumber: number; reset: string }

interface SettingsData {
  statuses: SettingRow[];
  services: SettingRow[];
  shippingModes: SettingRow[];
  deliveryTimes: SettingRow[];
  packagingTypes: SettingRow[];
  agencies: SettingRow[];
  offices: SettingRow[];
  vendorServices: VendorServiceItem[];
  vendors: Array<{ id: number | string; CompanyName: string }>;
}

const EMPTY_DATA: SettingsData = {
  statuses: [], services: [], shippingModes: [], deliveryTimes: [],
  packagingTypes: [], agencies: [], offices: [], vendorServices: [], vendors: [],
};

const TABS: Array<{ id: TabId; label: string; description: string; icon: LucideIcon; superAdminOnly?: boolean }> = [
  { id: "statuses", label: "Shipment Statuses", description: "Manage shipment statuses, icons and colors", icon: Sliders },
  { id: "services", label: "Services", description: "Manage air, land, sea and custom services", icon: Truck },
  { id: "billing", label: "Billing", description: "Manage currency, tax, invoice design", icon: CreditCard },
  { id: "bookingNumbering", label: "Booking Numbers", description: "Prefix, padding and next number for booking numbers", icon: Hash },
  { id: "siteConfig", label: "Site Configuration", description: "Public tools and site-wide access", icon: Globe, superAdminOnly: true },
];

const SUBTABS: Array<{ id: ServiceSubTab; label: string; icon: LucideIcon }> = [
  { id: "services", label: "Services (Standard)", icon: Truck },
  { id: "shippingModes", label: "Shipping Modes", icon: Layers },
  { id: "deliveryTimes", label: "Delivery Times", icon: Clock },
  { id: "packagingTypes", label: "Packaging Types", icon: Package },
  { id: "vendorServices", label: "Vendor Services", icon: Briefcase },
  { id: "agencies", label: "Branches", icon: Building },
  { id: "offices", label: "Offices", icon: Building },
];

const GENERIC_META: Record<GenericSubTab, { modal: GenericModalType; title: string; desc: string; add: string; nameCol: string; codeCol: string; explicitCode?: boolean }> = {
  shippingModes: { modal: "shippingMode", title: "Shipping Modes", desc: "Manage shipping modes for your shipments.", add: "Add Shipping Mode", nameCol: "Mode Name", codeCol: "Code" },
  deliveryTimes: { modal: "deliveryTime", title: "Delivery Times", desc: "Manage delivery transit time frames.", add: "Add Delivery Time", nameCol: "Time Frame", codeCol: "Code" },
  packagingTypes: { modal: "packagingType", title: "Packaging Types", desc: "Manage packaging options (e.g., box, envelope).", add: "Add Packaging Type", nameCol: "Packaging Name", codeCol: "Code" },
  agencies: { modal: "agency", title: "Branches", desc: "Manage regional offices or agent branches.", add: "Add Branch", nameCol: "Branch Name", codeCol: "Short Code", explicitCode: true },
  offices: { modal: "office", title: "Offices", desc: "Manage localized drop-off and pickup centers.", add: "Add Office", nameCol: "Office Name", codeCol: "Short Code", explicitCode: true },
};

const GENERIC_LABELS: Record<GenericModalType, string> = {
  shippingMode: "Shipping Mode", deliveryTime: "Delivery Time", packagingType: "Packaging Type", agency: "Branch", office: "Office",
};

const BILLING_CURRENCIES = [
  "USD - United States Dollar ($)", "PKR - Pakistani Rupee (Rs)", "EUR - Euro (€)",
  "GBP - British Pound (£)", "AED - UAE Dirham (AED)", "INR - Indian Rupee (₹)",
];

const INVOICE_DESIGNS = [
  { id: "MODERN PURPLE", label: "Modern Purple", brand: "PSS INVOICE", active: "border-[#4F46E5] bg-[#4F46E5]/5", badge: "bg-[#4F46E5]", card: "bg-indigo-950/90", div: "border-gray-700/50", total: "text-[#A5B4FC]" },
  { id: "EXPRESS RED", label: "Express Red", brand: "PSS EXPRESS", active: "border-red-500 bg-red-500/5", badge: "bg-red-500", card: "bg-red-950/90", div: "border-red-900/50", total: "text-[#FCA5A5]" },
];

const toCode = (name: string) => name.toLowerCase().replace(/ /g, "_");
const safeJson = async <T,>(res: Response, fallback: T): Promise<T> => (res.ok ? res.json().catch(() => fallback) : fallback);

function StatusPill({ status }: { status?: string }) {
  const active = !status || status === "Active";
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${active ? "bg-green-50 text-green-700 border-green-200/50" : "bg-red-50 text-red-700 border-red-200/50"}`}>
      {status || "Active"}
    </span>
  );
}

function SettingsPageInner() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabId>("statuses");
  const [subTab, setSubTab] = useState<ServiceSubTab>("services");
  const [statusSearch, setStatusSearch] = useState("");
  const [servicesSearch, setServicesSearch] = useState("");
  const [data, setData] = useState<SettingsData>(EMPTY_DATA);
  const [billing, setBilling] = useState<BillingSettings>({
    currency: "USD - United States Dollar ($)", tax: "0%", paymentTerms: "Payment is due upon receipt.",
    invoiceFooter: "Thank you for your business.", invoiceDesign: "MODERN PURPLE",
  });
  const [booking, setBooking] = useState<BookingNumbering>({ prefix: "BK", suffix: "", padding: 8, nextNumber: 1, reset: "Never" });

  const [openModal, setOpenModal] = useState<ModalType | null>(null);
  const [editingId, setEditingId] = useState<number | string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [publicToolsDisabled, setPublicToolsDisabled] = useState(true);
  const [publicRemoteAreaEnabled, setPublicRemoteAreaEnabled] = useState(false);
  const [savingSiteConfig, setSavingSiteConfig] = useState(false);
  const [siteOrigin, setSiteOrigin] = useState("");
  const [statusForm, setStatusForm] = useState({ name: "", code: "", color: "#4F46E5", order: 0, status: "Active" });
  const [serviceForm, setServiceForm] = useState({ name: "", code: "", mode: "Air", currency: "USD", status: "Active" });
  const [genericForm, setGenericForm] = useState({ name: "", code: "" });
  const [vendorSvcForm, setVendorSvcForm] = useState({ vendor: "", service: "" });

  useEffect(() => {
    setSiteOrigin(window.location.origin);
    let active = true;
    getClientSession().then((user) => {
      if (active && user) setIsSuperAdmin(user.platformRole === "SUPER_ADMIN");
    });
    fetch("/api/public-tools", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setPublicToolsDisabled(Boolean(d.disabled));
        setPublicRemoteAreaEnabled(Boolean(d.remoteAreaEnabled));
      })
      .catch(() => { /* ignore */ });
    return () => { active = false; };
  }, []);

  const handleSaveSiteConfig = async () => {
    setSavingSiteConfig(true);
    try {
      const res = await fetch("/api/public-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ remoteAreaEnabled: publicRemoteAreaEnabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save site configuration");
        return;
      }
      setPublicToolsDisabled(Boolean(json.disabled));
      setPublicRemoteAreaEnabled(Boolean(json.remoteAreaEnabled));
      toast.success("Public Remote Area Lookup configuration saved!");
    } catch {
      toast.error("Failed to save site configuration");
    } finally {
      setSavingSiteConfig(false);
    }
  };

  useEffect(() => {
    const t = searchParams.get("tab") as TabId | null;
    if (t && TABS.some((x) => x.id === t && (!x.superAdminOnly || isSuperAdmin))) setActiveTab(t);
  }, [searchParams, isSuperAdmin]);

  const loadAll = useCallback(async () => {
    try {
      const urls = [
        "/api/settings/deliveryStatus", "/api/settings/serviceMode", "/api/settings/shippingMode",
        "/api/settings/deliveryTime", "/api/settings/packagingType", "/api/settings/vendorService",
        "/api/vendors", "/api/agencies", "/api/offices",
        "/api/settings/custom?key=settings_billing", "/api/settings/custom?key=settings_booking_numbering",
      ];
      const resList = await Promise.all(urls.map((u) => fetch(u)));
      const [st, sv, sm, dt, pt, vs, v, a, o, b, bk] = await Promise.all([
        safeJson<SettingRow[]>(resList[0], []), safeJson<SettingRow[]>(resList[1], []),
        safeJson<SettingRow[]>(resList[2], []), safeJson<SettingRow[]>(resList[3], []),
        safeJson<SettingRow[]>(resList[4], []), safeJson<VendorServiceItem[]>(resList[5], []),
        safeJson<{ vendors?: SettingsData["vendors"] }>(resList[6], {}), safeJson<SettingRow[]>(resList[7], []),
        safeJson<SettingRow[]>(resList[8], []), safeJson<{ value?: string }>(resList[9], {}),
        safeJson<{ value?: string }>(resList[10], {}),
      ]);
      setData({
        statuses: Array.isArray(st) ? st : [], services: Array.isArray(sv) ? sv : [],
        shippingModes: Array.isArray(sm) ? sm : [], deliveryTimes: Array.isArray(dt) ? dt : [],
        packagingTypes: Array.isArray(pt) ? pt : [], vendorServices: Array.isArray(vs) ? vs : [],
        vendors: v.vendors || [], agencies: Array.isArray(a) ? a : [], offices: Array.isArray(o) ? o : [],
      });
      if (b.value) setBilling(JSON.parse(b.value) as BillingSettings);
      if (bk.value) setBooking(JSON.parse(bk.value) as BookingNumbering);
    } catch {
      toast.error("Failed to load settings data");
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const sendRequest = async (url: string, method: "POST" | "PUT" | "DELETE", body: unknown, okMsg: string, errMsg: string) => {
    setSaving(true);
    try {
      const res = await fetch(url, {
        method,
        ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
      });
      if (res.ok) {
        toast.success(okMsg);
        setOpenModal(null);
        setEditingId(null);
        await loadAll();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || errMsg);
      }
    } catch {
      toast.error("Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModal = async () => {
    if (!openModal) return;
    if (openModal === "status") {
      if (!statusForm.name.trim() || !statusForm.code.trim()) return void toast.error("Please fill in status name and code");
      return sendRequest("/api/settings/deliveryStatus", editingId ? "PUT" : "POST", editingId ? { id: editingId, ...statusForm } : statusForm, editingId ? "Status updated" : "Status created", "Operation failed");
    }
    if (openModal === "service") {
      if (!serviceForm.name.trim() || !serviceForm.code.trim()) return void toast.error("Please fill in service name and code");
      return sendRequest("/api/settings/serviceMode", editingId ? "PUT" : "POST", editingId ? { id: editingId, ...serviceForm } : serviceForm, editingId ? "Service updated" : "Service created", "Operation failed");
    }
    if (openModal === "vendorService") {
      if (!vendorSvcForm.vendor || !vendorSvcForm.service) return void toast.error("Please select both vendor and service");
      return sendRequest("/api/settings/vendorService", "POST", vendorSvcForm, "Vendor service configuration added", "Failed to add vendor service");
    }
    if (!genericForm.name.trim()) return void toast.error("Name is required");
    const isBranch = openModal === "agency" || openModal === "office";
    const plural = openModal === "agency" ? "agencies" : "offices";
    const url = isBranch ? (editingId ? `/api/${plural}/${editingId}` : `/api/${plural}`) : `/api/settings/${openModal}`;
    const payload = isBranch ? { code: genericForm.code || toCode(genericForm.name), name: genericForm.name } : { name: genericForm.name };
    return sendRequest(url, editingId ? "PUT" : "POST", editingId ? { id: editingId, ...payload } : payload, "Saved successfully", "Failed to save");
  };

  const handleDelete = async (type: string, id: number | string) => {
    if (!window.confirm("Are you sure you want to delete this setting?")) return;
    const url = type === "agency" ? `/api/agencies/${id}` : type === "office" ? `/api/offices/${id}` : `/api/settings/${type}?id=${id}`;
    await sendRequest(url, "DELETE", undefined, "Deleted successfully", "Failed to delete item");
  };

  const saveCustomKey = (key: string, val: unknown, okMsg: string, errMsg: string) =>
    sendRequest("/api/settings/custom", "POST", { key, value: JSON.stringify(val) }, okMsg, errMsg);

  const filteredStatuses = useMemo(
    () => data.statuses.filter((s) => s.name.toLowerCase().includes(statusSearch.toLowerCase()) || (s.code || "").toLowerCase().includes(statusSearch.toLowerCase())),
    [data.statuses, statusSearch]
  );
  const filteredServices = useMemo(
    () => data.services.filter((s) => s.name.toLowerCase().includes(servicesSearch.toLowerCase())),
    [data.services, servicesSearch]
  );
  const groupedVendorServices = useMemo(() => {
    const g: Record<string, VendorServiceItem[]> = {};
    data.vendorServices.forEach((item) => (g[item.vendor] ??= []).push(item));
    return Object.entries(g);
  }, [data.vendorServices]);

  const statusColumns: SettingsCrudColumn<SettingRow>[] = [
    {
      id: "name", header: "Status Name", className: "px-5 py-4 font-medium",
      cell: (s) => {
        const c = s.color || "#4F46E5";
        return <span className="px-3 py-1.5 rounded-full text-xs font-semibold" style={{ backgroundColor: `${c}15`, color: c, border: `1px solid ${c}30` }}>{s.name}</span>;
      },
    },
    { id: "code", header: "Code", cell: (s) => <code className="bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded text-xs font-mono">{s.code || toCode(s.name)}</code> },
    { id: "icon", header: "Icon", className: "px-5 py-4 font-mono text-xs text-muted-foreground", cell: (s) => s.icon || "Clock" },
    { id: "color", header: "Color", cell: (s) => <div className="flex items-center gap-2"><div className="w-4 h-4 rounded-md border" style={{ backgroundColor: s.color || "#4F46E5" }} /><span className="text-xs text-muted-foreground font-mono">{s.color || "#4F46E5"}</span></div> },
    { id: "order", header: "Order", className: "px-5 py-4 font-mono", cell: (s) => s.order ?? 0 },
    { id: "status", header: "Status", cell: (s) => <StatusPill status={s.status} /> },
  ];

  const serviceColumns: SettingsCrudColumn<SettingRow>[] = [
    { id: "name", header: "Service Name", className: "px-5 py-4 font-semibold text-blue-600 dark:text-blue-400", cell: (s) => s.name },
    { id: "code", header: "Code", className: "px-5 py-4 font-mono text-xs text-muted-foreground", cell: (s) => s.code || toCode(s.name) },
    { id: "mode", header: "Mode", className: "px-5 py-4 font-medium", cell: (s) => s.mode || "Air" },
    { id: "currency", header: "Currency", className: "px-5 py-4 font-mono font-bold", cell: (s) => s.currency || "USD" },
    { id: "status", header: "Status", cell: (s) => <StatusPill status={s.status} /> },
  ];

  const isGenericModal = openModal !== null && openModal in GENERIC_LABELS;
  const bookingPreview = `${booking.prefix || ""}${String(booking.nextNumber || 1).padStart(Number(booking.padding) || 0, "0")}${booking.suffix || ""}`;

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full min-w-0 max-w-full overflow-x-hidden bg-gray-50 dark:bg-zinc-950 min-h-[calc(100vh-64px)] text-sm">
      <PageHeader title="Settings" description="Manage your organization preferences and system configuration." />

      <div className="flex flex-col lg:flex-row gap-8 items-start">
        <div className="w-full lg:w-72 shrink-0 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-xl p-3 space-y-1 shadow-sm">
          {TABS.filter((t) => !t.superAdminOnly || isSuperAdmin).map(({ id, label, description, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-lg text-left transition-all ${
                  active ? "bg-[#4F46E5]/10 text-[#4F46E5] font-semibold border border-[#4F46E5]/20" : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-zinc-800/60 border border-transparent"
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? "text-[#4F46E5]" : "text-gray-400"}`} />
                <div className="min-w-0">
                  <span className="block text-sm leading-tight">{label}</span>
                  <span className="block text-xs text-gray-400 dark:text-zinc-500 mt-0.5 font-normal truncate">{description}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex-1 w-full min-w-0">
          {activeTab === "statuses" && (
            <SettingsCrudTable
              title="Shipment Statuses"
              description="Manage shipment statuses with custom icons and colors."
              addLabel="Add Status"
              onAdd={() => { setEditingId(null); setStatusForm({ name: "", code: "", color: "#4F46E5", order: data.statuses.length, status: "Active" }); setOpenModal("status"); }}
              items={filteredStatuses}
              columns={statusColumns}
              search={statusSearch}
              onSearchChange={setStatusSearch}
              searchPlaceholder="Search statuses..."
              onEdit={(s) => { setEditingId(s.id); setStatusForm({ name: s.name, code: s.code || "", color: s.color || "#4F46E5", order: s.order || 0, status: s.status || "Active" }); setOpenModal("status"); }}
              onDelete={(s) => void handleDelete("deliveryStatus", s.id)}
            />
          )}

          {activeTab === "services" && (
            <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
              <div className="border-b border-gray-100 dark:border-zinc-800 px-5 pt-4 flex flex-wrap gap-2">
                {SUBTABS.map(({ id, label, icon: SubIcon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSubTab(id)}
                    className={`flex items-center gap-1.5 px-4 py-3 border-b-2 text-sm font-semibold -mb-px transition-all ${
                      subTab === id ? "border-[#4F46E5] text-[#4F46E5]" : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <SubIcon className="w-4 h-4" />{label}
                  </button>
                ))}
              </div>
              <CardContent className="pt-6">
                {subTab === "services" && (
                  <SettingsCrudTable
                    embedded
                    title="Services Configuration"
                    description="Manage shipping services by mode: air, sea, land."
                    addLabel="Add Service"
                    onAdd={() => { setEditingId(null); setServiceForm({ name: "", code: "", mode: "Air", currency: "USD", status: "Active" }); setOpenModal("service"); }}
                    items={filteredServices}
                    columns={serviceColumns}
                    search={servicesSearch}
                    onSearchChange={setServicesSearch}
                    searchPlaceholder="Search services..."
                    onEdit={(s) => { setEditingId(s.id); setServiceForm({ name: s.name, code: s.code || "", mode: s.mode || "Air", currency: s.currency || "USD", status: s.status || "Active" }); setOpenModal("service"); }}
                    onDelete={(s) => void handleDelete("serviceMode", s.id)}
                  />
                )}

                {subTab !== "services" && subTab !== "vendorServices" && (() => {
                  const m = GENERIC_META[subTab];
                  return (
                    <SettingsCrudTable
                      embedded
                      title={m.title}
                      description={m.desc}
                      addLabel={m.add}
                      onAdd={() => { setEditingId(null); setGenericForm({ name: "", code: "" }); setOpenModal(m.modal); }}
                      items={data[subTab]}
                      columns={[
                        { id: "name", header: m.nameCol, className: "px-5 py-4 font-semibold text-gray-900 dark:text-white", cell: (i) => i.name },
                        { id: "code", header: m.codeCol, cell: (i) => <code className="bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded text-xs font-mono">{m.explicitCode ? i.code : toCode(i.name)}</code> },
                      ]}
                      onEdit={(i) => { setEditingId(i.id); setGenericForm({ name: i.name, code: m.explicitCode ? i.code || "" : "" }); setOpenModal(m.modal); }}
                      onDelete={(i) => void handleDelete(m.modal, i.id)}
                    />
                  );
                })()}

                {subTab === "vendorServices" && (
                  <div>
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                      <div>
                        <h3 className="text-xl font-bold">Vendor Services</h3>
                        <p className="text-sm text-muted-foreground mt-0.5">Map services to specific vendors.</p>
                      </div>
                      <Button type="button" onClick={() => { setVendorSvcForm({ vendor: "", service: "" }); setOpenModal("vendorService"); }} className="bg-[#4F46E5] hover:bg-[#4338CA] text-white gap-1.5 font-semibold">
                        <Plus className="w-4 h-4" />Add Vendor Service
                      </Button>
                    </div>
                    <div className="overflow-x-auto border border-gray-100 dark:border-zinc-800 rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-gray-50 dark:bg-zinc-800/40 text-xs font-bold text-gray-500 border-b border-gray-100 dark:border-zinc-800">
                            <th className="px-5 py-3.5">Vendor Name</th>
                            <th className="px-5 py-3.5">Mapped Services</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-zinc-800 text-sm">
                          {groupedVendorServices.map(([vendorName, list]) => (
                            <tr key={vendorName} className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/20">
                              <td className="px-5 py-4 font-bold">{vendorName}</td>
                              <td className="px-5 py-4 flex flex-wrap gap-2">
                                {list.map((svc) => (
                                  <span key={svc.id} className="inline-flex items-center gap-1 px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-full border border-indigo-200/40">
                                    {svc.service}
                                    <button type="button" onClick={() => void handleDelete("vendorService", svc.id)} className="text-red-500 hover:text-red-700 ml-1.5 font-bold">×</button>
                                  </span>
                                ))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {activeTab === "billing" && (
            <form onSubmit={(e) => { e.preventDefault(); void saveCustomKey("settings_billing", billing, "Billing and currency configuration saved!", "Failed to save billing settings"); }} className="space-y-6">
              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="border-b pb-5">
                  <CardTitle className="text-xl font-bold">Currency &amp; Invoicing</CardTitle>
                  <CardDescription>Default currency, payment terms, and invoice footer text.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <SelectField label="DEFAULT CURRENCY *" value={billing.currency} onValueChange={(currency) => setBilling((p) => ({ ...p, currency }))} options={BILLING_CURRENCIES} hint="Used as default for new shipments and invoices." />
                    <Field label="TAX (MANAGED IN SHIPPING CONFIG)" hint="Tax name and rate are configured in Shipping Configuration and applied to all invoices.">
                      <div className="flex items-center gap-3 border rounded-lg px-3.5 py-2 bg-gray-50/50 dark:bg-zinc-800/40">
                        <span className="font-mono">Tax</span>
                        <span className="bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded text-xs border border-blue-200/50">{billing.tax || "0%"}</span>
                        <button type="button" onClick={() => { const n = window.prompt("Enter Tax Percentage (e.g. 5%):", billing.tax); if (n !== null) setBilling((p) => ({ ...p, tax: n })); }} className="text-sm text-indigo-600 hover:text-indigo-800 font-bold ml-auto">Edit →</button>
                      </div>
                    </Field>
                  </div>
                  <Field label="PAYMENT TERMS" hint='Printed in the "Terms" section of every invoice.'>
                    <Textarea value={billing.paymentTerms} onChange={(e) => setBilling((p) => ({ ...p, paymentTerms: e.target.value }))} placeholder="e.g. Payment is due upon receipt." />
                  </Field>
                  <Field label="INVOICE FOOTER" hint="Appears at the bottom of every invoice.">
                    <Textarea value={billing.invoiceFooter} onChange={(e) => setBilling((p) => ({ ...p, invoiceFooter: e.target.value }))} placeholder="e.g. Thank you for your business." />
                  </Field>
                </CardContent>
              </Card>

              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="border-b pb-5">
                  <CardTitle className="text-xl font-bold">Invoice Design</CardTitle>
                  <CardDescription>Choose the visual style for your documents.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {INVOICE_DESIGNS.map((d) => {
                      const sel = billing.invoiceDesign === d.id;
                      return (
                        <div key={d.id} onClick={() => setBilling((p) => ({ ...p, invoiceDesign: d.id }))} className={`relative border-2 rounded-xl p-4 cursor-pointer transition-all ${sel ? d.active : "border-gray-200 dark:border-zinc-800 hover:border-gray-400"}`}>
                          <div className={`${d.badge} text-white px-3 py-1 text-xs font-bold rounded-md inline-block uppercase`}>{d.label}</div>
                          <div className={`mt-4 border rounded-lg p-3 aspect-[4/3] ${d.card} flex flex-col justify-between`}>
                            <div className="flex justify-between"><span className="text-xs font-bold text-white">{d.brand}</span><span className="text-[10px] text-gray-300">#INV-00123</span></div>
                            <div className="space-y-1"><div className="w-1/2 h-1.5 bg-gray-400/50 rounded" /><div className="w-1/3 h-1 bg-gray-400/50 rounded" /></div>
                            <div className={`flex justify-between items-end border-t ${d.div} pt-2`}><span className="text-[10px] text-gray-300">Total</span><span className={`text-sm font-bold ${d.total}`}>$2,500.00</span></div>
                          </div>
                          {sel && <div className={`absolute top-3 right-3 w-5 h-5 ${d.badge} text-white rounded-full flex items-center justify-center`}><Check className="w-3.5 h-3.5" /></div>}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 flex justify-end">
                    <Button type="submit" disabled={saving} className="bg-[#4F46E5] hover:bg-[#4338CA] text-white px-6 font-semibold">Save Changes</Button>
                  </div>
                </CardContent>
              </Card>
            </form>
          )}

          {activeTab === "bookingNumbering" && (
            <form onSubmit={(e) => { e.preventDefault(); void saveCustomKey("settings_booking_numbering", booking, "Booking numbering sequence updated successfully!", "Failed to save booking numbering settings"); }} className="relative min-h-[300px]">
              <div className="absolute inset-0 bg-white/70 dark:bg-zinc-950/70 backdrop-blur-xs flex flex-col items-center justify-center z-50 text-center p-6 rounded-xl">
                <div className="bg-blue-50 dark:bg-blue-950/80 p-4 rounded-full border border-blue-100 dark:border-blue-900/60 mb-4"><Lock className="w-8 h-8 text-blue-600 animate-pulse" /></div>
                <h3 className="text-2xl font-bold">Coming Soon</h3>
                <p className="text-sm text-muted-foreground mt-2 max-w-sm">We are working on dynamic booking sequence configuration. Default sequential booking numbers are used for now.</p>
              </div>
              <Card className="shadow-sm border rounded-xl blur-xs select-none pointer-events-none">
                <CardHeader className="border-b pb-5"><CardTitle className="text-xl font-bold">Booking numbering</CardTitle><CardDescription>Prefix, padding and next number for booking numbers.</CardDescription></CardHeader>
                <CardContent className="pt-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="PREFIX"><Input value={booking.prefix} onChange={(e) => setBooking((p) => ({ ...p, prefix: e.target.value }))} /></Field>
                    <Field label="SUFFIX"><Input value={booking.suffix} onChange={(e) => setBooking((p) => ({ ...p, suffix: e.target.value }))} /></Field>
                    <Field label="PADDING"><Input type="number" value={booking.padding} onChange={(e) => setBooking((p) => ({ ...p, padding: parseInt(e.target.value, 10) || 0 }))} /></Field>
                    <Field label="NEXT #"><Input type="number" value={booking.nextNumber} onChange={(e) => setBooking((p) => ({ ...p, nextNumber: parseInt(e.target.value, 10) || 1 }))} /></Field>
                  </div>
                  <div className="rounded-lg border bg-gray-50/50 dark:bg-zinc-800/30 p-4">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Next Number Preview</div>
                    <div className="text-lg font-bold mt-1 font-mono">{bookingPreview}</div>
                  </div>
                </CardContent>
              </Card>
            </form>
          )}

          {activeTab === "siteConfig" && isSuperAdmin && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  Public Remote Area Lookup
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Allow anyone to check whether a destination is classified as a remote area without logging in.
                </p>
              </div>

              <Card className="py-0 gap-0 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
                <CardContent className="p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Enable public remote area lookup
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        When enabled, the lookup tool is accessible at <span className="font-mono">/tools/remote-area-lookup</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={publicRemoteAreaEnabled}
                      onClick={() => setPublicRemoteAreaEnabled((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                        publicRemoteAreaEnabled ? "bg-indigo-600" : "bg-slate-200 dark:bg-zinc-700"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 mt-0.5 ${
                          publicRemoteAreaEnabled ? "translate-x-[22px]" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  {publicToolsDisabled && publicRemoteAreaEnabled && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/80 dark:border-amber-900/50 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                      Note: Global <strong>Public tools</strong> is currently turned OFF in the top navbar. Turn it ON for visitors to access public tool URLs.
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Public URL
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        readOnly
                        value={`${siteOrigin}/tools/remote-area-lookup`}
                        className="h-10 font-mono text-xs rounded-xl bg-slate-50/60 dark:bg-zinc-950/40 text-slate-700 dark:text-slate-200"
                      />
                      <a
                        href="/tools/remote-area-lookup"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open public remote area lookup"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </a>
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      disabled={savingSiteConfig}
                      onClick={() => void handleSaveSiteConfig()}
                      className="h-9 px-5 text-xs font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
                    >
                      {savingSiteConfig ? "Saving..." : "Save Config"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>

      <FormDialog
        open={openModal !== null}
        onOpenChange={(o) => !o && setOpenModal(null)}
        title={
          openModal === "status" ? (editingId ? "Edit Status" : "Add Status") :
          openModal === "service" ? (editingId ? "Edit Service" : "Add Service") :
          openModal === "vendorService" ? "Add Vendor Service Mapping" :
          `${editingId ? "Edit" : "Add"} ${isGenericModal ? GENERIC_LABELS[openModal as GenericModalType] : ""}`
        }
        onSubmit={handleSaveModal}
        submitting={saving}
        maxWidthClass="sm:max-w-md"
      >
        {openModal === "status" && (
          <>
            <Field label="Status Name"><Input value={statusForm.name} onChange={(e) => setStatusForm((p) => ({ ...p, name: e.target.value, code: toCode(e.target.value) }))} placeholder="e.g. Pending" /></Field>
            <Field label="Code"><Input value={statusForm.code} onChange={(e) => setStatusForm((p) => ({ ...p, code: e.target.value }))} placeholder="e.g. pending" className="font-mono" /></Field>
            <Field label="Color Hex">
              <div className="flex gap-3">
                <input type="color" value={statusForm.color} onChange={(e) => setStatusForm((p) => ({ ...p, color: e.target.value }))} className="w-10 h-10 border rounded-lg cursor-pointer shrink-0" />
                <Input value={statusForm.color} onChange={(e) => setStatusForm((p) => ({ ...p, color: e.target.value }))} className="font-mono" />
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Sort Order"><Input type="number" value={statusForm.order} onChange={(e) => setStatusForm((p) => ({ ...p, order: parseInt(e.target.value, 10) || 0 }))} /></Field>
              <SelectField label="Status" value={statusForm.status} onValueChange={(status) => setStatusForm((p) => ({ ...p, status }))} options={["Active", "Inactive"]} />
            </div>
          </>
        )}
        {openModal === "service" && (
          <>
            <Field label="Service Name"><Input value={serviceForm.name} onChange={(e) => setServiceForm((p) => ({ ...p, name: e.target.value, code: toCode(e.target.value) }))} placeholder="e.g. Express Air" /></Field>
            <Field label="Code"><Input value={serviceForm.code} onChange={(e) => setServiceForm((p) => ({ ...p, code: e.target.value }))} placeholder="e.g. express_air" className="font-mono" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Mode" value={serviceForm.mode} onValueChange={(mode) => setServiceForm((p) => ({ ...p, mode }))} options={["Air", "Land", "Sea"]} />
              <Field label="Currency"><Input value={serviceForm.currency} onChange={(e) => setServiceForm((p) => ({ ...p, currency: e.target.value }))} placeholder="USD" /></Field>
            </div>
            <SelectField label="Status" value={serviceForm.status} onValueChange={(status) => setServiceForm((p) => ({ ...p, status }))} options={["Active", "Inactive"]} />
          </>
        )}
        {isGenericModal && (
          <>
            {(openModal === "agency" || openModal === "office") && (
              <Field label="Code / Short Code"><Input value={genericForm.code} onChange={(e) => setGenericForm((p) => ({ ...p, code: e.target.value }))} placeholder="e.g. KHI" className="font-mono" /></Field>
            )}
            <Field label="Name"><Input value={genericForm.name} onChange={(e) => setGenericForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Standard" /></Field>
          </>
        )}
        {openModal === "vendorService" && (
          <>
            <SelectField label="Vendor" value={vendorSvcForm.vendor} onValueChange={(vendor) => setVendorSvcForm((p) => ({ ...p, vendor }))} placeholder="Select Vendor" options={data.vendors.map((v) => v.CompanyName)} />
            <SelectField label="Service" value={vendorSvcForm.service} onValueChange={(service) => setVendorSvcForm((p) => ({ ...p, service }))} placeholder="Select Service" options={data.services.map((s) => s.name)} />
          </>
        )}
      </FormDialog>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <SettingsPageInner />
    </Suspense>
  );
}
