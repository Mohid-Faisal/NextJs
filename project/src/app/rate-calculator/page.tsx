"use client";

import RateCalculatorContent from "@/components/RateCalculatorContent";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

export default function RateCalculatorPage() {
  return (
    <PublicToolShell
      breadcrumbLabel="Rate calculator"
      wrapperClassName="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6 lg:px-8"
    >
      <RateCalculatorContent publicView />
    </PublicToolShell>
  );
}
