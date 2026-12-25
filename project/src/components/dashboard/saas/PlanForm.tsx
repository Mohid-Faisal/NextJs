"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Check, DollarSign, FileText, Plus, Settings, Sliders, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { syncPlanFeaturesList } from "@/lib/planFeatures";
import { computePlanAnnualSummary, saasJsonRequest, type SaasPlan, type SaasPlanFeatures } from "./useSaasOrgs";

interface PlanFormState {
  name: string; slug: string; currency: string; sortOrder: string; description: string;
  monthlyPrice: string; quarterlyPrice: string; semiannualPrice: string; yearlyDiscountPercent: string;
  maxUsers: string; maxShipments: string; maxBranches: string; trialDays: string; gracePeriodDays: string;
  isActive: boolean; accounts: boolean; bulkUpload: boolean; map: boolean; activityLogs: boolean;
  featuresText: string; featuresItems: string[]; limits: Array<{ key: string; value: string }>;
}

const DEFAULT_FEATURES = ["Multi-tenant isolation", "Real-time shipment tracking", "Basic accounting ledger"];

const MODULE_TOGGLES: Array<{ key: "accounts" | "bulkUpload" | "map" | "activityLogs" | "isActive"; label: string; desc: string }> = [
  { key: "accounts", label: "Finance", desc: "Enable ledger and accounting modules dropdown in the sidebar." },
  { key: "bulkUpload", label: "Bulk Upload & Delete", desc: "Allow uploading CSV lists and batch actions." },
  { key: "map", label: "Remote Area", desc: "Enable Remote Area Lookup directory." },
  { key: "activityLogs", label: "Activity Audit Logs", desc: "Keep records of user audits and system logs." },
  { key: "isActive", label: "Active status", desc: "Determine if this plan is visible to new users." },
];

function Field({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function createInitialState(plan?: SaasPlan | null): PlanFormState {
  if (!plan) {
    return {
      name: "", slug: "", currency: "PKR", sortOrder: "0",
      description: "Manage subscription plans available to organizations.",
      monthlyPrice: "0.00", quarterlyPrice: "", semiannualPrice: "", yearlyDiscountPercent: "",
      maxUsers: "10", maxShipments: "1000", maxBranches: "5", trialDays: "7", gracePeriodDays: "7",
      isActive: true, accounts: false, bulkUpload: false, map: false, activityLogs: false,
      featuresText: DEFAULT_FEATURES.join("\n"), featuresItems: [...DEFAULT_FEATURES],
      limits: [{ key: "max_users", value: "10" }, { key: "max_shipments", value: "1000" }, { key: "max_branches", value: "5" }],
    };
  }
  const f: SaasPlanFeatures = plan.features ?? {};
  const { currency, discountPercent } = computePlanAnnualSummary(plan);
  const branches = f.maxBranches ?? (plan.code === "starter" ? 1 : plan.code === "growth" ? 3 : 5);
  const list = Array.isArray(f.featuresList) ? f.featuresList : [];
  return {
    name: plan.name, slug: plan.code, currency, sortOrder: String(f.sortOrder ?? 0), description: f.description ?? "",
    monthlyPrice: String(plan.priceMonthlyUsd),
    quarterlyPrice: f.quarterlyPrice != null ? String(f.quarterlyPrice) : "",
    semiannualPrice: f.semiannualPrice != null ? String(f.semiannualPrice) : "",
    yearlyDiscountPercent: String(discountPercent),
    maxUsers: String(plan.maxUsers), maxShipments: String(plan.maxShipmentsPerMonth), maxBranches: String(branches),
    trialDays: String(f.trialDays ?? 7), gracePeriodDays: String(f.gracePeriodDays ?? 7),
    isActive: f.isActive !== false, accounts: f.accounts === true, bulkUpload: f.bulkUpload === true,
    map: f.map === true, activityLogs: f.activityLogs === true,
    featuresText: list.join("\n"), featuresItems: list,
    limits: [
      { key: "max_users", value: String(plan.maxUsers) },
      { key: "max_shipments", value: String(plan.maxShipmentsPerMonth) },
      { key: "max_branches", value: String(branches) },
    ],
  };
}

export function PlanForm({ mode, plan, onSuccess, onCancel }: { mode: "create" | "edit"; plan?: SaasPlan | null; onSuccess: () => void; onCancel: () => void }) {
  const [form, setForm] = useState<PlanFormState>(() => createInitialState(plan));
  const [saving, setSaving] = useState(false);
  const [featureInput, setFeatureInput] = useState("");
  const [newLimitKey, setNewLimitKey] = useState("");
  const [newLimitValue, setNewLimitValue] = useState("");

  const set = <K extends keyof PlanFormState>(k: K, v: PlanFormState[K]) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!form.name.trim()) return void toast.error("Plan Name is required");
    const monthlyVal = parseFloat(form.monthlyPrice);
    if (form.monthlyPrice.trim() === "" || Number.isNaN(monthlyVal)) return void toast.error("A valid Monthly Price is required");
    const discount = parseFloat(form.yearlyDiscountPercent) || 0;
    const annualPrice = monthlyVal * 12 * (1 - discount / 100);

    let url = "/api/plans";
    let method: "POST" | "PUT" = "POST";
    let payload: Record<string, unknown>;

    if (mode === "create") {
      if (!form.slug.trim()) return void toast.error("Slug is required");
      const maxUsers = parseInt(form.limits.find((l) => l.key === "max_users")?.value || "10", 10);
      const maxShipments = parseInt(form.limits.find((l) => l.key === "max_shipments")?.value || "1000", 10);
      const maxBranches = parseInt(form.limits.find((l) => l.key === "max_branches")?.value || "5", 10);
      const additionalLimits: Record<string, string | number> = {};
      form.limits.forEach((l) => {
        if (!["max_users", "max_shipments", "max_branches"].includes(l.key)) {
          additionalLimits[l.key] = Number.isNaN(Number(l.value)) ? l.value : Number(l.value);
        }
      });
      payload = {
        code: form.slug.trim(), name: form.name.trim(), priceMonthlyUsd: monthlyVal, maxUsers, maxShipmentsPerMonth: maxShipments,
        features: {
          description: form.description, currency: form.currency, sortOrder: parseInt(form.sortOrder || "0", 10),
          isActive: form.isActive, trialDays: parseInt(form.trialDays || "0", 10), gracePeriodDays: parseInt(form.gracePeriodDays || "0", 10),
          quarterlyPrice: form.quarterlyPrice ? parseFloat(form.quarterlyPrice) : null,
          semiannualPrice: form.semiannualPrice ? parseFloat(form.semiannualPrice) : null,
          annualPrice, yearlyDiscountPercent: discount, featuresList: form.featuresItems, maxBranches, additionalLimits,
        },
      };
    } else {
      if (!plan) return;
      const numeric = [form.yearlyDiscountPercent || "0", form.maxUsers, form.maxShipments, form.maxBranches, form.trialDays, form.gracePeriodDays];
      if (numeric.some((n) => Number.isNaN(Number(n)))) return void toast.error("Please enter valid numeric values");
      const parsedUsers = parseInt(form.maxUsers, 10);
      const parsedShipments = parseInt(form.maxShipments, 10);
      const parsedBranches = parseInt(form.maxBranches, 10);
      const parsedTrialDays = parseInt(form.trialDays, 10);
      url = `/api/plans/${plan.id}`;
      method = "PUT";
      payload = {
        name: form.name.trim(), priceMonthlyUsd: monthlyVal, maxUsers: parsedUsers, maxShipmentsPerMonth: parsedShipments,
        features: {
          ...(plan.features ?? {}),
          trialDays: parsedTrialDays, gracePeriodDays: parseInt(form.gracePeriodDays, 10),
          accounts: form.accounts, bulkUpload: form.bulkUpload, isActive: form.isActive,
          annualPrice, yearlyDiscountPercent: discount, maxBranches: parsedBranches,
          currency: form.currency.trim() || "PKR", description: form.description.trim(),
          featuresList: syncPlanFeaturesList(form.featuresText.split("\n").map((s) => s.trim()).filter(Boolean), {
            maxShipmentsPerMonth: parsedShipments, maxUsers: parsedUsers, maxBranches: parsedBranches, trialDays: parsedTrialDays,
          }),
          map: form.map, analytics: true, activityLogs: form.activityLogs,
          customersPage: true, vendorsPage: true, recipientsPage: true,
        },
      };
    }

    setSaving(true);
    const ok = await saasJsonRequest(url, method, payload, `Failed to ${mode} plan`);
    setSaving(false);
    if (ok) {
      toast.success(`Plan "${form.name}" ${mode === "create" ? "created" : "updated"} successfully!`);
      onSuccess();
    }
  };

  if (mode === "edit") {
    return (
      <form onSubmit={handleSubmit} className="space-y-4 py-2">
        <Field id="editName" label="Plan Name">
          <Input id="editName" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Starter, Business" />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field id="editCurrency" label="Currency"><Input id="editCurrency" value={form.currency} onChange={(e) => set("currency", e.target.value)} /></Field>
          <Field id="editPriceMonthly" label="Monthly Price"><Input id="editPriceMonthly" type="number" step="0.01" value={form.monthlyPrice} onChange={(e) => set("monthlyPrice", e.target.value)} /></Field>
          <Field id="editDiscount" label="Yearly Discount (%)"><Input id="editDiscount" type="number" step="0.01" value={form.yearlyDiscountPercent} onChange={(e) => set("yearlyDiscountPercent", e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field id="editMaxUsers" label="Max Users"><Input id="editMaxUsers" type="number" value={form.maxUsers} onChange={(e) => set("maxUsers", e.target.value)} /></Field>
          <Field id="editMaxShipments" label="Max Shipments/mo"><Input id="editMaxShipments" type="number" value={form.maxShipments} onChange={(e) => set("maxShipments", e.target.value)} /></Field>
          <Field id="editMaxBranches" label="Max Branches"><Input id="editMaxBranches" type="number" value={form.maxBranches} onChange={(e) => set("maxBranches", e.target.value)} /></Field>
        </div>
        <Field id="editDescription" label="Plan Description"><Textarea id="editDescription" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} /></Field>
        <Field id="editFeaturesList" label="Plan Checklist Features (one per line)"><Textarea id="editFeaturesList" rows={4} value={form.featuresText} onChange={(e) => set("featuresText", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="editTrialDays" label="Trial Days"><Input id="editTrialDays" type="number" value={form.trialDays} onChange={(e) => set("trialDays", e.target.value)} /></Field>
          <Field id="editGracePeriodDays" label="Grace Period Days"><Input id="editGracePeriodDays" type="number" value={form.gracePeriodDays} onChange={(e) => set("gracePeriodDays", e.target.value)} /></Field>
        </div>
        <div className="space-y-2 pt-1">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">Features Configuration</span>
          {MODULE_TOGGLES.map((t) => (
            <div key={t.key} className="flex items-center justify-between border rounded-xl p-3 bg-slate-50/50 dark:bg-zinc-800/20">
              <div><span className="text-sm font-semibold block">{t.label}</span><span className="text-xs text-muted-foreground block">{t.desc}</span></div>
              <Switch checked={form[t.key]} onCheckedChange={(v) => set(t.key, v)} />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">{saving ? "Saving..." : "Save Changes"}</Button>
        </div>
      </form>
    );
  }

  const addFeature = () => {
    const val = featureInput.trim();
    if (!val) return;
    if (form.featuresItems.includes(val)) return void toast.error("Feature already exists");
    set("featuresItems", [...form.featuresItems, val]);
    setFeatureInput("");
  };

  const addLimit = () => {
    const k = newLimitKey.trim();
    const v = newLimitValue.trim();
    if (!k || !v) return;
    if (form.limits.some((l) => l.key === k)) return void toast.error("Limit key already exists");
    set("limits", [...form.limits, { key: k, value: v }]);
    setNewLimitKey("");
    setNewLimitValue("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card>
          <CardHeader className="pb-3 border-b flex flex-row items-center gap-2"><FileText className="h-5 w-5 text-indigo-500" /><CardTitle className="text-base">General</CardTitle></CardHeader>
          <CardContent className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field id="planName" label="Plan Name *">
                <Input id="planName" placeholder="Pro, Enterprise..." value={form.name} onChange={(e) => {
                  const val = e.target.value;
                  setForm((p) => ({ ...p, name: val, slug: val.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") }));
                }} />
              </Field>
              <Field id="slug" label="Slug *"><Input id="slug" placeholder="pro" value={form.slug} onChange={(e) => set("slug", e.target.value)} /></Field>
            </div>
            <Field id="description" label="Description"><Textarea id="description" rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} /></Field>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <Field id="currency" label="Currency">
                <Select value={form.currency} onValueChange={(v) => set("currency", v)}>
                  <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                  <SelectContent>{["USD", "EUR", "PKR"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field id="sortOrder" label="Sort order"><Input id="sortOrder" type="number" value={form.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} /></Field>
              <div className="flex items-center justify-between border rounded-md p-2.5 bg-slate-50 dark:bg-zinc-900/50">
                <span className="text-sm font-semibold">Active</span>
                <Switch checked={form.isActive} onCheckedChange={(v) => set("isActive", v)} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 border-b flex flex-row items-center gap-2"><DollarSign className="h-5 w-5 text-indigo-500" /><CardTitle className="text-base">Pricing</CardTitle></CardHeader>
          <CardContent className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field id="monthlyPrice" label="Monthly Price *"><Input id="monthlyPrice" value={form.monthlyPrice} onChange={(e) => set("monthlyPrice", e.target.value)} /></Field>
            <Field id="quarterlyPrice" label="Quarterly Price"><Input id="quarterlyPrice" placeholder="Optional" value={form.quarterlyPrice} onChange={(e) => set("quarterlyPrice", e.target.value)} /></Field>
            <Field id="semiannualPrice" label="Semiannual Price"><Input id="semiannualPrice" placeholder="Optional" value={form.semiannualPrice} onChange={(e) => set("semiannualPrice", e.target.value)} /></Field>
            <Field id="yearlyDiscount" label="Yearly Discount (%)"><Input id="yearlyDiscount" type="number" placeholder="e.g. 20" value={form.yearlyDiscountPercent} onChange={(e) => set("yearlyDiscountPercent", e.target.value)} /></Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 border-b flex flex-row items-center gap-2"><Tag className="h-5 w-5 text-indigo-500" /><CardTitle className="text-base">Features</CardTitle></CardHeader>
          <CardContent className="p-6 space-y-3">
            <div className="flex gap-2">
              <Input placeholder="Add feature..." value={featureInput} onChange={(e) => setFeatureInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addFeature(); } }} />
              <Button type="button" onClick={addFeature}><Plus className="h-4 w-4" /></Button>
            </div>
            <div className="space-y-2">
              {form.featuresItems.map((feature, idx) => (
                <div key={`${feature}-${idx}`} className="flex items-center justify-between border rounded-md px-3 py-2 text-sm">
                  <span>{feature}</span>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-rose-500" onClick={() => set("featuresItems", form.featuresItems.filter((_, i) => i !== idx))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3 border-b flex flex-row items-center gap-2"><Sliders className="h-5 w-5 text-indigo-500" /><CardTitle className="text-base">Limits</CardTitle></CardHeader>
          <CardContent className="p-6 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input placeholder="limit_key (e.g. max_users)" value={newLimitKey} onChange={(e) => setNewLimitKey(e.target.value)} />
              <Input placeholder="value (e.g. 100)" value={newLimitValue} onChange={(e) => setNewLimitValue(e.target.value)} />
              <Button type="button" onClick={addLimit} className="shrink-0"><Plus className="h-4 w-4 mr-1.5" />Add Limit</Button>
            </div>
            <div className="space-y-2">
              {form.limits.map((l) => (
                <div key={l.key} className="flex items-center justify-between border rounded-md px-3 py-2 font-mono text-sm">
                  <div className="flex items-center gap-2"><Badge variant="outline">{l.key}</Badge><span>:</span><span className="font-semibold text-indigo-600 dark:text-indigo-400">{l.value}</span></div>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-rose-500" onClick={() => set("limits", form.limits.filter((item) => item.key !== l.key))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader className="pb-3 border-b flex flex-row items-center gap-2"><Settings className="h-5 w-5 text-indigo-500" /><CardTitle className="text-base">Settings</CardTitle></CardHeader>
          <CardContent className="p-6 space-y-4">
            <Field id="trialDays" label="Trial Days"><Input id="trialDays" type="number" value={form.trialDays} onChange={(e) => set("trialDays", e.target.value)} /></Field>
            <Field id="gracePeriodDays" label="Grace Period Days"><Input id="gracePeriodDays" type="number" value={form.gracePeriodDays} onChange={(e) => set("gracePeriodDays", e.target.value)} /></Field>
          </CardContent>
        </Card>

        <Card className="border-t-4 border-t-indigo-600 shadow-md">
          <CardHeader className="pb-2"><span className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Plan Preview</span></CardHeader>
          <CardContent className="p-6 space-y-4">
            <div><h3 className="text-2xl font-bold capitalize">{form.name || "—"}</h3><p className="text-xs text-muted-foreground font-mono">Slug: {form.slug || "—"}</p></div>
            <div className="flex items-baseline gap-1"><span className="text-3xl font-bold">{form.currency} {form.monthlyPrice || "0.00"}</span><span className="text-sm text-muted-foreground">/ month</span></div>
            {form.description && <p className="text-xs text-muted-foreground bg-slate-50 dark:bg-zinc-900/50 p-3 rounded-md border">{form.description}</p>}
            {form.featuresItems.length > 0 && (
              <ul className="space-y-1.5">{form.featuresItems.map((f, i) => <li key={i} className="flex items-center gap-2 text-xs"><Check className="h-4 w-4 text-emerald-600 shrink-0" /><span>{f}</span></li>)}</ul>
            )}
            {form.limits.length > 0 && (
              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                {form.limits.map((l) => (
                  <div key={l.key} className="bg-slate-50 dark:bg-zinc-900/50 border p-2 rounded-md">
                    <span className="text-muted-foreground block text-[10px] uppercase">{l.key.replace("max_", "")}</span>
                    <span className="font-bold text-sm">{l.value}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2 pt-2">
              <Button type="button" onClick={() => void handleSubmit()} disabled={saving} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">{saving ? "Creating Plan..." : "+ Create Plan"}</Button>
              <Button type="button" variant="outline" onClick={onCancel} className="w-full">Cancel</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
