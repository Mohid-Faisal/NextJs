"use client";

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
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-center text-gray-800 dark:text-white">
          Remote Area Lookup
        </h1>

        <RemoteAreaLookupContent onBack={() => router.back()} />
      </motion.div>
    </div>
  );
}
