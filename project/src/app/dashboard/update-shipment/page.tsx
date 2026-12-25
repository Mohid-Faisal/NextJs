"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { DashboardLoading, PageHeader } from "@/components/dashboard";
import { useApiMutation } from "@/hooks";

interface ShipmentRecord {
  id: number; trackingId?: string; senderName?: string; recipientName?: string;
  destination?: string; invoiceStatus?: string; totalCost?: number | string; status?: string;
}
interface FormState {
  trackingId: string; senderName: string; recipientName: string;
  destination: string; invoiceStatus: string; totalCost: string; status: string;
}

const EMPTY_FORM: FormState = { trackingId: "", senderName: "", recipientName: "", destination: "", invoiceStatus: "", totalCost: "", status: "" };
const TEXT_FIELDS: Array<{ label: string; name: keyof FormState; type?: string }> = [
  { label: "Tracking ID", name: "trackingId" },
  { label: "Destination", name: "destination" },
  { label: "Sender Name", name: "senderName" },
  { label: "Recipient Name", name: "recipientName" },
  { label: "Total Cost", name: "totalCost", type: "number" },
];
const SELECT_FIELDS: Array<{ label: string; name: "status" | "invoiceStatus"; ph: string; options: readonly string[] }> = [
  { label: "Status", name: "status", ph: "Select status", options: ["Pending", "In Transit", "Arrived at Destination", "Out for Delivery", "Delivered"] },
  { label: "Invoice Status", name: "invoiceStatus", ph: "Select invoice status", options: ["Unpaid", "Paid"] },
];

const toForm = (s: ShipmentRecord): FormState => ({
  trackingId: s.trackingId || "", senderName: s.senderName || "", recipientName: s.recipientName || "",
  destination: s.destination || "", invoiceStatus: s.invoiceStatus || "",
  totalCost: s.totalCost != null ? String(s.totalCost) : "", status: s.status || "",
});

function UpdateShipmentContent() {
  const idParam = useSearchParams().get("id");
  const [searchTerm, setSearchTerm] = useState("");
  const [shipment, setShipment] = useState<ShipmentRecord | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  useEffect(() => {
    if (!idParam) return;
    let active = true;
    fetch(`/api/shipments/${encodeURIComponent(idParam)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { shipment?: ShipmentRecord } | null) => {
        if (active && data?.shipment) { setShipment(data.shipment); setForm(toForm(data.shipment)); }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [idParam]);

  const updateMutation = useApiMutation<Record<string, unknown>, { success?: boolean; message?: string }>(
    "/api/update-shipment",
    {
      method: "PATCH",
      errorMessage: "Update failed.",
      onSuccess: (res) => {
        if (res.success) toast.success("Shipment updated successfully!");
        else toast.error(res.message || "Update failed.");
      },
    }
  );

  const handleSearch = async () => {
    const q = searchTerm.trim();
    if (!q) return;
    try {
      const res = await fetch(`/api/shipments?search=${encodeURIComponent(q)}`);
      const data = (await res.json()) as { shipments?: ShipmentRecord[] };
      const match = data.shipments?.[0];
      if (match) { setShipment(match); setForm(toForm(match)); }
      else { toast.error("Shipment not found"); setShipment(null); }
    } catch { toast.error("Failed to search shipments"); }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shipment?.id) return;
    const payload: Record<string, unknown> = { id: shipment.id };
    for (const [k, v] of Object.entries(form)) if (v !== "") payload[k] = v;
    await updateMutation.mutate(payload);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <Card className="w-full shadow-md">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <PageHeader title="Update Shipment" className="mb-0" />
          <div className="flex flex-col md:flex-row gap-3">
            <Input
              placeholder="Search by Tracking ID, Sender, or Receiver"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleSearch()}
            />
            <Button type="button" onClick={() => void handleSearch()}>Search</Button>
          </div>
          {shipment && (
            <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {TEXT_FIELDS.map((field) => (
                <div key={field.name} className="flex flex-col space-y-2">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  <Input id={field.name} name={field.name} type={field.type || "text"} value={form[field.name]} onChange={(e) => setForm((f) => ({ ...f, [field.name]: e.target.value }))} />
                </div>
              ))}
              {SELECT_FIELDS.map((sf) => (
                <div key={sf.name} className="flex flex-col space-y-2">
                  <Label>{sf.label}</Label>
                  <Select value={form[sf.name]} onValueChange={(v) => setForm((f) => ({ ...f, [sf.name]: v }))}>
                    <SelectTrigger className="w-full"><SelectValue placeholder={sf.ph} /></SelectTrigger>
                    <SelectContent>{sf.options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              ))}
              <div className="md:col-span-2">
                <Button type="submit" disabled={updateMutation.loading} className="w-full mt-2">
                  {updateMutation.loading ? "Updating..." : "Update Shipment"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function UpdateShipmentPage() {
  return (
    <Suspense fallback={<DashboardLoading variant="cards" cards={2} />}>
      <UpdateShipmentContent />
    </Suspense>
  );
}
