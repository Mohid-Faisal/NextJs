"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import RemoteAreaLookupContent from "@/components/RemoteAreaLookupContent";

function ToolsDisabledPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
        404 Page not found
      </h1>
    </div>
  );
}

export default function RemoteAreaLookupPage() {
  const [disabled, setDisabled] = useState(false);

  useEffect(() => {
    const loadFlag = async () => {
      try {
        const res = await fetch("/api/public-tools", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setDisabled(!!data?.disabled);
      } catch (e) {
        console.error("Failed to load public tools flag", e);
      }
    };
    loadFlag();
  }, []);

  if (disabled) {
    return <ToolsDisabledPage />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-7xl mx-auto flex gap-6">
        <div className="flex-1 min-w-0 flex justify-end">
          <nav className="mb-4 text-sm text-slate-500 text-right shrink-0">
            <Link href="/" className="hover:text-sky-500">
              Home
            </Link>
            <span className="mx-2">›</span>
            <Link href="/tools" className="hover:text-sky-500">
              Tools
            </Link>
            <span className="mx-2">›</span>
            <span className="text-sky-500 font-medium">
              Remote area lookup
            </span>
          </nav>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-4xl shrink-0"
        >
          <div className="text-center mb-8">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-tight">
              <span className="bg-linear-to-r from-sky-400 to-blue-500 bg-clip-text text-transparent">
                Remote area
              </span>{" "}
              <span className="text-slate-800">lookup</span>
            </h1>
            <p className="text-slate-500 mt-3 text-base sm:text-lg max-w-2xl mx-auto">
              Check if a location is a remote area by selecting a country and entering a city or postal code.
            </p>
          </div>

          <RemoteAreaLookupContent publicView />
        </motion.div>
        <div className="flex-1 min-w-0 hidden lg:block" aria-hidden />
      </div>
    </div>
  );
}
