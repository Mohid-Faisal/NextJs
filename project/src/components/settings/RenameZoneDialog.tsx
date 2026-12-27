"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Edit } from "lucide-react";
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

interface RenameZoneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: string;
  serviceDisplay: string;
  fromZone: string;
  sourceCount: number;
  existingZones: Array<{ zone: string; count: number }>;
  zoneBadgeClass: (zone: string) => string;
  onRenamed: () => Promise<void> | void;
}

export function RenameZoneDialog({
  open,
  onOpenChange,
  service,
  serviceDisplay,
  fromZone,
  sourceCount,
  existingZones,
  zoneBadgeClass,
  onRenamed,
}: RenameZoneDialogProps) {
  const [toZone, setToZone] = useState("");
  const [syncRates, setSyncRates] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setToZone(fromZone);
      setSyncRates(true);
    }
  }, [open, fromZone]);

  const trimmedTarget = toZone.trim();
  const isSameExact = trimmedTarget === fromZone;
  const mergeTarget = useMemo(() => {
    if (!trimmedTarget || isSameExact) return null;
    const lower = trimmedTarget.toLowerCase();
    return (
      existingZones.find(
        (z) => z.zone !== fromZone && z.zone.toLowerCase() === lower
      ) ?? null
    );
  }, [existingZones, fromZone, isSameExact, trimmedTarget]);

  useEffect(() => {
    // Avoid duplicating rate rows accidentally when merging into another existing zone
    if (mergeTarget) {
      setSyncRates(false);
    }
  }, [mergeTarget]);

  const otherZones = useMemo(
    () => existingZones.filter((z) => z.zone !== fromZone),
    [existingZones, fromZone]
  );

  const handleSubmit = async () => {
    if (!trimmedTarget || isSameExact) return;
    setSaving(true);
    try {
      const res = await fetch("/api/zones/rename", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service,
          fromZone,
          toZone: trimmedTarget,
          syncRates,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.message || json.error || "Failed to rename zone");
        return;
      }
      toast.success(json.message || `Renamed ${fromZone} to ${trimmedTarget}`);
      onOpenChange(false);
      await onRenamed();
    } catch {
      toast.error("Failed to rename zone");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit className="w-4 h-4 text-[#0057FF]" />
            Rename Zone
          </DialogTitle>
          <DialogDescription>
            Rename <span className="font-semibold text-foreground">{fromZone}</span> in{" "}
            <span className="font-semibold text-foreground">{serviceDisplay || service}</span>{" "}
            ({sourceCount} {sourceCount === 1 ? "country" : "countries"}).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Current:</span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${zoneBadgeClass(fromZone)}`}
            >
              {fromZone}
            </span>
            <span className="text-muted-foreground">
              · {sourceCount} {sourceCount === 1 ? "country" : "countries"}
            </span>
          </div>

          <div>
            <Label className="text-xs mb-1 block">New Zone Name</Label>
            <Input
              value={toZone}
              onChange={(e) => setToZone(e.target.value)}
              placeholder="e.g. Zone 2A"
              maxLength={40}
              onKeyDown={(e) => {
                if (e.key === "Enter" && trimmedTarget && !isSameExact && !saving) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
            />
          </div>

          {otherZones.length > 0 && (
            <div>
              <span className="text-[11px] text-muted-foreground block mb-1.5">
                Or merge into an existing zone:
              </span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {otherZones.map((z) => (
                  <button
                    key={z.zone}
                    type="button"
                    onClick={() => setToZone(z.zone)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
                      trimmedTarget === z.zone
                        ? "ring-2 ring-[#0057FF]/40 " + zoneBadgeClass(z.zone)
                        : "border-border bg-muted/40 text-foreground hover:bg-muted"
                    }`}
                  >
                    {z.zone}
                    <span className="opacity-65 tabular-nums">{z.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mergeTarget && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong>{mergeTarget.zone}</strong> already has {mergeTarget.count}{" "}
                {mergeTarget.count === 1 ? "country" : "countries"}. This will merge all{" "}
                {sourceCount} {sourceCount === 1 ? "country" : "countries"} from{" "}
                <strong>{fromZone}</strong> into <strong>{mergeTarget.zone}</strong>.
              </span>
            </div>
          )}

          <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
            <Checkbox
              checked={syncRates}
              onCheckedChange={(checked) => setSyncRates(checked === true)}
              className="mt-0.5"
            />
            <span className="text-xs leading-snug">
              <span className="font-medium text-foreground block">
                Also update matching vendor rate list entries
              </span>
              <span className="text-[11px] text-muted-foreground">
                Keeps pricing linked to this zone in {serviceDisplay || service}.
              </span>
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={saving || !trimmedTarget || isSameExact}
            onClick={() => void handleSubmit()}
            className="bg-[#0057FF] hover:bg-[#0046CC] text-white"
          >
            {saving ? "Saving…" : mergeTarget ? "Merge Zones" : "Rename Zone"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
