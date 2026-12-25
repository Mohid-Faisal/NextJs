"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Customer360View from "@/components/customers/Customer360View";
import type { Customer360Data } from "@/components/customers/customer360Types";
import { PartyForm } from "@/components/dashboard/crm/PartyFormPage";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent size="4xl" className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-xl font-bold">Edit Customer Profile</DialogTitle></DialogHeader>
          {editing && (
            <PartyForm
              key={`c360-edit-${editing.id}`} entity="customer" mode="edit" entityId={editing.id} initialData={editing}
              compact requirePersonAndCountry={false} submitLabel="Save Changes"
              onCancel={() => setEditing(null)} onSuccess={() => { setEditing(null); setRefreshNonce((n) => n + 1); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
