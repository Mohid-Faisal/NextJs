"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Building2, Clock, Globe, RefreshCw, Save, Sparkles } from "lucide-react";
import Country from "country-state-city/lib/country";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import { useApiMutation, useApiQuery } from "@/hooks";
import {
  INTERNATIONAL_TIMEZONES,
  SUPPORTED_CURRENCIES,
  convertCurrency,
  formatCurrencyValue,
  formatDateInTimezone,
  getCurrencyForCountry,
  getTimezoneForCountry,
} from "@/lib/currency";
import { useRegional } from "@/components/RegionalContext";

interface OrgData {
  id: number; name: string; slug: string; status: string; currency: string; logoUrl: string | null;
  subscription: { status: string; trialEndsAt: string | null; plan: { code: string; name: string; maxUsers: number; maxShipmentsPerMonth: number } | null } | null;
}
interface RegionalData { countryCode: string; timeZone: string; autoExchangeRates: boolean }
interface OrgApiResponse { organization: OrgData; regional?: RegionalData; role?: string }
interface OrgForm extends RegionalData { name: string; currency: string; logoUrl: string }

const MANAGE_ROLES = ["OWNER", "ADMIN"];
const SHOWCASE = ["USD", "EUR", "GBP", "AED", "SAR", "PKR", "INR", "SGD", "CAD", "AUD"];
const DEFAULT_FORM: OrgForm = { name: "", currency: "PKR", logoUrl: "", countryCode: "PK", timeZone: "Asia/Karachi", autoExchangeRates: true };
const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((c) => c.code);
const CURRENCY_OPTIONS = SUPPORTED_CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} (${c.symbol}) — ${c.name}` }));

export default function OrganizationSettingsPage() {
  const { usdRates, ratesUpdatedAt, refreshRegional, refreshRates } = useRegional();
  const [form, setForm] = useState<OrgForm>(DEFAULT_FORM);
  const [savedForm, setSavedForm] = useState<OrgForm>(DEFAULT_FORM);
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [conv, setConv] = useState({ amount: "100", from: "USD", to: "PKR" });

  const countryOptions = useMemo(() => Country.getAllCountries().map((c) => ({ value: c.isoCode, label: `${c.name} (${c.isoCode})` })), []);
  const { data, loading, setData } = useApiQuery<OrgApiResponse>("/api/org/current", undefined, { toastError: "Failed to load organization" });
  const { mutate: saveOrg, loading: saving } = useApiMutation<Record<string, unknown>, OrgApiResponse>("/api/org/current", {
    method: "PATCH", successMessage: "Organization & international settings saved", errorMessage: "Save failed",
  });

  useEffect(() => {
    if (!data?.organization) return;
    const o = data.organization;
    const reg = data.regional || { countryCode: "PK", timeZone: "Asia/Karachi", autoExchangeRates: true };
    const next: OrgForm = {
      name: o.name, currency: o.currency || "PKR", logoUrl: o.logoUrl || "",
      countryCode: reg.countryCode || "PK", timeZone: reg.timeZone || "Asia/Karachi", autoExchangeRates: reg.autoExchangeRates ?? true,
    };
    setForm(next);
    setSavedForm(next);
    setConv((c) => ({ ...c, to: next.currency }));
  }, [data]);

  const org = data?.organization ?? null;
  const canManage = MANAGE_ROLES.includes(data?.role || "");
  const dirty = JSON.stringify(form) !== JSON.stringify(savedForm);
  const patch = (p: Partial<OrgForm>) => setForm((prev) => ({ ...prev, ...p }));

  const handleCountryChange = (code: string) => {
    const currency = getCurrencyForCountry(code);
    const timeZone = getTimezoneForCountry(code);
    patch({ countryCode: code, currency, timeZone });
    setConv((c) => ({ ...c, to: currency }));
    toast.info(`Updated defaults for ${code}: ${currency} · ${timeZone}`);
  };

  const handleSave = async () => {
    const res = await saveOrg({ ...form, logoUrl: form.logoUrl || null });
    if (res) {
      setData((prev) => (prev ? { ...prev, organization: { ...prev.organization, ...res.organization }, regional: res.regional ?? prev.regional } : prev));
      setSavedForm(form);
      await refreshRegional();
    }
  };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;
  if (!org) return <div className="p-6 text-muted-foreground">Organization not found.</div>;

  const converted = convertCurrency(parseFloat(conv.amount) || 0, conv.from, conv.to, usdRates);
  const sub = org.subscription;

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <PageHeader
        title="Organization & International Settings"
        description="Configure company identity, country, time zone, primary currency, and live exchange rates."
        icon={<Building2 className="h-6 w-6 text-indigo-600" />}
        actions={
          canManage ? (
            <Button onClick={() => void handleSave()} disabled={saving || !dirty} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              <Save className="h-4 w-4 mr-1.5" />{saving ? "Saving…" : "Save Changes"}
            </Button>
          ) : undefined
        }
      />

      {!canManage && (
        <p className="text-sm text-muted-foreground rounded-md border border-dashed p-3">
          You have view-only access. Only owners and admins can edit organization settings.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div><CardTitle className="text-lg">{org.name}</CardTitle><CardDescription>{org.slug}</CardDescription></div>
              <Badge variant={org.status === "suspended" ? "destructive" : org.status === "trial" ? "secondary" : "default"} className="capitalize">{org.status}</Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Company Name" htmlFor="name"><Input id="name" value={form.name} onChange={(e) => patch({ name: e.target.value })} disabled={!canManage} /></Field>
              <Field label="Logo URL" htmlFor="logo"><Input id="logo" value={form.logoUrl} onChange={(e) => patch({ logoUrl: e.target.value })} placeholder="https://…" disabled={!canManage} /></Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2"><Globe className="h-5 w-5 text-indigo-600" />Country, Time Zone &amp; Multi-Currency</CardTitle>
              <CardDescription>Selecting a country automatically suggests its default currency and time zone.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField id="country" label="Operating Country" value={form.countryCode} onValueChange={handleCountryChange} options={countryOptions} disabled={!canManage} contentClassName="max-h-72" />
                <SelectField id="currency" label="Primary Currency" value={form.currency} onValueChange={(currency) => patch({ currency })} options={CURRENCY_OPTIONS} disabled={!canManage} contentClassName="max-h-72" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <SelectField id="timezone" label="Time Zone" value={form.timeZone} onValueChange={(timeZone) => patch({ timeZone })} options={INTERNATIONAL_TIMEZONES} disabled={!canManage} contentClassName="max-h-72" />
                <div className="rounded-lg border bg-muted/40 px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
                  <Clock className="h-4 w-4 text-indigo-600 shrink-0" />
                  <div>
                    <span className="text-muted-foreground block">Local Time Preview</span>
                    <span className="font-semibold">{formatDateInTimezone(new Date(), form.timeZone)}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3.5 bg-muted/20">
                <div>
                  <div className="text-sm font-semibold flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-indigo-600" />Automatic Exchange Rates</div>
                  <p className="text-xs text-muted-foreground">Automatically convert multi-currency quotes, invoices, and analytics using live FX rates.</p>
                </div>
                <Switch checked={form.autoExchangeRates} onCheckedChange={(autoExchangeRates) => patch({ autoExchangeRates })} disabled={!canManage} className="data-[state=checked]:bg-indigo-600" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">Subscription</CardTitle></CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Plan</span><span className="capitalize font-medium">{sub?.plan?.name ?? "—"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="capitalize font-medium">{sub?.status ?? "—"}</span></div>
              {sub?.trialEndsAt && <div className="flex justify-between"><span className="text-muted-foreground">Trial ends</span><span>{formatDateInTimezone(sub.trialEndsAt, form.timeZone)}</span></div>}
              {sub?.plan && <div className="flex justify-between"><span className="text-muted-foreground">Limits</span><span>{sub.plan.maxUsers} users · {sub.plan.maxShipmentsPerMonth.toLocaleString()} shipments/mo</span></div>}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2"><ArrowRightLeft className="h-4 w-4 text-indigo-600" />Live FX Rates (Base: {form.currency})</CardTitle>
              <Button type="button" variant="ghost" size="icon" disabled={refreshingRates} title="Refresh live rates" onClick={async () => { setRefreshingRates(true); await refreshRates(); setRefreshingRates(false); toast.success("Exchange rates refreshed"); }}>
                <RefreshCw className={`h-4 w-4 ${refreshingRates ? "animate-spin" : ""}`} />
              </Button>
            </div>
            <CardDescription className="text-xs">{ratesUpdatedAt ? `Updated ${formatDateInTimezone(ratesUpdatedAt, form.timeZone)}` : "Live automatic rates"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border p-3 space-y-2.5 bg-muted/20">
              <Label className="text-xs font-semibold">Quick Currency Converter</Label>
              <div className="flex gap-2">
                <Input type="number" min="0" step="any" value={conv.amount} onChange={(e) => setConv((c) => ({ ...c, amount: e.target.value }))} className="h-8 text-xs" />
                <SelectField value={conv.from} onValueChange={(from) => setConv((c) => ({ ...c, from }))} options={CURRENCY_CODES} triggerClassName="h-8 w-24 text-xs" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <SelectField value={conv.to} onValueChange={(to) => setConv((c) => ({ ...c, to }))} options={CURRENCY_CODES} triggerClassName="h-8 w-24 text-xs" />
                <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">{formatCurrencyValue(converted, conv.to)}</div>
              </div>
            </div>
            <div className="divide-y text-xs">
              {SHOWCASE.filter((c) => c !== form.currency).map((code) => {
                const rate = convertCurrency(1, form.currency, code, usdRates);
                return (
                  <div key={code} className="py-2 flex items-center justify-between">
                    <span className="font-medium text-muted-foreground">1 {form.currency} → {code}</span>
                    <span className="font-semibold tabular-nums">{rate.toFixed(rate < 1 ? 4 : 2)} {code}</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
