"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * Circular back arrow button for report pages.
 * Navigates back when browser history exists, falling back to `fallbackHref`.
 */
export function ReportBackButton({
  fallbackHref = "/dashboard",
  className = "",
}: {
  fallbackHref?: string;
  className?: string;
}) {
  const router = useRouter();

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      aria-label="Go back"
      title="Go back"
      className={`w-9 h-9 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-95 flex items-center justify-center shadow-xs shrink-0 cursor-pointer ${className}`}
    >
      <ArrowLeft className="h-4 w-4 stroke-[2.25]" />
    </button>
  );
}
