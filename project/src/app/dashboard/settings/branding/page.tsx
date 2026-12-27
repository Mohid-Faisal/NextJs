"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Building2, Check, Info, Lock, Palette, RefreshCw, Save, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import { fetchBranding, readCachedBranding, saveBranding as persistBranding } from "@/lib/branding";
import { clearOrgCurrentCache, fetchOrgCurrentCached } from "@/lib/clientSession";

interface OrgData { id: number; name: string; slug: string; currency: string; logoUrl: string | null; website?: string | null }
interface BrandingForm {
  name: string; currency: string; logoUrl: string; website: string; accentColor: string;
  invoiceDisclaimer: string; supportEmail: string; supportPhone: string; supportAddress: string;
}

const CURRENCIES = ["PKR", "USD", "EUR", "GBP", "AED", "INR", "SAR"];
const MANAGE_ROLES = ["OWNER", "ADMIN"];
const ACCENT_COLORS = [
  { name: "Indigo", value: "indigo", cls: "bg-indigo-600" },
  { name: "Blue", value: "blue", cls: "bg-blue-600" },
  { name: "Emerald", value: "emerald", cls: "bg-emerald-600" },
  { name: "Rose", value: "rose", cls: "bg-rose-600" },
  { name: "Amber", value: "amber", cls: "bg-amber-500" },
  { name: "Zinc", value: "zinc", cls: "bg-zinc-700" },
];
const EMPTY: BrandingForm = {
  name: "", currency: "PKR", logoUrl: "", website: "", accentColor: "blue",
  invoiceDisclaimer: "", supportEmail: "", supportPhone: "", supportAddress: "",
};

export default function BrandingSettingsPage() {
  const [org, setOrg] = useState<OrgData | null>(null);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState<BrandingForm>(EMPTY);
  const [savedForm, setSavedForm] = useState<BrandingForm>(EMPTY);

  const patch = (p: Partial<BrandingForm>) => setForm((prev) => ({ ...prev, ...p }));
  const commitBoth = (p: Partial<BrandingForm>) => {
    setForm((prev) => ({ ...prev, ...p }));
    setSavedForm((prev) => ({ ...prev, ...p }));
  };

  useEffect(() => {
    let cancelled = false;
    const applyBrand = (b: ReturnType<typeof readCachedBranding>) =>
      commitBoth({
        accentColor: b.accentColor, invoiceDisclaimer: b.invoiceDisclaimer,
        supportEmail: b.supportEmail, supportPhone: b.supportPhone, supportAddress: b.supportAddress,
      });
    applyBrand(readCachedBranding());
    void Promise.all([
      fetchBranding().then((b) => { if (!cancelled) applyBrand(b); }),
      fetchOrgCurrentCached()
        .then((d) => {
          if (cancelled) return;
          if (!d?.organization) throw new Error("Failed to load organization");
          const o = d.organization;
          setOrg({
            id: o.id,
            name: o.name,
            slug: o.slug,
            currency: o.currency || "PKR",
            logoUrl: o.logoUrl || null,
            website: o.website || null,
          });
          setRole(d.role || "");
          commitBoth({ name: o.name, currency: o.currency || "PKR", logoUrl: o.logoUrl || "", website: o.website || "" });
        })
        .catch((err) => {
          if (!cancelled) toast.error(err instanceof Error ? err.message : "Failed to load organization");
        })
        .finally(() => { if (!cancelled) setLoading(false); }),
    ]);
    return () => { cancelled = true; };
  }, []);

  const isDemo = org?.slug === "pss-demo";
  const canManage = MANAGE_ROLES.includes(role) && !isDemo;
  const isDirty = JSON.stringify(form) !== JSON.stringify(savedForm);

  const persistLogoUrl = async (nextUrl: string | null, oldUrl?: string) => {
    const res = await fetch("/api/org/current", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logoUrl: nextUrl }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to update logo in database");
    if (oldUrl) {
      await fetch("/api/upload", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: oldUrl }),
      }).catch(() => undefined);
    }
    commitBoth({ logoUrl: nextUrl || "" });
    setOrg((p) => (p ? { ...p, logoUrl: nextUrl } : p));
    clearOrgCurrentCache();
    window.dispatchEvent(new Event("orgBrandingUpdated"));
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return void toast.error("Please upload an image file (PNG, JPG, or SVG)");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      await persistLogoUrl(data.url as string, form.logoUrl || undefined);
      toast.success("Logo uploaded and saved successfully!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!form.logoUrl) return;
    setUploading(true);
    try {
      await persistLogoUrl(null, form.logoUrl);
      toast.success("Logo removed from database and storage successfully!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove logo");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/org/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, currency: form.currency, website: form.website || null, logoUrl: form.logoUrl || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      const ok = await persistBranding({
        accentColor: form.accentColor, invoiceDisclaimer: form.invoiceDisclaimer,
        supportEmail: form.supportEmail, supportPhone: form.supportPhone, supportAddress: form.supportAddress,
      });
      if (!ok) throw new Error("Could not save branding settings (admin permission required)");
      setSavedForm(form);
      setOrg((p) => (p ? { ...p, ...data.organization } : p));
      clearOrgCurrentCache();
      window.dispatchEvent(new Event("orgBrandingUpdated"));
      toast.success("Branding and interface settings updated successfully!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6 text-muted-foreground flex items-center justify-center min-h-[400px]"><RefreshCw className="h-5 w-5 animate-spin mr-2" />Loading branding settings…</div>;
  if (!org) return <div className="p-6 text-muted-foreground">Organization not found.</div>;

  const supportFields = [
    { key: "supportEmail" as const, label: "Support Email", placeholder: "e.g. support@company.com" },
    { key: "supportPhone" as const, label: "Support Hotline", placeholder: "e.g. +92 33 9898 4321" },
    { key: "supportAddress" as const, label: "Support Address", placeholder: "Office address..." },
  ];

  return (
    <div className="p-6 space-y-6 bg-slate-50/50 dark:bg-zinc-950/20 min-h-screen">
      <PageHeader
        title="Branding & Interface"
        description="Customize organization logo, invoice styles, and interface themes."
        icon={<Palette className="h-7 w-7 text-indigo-500" />}
        actions={
          canManage ? (
            <Button disabled={!isDirty || saving} onClick={() => void handleSave()} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold gap-2">
              {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save Changes
            </Button>
          ) : undefined
        }
      />

      {isDemo && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 p-4 rounded-xl text-sm font-medium flex items-center gap-3">
          <Lock className="w-5 h-5 shrink-0" />
          <div><strong>Demo Mode Notice:</strong> Company branding &amp; contact details are locked in the public Demo account to prevent commercial abuse. Start a Private Free Trial to configure your custom company branding.</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="bg-white dark:bg-slate-950/40 border shadow-xs">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Brand Logo &amp; Identity</CardTitle>
              <CardDescription className="text-xs">Upload your company logo. Used in waybills, invoices, and shipment receipts.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col md:flex-row items-center gap-6 p-4 border rounded-xl bg-slate-50/50 dark:bg-zinc-900/10">
                <div className="w-48 h-20 rounded-lg border bg-white dark:bg-zinc-950 flex items-center justify-center p-2 overflow-hidden shrink-0">
                  {form.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={form.logoUrl} alt="Org Logo" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <div className="text-center text-xs text-muted-foreground flex flex-col items-center"><Building2 className="w-6 h-6 mb-1" />No custom logo</div>
                  )}
                </div>
                <div className="flex-1 space-y-2 text-center md:text-left">
                  <h4 className="text-sm font-semibold">Upload Logo Image</h4>
                  <p className="text-xs text-muted-foreground">Recommended: 240x80px (PNG, JPG, SVG, max 2MB).</p>
                  {canManage && (
                    <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1">
                      <Label htmlFor="logo-file" className="cursor-pointer inline-flex items-center rounded-md text-xs font-medium border bg-background hover:bg-accent h-9 px-3">
                        <Upload className="w-4 h-4 mr-2" />Choose File
                      </Label>
                      <input id="logo-file" type="file" accept="image/*" onChange={(e) => void handleLogoUpload(e)} className="hidden" disabled={uploading} />
                      {form.logoUrl && (
                        <Button variant="ghost" size="sm" onClick={() => void handleRemoveLogo()} disabled={uploading} className="text-xs text-rose-500">Remove Logo</Button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Organization Name" htmlFor="orgName"><Input id="orgName" value={form.name} onChange={(e) => patch({ name: e.target.value })} disabled={!canManage} /></Field>
                <Field label="Organization Website (Domain)" htmlFor="orgWebsite"><Input id="orgWebsite" placeholder="e.g. www.example.com" value={form.website} onChange={(e) => patch({ website: e.target.value })} disabled={!canManage} /></Field>
                <SelectField label="Default Currency" value={form.currency} onValueChange={(currency) => patch({ currency })} options={CURRENCIES} disabled={!canManage} />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-white dark:bg-slate-950/40 border shadow-xs">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Invoice &amp; Receipt Customization</CardTitle>
              <CardDescription className="text-xs">Configure default content and contact details generated on customer invoices.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {supportFields.map((f) => (
                  <Field key={f.key} label={f.label} htmlFor={f.key}>
                    <Input id={f.key} value={form[f.key]} onChange={(e) => patch({ [f.key]: e.target.value })} disabled={!canManage} placeholder={f.placeholder} />
                  </Field>
                ))}
              </div>
              <Field label="Invoice Terms & Disclaimer" htmlFor="disclaimerText">
                <Textarea id="disclaimerText" value={form.invoiceDisclaimer} onChange={(e) => patch({ invoiceDisclaimer: e.target.value })} disabled={!canManage} rows={4} className="text-xs" />
              </Field>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="bg-white dark:bg-slate-950/40 border shadow-xs">
            <CardHeader>
              <CardTitle className="text-lg font-bold">Accent Color Swatches</CardTitle>
              <CardDescription className="text-xs">Select your brand primary accent color for UI highlights.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-6 gap-2">
              {ACCENT_COLORS.map((c) => (
                <button key={c.value} type="button" onClick={() => patch({ accentColor: c.value })} title={c.name} className={`w-9 h-9 rounded-full ${c.cls} flex items-center justify-center text-white shadow-xs transition-transform hover:scale-110`}>
                  {form.accentColor === c.value && <Check className="h-4 w-4 stroke-[3px]" />}
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-white dark:bg-slate-950/40 border shadow-xs overflow-hidden">
            <CardHeader className="bg-slate-50/80 dark:bg-zinc-900/30 border-b pb-3">
              <CardTitle className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5" />Live Invoice Header Preview
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <div className="border rounded-lg p-3 bg-slate-50/30 dark:bg-zinc-900/10">
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-8 rounded border bg-white dark:bg-zinc-950 flex items-center justify-center p-1 shrink-0">
                      {form.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={form.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-[10px] text-muted-foreground font-semibold">PSS</span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold leading-none">{form.name || "Company"}</div>
                      <div className="text-[9px] text-muted-foreground mt-0.5">Prompt Survey &amp; Services</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold">Invoice: INV-4859</span>
                    <p className="text-[8px] text-muted-foreground">Currency: {form.currency}</p>
                  </div>
                </div>
                <div className="border-t border-dashed my-2" />
                <div className="text-xs text-muted-foreground text-center mt-2">
                  {form.supportAddress} | {form.supportPhone} | {form.supportEmail}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
