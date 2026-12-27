"use client";

import React, { useEffect, useMemo, useState } from "react";
import { RotateCcw, Search, Trash2 } from "lucide-react";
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
import { CountryFlagImg } from "@/components/ui/location-pickers";
import { findMissingZoneCountries, naturalZoneCompare } from "@/lib/rates/zonesAndRatesUtils";
import type { ZoneRow, ZoneServiceStat } from "./zonesAndRatesTypes";

const BACKUP_STORAGE_KEY = "pss_zone_delete_backups_v1";
const MAX_BACKUPS = 10;

export interface ZoneBackupEntry {
  code: string;
  country: string;
  zone: string;
  phoneCode?: string | null;
  isActive?: boolean;
}

export interface ZoneDeleteBackup {
  id: string;
  service: string;
  serviceDisplay: string;
  label: string;
  deletedAt: string;
  entries: ZoneBackupEntry[];
}

export function loadZoneDeleteBackups(): ZoneDeleteBackup[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveZoneDeleteBackup(
  backup: Omit<ZoneDeleteBackup, "id" | "deletedAt">
): void {
  if (typeof window === "undefined" || backup.entries.length === 0) return;
  try {
    const existing = loadZoneDeleteBackups();
    const next: ZoneDeleteBackup[] = [
      {
        ...backup,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        deletedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, MAX_BACKUPS);
    window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal if storage is full or disabled
  }
}

function removeZoneDeleteBackup(id: string): ZoneDeleteBackup[] {
  const next = loadZoneDeleteBackups().filter((b) => b.id !== id);
  try {
    window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

function suggestMissingZoneName(existingZones: string[]): string {
  // If e.g. Zone 10B exists without Zone 10A, suggest Zone 10A
  const set = new Set(existingZones.map((z) => z.trim().toLowerCase()));
  for (const z of existingZones) {
    const m = z.trim().match(/^(.*?\d+)B$/i);
    if (m) {
      const candidate = `${m[1]}A`;
      if (!set.has(candidate.toLowerCase())) return candidate;
    }
  }
  return "";
}

interface RestoreZonesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: string;
  serviceDisplay: string;
  availableServices: ZoneServiceStat[];
  zoneBadgeClass: (zone: string) => string;
  onRestored: () => Promise<void> | void;
}

export function RestoreZonesDialog({
  open,
  onOpenChange,
  service,
  serviceDisplay,
  availableServices,
  zoneBadgeClass,
  onRestored,
}: RestoreZonesDialogProps) {
  const [tab, setTab] = useState<"service" | "backups">("service");
  const [backups, setBackups] = useState<ZoneDeleteBackup[]>([]);
  const [restoringBackupId, setRestoringBackupId] = useState<string | null>(null);

  const [sourceService, setSourceService] = useState("");
  const [targetRows, setTargetRows] = useState<ZoneRow[]>([]);
  const [sourceRows, setSourceRows] = useState<ZoneRow[]>([]);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [targetZone, setTargetZone] = useState("");
  const [keepSourceZone, setKeepSourceZone] = useState(false);
  const [saving, setSaving] = useState(false);

  const sourceOptions = useMemo(
    () =>
      availableServices
        .filter((s) => s.uploaded && s.count > 0 && s.service.toLowerCase() !== service.toLowerCase())
        .sort((a, b) => b.countries - a.countries),
    [availableServices, service]
  );

  useEffect(() => {
    if (!open || !service) return;
    const loadedBackups = loadZoneDeleteBackups().filter(
      (b) => b.service.toLowerCase() === service.toLowerCase()
    );
    setBackups(loadedBackups);
    setTab(loadedBackups.length > 0 ? "backups" : "service");
    setSearch("");
    setKeepSourceZone(false);

    // Prefer a service sharing the same prefix (e.g. dhl_lhe for DHL_PK) or largest service
    const prefix = service.toLowerCase().split("_")[0];
    const preferred =
      sourceOptions.find((o) => o.service.toLowerCase().startsWith(prefix)) ?? sourceOptions[0];
    setSourceService(preferred?.service ?? "");
  }, [open, service, sourceOptions]);

  // Fetch target service mappings once per open
  useEffect(() => {
    if (!open || !service) return;
    let cancelled = false;
    fetch(`/api/zones?service=${encodeURIComponent(service)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          const rows: ZoneRow[] = Array.isArray(json?.data) ? json.data : [];
          setTargetRows(rows);
          const buckets = Array.from(new Set(rows.map((r) => r.zone).filter(Boolean))).sort(
            naturalZoneCompare
          );
          const suggested = suggestMissingZoneName(buckets);
          if (suggested) setTargetZone((prev) => prev || suggested);
        }
      })
      .catch(() => {
        if (!cancelled) setTargetRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, service]);

  // Fetch selected source service mappings
  useEffect(() => {
    if (!open || !sourceService) {
      setSourceRows([]);
      return;
    }
    let cancelled = false;
    setLoadingDiff(true);
    fetch(`/api/zones?service=${encodeURIComponent(sourceService)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) {
          setSourceRows(Array.isArray(json?.data) ? json.data : []);
        }
      })
      .catch(() => {
        if (!cancelled) setSourceRows([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sourceService]);

  const missingRows = useMemo(
    () => findMissingZoneCountries(targetRows, sourceRows),
    [targetRows, sourceRows]
  );

  // Auto-select all missing countries whenever the diff list updates
  useEffect(() => {
    const keys = new Set(
      missingRows.map((r) => `${r.code.toUpperCase()}::${r.country.toLowerCase()}`)
    );
    setSelectedKeys(keys);
  }, [missingRows]);

  const rowKey = (r: { code: string; country: string }) =>
    `${r.code.toUpperCase()}::${r.country.toLowerCase()}`;

  const visibleMissing = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return missingRows;
    return missingRows.filter(
      (r) =>
        r.country.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.zone.toLowerCase().includes(q) ||
        (r.phoneCode ?? "").toLowerCase().includes(q)
    );
  }, [missingRows, search]);

  const targetBuckets = useMemo(() => {
    const set = new Set<string>();
    for (const r of targetRows) if (r.zone) set.add(r.zone);
    return Array.from(set).sort(naturalZoneCompare);
  }, [targetRows]);

  const allVisibleSelected =
    visibleMissing.length > 0 && visibleMissing.every((r) => selectedKeys.has(rowKey(r)));

  const toggleOne = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const r of visibleMissing) next.delete(rowKey(r));
      } else {
        for (const r of visibleMissing) next.add(rowKey(r));
      }
      return next;
    });
  };

  const trimmedTargetZone = targetZone.trim();

  const handleRestoreFromService = async () => {
    const entries = missingRows.filter((r) => selectedKeys.has(rowKey(r)));
    if (entries.length === 0) return;
    if (!keepSourceZone && !trimmedTargetZone) {
      toast.error("Enter a target zone name (e.g. Zone 10A) or keep source zone names.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/zones/entries/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service,
          ...(keepSourceZone ? {} : { targetZone: trimmedTargetZone }),
          entries: entries.map((e) => ({
            code: e.code,
            country: e.country,
            phoneCode: e.phoneCode ?? "",
            zone: e.zone,
            isActive: true,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to restore countries");
        return;
      }
      toast.success(json.message || `Restored ${entries.length} countries`);
      onOpenChange(false);
      await onRestored();
    } catch {
      toast.error("Failed to restore countries");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreBackup = async (backup: ZoneDeleteBackup) => {
    setRestoringBackupId(backup.id);
    try {
      const res = await fetch("/api/zones/entries/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: backup.service,
          entries: backup.entries,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to restore backup");
        return;
      }
      toast.success(json.message || `Restored ${backup.label}`);
      const remaining = removeZoneDeleteBackup(backup.id).filter(
        (b) => b.service.toLowerCase() === service.toLowerCase()
      );
      setBackups(remaining);
      onOpenChange(false);
      await onRestored();
    } catch {
      toast.error("Failed to restore backup");
    } finally {
      setRestoringBackupId(null);
    }
  };

  const selectedCount = missingRows.filter((r) => selectedKeys.has(rowKey(r))).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#0057FF]" />
            Restore Missing Zone Countries
          </DialogTitle>
          <DialogDescription>
            Recover deleted countries into{" "}
            <span className="font-semibold text-foreground">{serviceDisplay || service}</span>{" "}
            from another service list or from recent deletes.
          </DialogDescription>
        </DialogHeader>

        {/* Tabs */}
        <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 w-fit">
          <button
            type="button"
            onClick={() => setTab("service")}
            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
              tab === "service"
                ? "bg-white dark:bg-zinc-800 shadow-xs text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            From Another Service
          </button>
          <button
            type="button"
            onClick={() => setTab("backups")}
            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              tab === "backups"
                ? "bg-white dark:bg-zinc-800 shadow-xs text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Recent Deletes
            {backups.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                {backups.length}
              </span>
            )}
          </button>
        </div>

        {tab === "backups" ? (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {backups.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                No recent deletes saved in this browser for {serviceDisplay || service}.
                <div className="mt-1">
                  Use <span className="font-semibold text-foreground">From Another Service</span>{" "}
                  to recover missing countries from a matching service (such as dhl_lhe).
                </div>
              </div>
            ) : (
              backups.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground truncate">{b.label}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {b.entries.length} {b.entries.length === 1 ? "country" : "countries"} · Deleted{" "}
                      {new Date(b.deletedAt).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      disabled={restoringBackupId === b.id}
                      onClick={() => void handleRestoreBackup(b)}
                      className="h-7 px-2.5 text-[11px] bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      {restoringBackupId === b.id ? "Restoring…" : "Restore"}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setBackups(
                          removeZoneDeleteBackup(b.id).filter(
                            (x) => x.service.toLowerCase() === service.toLowerCase()
                          )
                        )
                      }
                      className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                      title="Remove backup"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] mb-1 block">Compare With Source Service</Label>
                <Select value={sourceService} onValueChange={setSourceService}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Choose source service" />
                  </SelectTrigger>
                  <SelectContent>
                    {sourceOptions.map((opt) => (
                      <SelectItem key={opt.service} value={opt.service}>
                        {opt.displayName} ({opt.countries} countries)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-[11px] mb-1 block">Filter Missing Countries</Label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search country, code..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs px-1">
              <button
                type="button"
                onClick={toggleAllVisible}
                disabled={visibleMissing.length === 0}
                className="font-semibold text-[#0057FF] hover:underline disabled:opacity-40 cursor-pointer"
              >
                {allVisibleSelected
                  ? "Clear visible"
                  : `Select all missing (${visibleMissing.length})`}
              </button>
              <span className="text-muted-foreground tabular-nums">
                {selectedCount} of {missingRows.length} missing selected
              </span>
            </div>

            <div className="border border-border rounded-lg max-h-52 overflow-y-auto divide-y divide-border/60">
              {loadingDiff ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Comparing services…
                </div>
              ) : missingRows.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  {serviceDisplay || service} already has every country from the selected service.
                </div>
              ) : visibleMissing.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  No missing countries match your search.
                </div>
              ) : (
                visibleMissing.map((row) => {
                  const k = rowKey(row);
                  const checked = selectedKeys.has(k);
                  return (
                    <label
                      key={k}
                      className={`flex items-center gap-2.5 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                        checked ? "bg-blue-50/70 dark:bg-blue-950/30" : "hover:bg-muted/40"
                      }`}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggleOne(k)} />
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
                    </label>
                  );
                })
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Restore Into Zone</Label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={keepSourceZone}
                    onCheckedChange={(c) => setKeepSourceZone(c === true)}
                  />
                  Keep source zone names
                </label>
              </div>
              {!keepSourceZone && (
                <>
                  <Input
                    value={targetZone}
                    onChange={(e) => setTargetZone(e.target.value)}
                    placeholder="e.g. Zone 10A"
                    maxLength={40}
                  />
                  {targetBuckets.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5 max-h-16 overflow-y-auto">
                      {targetBuckets.slice(0, 12).map((zb) => (
                        <button
                          key={zb}
                          type="button"
                          onClick={() => setTargetZone(zb)}
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border bg-muted/40 hover:bg-muted cursor-pointer"
                        >
                          {zb}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {tab === "service" && (
            <Button
              disabled={saving || selectedCount === 0 || (!keepSourceZone && !trimmedTargetZone)}
              onClick={() => void handleRestoreFromService()}
              className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
            >
              {saving
                ? "Restoring…"
                : selectedCount > 0
                  ? `Restore ${selectedCount} ${selectedCount === 1 ? "Country" : "Countries"}`
                  : "Restore Countries"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
