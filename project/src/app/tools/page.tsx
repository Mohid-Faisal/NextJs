"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicToolShell } from "@/components/shared/PublicToolShell";

const TOOL_LINKS = [
  { href: "/rate-calculator", label: "Rate calculator", key: "always" as const },
  { href: "/tracking", label: "Shipment tracking", key: "always" as const },
  { href: "/tools/volumetric-calculator", label: "Chargeable & volumetric calculator", key: "volumetric" as const },
  { href: "/tools/remote-area-lookup", label: "Remote area lookup", key: "remoteArea" as const },
  { href: "/tools/hs-code-checker", label: "HS code checker", key: "hsCode" as const },
];

export default function ToolsPage() {
  const [flags, setFlags] = useState({
    remoteAreaEnabled: true,
    hsCodeEnabled: true,
    volumetricEnabled: true,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/public-tools", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setFlags({
          remoteAreaEnabled: data.remoteAreaEnabled !== false,
          hsCodeEnabled: data.hsCodeEnabled !== false,
          volumetricEnabled: data.volumetricEnabled !== false,
        });
      })
      .catch(() => { /* ignore */ });
    return () => { active = false; };
  }, []);

  const visibleLinks = TOOL_LINKS.filter((t) => {
    if (t.key === "remoteArea") return flags.remoteAreaEnabled;
    if (t.key === "hsCode") return flags.hsCodeEnabled;
    if (t.key === "volumetric") return flags.volumetricEnabled;
    return true;
  });

  return (
    <PublicToolShell breadcrumbLabel="Tools" showToolsCrumb={false} containerClassName="max-w-5xl mx-auto" breadcrumbClassName="mb-6 text-sm text-slate-500">
      <div className="rounded-3xl bg-white shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-linear-to-r from-sky-600 to-blue-700 px-6 sm:px-10 py-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white mb-2">Tools</h1>
          <p className="text-sky-100 max-w-2xl text-sm sm:text-base">
            Find the right shipping and support tools to plan your deliveries, calculate costs, verify remote areas and check customs HS codes.
          </p>
        </div>
        <div className="px-6 sm:px-10 py-8 grid gap-8 lg:grid-cols-[2fr,1.3fr]">
          <div className="space-y-4 text-slate-700 text-sm sm:text-base leading-relaxed">
            <p>Use these online tools to prepare your parcels and shipments before booking. You can estimate delivery costs, calculate volumetric weight, check whether a postcode or town is considered remote, and look up HS customs tariff codes.</p>
            <p>You can then continue to our rate calculator or tracking pages to get quotes and follow your consignments.</p>
          </div>
          <div className="space-y-3">
            {visibleLinks.map((tool) => (
              <Link key={tool.href} href={tool.href} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-800 hover:bg-sky-50 hover:border-sky-200 hover:text-sky-700 transition-colors">
                <span>{tool.label}</span><ArrowRight className="w-4 h-4 text-sky-500" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </PublicToolShell>
  );
}
