"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, Columns3, Copy, Eye, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCustomerSegmentLabel, getListingDayInfo, getServiceModeLabel, type PublicInquiry } from "@/lib/marketplace/types";
import { ListingViewsBadge, MktPagination } from "./shared";

type ColumnKey = "reference" | "customer" | "route" | "mode" | "cargo" | "quotes" | "visibility" | "status";
type SortField = "createdAt" | "weightKg" | "quotes";

const ALL_COLUMNS: { key: ColumnKey; label: string; header: string; sort?: SortField }[] = [
  { key: "reference", label: "RFQ ID & Date", header: "RFQ ID", sort: "createdAt" },
  { key: "customer", label: "Customer & Segment", header: "Customer" },
  { key: "route", label: "Origin → Destination", header: "Route" },
  { key: "mode", label: "Mode & Incoterm", header: "Mode & Term" },
  { key: "cargo", label: "Weight / Chargeable / CBM", header: "Weight / CBM", sort: "weightKg" },
  { key: "quotes", label: "Quotes", header: "Quotes", sort: "quotes" },
  { key: "visibility", label: "Visibility & Expiry", header: "Visibility" },
  { key: "status", label: "Status", header: "Status" },
];

export default function MarketplaceRfqTable({
  inquiries, onSelectInquiry, onDuplicateInquiry, onUpdateStatus,
}: {
  inquiries: PublicInquiry[];
  onSelectInquiry: (inquiry: PublicInquiry) => void;
  onDuplicateInquiry: (inquiry: PublicInquiry) => void;
  onUpdateStatus: (inquiryId: number, status: "OPEN" | "CANCELLED") => void;
}) {
  const [sortBy, setSortBy] = useState<SortField>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>({
    reference: true, customer: true, route: true, mode: true, cargo: true, quotes: true, visibility: true, status: true,
  });

  const sorted = useMemo(() => {
    const list = [...inquiries];
    list.sort((a, b) => {
      const diff = sortBy === "createdAt"
        ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        : sortBy === "weightKg"
          ? (a.chargeableWeightKg ?? a.weightKg) - (b.chargeableWeightKg ?? b.weightKg)
          : a.quotes.length - b.quotes.length;
      return sortDir === "asc" ? diff : -diff;
    });
    return list;
  }, [inquiries, sortBy, sortDir]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(sorted.length / pageSize)));
  const paged = useMemo(() => sorted.slice((safePage - 1) * pageSize, safePage * pageSize), [sorted, safePage, pageSize]);

  const toggleSort = (field: SortField) => {
    if (sortBy === field) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortBy(field); setSortDir("desc"); }
  };

  return (
    <div className="rounded-2xl border border-blue-200/70 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xs overflow-hidden">
      <div className="px-4 py-3 border-b border-blue-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-[#F8FBFF] dark:bg-zinc-950/60">
        <div className="text-xs font-bold text-[#0B1F3A] dark:text-white">Enterprise RFQ Ledger ({sorted.length} records)</div>
        <div className="relative">
          <Button type="button" variant="outline" size="sm" onClick={() => setColMenuOpen((o) => !o)} className="h-8 rounded-lg text-xs font-semibold cursor-pointer">
            <Columns3 className="w-3.5 h-3.5 mr-1.5" />Columns
          </Button>
          {colMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-2.5 z-30 space-y-1.5">
              {ALL_COLUMNS.map((col) => (
                <label key={col.key} className="flex items-center gap-2 text-xs font-medium text-[#0B1F3A] dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={visibleCols[col.key]} onChange={() => setVisibleCols((p) => ({ ...p, [col.key]: !p[col.key] }))} className="rounded border-blue-300 text-[#0057FF]" />
                  {col.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
            <tr>
              {ALL_COLUMNS.map((col) => visibleCols[col.key] ? (
                <th key={col.key} className="py-2.5 px-3 font-bold whitespace-nowrap">
                  {col.sort ? (
                    <button type="button" onClick={() => toggleSort(col.sort!)} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0057FF]">
                      {col.header} <ArrowUpDown className="w-3 h-3" />
                    </button>
                  ) : col.header}
                </th>
              ) : null)}
              <th className="py-2.5 px-3 font-bold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800">
            {paged.length === 0 ? (
              <tr><td colSpan={9} className="py-10 text-center text-slate-400">No RFQs match the selected filters.</td></tr>
            ) : paged.map((inq) => (
              <tr key={inq.id} className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors">
                {visibleCols.reference && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => onSelectInquiry(inq)} className="font-mono font-bold text-[#0057FF] dark:text-sky-400 hover:underline cursor-pointer">{inq.referenceCode}</button>
                      <ListingViewsBadge viewCount={inq.viewCount} quoteCount={inq.quotes.length} compact />
                    </div>
                    <p className="text-[11px] text-slate-500">{getListingDayInfo(inq.createdAt).label}</p>
                  </td>
                )}
                {visibleCols.customer && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <p className="font-semibold text-[#0B1F3A] dark:text-white">{inq.companyName || inq.customerName}</p>
                    <p className="text-[11px] text-slate-500">{inq.customerType} · {getCustomerSegmentLabel(inq.customerSegment)}</p>
                  </td>
                )}
                {visibleCols.route && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <p className="font-semibold text-[#0B1F3A] dark:text-slate-200">{inq.originCity}, {inq.originCountry} → {inq.destinationCity}, {inq.destinationCountry}</p>
                    {(inq.originPostalCode || inq.destinationPostalCode) && <p className="text-[11px] text-slate-500">{inq.originPostalCode || "—"} → {inq.destinationPostalCode || "—"}</p>}
                  </td>
                )}
                {visibleCols.mode && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <p className="font-medium text-[#0B1F3A] dark:text-slate-200">{getServiceModeLabel(inq.serviceMode)}</p>
                    <p className="text-[11px] text-slate-500">{inq.incoterm}</p>
                  </td>
                )}
                {visibleCols.cargo && (
                  <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                    <p className="font-semibold">{inq.chargeableWeightKg ?? inq.weightKg} kg</p>
                    <p className="text-[11px] text-slate-500">{inq.pieces} pcs{inq.volumeCbm ? ` · ${inq.volumeCbm} CBM` : ""}</p>
                  </td>
                )}
                {visibleCols.quotes && <td className="py-2.5 px-3 whitespace-nowrap font-bold text-[#0057FF] dark:text-sky-400 tabular-nums">{inq.quotes.length}</td>}
                {visibleCols.visibility && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="rounded-md bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-bold">{inq.visibility}</span>
                    {inq.expiresAt && <p className="text-[11px] text-slate-500 mt-0.5">Exp: {inq.expiresAt}</p>}
                  </td>
                )}
                {visibleCols.status && (
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="rounded-full bg-blue-50 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200">{inq.status}</span>
                  </td>
                )}
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <Button type="button" size="sm" variant="outline" onClick={() => onSelectInquiry(inq)} title="Open RFQ details" className="h-7 px-2 text-[11px] cursor-pointer"><Eye className="w-3 h-3 mr-1" />View</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => onDuplicateInquiry(inq)} title="Duplicate RFQ" className="h-7 px-2 text-[11px] cursor-pointer"><Copy className="w-3 h-3" /></Button>
                    {inq.canManage && inq.status === "DRAFT" && (
                      <Button type="button" size="sm" onClick={() => onUpdateStatus(inq.id, "OPEN")} className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"><Send className="w-3 h-3 mr-1" />Publish</Button>
                    )}
                    {inq.canManage && (inq.status === "OPEN" || inq.status === "DRAFT") && (
                      <Button type="button" size="sm" variant="outline" onClick={() => onUpdateStatus(inq.id, "CANCELLED")} title="Cancel RFQ" className="h-7 px-2 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50 cursor-pointer"><XCircle className="w-3 h-3" /></Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MktPagination totalItems={sorted.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} noun="inquiries" className="px-4 py-3 border-t border-blue-100 dark:border-zinc-800" />
    </div>
  );
}
