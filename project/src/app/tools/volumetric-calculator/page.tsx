"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import { Package, ArrowRight, Scale, Ruler } from "lucide-react";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

const INITIAL_DIMS = { length: "", width: "", height: "", actualWeight: "" };
const DIMENSION_FIELDS: { key: "length" | "width" | "height"; label: string }[] = [
  { key: "length", label: "Length" },
  { key: "width", label: "Width" },
  { key: "height", label: "Height" },
];

export default function VolumetricCalculatorPage() {
  const [dims, setDims] = useState(INITIAL_DIMS);
  const [result, setResult] = useState<{ volumeCm3: number; volumetricWeight: number; actualWeight: number; chargedWeight: number; useVolumetric: boolean } | null>(null);

  const updateField = (key: keyof typeof INITIAL_DIMS, value: string) => {
    setDims((prev) => ({ ...prev, [key]: value }));
    setResult(null);
  };

  const handleCalculate = () => {
    const l = parseFloat(dims.length) || 0;
    const w = parseFloat(dims.width) || 0;
    const h = parseFloat(dims.height) || 0;
    const aw = parseFloat(dims.actualWeight) || 0;
    if (l <= 0 || w <= 0 || h <= 0) return;
    const volumeCm3 = l * w * h;
    const volumetricWeight = volumeCm3 / 5000;
    const volumetricCeil = Math.ceil(volumetricWeight);
    setResult({ volumeCm3, volumetricWeight, actualWeight: aw, chargedWeight: Math.max(volumetricCeil, aw), useVolumetric: volumetricCeil > aw });
  };

  return (
    <PublicToolShell breadcrumbLabel="Parcel volume calculator" layout="split" contentMaxWidth="max-w-2xl" breadcrumbClassName="mb-4 text-sm text-slate-500 text-right shrink-0">
      <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}>
        <div className="text-center mb-10">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug">
            <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">Volumetric weight</span>
            <br /><span className="text-slate-800">calculator</span>
          </h1>
          <p className="text-slate-500 mt-3 text-base sm:text-lg max-w-lg mx-auto">
            Calculate the volumetric weight of your parcel to know the charged shipping weight
          </p>
        </div>

        <div className="rounded-2xl bg-slate-100 p-5 sm:p-7 space-y-5">
          <div>
            <Label className="text-xs font-bold tracking-wide text-slate-600 mb-2 block">Parcel dimensions (cm)</Label>
            <div className="grid grid-cols-3 gap-3">
              {DIMENSION_FIELDS.map(({ key, label }) => (
                <div key={key} className="space-y-1">
                  <Label className="text-[11px] text-slate-400">{label}</Label>
                  <Input type="number" min="0" step="0.1" placeholder="0" value={dims[key]} onChange={(e) => updateField(key, e.target.value)} className="h-[46px] bg-white border-slate-200 rounded-xl text-sm text-center" />
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold tracking-wide text-slate-600">Actual weight (kg)</Label>
            <Input type="number" min="0" step="0.1" placeholder="0" value={dims.actualWeight} onChange={(e) => updateField("actualWeight", e.target.value)} className="h-[46px] bg-white border-slate-200 rounded-xl text-sm" />
          </div>
          <div className="flex gap-3">
            <Button onClick={handleCalculate} className="flex-1 h-[46px] rounded-xl bg-linear-to-r from-sky-400 to-blue-500 hover:from-sky-500 hover:to-blue-600 text-white font-semibold text-sm">
              Calculate <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
            <Button onClick={() => { setDims(INITIAL_DIMS); setResult(null); }} variant="outline" className="h-[46px] rounded-xl border-slate-300 text-slate-600 text-sm px-6">
              Reset
            </Button>
          </div>
          <p className="text-xs text-slate-400 text-center">Formula: (Length &times; Width &times; Height) &divide; 5,000 = Volumetric weight (kg)</p>
        </div>

        <AnimatePresence mode="wait">
          {result && (
            <motion.div key="result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { icon: Ruler, label: "Volume", value: result.volumeCm3.toLocaleString(), unit: "cm³" },
                  { icon: Package, label: "Volumetric weight", value: result.volumetricWeight.toFixed(2), unit: "kg" },
                ].map(({ icon: Icon, label, value, unit }) => (
                  <div key={label} className="rounded-2xl bg-white border border-slate-200 p-5 text-center">
                    <Icon className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{label}</p>
                    <p className="text-xl font-bold text-slate-800 mt-1">{value} <span className="text-sm font-normal text-slate-400">{unit}</span></p>
                  </div>
                ))}
              </div>
              {result.actualWeight > 0 && (
                <div className="rounded-2xl bg-white border border-slate-200 p-5 text-center">
                  <Scale className="w-5 h-5 text-slate-400 mx-auto mb-2" />
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Actual weight</p>
                  <p className="text-xl font-bold text-slate-800 mt-1">{result.actualWeight.toFixed(2)} <span className="text-sm font-normal text-slate-400">kg</span></p>
                </div>
              )}
              <div className={`rounded-2xl p-6 text-center border-2 ${result.useVolumetric ? "bg-sky-50 border-sky-300" : "bg-emerald-50 border-emerald-300"}`}>
                <p className="text-[11px] font-bold uppercase tracking-wide mb-1 text-slate-500">Charged weight</p>
                <p className={`text-3xl font-extrabold ${result.useVolumetric ? "text-sky-600" : "text-emerald-600"}`}>
                  {result.chargedWeight.toFixed(2)} <span className="text-lg font-semibold">kg</span>
                </p>
                <p className="text-sm text-slate-500 mt-2">
                  {result.actualWeight > 0
                    ? result.useVolumetric
                      ? "Volumetric weight is greater than actual weight, so it will be used for billing."
                      : "Actual weight is greater than or equal to volumetric weight, so it will be used for billing."
                    : "Enter your actual weight above to compare with volumetric weight."}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </PublicToolShell>
  );
}
