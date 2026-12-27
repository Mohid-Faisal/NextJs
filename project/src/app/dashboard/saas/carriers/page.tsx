"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Globe,
  Info,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DashboardLoading, FormDialog, PageHeader, SuperAdminGuard } from "@/components/dashboard";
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
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-50 ${
        checked ? "bg-indigo-600" : "bg-slate-200 dark:bg-zinc-700"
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

function CarrierCard({
  carrier,
  onSaved,
  onDeleted,
}: {
  carrier: CarrierView;
  onSaved: () => Promise<unknown>;
  onDeleted: () => Promise<unknown>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState(false);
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

  const badgeLabel = !draft.enabled ? (draft.sandbox ? "SANDBOX" : "DISABLED") : draft.sandbox ? "SANDBOX" : "LIVE";
  const badgeCls =
    draft.enabled && !draft.sandbox
      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
      : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700";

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

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/saas/carriers?id=${encodeURIComponent(carrier.id)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to delete carrier");
        return;
      }
      toast.success(`${carrier.name} removed.`);
      await onDeleted();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 shadow-xs flex flex-col gap-2.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
            {carrier.name}
          </h3>
          {carrier.isCustom && carrier.matchKeywords.length > 0 && (
            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
              Matches: {carrier.matchKeywords.join(", ")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold tracking-wider border ${badgeCls}`}>
            {badgeLabel}
          </span>
          {carrier.isCustom && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              title="Delete custom carrier"
              className="p-0.5 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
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
            How to configure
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
      <div className="grid grid-cols-2 gap-2.5 py-0.5">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 dark:bg-zinc-800/40 px-2.5 py-1.5">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">Enabled</span>
          <PillToggle
            checked={draft.enabled}
            onChange={(enabled) => setDraft((p) => ({ ...p, enabled }))}
          />
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 dark:bg-zinc-800/40 px-2.5 py-1.5">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">Sandbox</span>
          <PillToggle
            checked={draft.sandbox}
            onChange={(sandbox) => setDraft((p) => ({ ...p, sandbox }))}
          />
        </div>
      </div>

      {/* Credential fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
          <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
          <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
            <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 block">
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

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5 mt-auto">
        <Input
          type="text"
          placeholder="Test AWB"
          value={draft.testTracking}
          onChange={(e) => setDraft((p) => ({ ...p, testTracking: e.target.value }))}
          className="h-8 w-28 sm:w-32 px-2 text-[11px] font-mono rounded-lg mr-auto"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={testing}
          onClick={() => void handleTest()}
          className="h-8 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
        >
          {testing ? "Testing..." : "Test"}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={() => void handleSave()}
          className="h-8 px-3 text-[11px] font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
        >
          {saving ? "Saving..." : "Save Config"}
        </Button>
      </div>
    </div>
  );
}

function PublicToolsIntegrationsSection() {
  const [origin, setOrigin] = useState("");
  const [remoteAreaEnabled, setRemoteAreaEnabled] = useState(false);
  const [hsCodeEnabled, setHsCodeEnabled] = useState(false);
  const [volumetricEnabled, setVolumetricEnabled] = useState(false);
  const [savingKey, setSavingKey] = useState<"remoteArea" | "hsCode" | "volumetric" | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    let active = true;
    fetch("/api/public-tools", { cache: "no-store", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setRemoteAreaEnabled(Boolean(data.remoteAreaEnabled));
        setHsCodeEnabled(Boolean(data.hsCodeEnabled));
        setVolumetricEnabled(Boolean(data.volumetricEnabled));
      })
      .catch(() => { /* ignore */ })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  const handleSaveTool = async (tool: "remoteArea" | "hsCode" | "volumetric") => {
    setSavingKey(tool);
    try {
      const payload =
        tool === "remoteArea"
          ? { remoteAreaEnabled }
          : tool === "hsCode"
            ? { hsCodeEnabled }
            : { volumetricEnabled };
      const res = await fetch("/api/public-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save public tool configuration");
        return;
      }
      setRemoteAreaEnabled(Boolean(json.remoteAreaEnabled));
      setHsCodeEnabled(Boolean(json.hsCodeEnabled));
      setVolumetricEnabled(Boolean(json.volumetricEnabled));
      window.dispatchEvent(new Event("publicToolsUpdated"));
      toast.success(
        `${
          tool === "remoteArea"
            ? "Remote Area Lookup"
            : tool === "hsCode"
              ? "HS Code Checker"
              : "Chargeable & Volumetric Calculator"
        } configuration saved.`
      );
    } catch {
      toast.error("Failed to save public tool configuration");
    } finally {
      setSavingKey(null);
    }
  };

  const cards = [
    {
      key: "remoteArea" as const,
      title: "Remote Area Lookup",
      toggleLabel: "Enable public remote area lookup",
      description:
        "Allow anyone to verify whether a destination is a remote area across DHL, FedEx, and UPS without logging in.",
      path: "/tools/remote-area-lookup",
      enabled: remoteAreaEnabled,
      setEnabled: setRemoteAreaEnabled,
    },
    {
      key: "hsCode" as const,
      title: "HS Code Checker",
      toggleLabel: "Enable public HS code checker",
      description:
        "Allow anyone to look up harmonized customs tariff codes by item description or code without logging in.",
      path: "/tools/hs-code-checker",
      enabled: hsCodeEnabled,
      setEnabled: setHsCodeEnabled,
    },
    {
      key: "volumetric" as const,
      title: "Volumetric & Chargeable Calculator",
      toggleLabel: "Enable volumetric ratio calculator",
      description:
        "All-in-one multi-package chargeable weight, CBM, carrier ratio comparison, and freight cost estimator.",
      path: "/tools/volumetric-calculator",
      enabled: volumetricEnabled,
      setEnabled: setVolumetricEnabled,
    },
  ];

  return (
    <div className="pt-2 space-y-2.5">
      <div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <Globe className="w-4 h-4 text-indigo-600" />
          Public Website Tools
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Control which tools appear under the <strong>Tools</strong> tab next to Marketplace on your public website.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {cards.map((tool) => (
            <div
              key={tool.key}
              className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 shadow-xs flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                    {tool.title}
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {tool.description}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold tracking-wider border shrink-0 ${
                    tool.enabled
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                      : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                  }`}
                >
                  {tool.enabled ? "ACTIVE" : "INACTIVE"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50/80 dark:bg-zinc-800/40 px-2.5 py-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {tool.toggleLabel}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    Accessible at <span className="font-mono">{tool.path}</span>
                  </p>
                </div>
                <PillToggle
                  checked={tool.enabled}
                  onChange={tool.setEnabled}
                  disabled={!loaded}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 block">
                  Public URL
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={`${origin}${tool.path}`}
                    className="h-8 font-mono text-[11px] rounded-lg bg-slate-50/60 dark:bg-zinc-950/40 text-slate-700 dark:text-slate-200"
                  />
                  <a
                    href={tool.path}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Open ${tool.title}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="flex justify-end mt-auto pt-0.5">
                <Button
                  type="button"
                  size="sm"
                  disabled={savingKey === tool.key || !loaded}
                  onClick={() => void handleSaveTool(tool.key)}
                  className="h-8 px-4 text-[11px] font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
                >
                  {savingKey === tool.key ? "Saving..." : "Save Config"}
                </Button>
              </div>
            </div>
        ))}
      </div>
    </div>
  );
}

function CarriersPageContent() {
  const { data, loading, refetch } = useApiQuery<{ carriers?: CarrierView[] }>("/api/saas/carriers", undefined, {
    toastError: "Failed to load carrier integrations",
  });
  const carriers = data?.carriers ?? [];

  const [syncing, setSyncing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newCarrier, setNewCarrier] = useState({
    name: "",
    matchKeywords: "",
    trackingUrlTemplate: "",
    authHeaderName: "Authorization",
    authPrefix: "Bearer ",
    apiKey: "",
    accountNumber: "",
  });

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
    if (newCarrier.name.trim().length < 2) {
      toast.error("Enter a carrier name.");
      return;
    }
    if (!newCarrier.trackingUrlTemplate.trim()) {
      toast.error("Enter a tracking endpoint URL template.");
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
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 bg-white dark:bg-zinc-900 min-h-[calc(100vh-64px)]">
      <PageHeader
        title="Integrations"
        description="Connect shipping carriers so live tracking automatically updates across your site, embed widget, and customer Tracking API."
        icon={<Truck className="w-7 h-7 text-indigo-600" />}
        className="mb-0"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={syncing}
              onClick={() => void handleSyncAll()}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Active Shipments"}
            </Button>
            <Button
              size="sm"
              onClick={() => setAddOpen(true)}
              className="h-8 gap-1.5 text-xs bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950"
            >
              <Plus className="w-3.5 h-3.5" /> Add Carrier
            </Button>
          </>
        }
      />

      {loading && carriers.length === 0 ? (
        <DashboardLoading variant="cards" cards={6} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {carriers.map((carrier) => (
            <CarrierCard
              key={`${carrier.id}-${carrier.updatedAt ?? ""}`}
              carrier={carrier}
              onSaved={() => refetch()}
              onDeleted={() => refetch()}
            />
          ))}
        </div>
      )}

      <PublicToolsIntegrationsSection />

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
