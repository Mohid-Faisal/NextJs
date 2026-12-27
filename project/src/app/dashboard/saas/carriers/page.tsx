"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileCode2,
  Globe,
  Info,
  KeyRound,
  MapPin,
  Plug,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DashboardLoading, FormDialog, SuperAdminGuard } from "@/components/dashboard";
import { useApiQuery } from "@/hooks";

interface CarrierView {
  id: string;
  isCustom: boolean;
  name: string;
  description: string;
  enabled: boolean;
  sandbox: boolean;
  configured: boolean;
  maskedKey: string;
  maskedSecret: string;
  hasSecret: boolean;
  accountNumber: string;
  matchKeywords: string[];
  trackingUrlTemplate: string;
  sandboxUrlTemplate: string;
  authHeaderName: string;
  authPrefix: string;
  needsSecret: boolean;
  keyLabel: string;
  secretLabel?: string;
  accountLabel: string;
  howToConfigure: string[];
  updatedAt?: string;
}

interface CarrierDraft {
  enabled: boolean;
  sandbox: boolean;
  apiKey: string;
  apiSecret: string;
  accountNumber: string;
  trackingUrlTemplate: string;
  authHeaderName: string;
  authPrefix: string;
  matchKeywordsText: string;
  testTracking: string;
}

type ToolKey = "remoteArea" | "hsCode" | "volumetric";
type CarrierFilter = "all" | "live" | "sandbox" | "disabled" | "custom";
type PageTab = "overview" | "carriers" | "tools";

interface SyncSummary {
  at: string;
  checked: number;
  updated: number;
  delivered: number;
  failed: number;
}

function getCarrierLogoPath(name: string): string | null {
  const upper = name.toUpperCase();
  if (upper.includes("DHL")) return "/logo/DHL.png";
  if (upper.includes("FEDEX")) return "/logo/FedEx.png";
  if (upper.includes("UPS")) return "/logo/UPS.png";
  if (upper.includes("USPS")) return "/logo/USPS.svg";
  if (upper.includes("DPD")) return "/logo/DPD.png";
  if (upper.includes("ARAMEX")) return "/logo/Aramex.png";
  if (upper.includes("SKYNET")) return "/logo/Skynet.png";
  if (upper.includes("PARCELFORCE") || upper.includes("PARCEL FORCE")) return "/logo/Parcelforce.png";
  if (upper.includes("PAKISTAN POST") || upper.includes("PAKPOST")) return "/logo/PakistanPost.png";
  return null;
}

function PillToggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[#0057FF]/40 disabled:opacity-50 ${
        checked ? "bg-[#0057FF]" : "bg-slate-200 dark:bg-zinc-700"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 mt-0.5 ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function StatusChip({
  enabled,
  sandbox,
}: {
  enabled: boolean;
  sandbox: boolean;
}) {
  if (enabled && !sandbox) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        LIVE
      </span>
    );
  }
  if (enabled && sandbox) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        SANDBOX
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700">
      DISABLED
    </span>
  );
}

function CarrierCard({
  carrier,
  onSaved,
  onRequestDelete,
}: {
  carrier: CarrierView;
  onSaved: () => Promise<unknown>;
  onRequestDelete: (carrier: CarrierView) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [draft, setDraft] = useState<CarrierDraft>({
    enabled: carrier.enabled,
    sandbox: carrier.sandbox,
    apiKey: "",
    apiSecret: "",
    accountNumber: carrier.accountNumber || "",
    trackingUrlTemplate: carrier.trackingUrlTemplate || "",
    authHeaderName: carrier.authHeaderName || "Authorization",
    authPrefix: carrier.authPrefix ?? "Bearer ",
    matchKeywordsText: carrier.matchKeywords.join(", "),
    testTracking: "",
  });

  const logo = getCarrierLogoPath(carrier.name);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/saas/carriers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: carrier.id,
          name: carrier.name,
          enabled: draft.enabled,
          sandbox: draft.sandbox,
          ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}),
          ...(draft.apiSecret.trim() ? { apiSecret: draft.apiSecret.trim() } : {}),
          accountNumber: draft.accountNumber.trim(),
          ...(carrier.isCustom
            ? {
                trackingUrlTemplate: draft.trackingUrlTemplate.trim(),
                authHeaderName: draft.authHeaderName.trim(),
                authPrefix: draft.authPrefix,
                matchKeywords: draft.matchKeywordsText
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || `Failed to save ${carrier.name}`);
        return;
      }
      setDraft((prev) => ({ ...prev, apiKey: "", apiSecret: "" }));
      toast.success(`${carrier.name} configuration saved.`);
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const res = await fetch("/api/saas/carriers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          carrierId: carrier.id,
          sandbox: draft.sandbox,
          accountNumber: draft.accountNumber.trim(),
          ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}),
          ...(draft.apiSecret.trim() ? { apiSecret: draft.apiSecret.trim() } : {}),
          ...(draft.testTracking.trim() ? { trackingNumber: draft.testTracking.trim() } : {}),
          ...(carrier.isCustom
            ? {
                trackingUrlTemplate: draft.trackingUrlTemplate.trim(),
                authHeaderName: draft.authHeaderName.trim(),
                authPrefix: draft.authPrefix,
              }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      const ok = Boolean(res.ok && json.ok);
      const message = json.message || json.error || (ok ? "Connection succeeded." : "Connection failed.");
      setTestFeedback({ ok, message });
      if (ok) toast.success(`${carrier.name}: ${message}`);
      else toast.error(`${carrier.name}: ${message}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:shadow-sm transition-shadow flex flex-col overflow-hidden">
      {/* Top accent strip */}
      <div
        className={`h-1 w-full ${
          draft.enabled && !draft.sandbox
            ? "bg-emerald-500"
            : draft.enabled && draft.sandbox
              ? "bg-amber-400"
              : "bg-slate-200 dark:bg-zinc-800"
        }`}
      />
      <CardContent className="p-3.5 flex flex-col gap-2.5 flex-1">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-10 w-24 rounded-lg border border-slate-200/80 bg-white flex items-center justify-center shrink-0 overflow-hidden px-2 py-1.5 shadow-2xs">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt={carrier.name} className="max-h-full max-w-full object-contain" />
              ) : (
                <Truck className="w-4 h-4 text-[#0057FF]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  {carrier.name}
                </h3>
                {carrier.isCustom && (
                  <Badge variant="outline" className="text-[9px] px-1 py-0 shrink-0">
                    Custom
                  </Badge>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                {carrier.configured ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Credentials saved
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="w-3 h-3" /> Not configured
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <StatusChip enabled={draft.enabled} sandbox={draft.sandbox} />
            {carrier.isCustom && (
              <button
                type="button"
                onClick={() => onRequestDelete(carrier)}
                title="Delete custom carrier"
                className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible How to configure */}
        <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              Setup guide
            </span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
          </button>
          {expanded && (
            <ol className="px-6 pb-2 pt-0.5 list-decimal space-y-0.5 text-[11px] text-blue-900/80 dark:text-blue-200/90">
              {carrier.howToConfigure.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          )}
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/90 dark:bg-zinc-800/50 border border-slate-100 dark:border-zinc-800 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Enabled</span>
            <PillToggle
              checked={draft.enabled}
              onChange={(enabled) => setDraft((p) => ({ ...p, enabled }))}
            />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/90 dark:bg-zinc-800/50 border border-slate-100 dark:border-zinc-800 px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Sandbox</span>
            <PillToggle
              checked={draft.sandbox}
              onChange={(sandbox) => setDraft((p) => ({ ...p, sandbox }))}
            />
          </div>
        </div>

        {/* Credential fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              {carrier.keyLabel}
            </Label>
            <Input
              type="password"
              placeholder={carrier.maskedKey || "••••••••••••"}
              value={draft.apiKey}
              onChange={(e) => setDraft((p) => ({ ...p, apiKey: e.target.value }))}
              className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
            />
          </div>
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              {carrier.accountLabel}
            </Label>
            <Input
              type="text"
              placeholder="123456789"
              value={draft.accountNumber}
              onChange={(e) => setDraft((p) => ({ ...p, accountNumber: e.target.value }))}
              className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
            />
          </div>
        </div>

        {carrier.needsSecret && (
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              {carrier.secretLabel || "API SECRET"}
            </Label>
            <Input
              type="password"
              placeholder={carrier.maskedSecret || "••••••••••••"}
              value={draft.apiSecret}
              onChange={(e) => setDraft((p) => ({ ...p, apiSecret: e.target.value }))}
              className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
            />
          </div>
        )}

        {carrier.isCustom && (
          <div className="space-y-2 pt-0.5">
            <div>
              <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                Tracking URL Template
              </Label>
              <Input
                type="text"
                placeholder="https://api.carrier.com/track/{trackingNumber}"
                value={draft.trackingUrlTemplate}
                onChange={(e) => setDraft((p) => ({ ...p, trackingUrlTemplate: e.target.value }))}
                className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                  Keywords
                </Label>
                <Input
                  type="text"
                  placeholder="DPD, SKYNET"
                  value={draft.matchKeywordsText}
                  onChange={(e) => setDraft((p) => ({ ...p, matchKeywordsText: e.target.value }))}
                  className="h-8 px-2.5 text-[11px] rounded-lg"
                />
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                  Auth Header
                </Label>
                <Input
                  type="text"
                  placeholder="Authorization"
                  value={draft.authHeaderName}
                  onChange={(e) => setDraft((p) => ({ ...p, authHeaderName: e.target.value }))}
                  className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
                />
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                  Auth Prefix
                </Label>
                <Input
                  type="text"
                  placeholder="Bearer "
                  value={draft.authPrefix}
                  onChange={(e) => setDraft((p) => ({ ...p, authPrefix: e.target.value }))}
                  className="h-8 px-2.5 font-mono text-[11px] rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {testFeedback && (
          <div
            className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] border ${
              testFeedback.ok
                ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900"
                : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-900"
            }`}
          >
            {testFeedback.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{testFeedback.message}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 mt-auto border-t border-slate-100 dark:border-zinc-800/80">
          <Input
            type="text"
            placeholder="Test AWB"
            value={draft.testTracking}
            onChange={(e) => setDraft((p) => ({ ...p, testTracking: e.target.value }))}
            className="h-8 w-28 sm:w-32 px-2 text-[11px] font-mono rounded-lg mr-auto"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={testing}
            onClick={() => void handleTest()}
            className="h-8 px-2.5 text-[11px] font-semibold rounded-lg"
          >
            {testing ? "Testing…" : "Test"}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-8 px-3 text-[11px] font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
          >
            {saving ? "Saving…" : "Save Config"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CarriersPageContent() {
  const router = useRouter();
  const { data, loading, refetch } = useApiQuery<{ carriers?: CarrierView[] }>("/api/saas/carriers", undefined, {
    toastError: "Failed to load carrier integrations",
  });
  const carriers = useMemo(() => data?.carriers ?? [], [data?.carriers]);

  const [activeTab, setActiveTab] = useState<PageTab>("overview");
  const [carrierSearch, setCarrierSearch] = useState("");
  const [carrierFilter, setCarrierFilter] = useState<CarrierFilter>("all");
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<SyncSummary | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CarrierView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newCarrier, setNewCarrier] = useState({
    name: "",
    matchKeywords: "",
    trackingUrlTemplate: "",
    authHeaderName: "Authorization",
    authPrefix: "Bearer ",
    apiKey: "",
    accountNumber: "",
  });

  // Public Website Tools state
  const [origin, setOrigin] = useState("");
  const [toolFlags, setToolFlags] = useState<Record<ToolKey, boolean>>({
    remoteArea: false,
    hsCode: false,
    volumetric: false,
  });
  const [toolsLoaded, setToolsLoaded] = useState(false);
  const [savingTool, setSavingTool] = useState<ToolKey | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const loadTools = () => {
    fetch("/api/public-tools", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json) return;
        setToolFlags({
          remoteArea: Boolean(json.remoteAreaEnabled),
          hsCode: Boolean(json.hsCodeEnabled),
          volumetric: Boolean(json.volumetricEnabled),
        });
      })
      .catch(() => { /* ignore */ })
      .finally(() => setToolsLoaded(true));
  };

  useEffect(() => {
    setOrigin(window.location.origin);
    loadTools();
  }, []);

  const handleSaveTool = async (tool: ToolKey, nextOverride?: boolean) => {
    setSavingTool(tool);
    const val = nextOverride !== undefined ? nextOverride : toolFlags[tool];
    try {
      const payload =
        tool === "remoteArea"
          ? { remoteAreaEnabled: val }
          : tool === "hsCode"
            ? { hsCodeEnabled: val }
            : { volumetricEnabled: val };
      const res = await fetch("/api/public-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save tool setting");
        return;
      }
      setToolFlags({
        remoteArea: Boolean(json.remoteAreaEnabled),
        hsCode: Boolean(json.hsCodeEnabled),
        volumetric: Boolean(json.volumetricEnabled),
      });
      window.dispatchEvent(new Event("publicToolsUpdated"));
      toast.success("Public tool status saved.");
    } catch {
      toast.error("Failed to save tool setting");
    } finally {
      setSavingTool(null);
    }
  };

  const handleCopyUrl = async (path: string) => {
    try {
      await navigator.clipboard.writeText(`${origin}${path}`);
      setCopiedPath(path);
      toast.success("URL copied to clipboard");
      setTimeout(() => setCopiedPath((p) => (p === path ? null : p)), 1600);
    } catch {
      toast.error("Failed to copy URL");
    }
  };

  const handleSyncAll = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/saas/carriers/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limitPerCarrier: 25 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Sync failed");
        return;
      }
      if ((json.carriersEnabled ?? 0) === 0) {
        toast.info("Enable and save at least one carrier integration first.");
        return;
      }
      setLastSync({
        at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        checked: Number(json.checked) || 0,
        updated: Number(json.updated) || 0,
        delivered: Number(json.delivered) || 0,
        failed: Number(json.failed) || 0,
      });
      toast.success(
        `Synced ${json.checked ?? 0} shipment(s): ${json.updated ?? 0} updated, ${json.delivered ?? 0} delivered${
          (json.failed ?? 0) > 0 ? `, ${json.failed} failed` : ""
        }.`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleAddCustom = async () => {
    if (!newCarrier.name.trim()) {
      toast.error("Carrier name is required.");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/saas/carriers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCarrier.name.trim(),
          enabled: false,
          sandbox: false,
          trackingUrlTemplate: newCarrier.trackingUrlTemplate.trim(),
          authHeaderName: newCarrier.authHeaderName.trim(),
          authPrefix: newCarrier.authPrefix,
          apiKey: newCarrier.apiKey.trim(),
          accountNumber: newCarrier.accountNumber.trim(),
          matchKeywords: newCarrier.matchKeywords
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to add custom carrier");
        return;
      }
      toast.success(`${newCarrier.name.trim()} added.`);
      setAddOpen(false);
      setNewCarrier({
        name: "",
        matchKeywords: "",
        trackingUrlTemplate: "",
        authHeaderName: "Authorization",
        authPrefix: "Bearer ",
        apiKey: "",
        accountNumber: "",
      });
      await refetch();
      setActiveTab("carriers");
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/saas/carriers?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to delete carrier");
        return;
      }
      toast.success(`${deleteTarget.name} removed.`);
      setDeleteTarget(null);
      await refetch();
    } finally {
      setDeleting(false);
    }
  };

  // KPI metrics
  const liveCount = useMemo(() => carriers.filter((c) => c.enabled && !c.sandbox).length, [carriers]);
  const sandboxCount = useMemo(() => carriers.filter((c) => c.enabled && c.sandbox).length, [carriers]);
  const configuredCount = useMemo(() => carriers.filter((c) => c.configured).length, [carriers]);
  const customCount = useMemo(() => carriers.filter((c) => c.isCustom).length, [carriers]);
  const activeToolsCount = useMemo(
    () => Object.values(toolFlags).filter(Boolean).length,
    [toolFlags]
  );

  const filteredCarriers = useMemo(() => {
    const q = carrierSearch.trim().toLowerCase();
    return carriers.filter((c) => {
      if (carrierFilter === "live" && !(c.enabled && !c.sandbox)) return false;
      if (carrierFilter === "sandbox" && !(c.enabled && c.sandbox)) return false;
      if (carrierFilter === "disabled" && c.enabled) return false;
      if (carrierFilter === "custom" && !c.isCustom) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.matchKeywords.some((k) => k.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [carriers, carrierSearch, carrierFilter]);

  const toolDefinitions: Array<{
    key: ToolKey;
    title: string;
    toggleLabel: string;
    description: string;
    path: string;
    Icon: LucideIcon;
    accent: string;
    iconBg: string;
  }> = [
    {
      key: "remoteArea",
      title: "Remote Area Lookup",
      toggleLabel: "Show on landing page Tools menu",
      description: "Verify remote area status across DHL, FedEx, and UPS without login.",
      path: "/tools/remote-area-lookup",
      Icon: MapPin,
      accent: "bg-sky-500",
      iconBg: "bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400",
    },
    {
      key: "hsCode",
      title: "HS Code Checker",
      toggleLabel: "Show on landing page Tools menu",
      description: "Search customs tariff codes by product description or keyword.",
      path: "/tools/hs-code-checker",
      Icon: FileCode2,
      accent: "bg-indigo-500",
      iconBg: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400",
    },
    {
      key: "volumetric",
      title: "Volumetric & Chargeable Calculator",
      toggleLabel: "Show on landing page Tools menu",
      description: "Multi-package chargeable weight, CBM, ratio comparison, and cost impact.",
      path: "/tools/volumetric-calculator",
      Icon: Calculator,
      accent: "bg-emerald-500",
      iconBg: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400",
    },
  ];

  const readinessPct = carriers.length > 0 ? Math.round((configuredCount / carriers.length) * 100) : 0;

  return (
    <div className="p-3 sm:p-5 w-full min-w-0 max-w-full bg-slate-50/70 dark:bg-zinc-950 min-h-[calc(100vh-64px)] space-y-3.5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.back()}
            className="h-8 w-8 rounded-lg shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 truncate">
              <Plug className="w-5 h-5 text-[#0057FF] shrink-0" />
              Integrations Hub
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              Manage live courier tracking APIs, custom connectors, and public website tools in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => { void refetch(); loadTools(); }}
            className="h-8 px-2.5 text-xs rounded-lg"
            title="Refresh integrations"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={syncing}
            onClick={() => void handleSyncAll()}
            className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1"
          >
            <Activity className={`w-3.5 h-3.5 ${syncing ? "animate-pulse text-[#0057FF]" : ""}`} />
            {syncing ? "Syncing…" : "Sync Shipments"}
          </Button>
          <Button
            size="sm"
            onClick={() => setAddOpen(true)}
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Carrier
          </Button>
        </div>
      </div>

      {/* 5-Card Exact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Truck className="w-3 h-3 text-[#0057FF]" /> Total Carriers
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {carriers.length}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{customCount} custom API{customCount === 1 ? "" : "s"}</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Active</p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {liveCount}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Production tracking enabled</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Sandbox</p>
            <p className="text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
              {sandboxCount}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Testing environment</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <KeyRound className="w-3 h-3 text-indigo-600" /> Configured
            </p>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
              {configuredCount} / {carriers.length}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{readinessPct}% API keys saved</p>
          </CardContent>
        </Card>

        <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs col-span-2 lg:col-span-1">
          <CardContent className="p-2.5 sm:px-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Globe className="w-3 h-3 text-sky-600" /> Public Tools
            </p>
            <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {activeToolsCount} / {toolDefinitions.length}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Published in website Tools tab</p>
          </CardContent>
        </Card>
      </div>

      {/* Equal Full-Width 3-Tab Workspace */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as PageTab)} className="space-y-3">
        <TabsList className="grid w-full h-10 grid-cols-3 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-1 shadow-xs">
          <TabsTrigger
            value="overview"
            className="group rounded-lg text-xs font-semibold gap-1.5 data-[state=active]:bg-[#0057FF] data-[state=active]:text-white cursor-pointer"
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Overview</span>
          </TabsTrigger>
          <TabsTrigger
            value="carriers"
            className="group rounded-lg text-xs font-semibold gap-1.5 data-[state=active]:bg-[#0057FF] data-[state=active]:text-white cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Carrier APIs</span>
            <span className="hidden sm:inline-flex text-[10px] px-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-200 group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white">
              {carriers.length}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="tools"
            className="group rounded-lg text-xs font-semibold gap-1.5 data-[state=active]:bg-[#0057FF] data-[state=active]:text-white cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Public Website Tools</span>
            <span className="hidden sm:inline-flex text-[10px] px-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-slate-200 group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white">
              {activeToolsCount}/{toolDefinitions.length}
            </span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-3 mt-0">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
            {/* Carrier Health Directory */}
            <Card className="py-0 gap-0 xl:col-span-7 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Carrier API Directory
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Live connectivity readiness across all tracking providers
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setActiveTab("carriers")} className="h-7 px-2.5 text-[11px]">
                  Configure All
                </Button>
              </div>
              <div className="px-4 py-2 border-b border-border/50 bg-slate-50/50 dark:bg-zinc-900/40 flex items-center gap-3 text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Readiness {readinessPct}%
                </span>
                <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0057FF] transition-all duration-300"
                    style={{ width: `${readinessPct}%` }}
                  />
                </div>
                <span className="tabular-nums text-muted-foreground whitespace-nowrap">
                  {configuredCount} of {carriers.length} keyed
                </span>
              </div>
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-900 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2">Carrier</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Credentials</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3.5 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {carriers.map((c) => {
                      const logo = getCarrierLogoPath(c.name);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/40">
                          <td className="px-3.5 py-2 font-semibold text-slate-900 dark:text-white">
                            <span className="inline-flex items-center gap-3">
                              <span className="h-8 w-20 rounded-lg border border-slate-200/80 bg-white flex items-center justify-center shrink-0 px-2 py-1 shadow-2xs overflow-hidden">
                                {logo ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={logo} alt={c.name} className="max-h-full max-w-full object-contain" />
                                ) : (
                                  <Truck className="w-4 h-4 text-[#0057FF]" />
                                )}
                              </span>
                              <span>{c.name}</span>
                            </span>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{c.isCustom ? "Custom" : "Built-in"}</td>
                          <td className="px-3 py-2">
                            {c.configured ? (
                              <span className="text-emerald-600 font-semibold text-[11px]">Saved</span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Missing</span>
                            )}
                          </td>
                          <td className="px-3 py-2"><StatusChip enabled={c.enabled} sandbox={c.sandbox} /></td>
                          <td className="px-3.5 py-2 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setCarrierSearch(c.name);
                                setCarrierFilter("all");
                                setActiveTab("carriers");
                              }}
                              className="h-6 px-2 text-[11px] font-semibold text-[#0057FF]"
                            >
                              Edit →
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Right Stack: Quick Public Tools + Sync Status */}
            <div className="xl:col-span-5 space-y-3">
              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Public Website Tools Status
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      Instant toggle for landing page Tools dropdown
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setActiveTab("tools")} className="h-7 px-2.5 text-[11px]">
                    Manage URLs
                  </Button>
                </div>
                <CardContent className="p-3 space-y-2">
                  {toolDefinitions.map((tool) => {
                    const ToolIcon = tool.Icon;
                    const enabled = toolFlags[tool.key];
                    return (
                      <div
                        key={tool.key}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-slate-50/50 dark:bg-zinc-900/40 px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tool.iconBg}`}>
                            <ToolIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{tool.title}</p>
                            <p className="text-[10px] font-mono text-muted-foreground truncate">{tool.path}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${
                              enabled
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                                : "bg-slate-100 text-slate-500 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                            }`}
                          >
                            {enabled ? "ON" : "OFF"}
                          </span>
                          <PillToggle
                            checked={enabled}
                            disabled={!toolsLoaded || savingTool === tool.key}
                            onChange={(next) => void handleSaveTool(tool.key, next)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                <CardContent className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-[#0057FF]" />
                        Tracking Sync Operations
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        Pull live tracking milestones for active shipments across enabled carriers.
                      </p>
                    </div>
                  </div>
                  {lastSync ? (
                    <div className="grid grid-cols-4 gap-2 text-center rounded-lg bg-slate-50 dark:bg-zinc-800/50 border border-border/60 p-2">
                      <div>
                        <p className="text-sm font-black tabular-nums">{lastSync.checked}</p>
                        <p className="text-[10px] text-muted-foreground">Checked</p>
                      </div>
                      <div>
                        <p className="text-sm font-black tabular-nums text-[#0057FF]">{lastSync.updated}</p>
                        <p className="text-[10px] text-muted-foreground">Updated</p>
                      </div>
                      <div>
                        <p className="text-sm font-black tabular-nums text-emerald-600">{lastSync.delivered}</p>
                        <p className="text-[10px] text-muted-foreground">Delivered</p>
                      </div>
                      <div>
                        <p className="text-sm font-black tabular-nums text-rose-600">{lastSync.failed}</p>
                        <p className="text-[10px] text-muted-foreground">Failed</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground rounded-lg bg-slate-50 dark:bg-zinc-800/40 px-3 py-2">
                      No manual sync triggered in this session yet.
                    </p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={syncing}
                    onClick={() => void handleSyncAll()}
                    className="w-full h-8 text-xs font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                    {syncing ? "Syncing Active Shipments…" : "Run Manual Sync Now"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: CARRIER APIs */}
        <TabsContent value="carriers" className="space-y-3 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-2.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "live", "sandbox", "disabled", "custom"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setCarrierFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize border transition-colors cursor-pointer ${
                    carrierFilter === f
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={carrierSearch}
                onChange={(e) => setCarrierSearch(e.target.value)}
                placeholder="Search carrier or keyword..."
                className="h-8 pl-8 text-xs rounded-lg"
              />
            </div>
          </div>

          {loading && carriers.length === 0 ? (
            <DashboardLoading variant="cards" cards={6} />
          ) : filteredCarriers.length === 0 ? (
            <Card className="py-12 text-center rounded-xl border border-slate-200/80 dark:border-zinc-800">
              <p className="text-xs text-muted-foreground">No carriers match your current filter.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredCarriers.map((carrier) => (
                <CarrierCard
                  key={`${carrier.id}-${carrier.updatedAt ?? ""}`}
                  carrier={carrier}
                  onSaved={() => refetch()}
                  onRequestDelete={setDeleteTarget}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: PUBLIC WEBSITE TOOLS */}
        <TabsContent value="tools" className="space-y-3 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {toolDefinitions.map((tool) => {
              const ToolIcon = tool.Icon;
              const enabled = toolFlags[tool.key];
              return (
                <Card
                  key={tool.key}
                  className="py-0 gap-0 rounded-xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden flex flex-col"
                >
                  <div className={`h-1 w-full ${enabled ? tool.accent : "bg-slate-200 dark:bg-zinc-800"}`} />
                  <CardContent className="p-4 flex flex-col gap-3 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tool.iconBg}`}>
                          <ToolIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                            {tool.title}
                          </h3>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {tool.description}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border shrink-0 ${
                          enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                            : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                        }`}
                      >
                        {enabled ? "ACTIVE" : "INACTIVE"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50/90 dark:bg-zinc-800/50 border border-slate-100 dark:border-zinc-800 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {tool.toggleLabel}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          Landing page → Tools dropdown
                        </p>
                      </div>
                      <PillToggle
                        checked={enabled}
                        disabled={!toolsLoaded}
                        onChange={(next) => setToolFlags((p) => ({ ...p, [tool.key]: next }))}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Public URL
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          readOnly
                          value={`${origin}${tool.path}`}
                          className="h-8 font-mono text-[11px] rounded-lg bg-slate-50/60 dark:bg-zinc-950/40 text-slate-700 dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(tool.path)}
                          title="Copy URL"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 hover:text-[#0057FF] hover:border-blue-300 transition-colors cursor-pointer"
                        >
                          {copiedPath === tool.path ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <a
                          href={tool.path}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open ${tool.title}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 hover:text-[#0057FF] hover:border-blue-300 transition-colors"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="flex justify-end mt-auto pt-1 border-t border-slate-100 dark:border-zinc-800/80">
                      <Button
                        type="button"
                        size="sm"
                        disabled={savingTool === tool.key || !toolsLoaded}
                        onClick={() => void handleSaveTool(tool.key)}
                        className="h-8 px-4 text-[11px] font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
                      >
                        {savingTool === tool.key ? "Saving…" : "Save Config"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Custom Carrier Dialog */}
      <FormDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Custom Carrier API"
        description="Connect any courier or logistics partner with a JSON REST tracking endpoint."
        submitLabel="Add Carrier"
        submitting={creating}
        onSubmit={() => void handleAddCustom()}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1 block">Carrier Name</Label>
              <Input
                placeholder="e.g. DPD UK or Skynet"
                value={newCarrier.name}
                onChange={(e) => setNewCarrier((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div>
              <Label className="text-xs mb-1 block">Match Keywords (comma-separated)</Label>
              <Input
                placeholder="e.g. DPD, DPD_LHR"
                value={newCarrier.matchKeywords}
                onChange={(e) => setNewCarrier((p) => ({ ...p, matchKeywords: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <Label className="text-xs mb-1 block">Tracking URL Template</Label>
            <Input
              placeholder="https://api.example.com/v1/track/{trackingNumber}"
              value={newCarrier.trackingUrlTemplate}
              onChange={(e) => setNewCarrier((p) => ({ ...p, trackingUrlTemplate: e.target.value }))}
              className="font-mono text-xs"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1 block">Auth Header Name</Label>
              <Input
                placeholder="Authorization or X-API-Key"
                value={newCarrier.authHeaderName}
                onChange={(e) => setNewCarrier((p) => ({ ...p, authHeaderName: e.target.value }))}
                className="font-mono text-xs"
              />
            </div>
            <div>
              <Label className="text-xs mb-1 block">Auth Prefix</Label>
              <Input
                placeholder="Bearer (or leave empty)"
                value={newCarrier.authPrefix}
                onChange={(e) => setNewCarrier((p) => ({ ...p, authPrefix: e.target.value }))}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1 block">API Key / Token</Label>
              <Input
                type="password"
                placeholder="••••••••••••"
                value={newCarrier.apiKey}
                onChange={(e) => setNewCarrier((p) => ({ ...p, apiKey: e.target.value }))}
                className="font-mono text-xs"
              />
            </div>
            <div>
              <Label className="text-xs mb-1 block">Account Number (optional)</Label>
              <Input
                placeholder="123456789"
                value={newCarrier.accountNumber}
                onChange={(e) => setNewCarrier((p) => ({ ...p, accountNumber: e.target.value }))}
                className="font-mono text-xs"
              />
            </div>
          </div>
        </div>
      </FormDialog>

      {/* Confirm Delete Custom Carrier Dialog */}
      <Dialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove Custom Carrier</DialogTitle>
            <DialogDescription>
              Delete custom carrier integration &ldquo;{deleteTarget?.name}&rdquo; and its saved API credentials? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {deleting ? "Removing…" : "Remove Carrier"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SaasCarriersPage() {
  return (
    <SuperAdminGuard>
      <CarriersPageContent />
    </SuperAdminGuard>
  );
}
