"use client";

import { Suspense, useEffect, useReducer, useRef, useState, type FormEvent } from "react";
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

type LookupState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; shipment: ShipmentRecord; form: FormState }
  | { status: "not_found" };

type LookupAction =
  | { type: "search_start" }
  | { type: "found"; shipment: ShipmentRecord }
  | { type: "not_found" }
  | { type: "update_field"; name: keyof FormState; value: string };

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

function lookupReducer(state: LookupState, action: LookupAction): LookupState {
  switch (action.type) {
    case "search_start":
      return { status: "loading" };
    case "found":
      return { status: "found", shipment: action.shipment, form: toForm(action.shipment) };
    case "not_found":
      return { status: "not_found" };
    case "update_field":
      if (state.status !== "found") return state;
      return { ...state, form: { ...state.form, [action.name]: action.value } };
  }
}

function UpdateShipmentContent() {
  const idParam = useSearchParams().get("id");
  const [searchTerm, setSearchTerm] = useState("");
  const [lookup, dispatch] = useReducer(lookupReducer, { status: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    if (!idParam) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    fetch(`/api/shipments/${encodeURIComponent(idParam)}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { shipment?: ShipmentRecord } | null) => {
        if (seq !== reqSeqRef.current) return;
        if (data?.shipment) dispatch({ type: "found", shipment: data.shipment });
      })
      .catch(() => {});

    return () => { controller.abort(); };
  }, [idParam]);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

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

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    dispatch({ type: "search_start" });
    try {
      const res = await fetch(`/api/shipments?search=${encodeURIComponent(q)}`, { signal: controller.signal });
      const data = (await res.json()) as { shipments?: ShipmentRecord[] };
      if (seq !== reqSeqRef.current) return;
      const match = data.shipments?.[0];
      if (match) dispatch({ type: "found", shipment: match });
      else {
        toast.error("Shipment not found");
        dispatch({ type: "not_found" });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== reqSeqRef.current) return;
      toast.error("Failed to search shipments");
      dispatch({ type: "not_found" });
    }
  };

  const shipment = lookup.status === "found" ? lookup.shipment : null;
  const form = lookup.status === "found" ? lookup.form : EMPTY_FORM;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shipment?.id || updateMutation.loading) return;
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
                  <Input id={field.name} name={field.name} type={field.type || "text"} value={form[field.name]} onChange={(e) => dispatch({ type: "update_field", name: field.name, value: e.target.value })} />
                </div>
              ))}
              {SELECT_FIELDS.map((sf) => (
                <div key={sf.name} className="flex flex-col space-y-2">
                  <Label>{sf.label}</Label>
                  <Select value={form[sf.name]} onValueChange={(v) => dispatch({ type: "update_field", name: sf.name, value: v })}>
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
