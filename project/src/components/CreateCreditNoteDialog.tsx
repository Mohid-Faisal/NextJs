"use client";

import { NoteAdjustmentDialog } from "@/components/shared/NoteAdjustmentDialog";

interface CreateCreditNoteDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  editId?: number | null;
}

export default function CreateCreditNoteDialog(props: CreateCreditNoteDialogProps) {
  return <NoteAdjustmentDialog kind="credit" {...props} />;
}
