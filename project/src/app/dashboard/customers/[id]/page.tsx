"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import Customer360View from "@/components/customers/Customer360View";
import type { Customer360Data } from "@/components/customers/customer360Types";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PartyForm = dynamic(
  () => import("@/components/dashboard/crm/PartyFormPage").then((m) => m.PartyForm),
  { ssr: false, loading: () => <div className="h-64 rounded-lg bg-slate-100/80 dark:bg-zinc-800/50 animate-pulse" /> }
);

export default function Customer360Page() {
  const params = useParams();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const customerId = parseInt(String(rawId || ""), 10);
  const [editing, setEditing] = useState<Customer360Data["customer"] | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  if (Number.isNaN(customerId) || customerId <= 0) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Invalid customer ID.</div>;
  }

  return (
    <>
      <Customer360View key={`${customerId}-${refreshNonce}`} customerId={customerId} mode="page" onEditCustomer={setEditing} />
      {editing && (
        <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent size="4xl" className="max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="text-xl font-bold">Edit Customer Profile</DialogTitle></DialogHeader>
            <PartyForm
              key={`c360-edit-${editing.id}`} entity="customer" mode="edit" entityId={editing.id} initialData={editing}
              compact requirePersonAndCountry={false} submitLabel="Save Changes"
              onCancel={() => setEditing(null)} onSuccess={() => { setEditing(null); setRefreshNonce((n) => n + 1); }}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
