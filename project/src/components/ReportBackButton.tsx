"use client";

import { BackButton } from "@/components/ui/back-close-button";

export function ReportBackButton({ fallbackHref = "/dashboard", className = "" }: { fallbackHref?: string; className?: string }) {
  return <BackButton fallbackHref={fallbackHref} variant="arrow" className={className} />;
}
