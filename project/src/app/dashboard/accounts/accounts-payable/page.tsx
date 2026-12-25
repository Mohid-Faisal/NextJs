"use client";

import { PartyBalancesView } from "@/components/dashboard/accounting/PartyBalancesView";

export default function AccountsPayablePage() {
  return <PartyBalancesView partyType="vendor" variant="outstanding" />;
}
