"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CountryFlagImg } from "@/components/ui/country-flag-img";
import { naturalZoneCompare } from "@/lib/rates/zonesAndRatesUtils";
import type { ZoneRow } from "./zonesAndRatesTypes";

interface ShiftCountriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: string;
  serviceDisplay: string;
  initialFromZone?: string;
  zoneBadgeClass: (zone: string) => string;
  onShifted: () => Promise<void> | void;
}

export function ShiftCountriesDialog({
  open,
  onOpenChange,
  service,
  serviceDisplay,
  initialFromZone = "all",
  zoneBadgeClass,
  onShifted,
}: ShiftCountriesDialogProps) {
  const [rows, setRows] = useState<ZoneRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [fromZone, setFromZone] = useState<string>(initialFromZone);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [targetZone, setTargetZone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !service) return;
    setFromZone(initialFromZone || "all");
    setSearch("");
    setSelectedIds(new Set());
    setTargetZone("");
    setLoading(true);
    let cancelled = false;
    fetch(`/api/zones?service=${encodeURIComponent(service)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          setRows(Array.isArray(json?.data) ? json.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          toast.error("Failed to load countries for shift");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, service, initialFromZone]);

  const zoneBuckets = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.zone) set.add(r.zone);
    return Array.from(set).sort(naturalZoneCompare);
  }, [rows]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => (fromZone === "all" ? true : r.zone === fromZone))
      .filter((r) => {
        if (!q) return true;
        return (
          r.country.toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q) ||
          r.zone.toLowerCase().includes(q) ||
          (r.phoneCode ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.country.localeCompare(b.country, undefined, { sensitivity: "base" }));
  }, [rows, fromZone, search]);

  const trimmedTarget = targetZone.trim();
  const effectiveMoveCount = useMemo(() => {
    if (!trimmedTarget) return 0;
    let count = 0;
    for (const r of rows) {
      if (selectedIds.has(r.id) && r.zone !== trimmedTarget) count += 1;
    }
    return count;
  }, [rows, selectedIds, trimmedTarget]);

  const allVisibleSelected =
    visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.id));

  const toggleOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of visibleRows) next.delete(r.id);
      } else {
        for (const r of visibleRows) next.add(r.id);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    const idsToMove = rows
      .filter((r) => selectedIds.has(r.id) && r.zone !== trimmedTarget)
      .map((r) => r.id);
    if (idsToMove.length === 0 || !trimmedTarget) return;

    setSaving(true);
    try {
      const res = await fetch("/api/zones/shift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service,
          entryIds: idsToMove,
          targetZone: trimmedTarget,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to shift countries");
        return;
      }
      toast.success(json.message || `Shifted ${idsToMove.length} countries to ${trimmedTarget}`);
      onOpenChange(false);
      await onShifted();
    } catch {
      toast.error("Failed to shift countries");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-[#0057FF]" />
            Shift Countries to Different Zone
          </DialogTitle>
          <DialogDescription>
            Select one or more countries in{" "}
            <span className="font-semibold text-foreground">{serviceDisplay || service}</span>{" "}
            and move them to another existing or new zone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country, code, phone..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Select value={fromZone} onValueChange={setFromZone}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="All Zones" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Zones ({rows.length})</SelectItem>
                {zoneBuckets.map((zb) => (
                  <SelectItem key={zb} value={zb}>
                    {zb} ({rows.filter((r) => r.zone === zb).length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Selection bar */}
          <div className="flex items-center justify-between text-xs px-1">
            <button
              type="button"
              onClick={toggleAllVisible}
              disabled={visibleRows.length === 0}
              className="font-semibold text-[#0057FF] hover:underline disabled:opacity-40 cursor-pointer"
            >
              {allVisibleSelected ? "Clear visible" : `Select all visible (${visibleRows.length})`}
            </button>
            <span className="text-muted-foreground tabular-nums">
              {selectedIds.size} selected
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="ml-2 text-rose-600 hover:underline cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </span>
          </div>

          {/* Country Checklist */}
          <div className="border border-border rounded-lg max-h-56 overflow-y-auto divide-y divide-border/60">
            {loading ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                Loading countries…
              </div>
            ) : visibleRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No matching countries found.
              </div>
            ) : (
              visibleRows.map((row) => {
                const checked = selectedIds.has(row.id);
                const isActive = row.isActive !== false;
                return (
                  <label
                    key={row.id}
                    className={`flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked ? "bg-blue-50/70 dark:bg-blue-950/30" : "hover:bg-muted/40"
                    } ${!isActive ? "opacity-65" : ""}`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleOne(row.id)}
                    />
                    <CountryFlagImg
                      isoCode={row.code}
                      name={row.country}
                      className="w-4 h-2.5 object-cover rounded-[2px] border border-slate-200 dark:border-zinc-700 shrink-0"
                    />
                    <span className="flex-1 min-w-0 truncate font-medium text-foreground">
                      {row.country}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                      {row.code}
                    </span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${zoneBadgeClass(row.zone)}`}
                    >
                      {row.zone}
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isActive ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                      title={isActive ? "Active" : "Inactive"}
                    />
                  </label>
                );
              })
            )}
          </div>

          {/* Target Zone */}
          <div className="space-y-1.5">
            <Label className="text-xs block">Target Zone (existing or new)</Label>
            <Input
              value={targetZone}
              onChange={(e) => setTargetZone(e.target.value)}
              placeholder="e.g. Zone 4 or Zone 15"
              maxLength={40}
            />
            {zoneBuckets.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5 max-h-20 overflow-y-auto">
                {zoneBuckets.map((zb) => (
                  <button
                    key={zb}
                    type="button"
                    onClick={() => setTargetZone(zb)}
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                      trimmedTarget === zb
                        ? "ring-2 ring-[#0057FF]/40 " + zoneBadgeClass(zb)
                        : "border-border bg-muted/40 text-foreground hover:bg-muted"
                    }`}
                  >
                    {zb}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={saving || effectiveMoveCount === 0 || !trimmedTarget}
            onClick={() => void handleSubmit()}
            className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
          >
            {saving
              ? "Shifting…"
              : effectiveMoveCount > 0
                ? `Shift ${effectiveMoveCount} ${effectiveMoveCount === 1 ? "Country" : "Countries"}`
                : "Shift Countries"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
