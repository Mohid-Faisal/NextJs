"use client";

import { PartyBalancesView } from "@/components/dashboard/accounting/PartyBalancesView";

export default function VendorBalancesPage() {
  return <PartyBalancesView partyType="vendor" variant="balances" />;
}
