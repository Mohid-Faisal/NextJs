"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, MapPin, Phone, Mail, Building, User, Globe } from "lucide-react";
import { resolveCountryName } from "@/lib/core/format";

export interface PartyDetailRecord {
  id: number;
  CompanyName: string;
  PersonName: string;
  Email: string;
  Phone: string;
  Country: string;
  State: string;
  City: string;
  Zip: string;
  Address: string;
  createdAt: string;
  isRemoteArea?: boolean;
  remoteAreaCompanies?: string | null;
}

function parseRemoteCompanies(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (typeof parsed === "string") return [parsed];
    return [];
  } catch {
    return [raw].filter(Boolean);
  }
}

function formatLongDate(dateString: string) {
  if (!dateString) return "Not specified";
  return new Date(dateString).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function InfoItem({ icon: Icon, label, value, alignStart = false }: { icon?: typeof User; label: string; value: string; alignStart?: boolean }) {
  return (
    <div className={`flex ${alignStart ? "items-start" : "items-center"} gap-2`}>
      {Icon ? <Icon className={`w-3 h-3 text-muted-foreground ${alignStart ? "mt-0.5" : ""}`} /> : <div className="w-3 h-3 text-muted-foreground" />}
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="font-medium text-xs">{value}</p>
      </div>
    </div>
  );
}

export function PartyDetailDialog({
  party,
  kind,
  open,
  onOpenChange,
}: {
  party: PartyDetailRecord | null;
  kind: "vendor" | "recipient";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!party) return null;

  const isVendor = kind === "vendor";
  const label = isVendor ? "Vendor" : "Recipient";
  const accentText = isVendor ? "text-blue-600" : "text-green-600";
  const headerGradient = isVendor
    ? "bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 border-blue-200 dark:border-blue-800"
    : "bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-green-200 dark:border-green-800";
  const remoteCompanies = !isVendor ? parseRemoteCompanies(party.remoteAreaCompanies) : [];
  const showRemote = !isVendor && Boolean(party.isRemoteArea) && remoteCompanies.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold text-center text-foreground">{label} Details</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <Card className={headerGradient}>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 ${isVendor ? "bg-blue-600" : "bg-green-600"} rounded-full flex items-center justify-center`}>
                    <Building className="w-3 h-3 text-white" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-foreground">{party.CompanyName}</h3>
                    <p className="text-xs text-muted-foreground">{label} ID: #{party.id}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-xs px-2 py-1">{label}</Badge>
                  {showRemote && <Badge variant="destructive" className="text-xs px-2 py-1">Remote Area</Badge>}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3">
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <User className={`w-3 h-3 ${accentText}`} />Contact Information
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <InfoItem icon={User} label="Contact Person" value={party.PersonName || "Not specified"} />
                  <InfoItem icon={Phone} label="Phone" value={party.Phone || "Not specified"} />
                  <InfoItem icon={Mail} label="Email" value={party.Email || "Not specified"} />
                </div>
                <div className="space-y-1.5">
                  <InfoItem icon={Calendar} label="Created On" value={formatLongDate(party.createdAt)} />
                  <InfoItem icon={Building} label="Company" value={party.CompanyName || "Not specified"} />
                  <InfoItem label={`${label} ID`} value={`#${party.id}`} />
                </div>
              </div>
            </CardContent>
          </Card>

          {showRemote && (
            <Card>
              <CardContent className="p-3">
                <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <Globe className="w-3 h-3 text-red-600" />Remote Area Details
                </h4>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Marked as remote by:</p>
                  <div className="flex flex-wrap gap-1">
                    {remoteCompanies.map((c) => <Badge key={c} variant="destructive" className="text-xs">{c}</Badge>)}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="p-3">
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <MapPin className={`w-3 h-3 ${accentText}`} />Location Information
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <InfoItem icon={Globe} label="Country" value={resolveCountryName(party.Country)} />
                  <InfoItem icon={MapPin} label="State/Province" value={party.State || "Not specified"} />
                  <InfoItem icon={MapPin} label="City" value={party.City || "Not specified"} />
                </div>
                <div className="space-y-1.5">
                  <InfoItem icon={MapPin} label="Zip Code" value={party.Zip || "Not specified"} />
                  <InfoItem icon={MapPin} label="Address" value={party.Address || "Not specified"} alignStart />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </DialogContent>
    </Dialog>
  );
}
