"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, MapPin, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CitySelect, CountryFlagSelect, StateSelect } from "@/components/ui/location-pickers";
import { resolveCountryName } from "@/lib/core/format";
import type { Party } from "./ShipmentFormHelpers";

const AddCustomerDialog = dynamic(() => import("@/components/AddCustomerDialog"), { ssr: false });
const AddRecipientDialog = dynamic(() => import("@/components/AddRecipientDialog"), { ssr: false });

function formatPartyName(p: Party): string {
  const distinct = p.Company && p.PersonName && p.Company.toLowerCase().trim() !== p.PersonName.toLowerCase().trim();
  return distinct ? `${p.Company} (${p.PersonName})` : p.Company || p.PersonName || "";
}

function partyOptionLabel(p: Party): string {
  const loc = [p.City, resolveCountryName(p.Country)].filter(Boolean).join(", ");
  const contact = [p.Phone, p.Email].filter(Boolean).join(" · ");
  return `${formatPartyName(p)}${loc ? ` — ${loc}` : ""}${contact ? ` (${contact})` : ""}`;
}

/**
 * Searchable party picker WITHOUT Radix Select portals (avoids removeChild
 * white-screen crash when picking a result while an Input is mounted inside a portal).
 */
export function PartyCombobox({
  selected, results, draft, onDraftChange, onSelect, open, onOpenChange, searchRef, placeholder, searchPlaceholder,
}: {
  selected: Party | null; results: Party[]; draft: string; onDraftChange: (v: string) => void;
  onSelect: (party: Party) => void; open: boolean; onOpenChange: (o: boolean) => void;
  searchRef: React.RefObject<HTMLInputElement | null>; placeholder: string; searchPlaceholder: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, searchRef]);

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        className="border-input bg-transparent dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <span className={selected?.Company || selected?.PersonName ? "truncate text-left text-foreground" : "truncate text-left text-muted-foreground"}>
          {selected ? formatPartyName(selected) : placeholder}
        </span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute z-50 mt-1 w-full rounded-md border p-2 shadow-md">
          <Input ref={searchRef} placeholder={searchPlaceholder} value={draft} onChange={(e) => onDraftChange(e.target.value)} className="mb-2" onKeyDown={(e) => e.stopPropagation()} />
          <div className="max-h-60 overflow-y-auto">
            {Array.isArray(results) && results.map((party) => (
              <button
                key={party.id}
                type="button"
                className="hover:bg-accent hover:text-accent-foreground flex w-full rounded-sm px-2 py-1.5 text-left text-sm"
                onClick={() => { onSelect(party); onOpenChange(false); }}
              >
                {partyOptionLabel(party)}
              </button>
            ))}
            {draft.length > 0 && draft.length < 2 && <div className="text-muted-foreground px-2 py-1 text-sm">Type at least 2 characters</div>}
            {draft.length >= 2 && Array.isArray(results) && results.length === 0 && <div className="text-muted-foreground px-2 py-1 text-sm">No matches found</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export interface PartyAddressCardProps {
  role: "origin" | "destination";
  party: Party | null;
  name: string;
  address: string;
  results: Party[];
  isLoadingEdit: boolean;
  onResultsChange: (results: Party[]) => void;
  onPartyChange: React.Dispatch<React.SetStateAction<Party | null>>;
  onNameChange: (value: string) => void;
  onAddressChange: (value: string) => void;
}

const ROLE_CONFIG = {
  origin: {
    title: "Origin", searchLabel: "Search customer", addLabel: "Add Customer",
    phonePlaceholder: "+923001234567", endpoint: "/api/search/customers", noun: "sender",
    badgeClass: "bg-blue-50 dark:bg-blue-950/60 border-blue-200/80 dark:border-blue-800/70 text-blue-600 dark:text-sky-400",
  },
  destination: {
    title: "Destination", searchLabel: "Search recipient", addLabel: "Add Recipient",
    phonePlaceholder: "+966501234567", endpoint: "/api/search/recipients", noun: "recipient",
    badgeClass: "bg-purple-50 dark:bg-purple-950/60 border-purple-200/80 dark:border-purple-800/70 text-purple-600 dark:text-purple-400",
  },
} as const;

export function PartyAddressCard({
  role, party, name, address, results, isLoadingEdit, onResultsChange, onPartyChange, onNameChange, onAddressChange,
}: PartyAddressCardProps) {
  const cfg = ROLE_CONFIG[role];
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isLoadingEdit) return;
    if (draft.length < 2) { if (open) onResultsChange([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`${cfg.endpoint}?query=${encodeURIComponent(draft)}`, { signal: controller.signal })
        .then((res) => res.json())
        .then((data) => {
          if (!Array.isArray(data)) toast.error(`Invalid ${cfg.noun} search results`);
          else onResultsChange(data);
        })
        .catch((err) => {
          if (!(err instanceof Error && err.name === "AbortError")) toast.error(`Failed to search ${cfg.noun}s`);
        });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [draft, isLoadingEdit, open, cfg.endpoint, cfg.noun, onResultsChange]);

  const patchParty = (patch: Partial<Party>) =>
    onPartyChange((prev) => (prev ? { ...prev, ...patch } : { id: -1, Company: name, Address: address, Country: "", State: "", City: "", Zip: "", ...patch }));

  const refreshAfterAdd = () => {
    const q = (draft.length >= 2 ? draft : name).trim();
    if (q.length < 2) return;
    fetch(`${cfg.endpoint}?query=${encodeURIComponent(q)}`).then((r) => r.json()).then((d) => Array.isArray(d) && onResultsChange(d)).catch(() => {});
  };

  const triggerLabel = <span className="inline-flex items-center gap-1.5"><PlusCircle className="w-4 h-4 shrink-0" /><span>{cfg.addLabel}</span></span>;

  return (
    <Card className="bg-card border border-border shadow-sm rounded-2xl">
      <CardContent className="p-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`w-7 h-7 rounded-lg border flex items-center justify-center ${cfg.badgeClass}`}><MapPin className="w-3.5 h-3.5" /></span>
            <span className="text-sm font-semibold">{cfg.title}</span>
          </div>
          {role === "origin" ? <AddCustomerDialog triggerLabel={triggerLabel} onSuccess={refreshAfterAdd} /> : <AddRecipientDialog triggerLabel={triggerLabel} onSuccess={refreshAfterAdd} />}
        </div>

        <div>
          <Label className="mb-0.5 block text-[11px] font-medium">{cfg.searchLabel}</Label>
          <PartyCombobox
            selected={party} results={results} draft={draft} onDraftChange={setDraft} open={open}
            onOpenChange={(next) => { setOpen(next); if (next) setDraft(""); }}
            searchRef={searchRef}
            placeholder="Search by name, company, email, phone..."
            searchPlaceholder="Search by name, company, email, phone..."
            onSelect={(chosen) => { onPartyChange(chosen); onNameChange(chosen.Company || chosen.PersonName || ""); onAddressChange(chosen.Address || ""); }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <Label className="mb-0.5 block text-[11px] font-medium">Full Name *</Label>
            <Input className="h-8 text-xs" value={name} placeholder="Full Name" onChange={(e) => { onNameChange(e.target.value); patchParty({ Company: e.target.value, PersonName: e.target.value }); }} />
          </div>
          <div>
            <Label className="mb-0.5 block text-[11px] font-medium">Phone *</Label>
            <Input className="h-8 text-xs" value={party?.Phone || ""} placeholder={cfg.phonePlaceholder} onChange={(e) => patchParty({ Phone: e.target.value })} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="sm:col-span-2">
            <Label className="mb-0.5 block text-[11px] font-medium">Address *</Label>
            <Input className="h-8 text-xs" value={party?.Address ?? address} placeholder="Address" onChange={(e) => { onAddressChange(e.target.value); patchParty({ Address: e.target.value }); }} />
          </div>
          <div>
            <Label className="mb-0.5 block text-[11px] font-medium">Zip Code</Label>
            <Input className="h-8 text-xs" value={party?.Zip || ""} placeholder="Zip Code" onChange={(e) => patchParty({ Zip: e.target.value })} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <Label className="mb-0.5 block text-[11px] font-medium">Country *</Label>
            <CountryFlagSelect value={party?.Country || ""} onValueChange={(v) => patchParty({ Country: v, State: "", City: "" })} placeholder="Select country" />
          </div>
          <div>
            <Label className="mb-1.5 block text-xs font-medium">State/Province *</Label>
            <StateSelect countryCode={party?.Country || ""} value={party?.State || ""} onValueChange={(v) => patchParty({ State: v, City: "" })} disabled={!party?.Country} placeholder="State/Province" />
          </div>
          <div>
            <Label className="mb-1.5 block text-xs font-medium">City *</Label>
            <CitySelect countryCode={party?.Country || ""} stateCode={party?.State || ""} value={party?.City || ""} onValueChange={(v) => patchParty({ City: v })} disabled={!party?.State} placeholder="Select city" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
