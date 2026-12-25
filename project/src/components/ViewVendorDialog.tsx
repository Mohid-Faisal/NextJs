"use client";

import { PartyDetailDialog, type PartyDetailRecord } from "@/components/shared/PartyDetailDialog";

export default function ViewVendorDialog({
  vendor,
  open,
  onOpenChange,
}: {
  vendor: PartyDetailRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return <PartyDetailDialog party={vendor} kind="vendor" open={open} onOpenChange={onOpenChange} />;
}
