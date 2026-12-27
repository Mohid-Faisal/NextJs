"use client";

import { motion } from "framer-motion";
import VolumetricCalculatorContent from "@/components/VolumetricCalculatorContent";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

export default function VolumetricCalculatorPage() {
  return (
    <PublicToolShell
      breadcrumbLabel="Volumetric & chargeable calculator"
      toolFlag="volumetric"
      containerClassName="w-full max-w-6xl mx-auto"
      wrapperClassName="min-h-screen bg-slate-50 py-8 sm:py-10 px-4 sm:px-6 lg:px-8"
      breadcrumbClassName="mb-4 text-sm text-slate-500"
    >
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
        <div className="text-center mb-7">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight">
            <span className="bg-linear-to-r from-[#0057FF] to-sky-500 bg-clip-text text-transparent">
              Chargeable &amp; Volumetric
            </span>{" "}
            <span className="text-slate-800">Calculator</span>
          </h1>
          <p className="text-slate-500 mt-2 text-sm sm:text-base max-w-2xl mx-auto">
            All-in-one multi-package calculator with carrier dimensional ratios, CBM, unit
            conversions, rounding rules, mode comparisons, and cost impact analysis.
          </p>
        </div>

        <VolumetricCalculatorContent />
      </motion.div>
    </PublicToolShell>
  );
}
