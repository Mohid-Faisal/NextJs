"use client";

import { motion } from "framer-motion";
import HsCodeCheckerContent from "@/components/HsCodeCheckerContent";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

export default function HsCodeCheckerPage() {
  return (
    <PublicToolShell
      breadcrumbLabel="HS code checker"
      toolFlag="hsCode"
      layout="split"
      contentMaxWidth="max-w-4xl"
      wrapperClassName="min-h-screen bg-slate-50 flex flex-col items-center px-4 py-10 sm:py-16"
      breadcrumbClassName="mb-4 text-sm text-slate-500 text-right shrink-0"
    >
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}>
        <div className="text-center mb-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight">
            <span className="bg-linear-to-r from-[#0057FF] to-indigo-500 bg-clip-text text-transparent">
              HS code
            </span>{" "}
            <span className="text-slate-800">checker</span>
          </h1>
          <p className="text-slate-500 mt-3 text-base sm:text-lg max-w-2xl mx-auto">
            Look up harmonized customs tariff codes by product description, keyword, or category
            for faster international clearance.
          </p>
        </div>

        <HsCodeCheckerContent publicView />
      </motion.div>
    </PublicToolShell>
  );
}
