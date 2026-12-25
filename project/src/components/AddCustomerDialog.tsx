"use client";

import { PartyFormDialog, type EditableCustomerRecord } from "@/components/shared/PartyFormDialog";

export default function AddCustomerDialog({
  triggerLabel = "Add Customer",
  onSuccess,
  customerToEdit = null,
  isEditMode = false,
}: {
  triggerLabel?: React.ReactNode;
  onSuccess?: () => void;
  customerToEdit?: EditableCustomerRecord | null;
  isEditMode?: boolean;
}) {
  return (
    <PartyFormDialog
      kind="customer"
      triggerLabel={triggerLabel}
      onSuccess={onSuccess}
      customerToEdit={customerToEdit}
      isEditMode={isEditMode}
    />
  );
}
