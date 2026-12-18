"use client";

import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import RemoteAreaLookupContent from "@/components/RemoteAreaLookupContent";

export default function RemoteAreaLookupPage() {
  const router = useRouter();

  return (
    <div className="p-4 sm:p-6 lg:p-8 xl:p-10 w-full bg-gray-50 dark:bg-black min-h-screen">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-5xl mx-auto space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <Button
            variant="outline"
            onClick={() => router.back()}
            className="flex items-center gap-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </Button>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 dark:text-white">
            Remote Area Lookup
          </h1>
          <div className="w-[76px] hidden sm:block" aria-hidden />
        </div>

        <RemoteAreaLookupContent />
      </motion.div>
    </div>
  );
}
