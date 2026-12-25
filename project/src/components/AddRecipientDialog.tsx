"use client";

import { PartyFormDialog } from "@/components/shared/PartyFormDialog";

export default function AddRecipientDialog({
  triggerLabel = "Add Recipient",
  onSuccess,
}: {
  triggerLabel?: React.ReactNode;
  onSuccess?: () => void;
}) {
  return <PartyFormDialog kind="recipient" triggerLabel={triggerLabel} onSuccess={onSuccess} />;
}
