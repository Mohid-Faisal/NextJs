"use client";

import { PartyDetailDialog, type PartyDetailRecord } from "@/components/shared/PartyDetailDialog";

export default function ViewRecipientDialog({
  recipient,
  open,
  onOpenChange,
}: {
  recipient: PartyDetailRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return <PartyDetailDialog party={recipient} kind="recipient" open={open} onOpenChange={onOpenChange} />;
}
