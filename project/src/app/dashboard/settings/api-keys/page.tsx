"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AppWindow,
  Check,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DashboardLoading, FormDialog, PageHeader } from "@/components/dashboard";
import { useApiQuery } from "@/hooks";

type PageTab = "keys" | "playground" | "embed" | "docs";
type CodeLang = "curl" | "javascript" | "python" | "php";

interface ApiKeyRow {
  id: number;
  name: string;
  keyPrefix: string;
  scopes: string[];
  rateLimitPerMin: number;
  requestCount: number;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface ApiKeysResponse {
  organization?: { id: number; name: string; slug: string } | null;
  apiKeys?: ApiKeyRow[];
  totalRequests?: number;
}

const fmtDate = (iso: string | null) => {
  if (!iso) return "Never";
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime()) ? iso : dt.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
};

function getKeyStatus(row: ApiKeyRow): { label: string; cls: string } {
  if (row.revokedAt) {
    return { label: "Revoked", cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900" };
  }
  if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
    return { label: "Expired", cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900" };
  }
  return { label: "Active", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900" };
}

function buildSnippets(baseUrl: string, lang: CodeLang) {
  const singleUrl = `${baseUrl}/api/v1/tracking/1ZHR17150451135082`;
  const batchUrl = `${baseUrl}/api/v1/tracking/batch`;
  if (lang === "curl") {
    return {
      single: `curl -X GET "${singleUrl}" \\\n  -H "Authorization: Bearer pss_live_YOUR_API_KEY"`,
      batch: `curl -X POST "${batchUrl}" \\\n  -H "Authorization: Bearer pss_live_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"trackingNumbers": ["1ZHR17150451135082", "609462"]}'`,
    };
  }
  if (lang === "javascript") {
    return {
      single: `const res = await fetch("${singleUrl}", {\n  headers: { Authorization: "Bearer pss_live_YOUR_API_KEY" },\n});\nconst json = await res.json();\nconsole.log(json.data);`,
      batch: `const res = await fetch("${batchUrl}", {\n  method: "POST",\n  headers: {\n    Authorization: "Bearer pss_live_YOUR_API_KEY",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({ trackingNumbers: ["1ZHR17150451135082", "609462"] }),\n});\nconst json = await res.json();\nconsole.log(json.data, json.notFound);`,
    };
  }
  if (lang === "python") {
    return {
      single: `import requests\n\nres = requests.get(\n    "${singleUrl}",\n    headers={"Authorization": "Bearer pss_live_YOUR_API_KEY"},\n    timeout=15,\n)\nprint(res.json())`,
      batch: `import requests\n\nres = requests.post(\n    "${batchUrl}",\n    headers={"Authorization": "Bearer pss_live_YOUR_API_KEY"},\n    json={"trackingNumbers": ["1ZHR17150451135082", "609462"]},\n    timeout=15,\n)\nprint(res.json())`,
    };
  }
  return {
    single: `<?php\n$ch = curl_init("${singleUrl}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => ["Authorization: Bearer pss_live_YOUR_API_KEY"],\n]);\n$response = curl_exec($ch);\ncurl_close($ch);\nprint_r(json_decode($response, true));`,
    batch: `<?php\n$ch = curl_init("${batchUrl}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_POST => true,\n  CURLOPT_HTTPHEADER => [\n    "Authorization: Bearer pss_live_YOUR_API_KEY",\n    "Content-Type: application/json",\n  ],\n  CURLOPT_POSTFIELDS => json_encode(["trackingNumbers" => ["1ZHR17150451135082", "609462"]]),\n]);\n$response = curl_exec($ch);\ncurl_close($ch);\nprint_r(json_decode($response, true));`,
  };
}

export default function ApiKeysSettingsPage() {
  const [tab, setTab] = useState<PageTab>("keys");
  const [baseUrl, setBaseUrl] = useState("https://psswwe.com");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [rateLimitPerMin, setRateLimitPerMin] = useState("60");
  const [expiresInDays, setExpiresInDays] = useState("never");
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<number | null>(null);

  // Playground state
  const [testApiKey, setTestApiKey] = useState("");
  const [testMode, setTestMode] = useState<"single" | "batch">("single");
  const [testInput, setTestInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    status: number;
    durationMs: number;
    rateRemaining: string | null;
    body: string;
  } | null>(null);

  // Docs state
  const [docLang, setDocLang] = useState<CodeLang>("curl");

  // Embed iframe state
  const [embedTheme, setEmbedTheme] = useState<"light" | "dark">("light");
  const [embedHideHeader, setEmbedHideHeader] = useState(false);
  const [embedHeight, setEmbedHeight] = useState<"650" | "750" | "900">("750");
  const [embedDefaultTracking, setEmbedDefaultTracking] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setBaseUrl(window.location.origin);
    }
  }, []);

  const { data, loading, refetch } = useApiQuery<ApiKeysResponse>("/api/settings/api-keys", undefined, {
    staleTimeMs: 30_000,
    toastError: "Failed to load API keys (Owner/Admin role required)",
  });

  const apiKeys = useMemo(() => data?.apiKeys ?? [], [data?.apiKeys]);
  const activeCount = useMemo(
    () =>
      apiKeys.filter(
        (k) => !k.revokedAt && (!k.expiresAt || new Date(k.expiresAt).getTime() >= Date.now())
      ).length,
    [apiKeys]
  );

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleCreate = async () => {
    if (keyName.trim().length < 2) {
      toast.error("Please enter a key name (at least 2 characters).");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: keyName.trim(),
          rateLimitPerMin: Number(rateLimitPerMin),
          expiresInDays: expiresInDays === "never" ? null : Number(expiresInDays),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to create API key");
        return;
      }
      setNewSecret(json.secretKey);
      setTestApiKey(json.secretKey);
      setCreateOpen(false);
      setKeyName("");
      setRateLimitPerMin("60");
      setExpiresInDays("never");
      toast.success("API key created. Copy it now — it won't be shown again.");
      await refetch();
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeOrDelete = async (row: ApiKeyRow, permanent: boolean) => {
    setBusyKeyId(row.id);
    try {
      const url = `/api/settings/api-keys/${row.id}${permanent ? "?permanent=true" : ""}`;
      const res = await fetch(url, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Action failed");
        return;
      }
      toast.success(permanent ? "API key deleted." : `API key "${row.name}" revoked.`);
      await refetch();
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = testApiKey.trim();
    if (!key) {
      toast.error("Enter an API key first.");
      return;
    }
    const raw = testInput.trim();
    if (!raw) {
      toast.error("Enter a tracking, invoice, or reference number.");
      return;
    }

    setTesting(true);
    const start = performance.now();
    try {
      let res: Response;
      if (testMode === "single") {
        res = await fetch(`/api/v1/tracking/${encodeURIComponent(raw)}`, {
          headers: { Authorization: `Bearer ${key}` },
        });
      } else {
        const list = raw
          .split(/[\n,]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        res = await fetch("/api/v1/tracking/batch", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ trackingNumbers: list }),
        });
      }
      const durationMs = Math.round(performance.now() - start);
      const json = await res.json().catch(() => ({}));
      setTestResult({
        status: res.status,
        durationMs,
        rateRemaining: res.headers.get("X-RateLimit-Remaining"),
        body: JSON.stringify(json, null, 2),
      });
    } catch (err) {
      setTestResult({
        status: 0,
        durationMs: Math.round(performance.now() - start),
        rateRemaining: null,
        body: JSON.stringify({ error: err instanceof Error ? err.message : "Network error" }, null, 2),
      });
    } finally {
      setTesting(false);
    }
  };

  const snippets = useMemo(() => buildSnippets(baseUrl, docLang), [baseUrl, docLang]);

  const embedUrl = useMemo(() => {
    const qs = new URLSearchParams();
    if (data?.organization?.slug) qs.set("org", data.organization.slug);
    if (embedTheme === "dark") qs.set("theme", "dark");
    if (embedHideHeader) qs.set("hideHeader", "true");
    if (embedDefaultTracking.trim()) qs.set("bookingId", embedDefaultTracking.trim());
    const qStr = qs.toString();
    return `${baseUrl}/embed/track${qStr ? `?${qStr}` : ""}`;
  }, [baseUrl, data?.organization?.slug, embedTheme, embedHideHeader, embedDefaultTracking]);

  const iframeCode = useMemo(
    () =>
      `<iframe\n  src="${embedUrl}"\n  width="100%"\n  height="${embedHeight}"\n  style="border: 0; border-radius: 12px; overflow: hidden;"\n  loading="lazy"\n  title="Shipment Tracking"\n></iframe>`,
    [embedUrl, embedHeight]
  );

  return (
    <div className="p-4 sm:p-6 space-y-4 bg-white dark:bg-zinc-900 min-h-[calc(100vh-64px)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <PageHeader
          title="Tracking API & Keys"
          description="Generate tenant-isolated API keys so customers can integrate live shipment tracking into their own software."
          icon={<KeyRound className="w-8 h-8 text-indigo-600" />}
          className="mb-0"
        />
        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
          className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Create API Key
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Active Keys", value: activeCount, tone: "text-emerald-600", sub: "Max 10 per workspace" },
          { label: "Total API Calls", value: (data?.totalRequests ?? 0).toLocaleString(), tone: "text-indigo-600", sub: "All-time across keys" },
          { label: "Endpoint Base", value: "/api/v1/tracking", tone: "text-slate-700 dark:text-slate-200", sub: "Tenant-isolated REST", small: true },
          { label: "Max Batch Size", value: "100 / req", tone: "text-blue-600", sub: "POST /batch endpoint" },
        ].map((kpi) => (
          <Card key={kpi.label} className="rounded-xl border border-slate-200 dark:border-zinc-800 shadow-xs">
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-muted-foreground">{kpi.label}</p>
              <p className={`${kpi.small ? "text-sm font-mono" : "text-xl"} font-bold tabular-nums mt-0.5 ${kpi.tone}`}>{kpi.value}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">{kpi.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* One-time secret reveal banner */}
      {newSecret && (
        <Card className="rounded-2xl border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800">
          <CardContent className="p-4 space-y-2">
            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-semibold text-sm">Copy your new API key now</p>
                <p>For security, only a SHA-256 hash is stored on our servers. You will not be able to see this key again after closing this notice.</p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <code className="flex-1 bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 rounded-md px-3 py-2 text-xs font-mono break-all">
                {newSecret}
              </code>
              <Button size="sm" variant="outline" onClick={() => void copyText("new-secret", newSecret)} className="gap-1.5 shrink-0">
                {copiedId === "new-secret" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Key
              </Button>
              <Button size="sm" onClick={() => setNewSecret(null)} className="shrink-0">
                I have copied this key
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Segmented Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 w-fit">
        {([
          { id: "keys", label: "API Keys", icon: KeyRound },
          { id: "playground", label: "Live Playground", icon: Play },
          { id: "embed", label: "Embed Widget (iframe)", icon: AppWindow },
          { id: "docs", label: "Developer Docs", icon: Code2 },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                tab === t.id
                  ? "bg-white dark:bg-zinc-900 text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading && !data ? (
        <DashboardLoading variant="cards" cards={2} />
      ) : (
        <>
          {/* TAB 1: API KEYS */}
          {tab === "keys" && (
            <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Organization API Keys</CardTitle>
                <CardDescription>
                  Each key is strictly scoped to <strong>{data?.organization?.name || "your organization"}</strong> with <code>tracking:read</code> access. Never exposes pricing, vendor costs, or addresses.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {apiKeys.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground space-y-2">
                    <KeyRound className="w-8 h-8 mx-auto text-muted-foreground/50" />
                    <p>No API keys created yet. Create your first key to integrate external software.</p>
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Name</th>
                        <th className="text-left px-3 py-2 font-semibold">Key Prefix</th>
                        <th className="text-left px-3 py-2 font-semibold">Status</th>
                        <th className="text-right px-3 py-2 font-semibold">Rate Limit</th>
                        <th className="text-right px-3 py-2 font-semibold">Calls</th>
                        <th className="text-left px-3 py-2 font-semibold">Last Used</th>
                        <th className="text-left px-3 py-2 font-semibold">Expires</th>
                        <th className="text-right px-3 py-2 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apiKeys.map((row) => {
                        const st = getKeyStatus(row);
                        return (
                          <tr key={row.id} className="border-b border-border/60 hover:bg-muted/30">
                            <td className="px-3 py-2 font-medium">{row.name}</td>
                            <td className="px-3 py-2 font-mono text-muted-foreground">{row.keyPrefix}…</td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.cls}`}>
                                {st.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{row.rateLimitPerMin}/min</td>
                            <td className="px-3 py-2 text-right tabular-nums">{row.requestCount.toLocaleString()}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{fmtDate(row.lastUsedAt)}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{row.expiresAt ? fmtDate(row.expiresAt) : "Never"}</td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {!row.revokedAt ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs text-red-600 hover:text-red-700"
                                  disabled={busyKeyId === row.id}
                                  onClick={() => void handleRevokeOrDelete(row, false)}
                                >
                                  Revoke
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs text-muted-foreground hover:text-red-600 gap-1"
                                  disabled={busyKeyId === row.id}
                                  onClick={() => void handleRevokeOrDelete(row, true)}
                                >
                                  <Trash2 className="w-3 h-3" /> Remove
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          )}

          {/* TAB 2: LIVE PLAYGROUND */}
          {tab === "playground" && (
            <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Test Tracking Endpoint</CardTitle>
                <CardDescription>
                  Calls the real <code>/api/v1/tracking</code> endpoint with your API key so you can verify exact JSON responses before sharing with developers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(e) => void handleRunTest(e)} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <Label className="text-xs mb-1 block">API Key</Label>
                      <Input
                        type="password"
                        placeholder="pss_live_..."
                        value={testApiKey}
                        onChange={(e) => setTestApiKey(e.target.value)}
                        className="font-mono text-xs"
                      />
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">Endpoint Mode</Label>
                      <Select value={testMode} onValueChange={(v) => setTestMode(v as "single" | "batch")}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="single">Single (GET)</SelectItem>
                          <SelectItem value="batch">Batch (POST)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs mb-1 block">
                      {testMode === "single"
                        ? "Tracking, Invoice, or Reference Number"
                        : "Tracking Numbers (comma or newline separated, max 100)"}
                    </Label>
                    {testMode === "single" ? (
                      <Input
                        placeholder="e.g. 1ZHR17150451135082 or 609462"
                        value={testInput}
                        onChange={(e) => setTestInput(e.target.value)}
                        className="font-mono text-xs"
                      />
                    ) : (
                      <Textarea
                        rows={3}
                        placeholder={"1ZHR17150451135082\n609462"}
                        value={testInput}
                        onChange={(e) => setTestInput(e.target.value)}
                        className="font-mono text-xs"
                      />
                    )}
                  </div>
                  <Button type="submit" disabled={testing} className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                    <Play className="w-3.5 h-3.5" /> {testing ? "Sending..." : "Send Test Request"}
                  </Button>
                </form>

                {testResult && (
                  <div className="space-y-2 pt-2 border-t border-border">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          testResult.status >= 200 && testResult.status < 300
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                        }`}
                      >
                        HTTP {testResult.status || "ERR"}
                      </span>
                      <span className="text-muted-foreground tabular-nums">{testResult.durationMs} ms</span>
                      {testResult.rateRemaining !== null && (
                        <span className="text-muted-foreground tabular-nums">
                          Rate limit remaining: {testResult.rateRemaining}
                        </span>
                      )}
                    </div>
                    <pre className="bg-zinc-950 text-zinc-100 rounded-lg p-3.5 text-xs font-mono overflow-x-auto max-h-96">
                      {testResult.body}
                    </pre>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* TAB 3: EMBED WIDGET (IFRAME) */}
          {tab === "embed" && (
            <div className="space-y-4">
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AppWindow className="w-5 h-5 text-indigo-600" />
                    Embeddable Tracking Widget (iframe)
                  </CardTitle>
                  <CardDescription>
                    Paste this snippet onto any customer website, Shopify page, or WordPress site. It renders the exact same tracking UI scoped to{" "}
                    <strong>{data?.organization?.name || "your organization"}</strong> — no API key required on the frontend.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                    <div>
                      <Label className="text-xs mb-1 block">Theme</Label>
                      <Select value={embedTheme} onValueChange={(v) => setEmbedTheme(v as "light" | "dark")}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="light">Light</SelectItem>
                          <SelectItem value="dark">Dark</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">Height (px)</Label>
                      <Select value={embedHeight} onValueChange={(v) => setEmbedHeight(v as "650" | "750" | "900")}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="650">650 px</SelectItem>
                          <SelectItem value="750">750 px</SelectItem>
                          <SelectItem value="900">900 px</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs mb-1 block">Pre-fill Tracking ID (optional)</Label>
                      <Input
                        placeholder="Leave blank for search box"
                        value={embedDefaultTracking}
                        onChange={(e) => setEmbedDefaultTracking(e.target.value)}
                        className="font-mono text-xs"
                      />
                    </div>
                    <label className="flex items-center gap-2 h-9 px-3 rounded-md border border-input bg-background text-xs font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={embedHideHeader}
                        onChange={(e) => setEmbedHideHeader(e.target.checked)}
                        className="rounded border-gray-300"
                      />
                      Hide brand logo header
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold">HTML Embed Snippet</span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={embedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-medium rounded-md border border-input hover:bg-muted transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Embed URL
                        </a>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1"
                          onClick={() => void copyText("embed-iframe", iframeCode)}
                        >
                          {copiedId === "embed-iframe" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Copy Snippet
                        </Button>
                      </div>
                    </div>
                    <pre className="bg-zinc-950 text-zinc-100 rounded-lg p-3.5 text-xs font-mono overflow-x-auto">
                      {iframeCode}
                    </pre>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Live Preview</CardTitle>
                </CardHeader>
                <CardContent className="p-0 border-t border-border">
                  <iframe
                    key={embedUrl}
                    src={embedUrl}
                    width="100%"
                    height={embedHeight}
                    style={{ border: 0 }}
                    title="Live Tracking Widget Preview"
                  />
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 4: DEVELOPER DOCS */}
          {tab === "docs" && (
            <div className="space-y-4">
              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Quick Start Examples</CardTitle>
                    <CardDescription>
                      Authenticate using <code>Authorization: Bearer pss_live_...</code> or <code>X-API-Key: pss_live_...</code>.
                    </CardDescription>
                  </div>
                  <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1 w-fit">
                    {(["curl", "javascript", "python", "php"] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setDocLang(lang)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                          docLang === lang ? "bg-white dark:bg-zinc-900 shadow-xs text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {lang === "curl" ? "cURL" : lang === "javascript" ? "JS" : lang === "python" ? "Python" : "PHP"}
                      </button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Single Lookup — <code>GET /api/v1/tracking/{"{trackingNumber}"}</code></span>
                      <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => void copyText("doc-single", snippets.single)}>
                        {copiedId === "doc-single" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />} Copy
                      </Button>
                    </div>
                    <pre className="bg-zinc-950 text-zinc-100 rounded-lg p-3.5 text-xs font-mono overflow-x-auto">{snippets.single}</pre>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Batch Lookup (max 100) — <code>POST /api/v1/tracking/batch</code></span>
                      <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => void copyText("doc-batch", snippets.batch)}>
                        {copiedId === "doc-batch" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />} Copy
                      </Button>
                    </div>
                    <pre className="bg-zinc-950 text-zinc-100 rounded-lg p-3.5 text-xs font-mono overflow-x-auto">{snippets.batch}</pre>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">HTTP Status & Error Codes</CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-zinc-800/60 border-y border-border">
                      <tr>
                        <th className="text-left px-3 py-2 font-semibold">Status</th>
                        <th className="text-left px-3 py-2 font-semibold">Error Code</th>
                        <th className="text-left px-3 py-2 font-semibold">Meaning</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["400", "INVALID_REQUEST / BATCH_LIMIT_EXCEEDED", "Missing tracking number, malformed body, or >100 items in batch."],
                        ["401", "MISSING_API_KEY / INVALID_API_KEY / API_KEY_REVOKED / API_KEY_EXPIRED", "Key not sent, invalid, revoked, or expired."],
                        ["403", "ORGANIZATION_SUSPENDED / SUBSCRIPTION_INACTIVE / TRIAL_EXPIRED / INSUFFICIENT_SCOPE", "Workspace access inactive or key lacks required scope."],
                        ["404", "SHIPMENT_NOT_FOUND", "No shipment matches that tracking, invoice, or reference number in your org."],
                        ["429", "RATE_LIMIT_EXCEEDED", "Per-key requests/min exceeded. Respect Retry-After header."],
                      ].map(([status, code, meaning]) => (
                        <tr key={status} className="border-b border-border/60">
                          <td className="px-3 py-2 font-mono font-semibold">{status}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{code}</td>
                          <td className="px-3 py-2 text-muted-foreground">{meaning}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}

      {/* Create Key Dialog */}
      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create Tracking API Key"
        description="Generate a read-only API key scoped to your organization's shipments."
        submitLabel="Generate Key"
        submitting={creating}
        onSubmit={() => void handleCreate()}
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="apiKeyName" className="text-xs mb-1 block">Key Name</Label>
            <Input
              id="apiKeyName"
              placeholder="e.g. Shopify Store Integration"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs mb-1 block">Rate Limit</Label>
              <Select value={rateLimitPerMin} onValueChange={setRateLimitPerMin}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="60">60 req / min</SelectItem>
                  <SelectItem value="120">120 req / min</SelectItem>
                  <SelectItem value="300">300 req / min</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs mb-1 block">Expiry</Label>
              <Select value={expiresInDays} onValueChange={setExpiresInDays}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="never">Never expires</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                  <SelectItem value="90">90 days</SelectItem>
                  <SelectItem value="365">1 year</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </FormDialog>
    </div>
  );
}
