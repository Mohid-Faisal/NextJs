"use client";

import { PartyBalancesView } from "@/components/dashboard/accounting/PartyBalancesView";

export default function AccountsReceivablePage() {
  return <PartyBalancesView partyType="customer" variant="outstanding" />;
}
