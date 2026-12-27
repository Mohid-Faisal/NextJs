import { defineStateMachine } from "./core";

export const JOURNAL_ENTRY_STATUSES = ["DRAFT", "POSTED"] as const;
export type JournalEntryStatus = (typeof JOURNAL_ENTRY_STATUSES)[number];

/**
 * Immutable General Ledger posting lifecycle:
 * `DRAFT -> POSTED` is strictly one-way; posted entries cannot revert to draft.
 */
export const JOURNAL_ENTRY_STATUS_MACHINE = defineStateMachine<JournalEntryStatus>({
  name: "JournalEntryStatus",
  states: JOURNAL_ENTRY_STATUSES,
  transitions: {
    DRAFT: ["POSTED"],
    POSTED: [],
  },
});

export function toJournalEntryState(isPosted: boolean): JournalEntryStatus {
  return isPosted ? "POSTED" : "DRAFT";
}
