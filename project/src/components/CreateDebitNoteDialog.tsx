"use client";

import { NoteAdjustmentDialog } from "@/components/shared/NoteAdjustmentDialog";

interface CreateDebitNoteDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  editId?: number | null;
}

export default function CreateDebitNoteDialog(props: CreateDebitNoteDialogProps) {
  return <NoteAdjustmentDialog kind="debit" {...props} />;
}
