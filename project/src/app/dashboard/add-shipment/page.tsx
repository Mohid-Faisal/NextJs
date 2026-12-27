"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, Trash2, Upload } from "lucide-react";
import { FaBoxOpen, FaFileInvoice, FaTruck } from "react-icons/fa";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import dynamic from "next/dynamic";
import { DashboardLoading } from "@/components/dashboard";

const BulkUploadModal = dynamic(() => import("@/components/BulkUploadModal"), {
  ssr: false,
});
import { PartyAddressCard } from "@/components/dashboard/shipments/PartyAddressCard";
import {
  computeBoxMetrics, computePackageTotals, createDefaultForm, createEmptyPackage, DECLARED_CURRENCIES,
  DEFAULT_SHIPPING_MODES, DIM_TO_CM, extractUniqueServices, INCOTERM_OPTIONS, mapShipmentToForm,
  matchBestParty, normalizePackagesForSubmit, parseJsonField, PAYMENT_OPTIONS, RATE_FIELDS,
  toPartyFromRow, WIZARD_STEPS, type CalculatedValues, type DimUnit, type Package, type PackageItem,
  type Party, type SelectOption, type ShipmentFormState, type VendorServiceRecord, type WeightUnit,
} from "@/components/dashboard/shipments/ShipmentFormHelpers";
import { matchHsCode, type HsCodeItem } from "@/lib/matchHsCode";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";

function AddShipmentContent() {
  const router = useRouter();
  const editId = useSearchParams().get("id");

  const [selectedSender, setSelectedSender] = useState<Party | null>(null);
  const [selectedRecipient, setSelectedRecipient] = useState<Party | null>(null);
  const [senderResults, setSenderResults] = useState<Party[]>([]);
  const [recipientResults, setRecipientResults] = useState<Party[]>([]);

  const [hsCodesList, setHsCodesList] = useState<HsCodeItem[]>([]);
  const [deliveryStatuses, setDeliveryStatuses] = useState<SelectOption[]>([]);
  const [shippingModes, setShippingModes] = useState<SelectOption[]>(DEFAULT_SHIPPING_MODES);
  const [packagingTypes, setPackagingTypes] = useState<SelectOption[]>([]);
  const [vendors, setVendors] = useState<SelectOption[]>([]);
  const [serviceModes, setServiceModes] = useState<SelectOption[]>([]);
  const [allVendorServices, setAllVendorServices] = useState<VendorServiceRecord[]>([]);
  const [agencies, setAgencies] = useState<SelectOption[]>([]);
  const [offices, setOffices] = useState<SelectOption[]>([]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [form, setForm] = useState<ShipmentFormState>(createDefaultForm);
  const [packages, setPackages] = useState<Package[]>(() => [createEmptyPackage("1")]);
  const [calculatedValues, setCalculatedValues] = useState<CalculatedValues>({ subtotal: 0, total: 0, vendorPrice: 0 });
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [dimUnit, setDimUnit] = useState<DimUnit>("cm");
  const [declaredCurrency, setDeclaredCurrency] = useState("USD");
  const [collapsedBoxes, setCollapsedBoxes] = useState<Record<string, boolean>>({});
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizardPhase, setWizardPhase] = useState<
    | { status: "idle" }
    | { status: "loading_edit"; editId: string }
    | { status: "calculating_rate" }
    | { status: "submitting" }
  >({ status: "idle" });
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);

  const isLoadingEdit = wizardPhase.status === "loading_edit";
  const isSubmitting = wizardPhase.status === "submitting";

  const shipmentDateRef = useRef<HTMLInputElement | null>(null);
  const editHydratedForIdRef = useRef<string | null>(null);
  const rateAbortRef = useRef<AbortController | null>(null);
  const rateSeqRef = useRef(0);
  const submitInFlightRef = useRef(false);

  useEffect(() => () => { rateAbortRef.current?.abort(); }, []);

  const currencySymbol = DECLARED_CURRENCIES.find((c) => c.code === declaredCurrency)?.symbol || "$";
  const totals = useMemo(() => computePackageTotals(packages, weightUnit, dimUnit), [packages, weightUnit, dimUnit]);

  useEffect(() => { shipmentDateRef.current?.focus(); }, []);

  // Parallel fetch of all reference settings
  useEffect(() => {
    let active = true;
    const loadJson = async (url: string, label: string) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch {
        if (label) toast.error(`Failed to load ${label} data. Please try again.`);
        return null;
      }
    };
    void (async () => {
      const [ag, off, hs, st, mo, pk, vn, vs] = await Promise.all([
        loadJson("/api/agencies", ""), loadJson("/api/offices", ""), loadJson("/api/settings/hscodes", ""),
        loadJson("/api/settings/deliveryStatus", "deliveryStatus"), loadJson("/api/settings/shippingMode", "shippingMode"),
        loadJson("/api/settings/packagingType", "packagingType"), loadJson("/api/vendors?limit=all", "vendors"),
        loadJson("/api/settings/vendorService", "vendor services"),
      ]);
      if (!active) return;
      if (Array.isArray(ag)) setAgencies(ag.map((a: SelectOption) => ({ id: a.id, name: a.name, code: a.code })));
      if (Array.isArray(off)) setOffices(off.map((o: SelectOption) => ({ id: o.id, name: o.name, code: o.code })));
      if (Array.isArray(hs)) setHsCodesList(hs);
      if (Array.isArray(st)) setDeliveryStatuses(st);
      if (Array.isArray(pk)) setPackagingTypes(pk);
      if (Array.isArray(mo)) {
        const seen = new Set(DEFAULT_SHIPPING_MODES.map((m) => m.name.toLowerCase()));
        setShippingModes([...DEFAULT_SHIPPING_MODES, ...mo.filter((d: SelectOption) => d?.name && !seen.has(String(d.name).toLowerCase()))]);
      }
      if (vn?.vendors && Array.isArray(vn.vendors)) {
        setVendors(vn.vendors.map((v: { id: number | string; CompanyName: string }) => ({ id: String(v.id), name: v.CompanyName })));
      } else if (vn !== null) toast.error("Invalid vendors data received from server");
      if (Array.isArray(vs)) { setAllVendorServices(vs); setServiceModes(extractUniqueServices(vs)); }
      setSettingsLoaded(true);
    })();
    return () => { active = false; };
  }, []);

  const filterServicesByVendor = useCallback(
    (vendorName: string) => setServiceModes(extractUniqueServices(allVendorServices, vendorName)),
    [allVendorServices]
  );

  useEffect(() => { editHydratedForIdRef.current = null; }, [editId]);

  useEffect(() => {
    if (!editId || !settingsLoaded || editHydratedForIdRef.current === editId) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      setWizardPhase({ status: "loading_edit", editId });
      try {
        const res = await fetch(`/api/shipments/${editId}`, { signal: controller.signal });
        const data = await res.json();
        if (cancelled || !res.ok || !data.shipment) return;
        const s = data.shipment;
        setForm(mapShipmentToForm(s, data.vendorInvoice));

        const sParty = toPartyFromRow(data.customer, s.senderName || "", s.senderAddress || "");
        const rParty = toPartyFromRow(data.recipient, s.recipientName || "", s.recipientAddress || "", s.destination || "");
        if (sParty) { setSelectedSender(sParty); setSenderResults([sParty]); }
        if (rParty) { setSelectedRecipient(rParty); setRecipientResults([rParty]); }

        const parsedPkgs = parseJsonField<Package[] | null>(s.packages, null);
        if (Array.isArray(parsedPkgs)) {
          setPackages(parsedPkgs.map((pkg) => ({ ...pkg, vendorWeight: pkg.vendorWeight ?? 0, remarks: pkg.remarks ?? "" })));
        }
        const fbPrice = parseFloat(s.price) || 0;
        const parsedCalc = parseJsonField<CalculatedValues | null>(s.calculatedValues, null);
        setCalculatedValues(parsedCalc && typeof parsedCalc === "object" ? parsedCalc : { subtotal: fbPrice, total: fbPrice, vendorPrice: 0 });
        if (s.vendor) filterServicesByVendor(s.vendor);

        const [sMatches, rMatches] = await Promise.all([
          s.senderName ? fetch(`/api/search/customers?query=${encodeURIComponent(s.senderName)}`, { signal: controller.signal }).then((r) => r.json()).catch(() => null) : Promise.resolve(null),
          s.recipientName ? fetch(`/api/search/recipients?query=${encodeURIComponent(s.recipientName)}`, { signal: controller.signal }).then((r) => r.json()).catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        if (s.senderName && Array.isArray(sMatches) && sMatches.length > 0) {
          const exact = matchBestParty(sMatches, s.senderName, (p) => !s.senderAddress || p.Address?.toLowerCase().trim() === String(s.senderAddress).toLowerCase().trim());
          if (exact) { setSelectedSender(exact); setSenderResults(sMatches); }
        }
        if (s.recipientName && Array.isArray(rMatches) && rMatches.length > 0) {
          const exact = matchBestParty(rMatches, s.recipientName, (p) => p.Country?.toLowerCase().trim() === String(s.destination || "").toLowerCase().trim() || p.Address?.toLowerCase().trim() === String(s.recipientAddress || "").toLowerCase().trim());
          if (exact) { setSelectedRecipient(exact); setRecipientResults(rMatches); }
        }
        editHydratedForIdRef.current = editId;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to load shipment for edit", err);
      } finally {
        if (!cancelled) setWizardPhase((prev) => (prev.status === "loading_edit" ? { status: "idle" } : prev));
      }
    })();
    return () => { cancelled = true; controller.abort(); };
  }, [editId, settingsLoaded, filterServicesByVendor]);

  const updatePackage = <K extends keyof Package>(id: string, field: K, value: Package[K]) => {
    setPackages((prev) => prev.map((pkg) => {
      if (pkg.id !== id) return pkg;
      const next: Package = { ...pkg, [field]: value };
      if (field === "packageDescription" && typeof value === "string") {
        const autoHs = matchHsCode(value, hsCodesList);
        if (autoHs) next.hsCode = autoHs;
      }
      if (field === "length" || field === "width" || field === "height" || field === "amount") {
        const f = DIM_TO_CM[dimUnit];
        const l = (next.length || 0) * f, w = (next.width || 0) * f, h = (next.height || 0) * f;
        const pcs = Math.max(1, next.amount || 1);
        next.weightVol = l > 0 && w > 0 && h > 0 ? Math.ceil(((l * w * h) / 5000) * 2) / 2 : 0;
        next.cbm = l > 0 && w > 0 && h > 0 ? Number(((l * w * h * pcs) / 1_000_000).toFixed(4)) : 0;
      }
      return next;
    }));
  };

  const syncPackageItems = (pkgId: string, updater: (pkg: Package) => { items: PackageItem[]; hsCode?: string }) => {
    setPackages((prev) => prev.map((pkg) => {
      if (pkg.id !== pkgId) return pkg;
      const { items, hsCode } = updater(pkg);
      const decTotal = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unitValue) || 0), 0);
      const syncedDesc = items.map((it) => it.description.trim()).filter(Boolean).join(", ");
      return {
        ...pkg, items, hsCode: hsCode !== undefined ? hsCode : pkg.hsCode,
        packageDescription: items.length > 0 ? syncedDesc || pkg.packageDescription : pkg.packageDescription,
        decValue: items.length > 0 ? Math.round(decTotal * 100) / 100 : pkg.decValue,
      };
    }));
  };

  const addPackageItem = (pkgId: string) =>
    syncPackageItems(pkgId, (pkg) => ({ items: [...(pkg.items || []), { id: `${Date.now()}-${Math.random()}`, description: "", hsCode: pkg.hsCode || "", qty: 1, unitValue: 0 }] }));

  const updatePackageItem = (pkgId: string, itemId: string, field: keyof PackageItem, value: string | number) =>
    syncPackageItems(pkgId, (pkg) => {
      let nextHs = pkg.hsCode;
      const items = (pkg.items || []).map((it) => {
        if (it.id !== itemId) return it;
        const updated = { ...it, [field]: value };
        if (field === "description" && typeof value === "string") {
          const m = matchHsCode(value, hsCodesList);
          if (m) { updated.hsCode = m; nextHs = m; }
        }
        if (field === "hsCode" && typeof value === "string") nextHs = value;
        return updated;
      });
      return { items, hsCode: nextHs };
    });

  const removePackageItem = (pkgId: string, itemId: string) =>
    syncPackageItems(pkgId, (pkg) => ({ items: (pkg.items || []).filter((it) => it.id !== itemId) }));

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => setForm((p) => ({ ...p, [e.target.name]: e.target.value }));
  const handleSelect = (name: keyof ShipmentFormState, value: string) => {
    setForm((p) => ({ ...p, [name]: value }));
    if (name === "vendor" && vendors.some((v) => v.name === value)) {
      filterServicesByVendor(value);
      setForm((p) => ({ ...p, serviceMode: "" }));
    }
  };

  const calculateRate = async () => {
    if (form.manualRate) { toast.info("Manual rate is enabled. Please enter the price manually."); return; }
    if (!selectedRecipient?.Country) { toast.error("Please select a recipient with a valid country"); return; }
    if (!form.vendor || !form.serviceMode) { toast.error("Please select both vendor and service mode"); return; }
    if (totals.weight <= 0) { toast.error("Please add package weight information"); return; }

    rateAbortRef.current?.abort();
    const controller = new AbortController();
    rateAbortRef.current = controller;
    const seq = ++rateSeqRef.current;

    setWizardPhase({ status: "calculating_rate" });
    try {
      const res = await fetch("/api/rates/calc", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          weight: totals.weight, vendor: form.vendor, serviceMode: form.serviceMode, destination: selectedRecipient.Country,
          fuelSurcharge: parseFloat(form.fuelSurcharge) || 0, discount: parseFloat(form.discount) || 0,
          profitPercentage: parseFloat(form.profitPercentage) || 0, packaging: form.packaging,
        }),
      });
      const data = await res.json();
      if (seq !== rateSeqRef.current) return;
      if (!res.ok || !data.success || !data.price) { toast.error(data.error || "Failed to calculate rate"); return; }
      const ceilBase = Math.ceil(data.originalCost), ceilFinal = Math.ceil(data.totalCost);
      const fixedCharge = data.fixedCharge || 0, vendorPrice = data.vendorPrice || 0;
      setForm((p) => ({
        ...p,
        price: String(ceilFinal),
        fixedCharge: String(fixedCharge),
        vendorPrice: String(vendorPrice),
        cos: vendorPrice > 0 ? String(vendorPrice) : p.cos,
        ...(vendorPrice > 0 ? { cosPending: false } : {}),
      }));
      setCalculatedValues({ subtotal: ceilFinal, total: data.totalCost ? Math.ceil(data.totalCost) : ceilFinal, vendorPrice });
      toast.success(
        `Rate calculated! Original: $${ceilBase.toFixed(2)}, Final: $${ceilFinal.toFixed(2)}` +
        (data.profitPercentage > 0 ? ` (${data.profitPercentage}% profit: +$${(ceilFinal - ceilBase).toFixed(2)})` : "") +
        (fixedCharge > 0 ? `, Fixed: $${fixedCharge.toFixed(2)}` : "") +
        (vendorPrice > 0 ? `, Vendor: $${vendorPrice.toFixed(2)}` : "")
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq === rateSeqRef.current) toast.error("Error calculating rate");
    } finally {
      if (seq === rateSeqRef.current) {
        setWizardPhase((prev) => (prev.status === "calculating_rate" ? { status: "idle" } : prev));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlightRef.current || wizardPhase.status === "submitting") return;
    if (!form.trackingId.trim()) { toast.error("Please enter a tracking ID"); return; }
    if (!selectedRecipient?.Country) { toast.error("Please select a recipient with a valid country"); return; }

    const normPkgs = normalizePackagesForSubmit(packages, weightUnit, dimUnit, hsCodesList);
    const first = normPkgs[0];
    const shipmentData = {
      ...form, destination: selectedRecipient.Country,
      length: first?.length || form.length || 0, width: first?.width || form.width || 0, height: first?.height || form.height || 0,
      weight: totals.physicalWeight || first?.weight || form.weight || 0, weightVol: totals.weightVol || first?.weightVol || form.weightVol || 0,
      decValue: totals.decValue || form.decValue || 0,
      packageDescription: normPkgs.map((p) => p.packageDescription).filter(Boolean).join(", ") || form.packageDescription,
      packages: normPkgs, packageTotals: totals, selectedSender, selectedRecipient,
      calculatedValues: { ...calculatedValues, incoterm: form.incoterm, paymentOption: form.paymentOption },
      submissionTimestamp: new Date().toISOString(),
      shipmentDate: parseDateInputAsLocalDate(form.shipmentDate).toISOString(),
      totalPackages: packages.length, totalWeight: totals.weight, totalWeightVol: totals.weightVol, amount: totals.amount,
    };

    const isEditing = Boolean(editId);
    submitInFlightRef.current = true;
    setWizardPhase({ status: "submitting" });
    try {
      const res = await fetch(isEditing ? "/api/update-shipment" : "/api/add-shipment", {
        method: isEditing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEditing ? { id: Number(editId), ...shipmentData } : shipmentData),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success(isEditing ? "Shipment updated successfully!" : "Shipment added successfully!");
        if (!isEditing) {
          setForm(createDefaultForm()); setCalculatedValues({ subtotal: 0, total: 0, vendorPrice: 0 });
          setPackages([createEmptyPackage("1")]); setSelectedSender(null); setSelectedRecipient(null);
          setSenderResults([]); setRecipientResults([]); setFormResetKey((k) => k + 1); setCurrentStep(1);
          window.setTimeout(() => {
            const courier = shippingModes.find((m) => m.name.toLowerCase() === "courier");
            if (shippingModes.length > 0) setForm((p) => ({ ...p, shippingMode: courier ? courier.name : "" }));
          }, 100);
          shipmentDateRef.current?.focus();
        }
      } else {
        toast.error(data.error || data.message || (!res.ok ? `HTTP ${res.status}: ${res.statusText}` : "Failed to add shipment."));
      }
    } finally {
      submitInFlightRef.current = false;
      setWizardPhase({ status: "idle" });
    }
  };

  const handleNextStep = () => {
    if (currentStep === 1) {
      if (!form.senderName.trim()) { toast.error("Please select or enter Sender / Origin customer"); return; }
      if (!form.recipientName.trim()) { toast.error("Please select or enter Recipient / Destination customer"); return; }
      setCurrentStep(2);
    } else if (currentStep === 2) {
      if (packages.length === 0 || totals.weight <= 0) { toast.error("Please enter package weight before continuing"); return; }
      setCurrentStep(3);
    } else if (currentStep === 3) setCurrentStep(4);
  };

  const renderSelect = (label: string, placeholder: string, options: SelectOption[], value: string, field: keyof ShipmentFormState) => (
    <div>
      <Label className="mb-2 block">{label}</Label>
      <Select key={`${field}-${formResetKey}`} value={value.trim() || undefined} onValueChange={(v) => handleSelect(field, v)}>
        <SelectTrigger className="w-full" tabIndex={0}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>{options.map((opt) => <SelectItem key={opt.id} value={opt.name}>{opt.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );

  const renderItemRow = (o: {
    key: string; qty: number; description: string; hsCode: string; unitValue: number; lineTotal: number;
    onQty: (q: number) => void; onDesc: (d: string) => void; onHs: (h: string) => void; onUnit: (v: number) => void; onRemove?: () => void;
  }) => (
    <div key={o.key} className="grid grid-cols-12 gap-2 items-center rounded-lg border border-border/80 bg-muted/20 p-2">
      <div className="col-span-3 sm:col-span-1"><Input type="number" min="1" value={o.qty} placeholder="Qty" onChange={(e) => o.onQty(Math.max(1, parseInt(e.target.value, 10) || 1))} className="h-8 text-xs text-center" /></div>
      <div className="col-span-9 sm:col-span-3"><Input value={o.description} placeholder="Item description (auto-matches HS)" onChange={(e) => o.onDesc(e.target.value)} className="h-8 text-xs" /></div>
      <div className="col-span-6 sm:col-span-2"><Input value={o.hsCode} placeholder="HS Code" onChange={(e) => o.onHs(e.target.value)} className="h-8 text-xs" /></div>
      <div className="col-span-6 sm:col-span-2"><Input type="number" step="0.01" min="0" value={o.unitValue} placeholder="Unit Value" onChange={(e) => o.onUnit(parseFloat(e.target.value) || 0)} className="h-8 text-xs" /></div>
      <div className={o.onRemove ? "col-span-5 sm:col-span-2" : "col-span-6 sm:col-span-2"}>
        <Select value={declaredCurrency} onValueChange={setDeclaredCurrency}>
          <SelectTrigger className="h-8 w-full bg-card text-xs font-semibold"><SelectValue /></SelectTrigger>
          <SelectContent>{DECLARED_CURRENCIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.code} ({c.symbol.trim()})</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={`${o.onRemove ? "col-span-5 sm:col-span-1" : "col-span-6 sm:col-span-2"} text-right text-xs font-semibold tabular-nums`}>
        {currencySymbol}{Number(o.lineTotal || 0).toFixed(2)}
      </div>
      {o.onRemove && (
        <div className="col-span-2 sm:col-span-1 flex justify-end">
          <Button type="button" size="icon" variant="ghost" onClick={o.onRemove} className="h-7 w-7 text-red-500 hover:text-red-600" aria-label="Remove item">
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 py-4 sm:py-5 text-foreground">
      <form onSubmit={(e) => { if (currentStep < 4) { e.preventDefault(); handleNextStep(); return; } void handleSubmit(e); }}>
        <div className="flex items-center justify-between gap-2 mb-5 sm:mb-6">
          <div className="flex items-center gap-2">
            <FaBoxOpen className="text-base text-primary" />
            <h1 className="text-base sm:text-lg font-semibold">{editId ? "Edit shipment" : "Add shipment"}</h1>
          </div>
          <Button type="button" onClick={() => setShowBulkUpload(true)} className="inline-flex items-center gap-1.5 px-3 py-1 h-7 rounded-lg bg-linear-to-r from-blue-500 to-cyan-600 text-white hover:from-blue-600 hover:to-cyan-700 text-xs font-medium">
            <Upload className="w-3.5 h-3.5" /> Import shipment
          </Button>
        </div>

        {/* 4-Step Wizard Stepper */}
        <div className="mb-5 sm:mb-6 px-2 sm:px-4">
          <div className="relative flex items-start justify-between max-w-4xl mx-auto">
            {WIZARD_STEPS.map((step) => {
              const active = currentStep === step.id, done = currentStep > step.id;
              return (
                <button
                  key={step.id} type="button"
                  onClick={() => { if (step.id <= currentStep) setCurrentStep(step.id); else if (step.id === currentStep + 1) handleNextStep(); }}
                  className="relative z-10 flex flex-col items-center gap-1 cursor-pointer bg-transparent"
                >
                  <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${active ? "bg-blue-600 text-white shadow-md ring-4 ring-blue-100 dark:ring-blue-950/60" : done ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800" : "bg-white dark:bg-zinc-900 text-slate-400 border border-slate-200 dark:border-zinc-700"}`}>
                    {done ? <Check className="w-3.5 h-3.5" /> : step.id}
                  </span>
                  <span className={`text-[11px] sm:text-xs font-semibold whitespace-nowrap ${active ? "text-blue-600 dark:text-sky-400" : done ? "text-slate-700 dark:text-slate-200" : "text-slate-400"}`}>{step.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 1: Origin & Destination */}
        {currentStep === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 mb-2">
            <PartyAddressCard role="origin" party={selectedSender} name={form.senderName} address={form.senderAddress} results={senderResults} isLoadingEdit={isLoadingEdit} onResultsChange={setSenderResults} onPartyChange={setSelectedSender} onNameChange={(v) => setForm((p) => ({ ...p, senderName: v }))} onAddressChange={(v) => setForm((p) => ({ ...p, senderAddress: v }))} />
            <PartyAddressCard role="destination" party={selectedRecipient} name={form.recipientName} address={form.recipientAddress} results={recipientResults} isLoadingEdit={isLoadingEdit} onResultsChange={setRecipientResults} onPartyChange={setSelectedRecipient} onNameChange={(v) => setForm((p) => ({ ...p, recipientName: v }))} onAddressChange={(v) => setForm((p) => ({ ...p, recipientAddress: v }))} />
          </div>
        )}

        {/* STEP 2: Package Details */}
        {currentStep === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start mb-2">
            <div className="lg:col-span-8 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800/70 flex items-center justify-center text-orange-600"><FaBoxOpen className="w-3.5 h-3.5" /></span>
                  <h2 className="text-sm sm:text-base font-semibold">Package Details</h2>
                </div>
                <Button type="button" onClick={() => setPackages((p) => [...p, createEmptyPackage(Date.now().toString())])} className="h-8 gap-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
                  <Plus className="w-3.5 h-3.5" /> Add box
                </Button>
              </div>

              {packages.map((pkg, idx) => {
                const collapsed = !!collapsedBoxes[pkg.id];
                const m = computeBoxMetrics(pkg, weightUnit, dimUnit);
                const hasItems = (pkg.items?.length || 0) > 0;
                const fallbackUnit = pkg.unitValue !== undefined ? pkg.unitValue : (pkg.itemQty ?? 1) > 0 && pkg.decValue > 0 ? Number((pkg.decValue / (pkg.itemQty ?? 1)).toFixed(2)) : 0;

                return (
                  <Card key={pkg.id} className="bg-card border border-border shadow-sm rounded-2xl">
                    <CardContent className="p-2.5 sm:p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/70">
                        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                          <span className="font-semibold">Box {idx + 1}</span>
                          <span className="text-muted-foreground tabular-nums">
                            {pkg.weight || 0} {weightUnit} · {pkg.length || 0}×{pkg.width || 0}×{pkg.height || 0} {dimUnit} · Vol: {m.displayWeightVol.toFixed(2)} {weightUnit} · CBM: {m.cbm.toFixed(4)} · Chargeable: {m.displayChargeable.toFixed(2)} {weightUnit}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {packages.length > 1 && (
                            <Button type="button" size="icon" variant="ghost" onClick={() => setPackages((p) => p.filter((x) => x.id !== pkg.id))} className="h-7 w-7 text-red-500" aria-label="Remove box"><Trash2 className="w-3.5 h-3.5" /></Button>
                          )}
                          <Button type="button" size="icon" variant="ghost" onClick={() => setCollapsedBoxes((c) => ({ ...c, [pkg.id]: !c[pkg.id] }))} className="h-7 w-7" aria-label="Toggle box details">
                            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                          </Button>
                        </div>
                      </div>

                      {!collapsed && (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Weight ({weightUnit})</Label>
                              <Input type="number" step="0.5" min="0" value={pkg.weight} onChange={(e) => updatePackage(pkg.id, "weight", parseFloat(e.target.value) || 0)} />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Unit</Label>
                              <Select value={weightUnit} onValueChange={(v) => setWeightUnit(v as WeightUnit)}>
                                <SelectTrigger className="w-full bg-card text-xs font-semibold"><SelectValue /></SelectTrigger>
                                <SelectContent><SelectItem value="kg">Kgs (kg)</SelectItem><SelectItem value="lbs">LBS (lbs)</SelectItem></SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Pieces (Boxes)</Label>
                              <Input type="number" min="1" value={pkg.amount || 1} readOnly className="bg-muted tabular-nums" />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Declared Value ({declaredCurrency})</Label>
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">{currencySymbol.trim()}</span>
                                <Input type="number" step="0.01" min="0" value={pkg.decValue} readOnly={hasItems} className={`pl-9 ${hasItems ? "bg-muted" : ""}`} onChange={(e) => updatePackage(pkg.id, "decValue", parseFloat(e.target.value) || 0)} />
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                            {(["length", "width", "height"] as const).map((dim) => (
                              <div key={dim}>
                                <Label className="mb-1.5 block text-xs font-medium capitalize">{dim} ({dimUnit})</Label>
                                <Input type="number" min="0" value={pkg[dim]} onChange={(e) => updatePackage(pkg.id, dim, parseFloat(e.target.value) || 0)} />
                              </div>
                            ))}
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Unit</Label>
                              <Select value={dimUnit} onValueChange={(v) => setDimUnit(v as DimUnit)}>
                                <SelectTrigger className="w-full bg-card text-xs font-semibold"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="cm">cm</SelectItem><SelectItem value="in">Inches (in)</SelectItem>
                                  <SelectItem value="ft">Feet (ft)</SelectItem><SelectItem value="m">Meter (m)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Volumetric ({weightUnit})</Label>
                              <Input value={m.displayWeightVol.toFixed(2)} readOnly className="bg-muted tabular-nums" />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">CBM (m³)</Label>
                              <Input value={m.cbm.toFixed(4)} readOnly className="bg-muted tabular-nums" />
                            </div>
                          </div>

                          <div className="pt-2 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold">Item Description &amp; HS Code - Auto Calculates Declared Value</span>
                              <Button type="button" size="sm" onClick={() => addPackageItem(pkg.id)} className="h-7 text-xs font-bold gap-1 bg-blue-600 hover:bg-blue-700 text-white">
                                <Plus className="w-3 h-3" /> Add item
                              </Button>
                            </div>
                            <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[11px] font-semibold text-muted-foreground">
                              <div className="col-span-1 text-center">Qty</div><div className="col-span-3">Item Description</div>
                              <div className="col-span-2">HS Code</div><div className="col-span-2">Unit Value</div>
                              <div className="col-span-2 text-center">Currency</div><div className="col-span-1 text-right">Total</div><div className="col-span-1" />
                            </div>
                            {!hasItems && renderItemRow({
                              key: `${pkg.id}-default`, qty: pkg.itemQty ?? 1, description: pkg.packageDescription, hsCode: pkg.hsCode || "",
                              unitValue: fallbackUnit, lineTotal: pkg.decValue || 0,
                              onQty: (q) => setPackages((prev) => prev.map((p) => {
                                if (p.id !== pkg.id) return p;
                                const u = p.unitValue !== undefined ? p.unitValue : (p.itemQty ?? 1) > 0 ? (p.decValue || 0) / (p.itemQty ?? 1) : 0;
                                return { ...p, itemQty: q, decValue: Math.round(q * u * 100) / 100 };
                              })),
                              onDesc: (d) => updatePackage(pkg.id, "packageDescription", d),
                              onHs: (h) => updatePackage(pkg.id, "hsCode", h),
                              onUnit: (u) => setPackages((prev) => prev.map((p) => (p.id !== pkg.id ? p : { ...p, unitValue: u, decValue: Math.round(Math.max(1, p.itemQty ?? 1) * u * 100) / 100 }))),
                            })}
                            {(pkg.items || []).map((it) => renderItemRow({
                              key: it.id, qty: it.qty, description: it.description, hsCode: it.hsCode ?? pkg.hsCode ?? "",
                              unitValue: it.unitValue, lineTotal: (Number(it.qty) || 0) * (Number(it.unitValue) || 0),
                              onQty: (q) => updatePackageItem(pkg.id, it.id, "qty", q),
                              onDesc: (d) => updatePackageItem(pkg.id, it.id, "description", d),
                              onHs: (h) => updatePackageItem(pkg.id, it.id, "hsCode", h),
                              onUnit: (v) => updatePackageItem(pkg.id, it.id, "unitValue", v),
                              onRemove: () => removePackageItem(pkg.id, it.id),
                            }))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <div className="lg:col-span-4">
              <Card className="bg-card border border-border shadow-sm rounded-2xl">
                <CardContent className="p-3 sm:p-4 space-y-2.5 text-xs">
                  <h3 className="text-sm sm:text-base font-semibold">Summary</h3>
                  <div className="rounded-xl bg-muted/50 border border-border/70 p-2.5 space-y-0.5 text-[11px] text-muted-foreground">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-foreground/80">Configuration</p>
                    <p>Volumetric divisor: 5000 (L_cm × W_cm × H_cm) / 5000</p>
                    <p>CBM formula: (L_cm × W_cm × H_cm × Pcs) / 1,000,000</p>
                    <p>Units: {weightUnit === "kg" ? "Kilograms (kg)" : "Pounds (lbs)"} / {dimUnit}</p>
                    <p>Declared Currency: {declaredCurrency} ({currencySymbol.trim()})</p>
                  </div>
                  <div className="space-y-2">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-muted-foreground">Weight &amp; Volume Calculation</p>
                    <div className="flex justify-between"><span className="text-muted-foreground">Physical Weight:</span><span className="font-semibold tabular-nums">{totals.displayPhysicalWeight.toFixed(2)} {weightUnit}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Volumetric Weight:</span><span className="font-semibold tabular-nums">{totals.displayWeightVol.toFixed(2)} {weightUnit}</span></div>
                    <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 p-3 space-y-1.5 text-[11px]">
                      {packages.map((p, i) => {
                        const m = computeBoxMetrics(p, weightUnit, dimUnit);
                        return (
                          <div key={p.id} className="space-y-0.5">
                            <div className="flex justify-between font-medium"><span>Box {i + 1} ({p.length || 0}×{p.width || 0}×{p.height || 0} {dimUnit}):</span><span className="tabular-nums">{m.displayWeightVol.toFixed(2)} {weightUnit}</span></div>
                            <div className="flex justify-between text-muted-foreground"><span>CBM (×{p.amount || 1} pcs):</span><span className="tabular-nums">{m.cbm.toFixed(4)} m³</span></div>
                          </div>
                        );
                      })}
                      <div className="pt-1 border-t border-blue-200/70 dark:border-blue-800/50 flex justify-between font-semibold">
                        <span>Max (Physical vs Volumetric):</span><span className="tabular-nums">{totals.displayChargeableWeight.toFixed(2)} {weightUnit}</span>
                      </div>
                    </div>
                    <div className="flex justify-between pt-1 text-sm"><span className="font-semibold">Chargeable weight:</span><span className="font-bold text-blue-600 dark:text-sky-400 tabular-nums">{totals.displayChargeableWeight.toFixed(2)} {weightUnit}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Total CBM:</span><span className="font-semibold tabular-nums">{totals.cbm.toFixed(4)} m³</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Pieces:</span><span className="font-semibold tabular-nums">{totals.amount}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">Declared Value:</span><span className="font-bold text-emerald-600 tabular-nums">{currencySymbol}{totals.decValue.toFixed(2)} {declaredCurrency}</span></div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* STEP 3: Service Selection + Rate & Taxes */}
        {currentStep === 3 && (
          <>
            <Card className="bg-card border border-border shadow-sm mb-2">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2 mb-1.5"><FaTruck className="text-primary text-sm" /><span className="font-medium text-xs sm:text-sm">Shipping information:</span></div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  {renderSelect("Shipping Mode", "Select shipping mode", shippingModes, form.shippingMode, "shippingMode")}
                  {renderSelect("Incoterm", "Select incoterm", INCOTERM_OPTIONS, form.incoterm, "incoterm")}
                  {renderSelect("Type of Packaging", "Select packaging type", packagingTypes, form.packaging, "packaging")}
                  {renderSelect("Vendor", "Select vendor", vendors, form.vendor, "vendor")}
                  {renderSelect("Service Mode", "Select service mode", serviceModes, form.serviceMode, "serviceMode")}
                  {renderSelect("Status", "Select status", deliveryStatuses, form.deliveryStatus, "deliveryStatus")}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border border-border shadow-sm mb-2">
              <CardContent className="p-2.5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 mb-2">
                  <div className="flex items-center gap-2"><FaFileInvoice className="text-primary text-sm" /><span className="font-medium text-xs sm:text-sm">Rate &amp; Taxes information</span></div>
                  <div className="flex flex-wrap items-center gap-4 ml-0 sm:ml-auto">
                    <span className="flex items-center gap-2">
                      <Label htmlFor="cosPendingSwitch" className="text-xs font-medium text-amber-700 dark:text-amber-400">Vendor Cost Pending (Update Later)</Label>
                      <Switch
                        id="cosPendingSwitch"
                        checked={form.cosPending}
                        onCheckedChange={(c) => setForm((p) => ({ ...p, cosPending: !!c, ...(c ? { cos: "0", vendorPrice: "0" } : {}) }))}
                        className="data-[state=checked]:bg-amber-500 data-[state=checked]:border-amber-500"
                      />
                    </span>
                    <span className="flex items-center gap-2">
                      <Label className="mr-1 text-xs font-medium">Manual Rate</Label>
                      <Switch checked={form.manualRate} onCheckedChange={(c) => { setForm((p) => ({ ...p, manualRate: !!c })); if (!c) void calculateRate(); }} className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600" />
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {RATE_FIELDS.filter((f) => !f.manualOnly || form.manualRate || form.cosPending).map((f) => {
                    const isCosField = f.name === "cos";
                    const disabled = Boolean(f.readOnly || (isCosField && form.cosPending));
                    return (
                      <div key={f.name}>
                        <Label className="mb-1 block text-xs">
                          {f.label} {f.suffix && <span className="text-[11px] text-gray-500">{f.suffix}</span>}
                          {isCosField && form.cosPending && <span className="ml-1 text-[10px] font-semibold text-amber-600">(Pending)</span>}
                        </Label>
                        <Input
                          name={f.name}
                          type={f.type}
                          step={f.step}
                          value={isCosField && form.cosPending ? "0" : String(form[f.name] ?? "")}
                          placeholder={f.placeholder}
                          readOnly={disabled}
                          disabled={disabled}
                          className={`w-full h-8 text-sm ${disabled ? "bg-gray-50 dark:bg-zinc-800/50 cursor-not-allowed" : ""}`}
                          onChange={disabled ? undefined : handleChange}
                        />
                      </div>
                    );
                  })}
                  <div>
                    <Label className="mb-1 block text-xs">Payment Option</Label>
                    <Select value={form.paymentOption || "Manual"} onValueChange={(v) => handleSelect("paymentOption", v)}>
                      <SelectTrigger className="w-full h-8 text-sm"><SelectValue placeholder="Select payment option" /></SelectTrigger>
                      <SelectContent>{PAYMENT_OPTIONS.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                {form.cosPending && (
                  <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <strong>Pending Vendor Cost (Option A):</strong> The vendor bill will be saved as <span className="font-semibold">Pending Cost</span> with <span className="font-semibold">0</span> posted to vendor payable and excluded from Auto-Pay until you confirm the actual CoS in <span className="font-semibold">Accounting Health</span>.
                  </div>
                )}
                {!form.cosPending && Number(form.cos) > 0 && (() => {
                  const estPrice = Number(form.price) || 0;
                  const estFuel = Number(form.fuelSurcharge) || 0;
                  const estDisc = estPrice * ((Number(form.discount) || 0) / 100);
                  const estCustomerTotal = Math.round(estPrice + estFuel - estDisc);
                  if (estCustomerTotal > 0 && Number(form.cos) >= estCustomerTotal) {
                    return (
                      <div className="mt-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-300">
                        <strong>Check Vendor Cost (CoS):</strong> Entered CoS (<span className="font-semibold tabular-nums">PKR {Number(form.cos).toLocaleString()}</span>) is equal to or higher than the customer total (<span className="font-semibold tabular-nums">PKR {estCustomerTotal.toLocaleString()}</span>). If you don&apos;t know the real vendor cost yet, turn on <strong>Vendor Cost Pending</strong> above.
                      </div>
                    );
                  }
                  return null;
                })()}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 mt-2.5 pt-2.5 border-t border-border">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <span><span className="font-medium">Subtotal</span> <span className="text-green-600 font-semibold tabular-nums">PKR {calculatedValues.subtotal > 0 ? calculatedValues.subtotal.toFixed(2) : "0.00"}</span></span>
                    <span><span className="font-medium">TOTAL</span> <span className="text-green-600 font-semibold tabular-nums">PKR {calculatedValues.total > 0 ? calculatedValues.total.toFixed(2) : "0.00"}</span></span>
                  </div>
                  <Button type="button" className="bg-blue-500 hover:bg-blue-600 h-8 text-xs w-full sm:w-auto" onClick={() => void calculateRate()}>Price list calculation</Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {/* STEP 4: Review & Confirm */}
        {currentStep === 4 && (
          <>
            <Card className="bg-white dark:bg-background border border-border shadow-sm mb-2">
              <CardContent className="p-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {[
                  { label: "Branch", field: "agency" as const, options: agencies, ph: "Select branch" },
                  { label: "Office of Origin", field: "office" as const, options: offices, ph: "Select office" },
                ].map((sel) => (
                  <div key={sel.field} className="flex flex-col gap-1.5">
                    <Label className="text-xs font-medium">{sel.label}</Label>
                    <Select onValueChange={(v) => handleSelect(sel.field, v)} value={form[sel.field] || undefined} key={form[sel.field] || `${sel.field}-empty`}>
                      <SelectTrigger className="bg-muted w-full"><SelectValue placeholder={sel.ph} /></SelectTrigger>
                      <SelectContent>{sel.options.map((i) => <SelectItem key={i.id} value={i.code || i.id}>{i.code || i.id}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                ))}
                <div className="flex flex-col gap-1.5"><Label className="text-xs font-medium">Shipment Date</Label><Input id="shipmentDate" name="shipmentDate" type="datetime-local" ref={shipmentDateRef} value={form.shipmentDate} onChange={handleChange} required className="bg-muted" /></div>
                <div className="flex flex-col gap-1.5"><Label className="text-xs font-medium">Booking #</Label><Input id="invoiceNumber" name="invoiceNumber" value={form.invoiceNumber} readOnly className="bg-muted" placeholder="Auto-generated" /></div>
                <div className="flex flex-col gap-1.5"><Label className="text-xs font-medium">Reference #</Label><Input id="referenceNumber" name="referenceNumber" value={form.referenceNumber} onChange={handleChange} className="bg-muted" placeholder="Enter reference" /></div>
                <div className="flex flex-col gap-1.5"><Label className="text-xs font-medium">Tracking #</Label><Input id="trackingId" name="trackingId" value={form.trackingId} onChange={handleChange} required className="bg-muted" placeholder="Enter tracking" /></div>
              </CardContent>
            </Card>

            <Card className="bg-card border border-border shadow-sm mb-2">
              <CardContent className="p-2.5 sm:p-3 space-y-2">
                <div className="flex items-center gap-2 border-b border-border pb-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  <div>
                    <h2 className="text-sm font-semibold">Review &amp; Confirm Shipment</h2>
                    <p className="text-[11px] text-muted-foreground">Verify origin, destination, package details, service mode, and pricing before saving.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 text-xs">
                  {[
                    { title: "Origin (Sender)", cls: "text-blue-600", name: form.senderName, addr: form.senderAddress, p: selectedSender },
                    { title: "Destination (Recipient)", cls: "text-purple-600", name: form.recipientName, addr: form.recipientAddress, p: selectedRecipient },
                  ].map((b) => (
                    <div key={b.title} className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                      <p className={`text-xs font-bold uppercase tracking-wider ${b.cls}`}>{b.title}</p>
                      <p className="font-semibold">{b.name || "—"}</p>
                      <p className="text-muted-foreground">{b.addr || "—"}</p>
                      <p className="text-muted-foreground">{[b.p?.City, b.p?.State, b.p?.Country].filter(Boolean).join(", ") || "—"}</p>
                    </div>
                  ))}
                  <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Booking &amp; Service</p>
                    <p><span className="text-muted-foreground">Booking #:</span> <span className="font-semibold">{form.invoiceNumber || "Auto-generated"}</span></p>
                    <p><span className="text-muted-foreground">Reference #:</span> <span className="font-semibold">{form.referenceNumber || "—"}</span></p>
                    <p><span className="text-muted-foreground">Tracking #:</span> <span className="font-semibold">{form.trackingId || "—"}</span></p>
                    <p><span className="text-muted-foreground">Mode &amp; Term:</span> <span className="font-semibold">{form.shippingMode || "—"} · {form.incoterm || "DDP"}</span></p>
                    <p><span className="text-muted-foreground">Vendor / Service:</span> <span className="font-semibold">{[form.vendor, form.serviceMode, form.packaging].filter(Boolean).join(" · ") || "—"}</span></p>
                  </div>
                  <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Packages &amp; Pricing</p>
                    <p><span className="text-muted-foreground">Packages:</span> <span className="font-semibold">{totals.amount} pcs · {totals.weight} kg (Vol: {totals.weightVol} kg)</span></p>
                    <p><span className="text-muted-foreground">Price:</span> <span className="font-semibold">PKR {Number(form.price || 0).toLocaleString()}</span></p>
                    <p><span className="text-muted-foreground">Vendor Cost (CoS):</span> {form.cosPending ? <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 text-[10px] font-semibold">Pending (Update Later)</span> : <span className="font-semibold">PKR {Number(form.cos || 0).toLocaleString()}</span>}</p>
                    <p><span className="text-muted-foreground">Discount / Fuel / Profit:</span> <span className="font-semibold">{form.discount || 0}% · PKR {form.fuelSurcharge || 0} · {form.profitPercentage || 0}%</span></p>
                    <p><span className="text-muted-foreground">Payment Option:</span> <span className="font-semibold">{form.paymentOption || "Manual"}</span></p>
                    <p className="pt-0.5 text-sm sm:text-base font-bold text-emerald-600">TOTAL: PKR {(calculatedValues.total > 0 ? calculatedValues.total : Number(form.price || 0)).toLocaleString()}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        <div className="flex items-center justify-between gap-3 pt-1.5 pb-0.5">
          <Button type="button" variant="outline" onClick={() => { if (currentStep === 1) router.push("/dashboard/shipments"); else setCurrentStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s)); }} className="h-8 text-xs gap-1.5">
            <ChevronLeft className="w-3.5 h-3.5" /> {currentStep === 1 ? "Back to Shipments" : "Back"}
          </Button>
          {currentStep < 4 ? (
            <Button key="wizard-next-btn" type="button" onClick={(e) => { e.preventDefault(); handleNextStep(); }} className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
              Next Step <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          ) : (
            <Button key="wizard-submit-btn" type="submit" disabled={isSubmitting} className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> {isSubmitting ? "Saving..." : editId ? "Update Shipment" : "Save Shipment"}
            </Button>
          )}
        </div>
      </form>
      <BulkUploadModal isOpen={showBulkUpload} onClose={() => setShowBulkUpload(false)} />
    </div>
  );
}

export default function AddShipmentPage() {
  return (
    <Suspense fallback={<DashboardLoading variant="cards" cards={2} />}>
      <AddShipmentContent />
    </Suspense>
  );
}
