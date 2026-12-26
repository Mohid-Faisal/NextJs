"use client";

import { motion } from "framer-motion";
import RemoteAreaLookupContent from "@/components/RemoteAreaLookupContent";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

export default function RemoteAreaLookupPage() {
  return (
    <PublicToolShell
      breadcrumbLabel="Remote area lookup"
      toolFlag="remoteArea"
      layout="split"
      contentMaxWidth="max-w-4xl"
      wrapperClassName="min-h-screen bg-slate-50 flex flex-col items-center px-4 py-10 sm:py-16"
      breadcrumbClassName="mb-4 text-sm text-slate-500 text-right shrink-0"
    >
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}>
        <div className="text-center mb-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight">
            <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">
              Remote area
            </span>{" "}
            <span className="text-slate-800">lookup</span>
          </h1>
          <p className="text-slate-500 mt-3 text-base sm:text-lg max-w-2xl mx-auto">
            Check if a location is a remote area by selecting a country and entering a city or postal
            code.
          </p>
        </div>

        <RemoteAreaLookupContent publicView />
      </motion.div>
    </PublicToolShell>
  );
}
