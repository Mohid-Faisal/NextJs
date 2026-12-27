"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, FileCode2, RotateCcw, Search, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export interface PublicHsCodeItem {
  code: string;
  description: string;
  category: string;
}

const EXAMPLE_QUERIES = [
  "Cotton t-shirt",
  "Leather shoes",
  "Coffee",
  "Medicine",
  "Printed material",
];

export default function HsCodeCheckerContent({
  publicView = true,
}: {
  publicView?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [categories, setCategories] = useState<string[]>([]);
  const [results, setResults] = useState<PublicHsCodeItem[]>([]);
  const [bestMatch, setBestMatch] = useState<PublicHsCodeItem | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const runSearch = useCallback(
    async (qText: string, cat: string, isInitial = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (qText.trim()) params.set("q", qText.trim());
        if (cat && cat !== "all") params.set("category", cat);
        const endpoint = publicView ? "/api/public/hs-codes" : "/api/public/hs-codes";
        const res = await fetch(`${endpoint}?${params}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          toast.error(json.error || "Unable to search HS codes right now.");
          return;
        }
        setCategories(Array.isArray(json.categories) ? json.categories : []);
        setResults(Array.isArray(json.results) ? json.results : []);
        setBestMatch(json.bestMatch ?? null);
        setTotal(Number(json.total) || 0);
        if (!isInitial) setHasSearched(true);
      } catch {
        toast.error("Network error while checking HS codes.");
      } finally {
        setLoading(false);
      }
    },
    [publicView]
  );

  useEffect(() => {
    void runSearch("", "all", true);
  }, [runSearch]);

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Copied HS code ${code}`);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      toast.error("Failed to copy HS code");
    }
  };

  const handleReset = () => {
    setQuery("");
    setCategory("all");
    setHasSearched(false);
    void runSearch("", "all", true);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_24px_-6px_rgba(15,23,42,0.12)] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600 shrink-0">
              <FileCode2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Customs Tariff Lookup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Search by product description, keyword, category, or exact HS code.
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query, category);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Cotton t-shirt, 6109.10, electronics, medicine..."
              className="h-11 pl-10 text-sm rounded-lg"
            />
          </div>
          <div className="flex items-center gap-2">
            {(query || category !== "all" || hasSearched) && (
              <Button
                type="button"
                variant="outline"
                onClick={handleReset}
                className="h-11 px-4 rounded-lg text-sm font-semibold"
              >
                <RotateCcw className="w-4 h-4 mr-1.5" />
                Reset
              </Button>
            )}
            <Button
              type="submit"
              disabled={loading}
              className="h-11 px-6 rounded-lg bg-linear-to-r from-[#0057FF] to-indigo-600 hover:from-[#0046D5] hover:to-indigo-700 text-white font-bold text-sm shadow-sm cursor-pointer"
            >
              {loading ? "Searching..." : (
                <>
                  <Search className="w-4 h-4 mr-1.5" />
                  Check HS Code
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Quick examples + Category filter pills */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
              Try:
            </span>
            {EXAMPLE_QUERIES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  void runSearch(sample, category);
                }}
                className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 hover:bg-blue-50 hover:text-[#0057FF] text-slate-600 dark:bg-slate-800 dark:text-slate-300 transition-colors cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>

          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Category:
              </span>
              {["all", ...categories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    void runSearch(query, cat, !query.trim());
                  }}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    category === cat
                      ? "bg-[#0057FF] text-white border-[#0057FF]"
                      : "bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-[#0057FF] dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700"
                  }`}
                >
                  {cat === "all" ? "All Categories" : cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Best Match highlight */}
      <AnimatePresence>
        {hasSearched && bestMatch && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-xl border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                Best Match
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-lg font-black text-slate-900 dark:text-white">
                  {bestMatch.code}
                </span>
                <Badge variant="outline" className="bg-white/80 dark:bg-slate-900 text-xs">
                  {bestMatch.category}
                </Badge>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-200">
                {bestMatch.description}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopy(bestMatch.code)}
              className="h-9 px-3.5 rounded-lg bg-white dark:bg-slate-900 font-semibold text-xs shrink-0 cursor-pointer"
            >
              {copiedCode === bestMatch.code ? (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  Copy Code
                </>
              )}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Results table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {hasSearched ? `Matching HS Codes (${total})` : `Available HS Codes (${results.length})`}
          </h3>
          {loading && <span className="text-xs text-slate-400">Loading...</span>}
        </div>

        {results.length === 0 ? (
          <div className="py-12 px-4 text-center text-sm text-slate-500">
            {loading
              ? "Searching catalog..."
              : hasSearched
                ? `No HS codes matched "${query}". Try a broader item keyword or different category.`
                : "No active HS codes are currently published in the catalog."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 whitespace-nowrap">HS Code</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Category</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {results.map((item) => (
                  <tr
                    key={`${item.code}-${item.description}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900">
                        {item.code}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-100">
                      {item.description}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.code)}
                        title={`Copy ${item.code}`}
                        className="inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0057FF] hover:border-blue-300 transition-colors cursor-pointer"
                      >
                        {copiedCode === item.code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
