"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { toast } from "sonner";
import {
  ArrowRightLeft,
  Building2,
  Clock,
  Globe,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import { Country } from "country-state-city";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SUPPORTED_CURRENCIES,
  INTERNATIONAL_TIMEZONES,
  convertCurrency,
  formatCurrencyValue,
  formatDateInTimezone,
  getCurrencyForCountry,
  getTimezoneForCountry,
} from "@/lib/currency";
import { useRegional } from "@/components/RegionalContext";

type OrgData = {
  id: number;
  name: string;
  slug: string;
  status: string;
  currency: string;
  logoUrl: string | null;
  createdAt: string;
  subscription: {
    status: string;
    trialEndsAt: string | null;
    plan: { code: string; name: string; maxUsers: number; maxShipmentsPerMonth: number } | null;
  } | null;
};

type RegionalData = {
  countryCode: string;
  timeZone: string;
  autoExchangeRates: boolean;
};

const MANAGE_ROLES = ["OWNER", "ADMIN"];
const SHOWCASE_CURRENCIES = ["USD", "EUR", "GBP", "AED", "SAR", "PKR", "INR", "SGD", "CAD", "AUD"];

export default function OrganizationSettingsPage() {
  const { usdRates, ratesUpdatedAt, refreshRegional, refreshRates } = useRegional();

  const [org, setOrg] = useState<OrgData | null>(null);
  const [initialRegional, setInitialRegional] = useState<RegionalData>({
    countryCode: "PK",
    timeZone: "Asia/Karachi",
    autoExchangeRates: true,
  });
  const [role, setRole] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingRates, setRefreshingRates] = useState(false);

  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("PKR");
  const [logoUrl, setLogoUrl] = useState("");
  const [countryCode, setCountryCode] = useState("PK");
  const [timeZone, setTimeZone] = useState("Asia/Karachi");
  const [autoExchangeRates, setAutoExchangeRates] = useState(true);

  // Quick converter state
  const [convertAmount, setConvertAmount] = useState("100");
  const [convertFrom, setConvertFrom] = useState("USD");
  const [convertTo, setConvertTo] = useState("PKR");

  const countries = useMemo(() => Country.getAllCountries(), []);
  const canManage = MANAGE_ROLES.includes(role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/org/current");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load organization");
      const o: OrgData = data.organization;
      const reg: RegionalData = data.regional || {
        countryCode: "PK",
        timeZone: "Asia/Karachi",
        autoExchangeRates: true,
      };
      setOrg(o);
      setInitialRegional(reg);
      setRole(data.role || "");
      setName(o.name);
      setCurrency(o.currency || "PKR");
      setLogoUrl(o.logoUrl || "");
      setCountryCode(reg.countryCode || "PK");
      setTimeZone(reg.timeZone || "Asia/Karachi");
      setAutoExchangeRates(reg.autoExchangeRates ?? true);
      setConvertTo(o.currency || "PKR");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load organization");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCountryChange = (newCode: string) => {
    setCountryCode(newCode);
    const suggestedCurrency = getCurrencyForCountry(newCode);
    const suggestedTz = getTimezoneForCountry(newCode);
    setCurrency(suggestedCurrency);
    setTimeZone(suggestedTz);
    setConvertTo(suggestedCurrency);
    toast.info(`Updated defaults for ${newCode}: ${suggestedCurrency} · ${suggestedTz}`);
  };

  const handleRefreshRates = async () => {
    setRefreshingRates(true);
    await refreshRates();
    setRefreshingRates(false);
    toast.success("Exchange rates refreshed");
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/org/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          currency,
          logoUrl: logoUrl || null,
          countryCode,
          timeZone,
          autoExchangeRates,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      toast.success("Organization & international settings saved");
      setOrg((prev) => (prev ? { ...prev, ...data.organization } : prev));
      if (data.regional) {
        setInitialRegional(data.regional);
      }
      await refreshRegional();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-muted-foreground">Loading…</div>;
  }
  if (!org) {
    return <div className="p-6 text-muted-foreground">Organization not found.</div>;
  }

  const dirty =
    name !== org.name ||
    currency !== (org.currency || "PKR") ||
    (logoUrl || "") !== (org.logoUrl || "") ||
    countryCode !== initialRegional.countryCode ||
    timeZone !== initialRegional.timeZone ||
    autoExchangeRates !== initialRegional.autoExchangeRates;

  const convertedResult = convertCurrency(
    parseFloat(convertAmount) || 0,
    convertFrom,
    convertTo,
    usdRates
  );

  const liveTimePreview = formatDateInTimezone(new Date(), timeZone);

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Building2 className="h-6 w-6 text-indigo-600" />
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">Organization &amp; International Settings</h1>
            <p className="text-xs text-muted-foreground">
              Configure company identity, country, time zone, primary currency, and live exchange rates.
            </p>
          </div>
        </div>
        {canManage && (
          <Button onClick={save} disabled={saving || !dirty} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <Save className="h-4 w-4 mr-1.5" />
            {saving ? "Saving…" : "Save Changes"}
          </Button>
        )}
      </div>

      {!canManage && (
        <p className="text-sm text-muted-foreground rounded-md border border-dashed p-3">
          You have view-only access. Only owners and admins can edit organization settings.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Organization + Regional Settings */}
        <div className="lg:col-span-2 space-y-6">
          {/* Organization Identity Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg">{org.name}</CardTitle>
                  <CardDescription>{org.slug}</CardDescription>
                </div>
                <Badge
                  variant={
                    org.status === "suspended"
                      ? "destructive"
                      : org.status === "trial"
                        ? "secondary"
                        : "default"
                  }
                  className="capitalize"
                >
                  {org.status}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Company Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canManage}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="logo">Logo URL</Label>
                <Input
                  id="logo"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://…"
                  disabled={!canManage}
                />
              </div>
            </CardContent>
          </Card>

          {/* Country, Time Zone & Multi-Currency Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Globe className="h-5 w-5 text-indigo-600" />
                Country, Time Zone &amp; Multi-Currency
              </CardTitle>
              <CardDescription>
                Selecting a country automatically suggests its default currency and time zone.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="country">Operating Country</Label>
                  <Select value={countryCode} onValueChange={handleCountryChange} disabled={!canManage}>
                    <SelectTrigger id="country">
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {countries.map((c) => (
                        <SelectItem key={c.isoCode} value={c.isoCode}>
                          {c.name} ({c.isoCode})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="currency">Primary Currency</Label>
                  <Select value={currency} onValueChange={setCurrency} disabled={!canManage}>
                    <SelectTrigger id="currency">
                      <SelectValue placeholder="Currency" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} ({c.symbol}) — {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-2">
                  <Label htmlFor="timezone">Time Zone</Label>
                  <Select value={timeZone} onValueChange={setTimeZone} disabled={!canManage}>
                    <SelectTrigger id="timezone">
                      <SelectValue placeholder="Select time zone" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {INTERNATIONAL_TIMEZONES.map((tz) => (
                        <SelectItem key={tz.value} value={tz.value}>
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="rounded-lg border bg-muted/40 px-3.5 py-2.5 flex items-center gap-2.5 text-xs">
                  <Clock className="h-4 w-4 text-indigo-600 shrink-0" />
                  <div>
                    <span className="text-muted-foreground block">Local Time Preview</span>
                    <span className="font-semibold text-foreground">{liveTimePreview}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3.5 bg-muted/20">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    Automatic Exchange Rates
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Automatically convert multi-currency quotes, invoices, and analytics using live FX rates.
                  </p>
                </div>
                <Switch
                  checked={autoExchangeRates}
                  onCheckedChange={setAutoExchangeRates}
                  disabled={!canManage}
                  className="data-[state=checked]:bg-indigo-600"
                />
              </div>
            </CardContent>
          </Card>

          {/* Subscription Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Subscription</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Plan</span>
                <span className="capitalize font-medium">{org.subscription?.plan?.name ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <span className="capitalize font-medium">{org.subscription?.status ?? "—"}</span>
              </div>
              {org.subscription?.trialEndsAt && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Trial ends</span>
                  <span>{formatDateInTimezone(org.subscription.trialEndsAt, timeZone)}</span>
                </div>
              )}
              {org.subscription?.plan && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Limits</span>
                  <span>
                    {org.subscription.plan.maxUsers} users ·{" "}
                    {org.subscription.plan.maxShipmentsPerMonth.toLocaleString()} shipments/mo
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Live Exchange Rates & Quick Converter */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-indigo-600" />
                  Live FX Rates (Base: {currency})
                </CardTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleRefreshRates}
                  disabled={refreshingRates}
                  title="Refresh live rates"
                >
                  <RefreshCw className={`h-4 w-4 ${refreshingRates ? "animate-spin" : ""}`} />
                </Button>
              </div>
              <CardDescription className="text-xs">
                {ratesUpdatedAt
                  ? `Updated ${formatDateInTimezone(ratesUpdatedAt, timeZone)}`
                  : "Live automatic rates"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Quick Converter */}
              <div className="rounded-lg border p-3 space-y-2.5 bg-muted/20">
                <Label className="text-xs font-semibold">Quick Currency Converter</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={convertAmount}
                    onChange={(e) => setConvertAmount(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Select value={convertFrom} onValueChange={setConvertFrom}>
                    <SelectTrigger className="h-8 w-24 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Select value={convertTo} onValueChange={setConvertTo}>
                    <SelectTrigger className="h-8 w-24 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {formatCurrencyValue(convertedResult, convertTo)}
                  </div>
                </div>
              </div>

              {/* Rate Table */}
              <div className="divide-y text-xs">
                {SHOWCASE_CURRENCIES.filter((c) => c !== currency).map((code) => {
                  const rate = convertCurrency(1, currency, code, usdRates);
                  return (
                    <div key={code} className="py-2 flex items-center justify-between">
                      <span className="font-medium text-muted-foreground">
                        1 {currency} → {code}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {rate.toFixed(rate < 1 ? 4 : 2)} {code}
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
