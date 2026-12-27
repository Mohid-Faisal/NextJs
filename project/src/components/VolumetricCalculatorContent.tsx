"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Box,
  Calculator,
  Check,
  Copy,
  Download,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  calculateReverseDivisor,
  calculateShipmentWeights,
  escapeCsvCell,
  kgToLb,
  RATIO_PRESETS,
  type DimensionUnit,
  type PackageLineInput,
  type RatioPresetId,
  type RoundingMode,
  type WeightUnit,
} from "@/lib/tools/volumetricCalculator";

const CURRENCIES = ["USD", "PKR", "EUR", "GBP", "AED", "SAR"];

const QUICK_TEMPLATES: Array<{
  name: string;
  pkg: Omit<PackageLineInput, "id">;
  dimUnit: DimensionUnit;
  weightUnit: WeightUnit;
}> = [
  {
    name: "Document Flyer",
    pkg: { label: "Flyer", qty: 1, length: 35, width: 25, height: 3, actualWeight: 0.5 },
    dimUnit: "cm",
    weightUnit: "kg",
  },
  {
    name: "Standard Box",
    pkg: { label: "Standard Box", qty: 1, length: 40, width: 30, height: 30, actualWeight: 5 },
    dimUnit: "cm",
    weightUnit: "kg",
  },
  {
    name: "Export Carton",
    pkg: { label: "Export Carton", qty: 2, length: 60, width: 40, height: 40, actualWeight: 12 },
    dimUnit: "cm",
    weightUnit: "kg",
  },
  {
    name: "Euro Pallet",
    pkg: { label: "Euro Pallet", qty: 1, length: 120, width: 80, height: 150, actualWeight: 180 },
    dimUnit: "cm",
    weightUnit: "kg",
  },
];

let lineSeq = 1;
const nextId = () => `pkg-${Date.now()}-${lineSeq++}`;

const createEmptyLine = (label = "Package 1"): PackageLineInput => ({
  id: nextId(),
  label,
  qty: 1,
  length: 0,
  width: 0,
  height: 0,
  actualWeight: 0,
});

const fmt = (n: number, maxFrac = 2) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  });

export default function VolumetricCalculatorContent() {
  const [dimUnit, setDimUnit] = useState<DimensionUnit>("cm");
  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [presetId, setPresetId] = useState<RatioPresetId>("express_5000");
  const [customDivisor, setCustomDivisor] = useState("5000");
  const [rounding, setRounding] = useState<RoundingMode>("half_kg");
  const [currency, setCurrency] = useState("USD");
  const [ratePerKg, setRatePerKg] = useState("");
  const [packages, setPackages] = useState<PackageLineInput[]>([
    { id: "pkg-init-1", label: "Box 1", qty: 1, length: 40, width: 30, height: 30, actualWeight: 5 },
  ]);
  const [copied, setCopied] = useState(false);

  // Reverse ratio helper state
  const [revL, setRevL] = useState("");
  const [revW, setRevW] = useState("");
  const [revH, setRevH] = useState("");
  const [revVolWt, setRevVolWt] = useState("");

  const activeDivisor = useMemo(() => {
    if (presetId === "custom") {
      const parsed = parseFloat(customDivisor);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000;
    }
    return RATIO_PRESETS.find((p) => p.id === presetId)?.divisorCm3PerKg ?? 5000;
  }, [presetId, customDivisor]);

  const result = useMemo(
    () =>
      calculateShipmentWeights({
        packages,
        dimUnit,
        weightUnit,
        divisorCm3PerKg: activeDivisor,
        rounding,
        ratePerKg: ratePerKg.trim() ? parseFloat(ratePerKg) : null,
        includeCustomComparison: presetId === "custom",
      }),
    [packages, dimUnit, weightUnit, activeDivisor, rounding, ratePerKg, presetId]
  );

  const reverseDivisor = useMemo(
    () =>
      calculateReverseDivisor({
        length: parseFloat(revL) || 0,
        width: parseFloat(revW) || 0,
        height: parseFloat(revH) || 0,
        dimUnit,
        volumetricWeight: parseFloat(revVolWt) || 0,
        weightUnit,
      }),
    [revL, revW, revH, revVolWt, dimUnit, weightUnit]
  );

  const updateLine = (
    id: string,
    field: keyof Omit<PackageLineInput, "id">,
    value: string
  ) => {
    setPackages((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              [field]: field === "label" ? value : value === "" ? 0 : Number(value),
            }
          : p
      )
    );
  };

  const addLine = () => {
    setPackages((prev) => [...prev, createEmptyLine(`Box ${prev.length + 1}`)]);
  };

  const duplicateLine = (row: PackageLineInput) => {
    setPackages((prev) => [...prev, { ...row, id: nextId(), label: `${row.label} (Copy)` }]);
  };

  const removeLine = (id: string) => {
    setPackages((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  };

  const applyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    setDimUnit(tpl.dimUnit);
    setWeightUnit(tpl.weightUnit);
    setPackages([{ id: nextId(), ...tpl.pkg }]);
    toast.success(`Loaded "${tpl.name}" preset`);
  };

  const handleReset = () => {
    setDimUnit("cm");
    setWeightUnit("kg");
    setPresetId("express_5000");
    setCustomDivisor("5000");
    setRounding("half_kg");
    setRatePerKg("");
    setPackages([createEmptyLine("Box 1")]);
    setRevL("");
    setRevW("");
    setRevH("");
    setRevVolWt("");
  };

  const handleCopySummary = async () => {
    const linesText = result.lines
      .map(
        (l) =>
          `- ${l.label} (x${l.qty}): ${l.lengthCm}×${l.widthCm}×${l.heightCm} cm | Act ${l.totalActualKg} kg | Vol ${l.totalVolKg} kg | Chg ${l.billedChargeableKg} kg`
      )
      .join("\n");
    const costLine = result.costEstimate
      ? `\nEstimated Cost (${currency} ${result.costEstimate.ratePerKg}/kg): ${currency} ${fmt(result.costEstimate.chargeableCost)} (Actual basis: ${currency} ${fmt(result.costEstimate.actualCost)})`
      : "";
    const text = [
      `Chargeable & Volumetric Weight Quote (1:${result.divisor}, Rounding: ${rounding})`,
      `Total Pieces: ${result.totalPieces}`,
      `Actual Weight: ${fmt(result.totalActualKg)} kg (${fmt(kgToLb(result.totalActualKg))} lb)`,
      `Volumetric Weight: ${fmt(result.totalVolKg)} kg (${fmt(kgToLb(result.totalVolKg))} lb)`,
      `Total Volume: ${fmt(result.totalCbm, 4)} CBM (${fmt(result.totalCft)} ft³)`,
      `Chargeable Weight: ${fmt(result.billedChargeableKg)} kg (${result.billedBasis.toUpperCase()})`,
      `Density: ${fmt(result.densityKgPerCbm)} kg/CBM (${result.densityClass})`,
      costLine,
      linesText ? `\nManifest:\n${linesText}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Quote summary copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Failed to copy summary");
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Label",
      "Qty",
      "Length (cm)",
      "Width (cm)",
      "Height (cm)",
      "Volume (cm3)",
      "CBM",
      "Actual Wt (kg)",
      "Volumetric Wt (kg)",
      "Chargeable Wt (kg)",
      "Billed Basis",
      "Alerts",
    ].join(",");
    const rows = result.lines.map((l) =>
      [
        l.label,
        l.qty,
        l.lengthCm,
        l.widthCm,
        l.heightCm,
        l.totalVolumeCm3,
        l.totalCbm,
        l.totalActualKg,
        l.totalVolKg,
        l.billedChargeableKg,
        l.billedBasis,
        l.alerts.join("; "),
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const totalRow = [
      "TOTAL",
      result.totalPieces,
      "",
      "",
      "",
      result.totalVolumeCm3,
      result.totalCbm,
      result.totalActualKg,
      result.totalVolKg,
      result.billedChargeableKg,
      result.billedBasis,
      `Ratio 1:${result.divisor}`,
    ]
      .map(escapeCsvCell)
      .join(",");

    const csv = [header, ...rows, totalRow].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `volumetric-chargeable-weight-${result.divisor}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Manifest exported as CSV");
  };

  const maxBar = Math.max(result.totalActualKg, result.totalVolKg, result.billedChargeableKg, 1);
  const actualPct = Math.min(100, (result.totalActualKg / maxBar) * 100);
  const volPct = Math.min(100, (result.totalVolKg / maxBar) * 100);

  return (
    <div className="space-y-4">
      {/* Configuration Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 flex items-center justify-center text-[#0057FF] shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Ratio, Units &amp; Billing Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose a carrier volumetric ratio, measurement units, and rounding step.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Quick Presets:
            </span>
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 hover:bg-blue-50 hover:text-[#0057FF] text-slate-600 dark:bg-slate-800 dark:text-slate-300 transition-colors cursor-pointer"
              >
                {tpl.name}
              </button>
            ))}
          </div>
        </div>

        {/* Volumetric Ratio Preset Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {RATIO_PRESETS.map((preset) => {
            const active = presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? "bg-blue-50 border-[#0057FF] ring-1 ring-[#0057FF]/30 dark:bg-blue-950/30"
                    : "bg-slate-50/70 border-slate-200 hover:border-blue-300 dark:bg-slate-800/40 dark:border-slate-700"
                }`}
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                  {preset.shortLabel}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">{preset.imperialHint}</p>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setPresetId("custom")}
            className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
              presetId === "custom"
                ? "bg-indigo-50 border-indigo-600 ring-1 ring-indigo-600/30 dark:bg-indigo-950/30"
                : "bg-slate-50/70 border-slate-200 hover:border-indigo-300 dark:bg-slate-800/40 dark:border-slate-700"
            }`}
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
              Custom Ratio
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">1 : {activeDivisor}</p>
          </button>
        </div>

        {/* Controls row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-end">
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              Dimension Unit
            </Label>
            <Select value={dimUnit} onValueChange={(v) => setDimUnit(v as DimensionUnit)}>
              <SelectTrigger className="h-9 text-xs rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cm">Centimeters (cm)</SelectItem>
                <SelectItem value="in">Inches (in)</SelectItem>
                <SelectItem value="mm">Millimeters (mm)</SelectItem>
                <SelectItem value="m">Meters (m)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              Weight Unit
            </Label>
            <Select value={weightUnit} onValueChange={(v) => setWeightUnit(v as WeightUnit)}>
              <SelectTrigger className="h-9 text-xs rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="kg">Kilograms (kg)</SelectItem>
                <SelectItem value="lb">Pounds (lb)</SelectItem>
                <SelectItem value="g">Grams (g)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              Rounding Step
            </Label>
            <Select value={rounding} onValueChange={(v) => setRounding(v as RoundingMode)}>
              <SelectTrigger className="h-9 text-xs rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Exact (no rounding)</SelectItem>
                <SelectItem value="half_kg">0.5 kg step (Express)</SelectItem>
                <SelectItem value="one_kg">1.0 kg step (Air/Ceil)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {presetId === "custom" ? (
            <div>
              <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                Divisor (cm³/kg)
              </Label>
              <Input
                type="number"
                min="100"
                step="100"
                value={customDivisor}
                onChange={(e) => setCustomDivisor(e.target.value)}
                className="h-9 text-xs font-mono rounded-lg"
              />
            </div>
          ) : (
            <div>
              <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
                Active Divisor
              </Label>
              <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                1 : {activeDivisor.toLocaleString()}
              </div>
            </div>
          )}

          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 block">
              Rate / kg (optional)
            </Label>
            <div className="flex gap-1.5">
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger className="h-9 w-[72px] text-[11px] rounded-lg px-2 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={ratePerKg}
                onChange={(e) => setRatePerKg(e.target.value)}
                className="h-9 text-xs rounded-lg"
              />
            </div>
          </div>

          <div className="flex gap-1.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              className="h-9 flex-1 text-xs font-semibold rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              Reset
            </Button>
          </div>
        </div>
      </div>

      {/* Multi-Package Manifest */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0057FF]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Package Manifest ({result.totalPieces} {result.totalPieces === 1 ? "piece" : "pieces"})
            </h3>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={addLine}
            className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#0057FF] hover:bg-[#0046D5] text-white gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Package
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2 min-w-[130px]">Description</th>
                <th className="px-2 py-2 w-[68px]">Qty</th>
                <th className="px-2 py-2 w-[82px]">L ({dimUnit})</th>
                <th className="px-2 py-2 w-[82px]">W ({dimUnit})</th>
                <th className="px-2 py-2 w-[82px]">H ({dimUnit})</th>
                <th className="px-2 py-2 w-[96px]">Wt ({weightUnit})</th>
                <th className="px-2 py-2 text-right whitespace-nowrap">Vol Wt (kg)</th>
                <th className="px-2 py-2 text-right whitespace-nowrap">Chargeable</th>
                <th className="px-3 py-2 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {packages.map((pkg) => {
                const computed = result.lines.find((l) => l.id === pkg.id);
                return (
                  <tr key={pkg.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                    <td className="px-3 py-2">
                      <Input
                        value={pkg.label}
                        onChange={(e) => updateLine(pkg.id, "label", e.target.value)}
                        className="h-8 text-xs rounded-lg"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        value={pkg.qty || ""}
                        onChange={(e) => updateLine(pkg.id, "qty", e.target.value)}
                        className="h-8 text-xs text-center rounded-lg tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={pkg.length || ""}
                        onChange={(e) => updateLine(pkg.id, "length", e.target.value)}
                        className="h-8 text-xs text-center rounded-lg tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={pkg.width || ""}
                        onChange={(e) => updateLine(pkg.id, "width", e.target.value)}
                        className="h-8 text-xs text-center rounded-lg tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={pkg.height || ""}
                        onChange={(e) => updateLine(pkg.id, "height", e.target.value)}
                        className="h-8 text-xs text-center rounded-lg tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.1"
                        value={pkg.actualWeight || ""}
                        onChange={(e) => updateLine(pkg.id, "actualWeight", e.target.value)}
                        className="h-8 text-xs text-center rounded-lg tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                      {computed ? `${fmt(computed.totalVolKg)} kg` : "—"}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {computed ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {fmt(computed.billedChargeableKg)} kg
                          </span>
                          <Badge
                            variant="outline"
                            className={`text-[9px] px-1.5 py-0 ${
                              computed.billedBasis === "volumetric"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {computed.billedBasis === "volumetric" ? "VOL" : "ACT"}
                          </Badge>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => duplicateLine(pkg)}
                          title="Duplicate row"
                          className="p-1.5 rounded-md text-slate-400 hover:text-[#0057FF] hover:bg-blue-50 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLine(pkg.id)}
                          disabled={packages.length <= 1}
                          title="Remove row"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Alerts */}
      {result.totalAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="font-bold">Handling Notices:</span>
          {result.totalAlerts.map((alert) => (
            <span
              key={alert}
              className="px-2 py-0.5 rounded-full bg-white/80 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold"
            >
              {alert}
            </span>
          ))}
        </div>
      )}

      {/* Results Hero + KPI Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div
          className={`lg:col-span-5 rounded-2xl border-2 p-5 flex flex-col justify-between gap-3 ${
            result.billedBasis === "volumetric"
              ? "bg-sky-50/80 border-sky-300 dark:bg-sky-950/30 dark:border-sky-800"
              : "bg-emerald-50/80 border-emerald-300 dark:bg-emerald-950/30 dark:border-emerald-800"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Billable Chargeable Weight
              </p>
              <p
                className={`text-4xl font-black tabular-nums mt-1 ${
                  result.billedBasis === "volumetric"
                    ? "text-[#0057FF] dark:text-sky-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {fmt(result.billedChargeableKg)}{" "}
                <span className="text-lg font-bold">kg</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                {fmt(kgToLb(result.billedChargeableKg))} lb · Exact:{" "}
                {fmt(result.rawChargeableKg)} kg
              </p>
            </div>
            <Badge
              variant="outline"
              className="bg-white/90 dark:bg-slate-900 font-bold text-[10px] shrink-0"
            >
              {result.billedBasis === "volumetric"
                ? "Billed on Volumetric"
                : result.billedBasis === "equal"
                  ? "Equal Wt"
                  : "Billed on Actual"}
            </Badge>
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="space-y-1">
              <div className="flex justify-between font-semibold">
                <span className="text-slate-600 dark:text-slate-300">Actual</span>
                <span className="tabular-nums">{fmt(result.totalActualKg)} kg</span>
              </div>
              <div className="h-2 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${actualPct}%` }}
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-semibold">
                <span className="text-slate-600 dark:text-slate-300">
                  Volumetric (1:{result.divisor})
                </span>
                <span className="tabular-nums">{fmt(result.totalVolKg)} kg</span>
              </div>
              <div className="h-2 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0057FF] transition-all duration-300"
                  style={{ width: `${volPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1 print:hidden">
            <Button
              type="button"
              size="sm"
              onClick={() => void handleCopySummary()}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-950 gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy Quote"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Scale className="w-3.5 h-3.5 text-emerald-600" /> Total Actual Weight
            </p>
            <p className="text-2xl font-black tabular-nums text-slate-900 dark:text-white mt-1">
              {fmt(result.totalActualKg)} <span className="text-sm font-normal">kg</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {fmt(kgToLb(result.totalActualKg))} lb
            </p>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Box className="w-3.5 h-3.5 text-[#0057FF]" /> Volumetric Weight
            </p>
            <p className="text-2xl font-black tabular-nums text-slate-900 dark:text-white mt-1">
              {fmt(result.totalVolKg)} <span className="text-sm font-normal">kg</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              Ratio: {fmt(result.dimFactorRatio)}× actual
            </p>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Total Cubic Volume
            </p>
            <p className="text-2xl font-black tabular-nums text-slate-900 dark:text-white mt-1">
              {fmt(result.totalCbm, 4)} <span className="text-sm font-normal">CBM</span>
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {fmt(result.totalCft)} ft³ · {fmt(result.totalVolumeCm3)} cm³
            </p>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Cargo Density
            </p>
            <p className="text-2xl font-black tabular-nums text-slate-900 dark:text-white mt-1">
              {fmt(result.densityKgPerCbm)} <span className="text-sm font-normal">kg/m³</span>
            </p>
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {result.densityClass}
            </p>
          </div>

          {result.costEstimate && (
            <div className="col-span-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                  Estimated Freight Cost ({currency} {result.costEstimate.ratePerKg}/kg)
                </p>
                <p className="text-xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {currency} {fmt(result.costEstimate.chargeableCost)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-slate-600 dark:text-slate-300">
                  Actual basis: <strong>{currency} {fmt(result.costEstimate.actualCost)}</strong>
                </p>
                <p
                  className={
                    result.costEstimate.surchargeImpact > 0
                      ? "text-amber-700 dark:text-amber-400 font-bold"
                      : "text-emerald-700 dark:text-emerald-400 font-bold"
                  }
                >
                  {result.costEstimate.surchargeImpact > 0
                    ? `Volumetric impact: +${currency} ${fmt(result.costEstimate.surchargeImpact)} (+${result.costEstimate.surchargePct}%)`
                    : "No dimensional weight surcharge"}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mode Comparison + Reverse Ratio Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              All-Mode Carrier Ratio Comparison
            </h3>
            <p className="text-[11px] text-slate-500">
              Compare how Express, Air IATA, Ground, and Sea LCL bill this exact shipment.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3.5 py-2">Shipping Mode</th>
                  <th className="px-3 py-2 text-right">Ratio</th>
                  <th className="px-3 py-2 text-right">Vol Wt</th>
                  <th className="px-3 py-2 text-right">Chargeable</th>
                  <th className="px-3 py-2">Basis</th>
                  {result.costEstimate && (
                    <th className="px-3.5 py-2 text-right">Est. Cost</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {result.comparisons.map((cmp) => {
                  const isActive = cmp.divisor === activeDivisor;
                  return (
                    <tr
                      key={cmp.id}
                      onClick={() => {
                        if (cmp.id !== "custom") setPresetId(cmp.id as RatioPresetId);
                      }}
                      className={`transition-colors ${cmp.id !== "custom" ? "cursor-pointer" : ""} ${
                        isActive
                          ? "bg-blue-50/70 dark:bg-blue-950/30 font-semibold"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      <td className="px-3.5 py-2 text-slate-900 dark:text-white">
                        {cmp.label}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        1:{cmp.divisor}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(cmp.volKg)} kg</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold text-[#0057FF]">
                        {fmt(cmp.chargeableKg)} kg
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant="outline"
                          className={`text-[9px] px-1.5 py-0 ${
                            cmp.billedBasis === "volumetric"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {cmp.billedBasis}
                        </Badge>
                      </td>
                      {result.costEstimate && (
                        <td className="px-3.5 py-2 text-right tabular-nums font-semibold">
                          {cmp.estimatedCost !== null
                            ? `${currency} ${fmt(cmp.estimatedCost)}`
                            : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-sm p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Reverse Ratio Finder
            </h3>
            <p className="text-[11px] text-slate-500">
              Know the dimensions and billed volumetric weight? Find the carrier&apos;s divisor factor.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-[10px] text-slate-500 mb-1 block">L ({dimUnit})</Label>
              <Input
                type="number"
                min="0"
                placeholder="60"
                value={revL}
                onChange={(e) => setRevL(e.target.value)}
                className="h-8 text-xs rounded-lg"
              />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500 mb-1 block">W ({dimUnit})</Label>
              <Input
                type="number"
                min="0"
                placeholder="40"
                value={revW}
                onChange={(e) => setRevW(e.target.value)}
                className="h-8 text-xs rounded-lg"
              />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500 mb-1 block">H ({dimUnit})</Label>
              <Input
                type="number"
                min="0"
                placeholder="40"
                value={revH}
                onChange={(e) => setRevH(e.target.value)}
                className="h-8 text-xs rounded-lg"
              />
            </div>
          </div>
          <div>
            <Label className="text-[10px] text-slate-500 mb-1 block">
              Charged Volumetric Weight ({weightUnit})
            </Label>
            <Input
              type="number"
              min="0"
              placeholder="16"
              value={revVolWt}
              onChange={(e) => setRevVolWt(e.target.value)}
              className="h-8 text-xs rounded-lg"
            />
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Implied Volumetric Ratio
            </span>
            <span className="font-mono text-base font-black text-[#0057FF]">
              {reverseDivisor ? `1 : ${reverseDivisor.toLocaleString()}` : "—"}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Formula: (L × W × H in cm) ÷ {activeDivisor.toLocaleString()} = Volumetric wt (kg).
            Chargeable = max(Actual, Volumetric).
          </p>
        </div>
      </div>
    </div>
  );
}
