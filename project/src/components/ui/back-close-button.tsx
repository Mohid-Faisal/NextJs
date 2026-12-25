"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";

export function BackButton({
  fallbackHref = "/",
  variant = "close",
  className = "",
}: {
  fallbackHref?: string;
  variant?: "close" | "arrow";
  className?: string;
}) {
  const router = useRouter();
  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push(fallbackHref);
  };

  const isArrow = variant === "arrow";
  const baseCls = isArrow
    ? "w-9 h-9 rounded-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-slate-200 transition-all duration-150 active:scale-95 flex items-center justify-center shadow-xs shrink-0 cursor-pointer"
    : "w-10 h-10 rounded-full bg-white/80 dark:bg-white/10 backdrop-blur-md border border-slate-200/80 dark:border-white/20 hover:bg-white dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 transition-all duration-200 hover:scale-110 active:scale-90 flex items-center justify-center shadow-lg cursor-pointer";

  return (
    <button type="button" onClick={handleBack} aria-label={isArrow ? "Go back" : "Go back to previous page"} title="Go back" className={`${baseCls} ${className}`}>
      {isArrow ? <ArrowLeft className="h-4 w-4 stroke-[2.25]" /> : <X className="h-4 w-4 stroke-[2.25]" />}
    </button>
  );
}

export function BackCloseButton({ fallbackHref = "/", className = "" }: { fallbackHref?: string; className?: string }) {
  return <BackButton fallbackHref={fallbackHref} variant="close" className={className} />;
}
