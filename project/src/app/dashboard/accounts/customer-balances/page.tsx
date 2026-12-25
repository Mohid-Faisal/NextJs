"use client";

import { PartyBalancesView } from "@/components/dashboard/accounting/PartyBalancesView";

export default function CustomerBalancesPage() {
  return <PartyBalancesView partyType="customer" variant="balances" />;
}
