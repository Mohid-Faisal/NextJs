"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/dashboard";
import { useApiMutation, useApiQuery } from "@/hooks";
import {
  parseDateInputAsLocalDate,
  toDatetimeLocalValue,
} from "@/lib/noteFormats";

interface PartyOption {
  id: number;
  CompanyName: string;
  PersonName: string;
}

interface LineItem {
  description: string;
  value: number;
}

const DEFAULT_DISCLAIMER =
  'Any discrepancy in invoice must be notified within 03 days of receipt of this invoice. You are requested to pay the invoice amount through cash payment or cross cheque in favor of "PSS" with immediate effect.';

export default function AddInvoicePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get("id");
  const isEditMode = Boolean(invoiceId);

  const [formData, setFormData] = useState({
    invoiceNumber: "",
    invoiceDate: toDatetimeLocalValue(new Date()),
    receiptNumber: "",
    trackingNumber: "",
    destination: "",
    dayWeek: "",
    weight: "",
    profile: "",
    fscCharges: "0",
    customerId: "",
    vendorId: "",
    disclaimer: DEFAULT_DISCLAIMER,
  });

  const [lineItems, setLineItems] = useState<LineItem[]>([
    { description: "", value: 0 },
  ]);

  const { data: customers = [] } = useApiQuery<PartyOption[]>(
    "/api/customers",
    { limit: "all" },
    {
      initialData: [],
      staleTimeMs: 5 * 60_000,
      select: (raw: unknown) =>
        ((raw as { customers?: PartyOption[] })?.customers ?? []),
    }
  );

  const { data: vendors = [] } = useApiQuery<PartyOption[]>(
    "/api/vendors",
    { limit: "all" },
    {
      initialData: [],
      staleTimeMs: 5 * 60_000,
      select: (raw: unknown) =>
        ((raw as { vendors?: PartyOption[] })?.vendors ?? []),
    }
  );

  const { data: existingInvoice } = useApiQuery<Record<string, unknown>>(
    invoiceId ? `/api/accounts/invoices/${invoiceId}` : null,
    undefined,
    {
      enabled: isEditMode,
      select: (raw: unknown) =>
        ((raw as { invoice?: Record<string, unknown> })?.invoice ?? {}),
    }
  );

  useEffect(() => {
    if (!existingInvoice || !existingInvoice.id) return;
    const inv = existingInvoice;
    setFormData({
      invoiceNumber: String(inv.invoiceNumber || ""),
      invoiceDate: inv.invoiceDate
        ? toDatetimeLocalValue(String(inv.invoiceDate))
        : toDatetimeLocalValue(new Date()),
      receiptNumber: String(inv.receiptNumber || ""),
      trackingNumber: String(inv.trackingNumber || ""),
      destination: String(inv.destination || ""),
      dayWeek: String(inv.dayWeek || ""),
      weight: inv.weight !== undefined && inv.weight !== null ? String(inv.weight) : "",
      profile: inv.customerId ? "Customer" : inv.vendorId ? "Vendor" : "",
      fscCharges:
        inv.fscCharges !== undefined && inv.fscCharges !== null
          ? String(inv.fscCharges)
          : "0",
      customerId: inv.customerId ? String(inv.customerId) : "",
      vendorId: inv.vendorId ? String(inv.vendorId) : "",
      disclaimer: String(inv.disclaimer || DEFAULT_DISCLAIMER),
    });
    if (Array.isArray(inv.lineItems) && inv.lineItems.length > 0) {
      setLineItems(inv.lineItems as LineItem[]);
    }
  }, [existingInvoice]);

  const saveMutation = useApiMutation<
    Record<string, unknown>,
    {
      balanceUpdated?: boolean;
      balanceUpdateResult?: {
        customerUpdated?: boolean;
        vendorUpdated?: boolean;
      };
    }
  >(
    isEditMode && invoiceId
      ? `/api/accounts/invoices/${invoiceId}`
      : "/api/accounts/invoices",
    { method: isEditMode ? "PUT" : "POST", toastError: true }
  );

  const totalAmount =
    lineItems.reduce((s, item) => s + (Number(item.value) || 0), 0) +
    (parseFloat(formData.fscCharges) || 0);

  const selectedPartyValue = formData.customerId
    ? `customer-${formData.customerId}`
    : formData.vendorId
      ? `vendor-${formData.vendorId}`
      : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveMutation.mutate({
      ...formData,
      invoiceDate: parseDateInputAsLocalDate(formData.invoiceDate).toISOString(),
      weight: parseFloat(formData.weight),
      fscCharges: parseFloat(formData.fscCharges),
      customerId: formData.customerId || null,
      vendorId: formData.vendorId || null,
      lineItems,
      totalAmount,
      currency: "USD",
    });

    if (!res) return;

    if (isEditMode && res.balanceUpdated && res.balanceUpdateResult) {
      const notes = [
        res.balanceUpdateResult.customerUpdated ? "Customer balance updated" : "",
        res.balanceUpdateResult.vendorUpdated ? "Vendor balance updated" : "",
      ].filter(Boolean);
      toast.success("Invoice updated successfully!", {
        description: notes.length ? `Balance changes: ${notes.join(", ")}` : undefined,
      });
    } else {
      toast.success(
        isEditMode ? "Invoice updated successfully!" : "Invoice created successfully!"
      );
    }
    router.push("/dashboard/accounts/invoices");
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto bg-white dark:bg-zinc-900 min-h-full">
      <PageHeader
        showBackButton
        backHref="/dashboard/accounts/invoices"
        title={isEditMode ? "Edit Invoice" : "Payment Invoice"}
        description={
          isEditMode
            ? "Update invoice details"
            : "Create a new invoice for payment processing"
        }
      />

      <form onSubmit={handleSubmit}>
        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
          <CardHeader>
            <CardTitle className="text-xl text-center">
              {isEditMode ? "Edit Invoice" : "Buying Payment Invoice"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {(
                [
                  ["receiptNumber", "Receipt #", "text"],
                  ["trackingNumber", "Tracking #", "text"],
                  ["destination", "Destination", "text"],
                  ["dayWeek", "D/W", "text"],
                  ["weight", "Weight", "number"],
                  ["invoiceNumber", "Invoice #", "text"],
                ] as const
              ).map(([field, label, type]) => (
                <div key={field} className="space-y-1.5">
                  <Label htmlFor={`inv-${field}`}>{label}</Label>
                  <Input
                    id={`inv-${field}`}
                    type={type}
                    step={type === "number" ? "0.01" : undefined}
                    value={formData[field]}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, [field]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Profile (Customer / Vendor)</Label>
                <Select
                  value={selectedPartyValue}
                  onValueChange={(value) => {
                    const [type, id] = value.split("-");
                    setFormData((p) => ({
                      ...p,
                      profile: type === "customer" ? "Customer" : "Vendor",
                      customerId: type === "customer" ? id : "",
                      vendorId: type === "vendor" ? id : "",
                    }));
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select customer or vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={`customer-${c.id}`} value={`customer-${c.id}`}>
                        [Customer] {c.CompanyName} - {c.PersonName}
                      </SelectItem>
                    ))}
                    {vendors.map((v) => (
                      <SelectItem key={`vendor-${v.id}`} value={`vendor-${v.id}`}>
                        [Vendor] {v.CompanyName} - {v.PersonName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inv-date">Invoice Date &amp; Time</Label>
                <Input
                  id="inv-date"
                  type="datetime-local"
                  value={formData.invoiceDate}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, invoiceDate: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inv-fsc">FSC (Fuel Surcharge)</Label>
                <Input
                  id="inv-fsc"
                  type="number"
                  step="0.01"
                  value={formData.fscCharges}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, fscCharges: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-base">Invoice Line Items</h3>
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setLineItems((p) => [...p, { description: "", value: 0 }])
                  }
                  className="gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Add Item
                </Button>
              </div>

              {lineItems.map((item, idx) => (
                <div key={idx} className="flex items-end gap-3">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor={`li-desc-${idx}`}>Description</Label>
                    <Input
                      id={`li-desc-${idx}`}
                      value={item.description}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row
                          )
                        )
                      }
                    />
                  </div>
                  <div className="w-36 space-y-1">
                    <Label htmlFor={`li-val-${idx}`}>Value</Label>
                    <Input
                      id={`li-val-${idx}`}
                      type="number"
                      step="0.01"
                      value={item.value}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, value: parseFloat(e.target.value) || 0 }
                              : row
                          )
                        )
                      }
                    />
                  </div>
                  {lineItems.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setLineItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inv-disclaimer">Disclaimer</Label>
              <textarea
                id="inv-disclaimer"
                value={formData.disclaimer}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, disclaimer: e.target.value }))
                }
                className="p-3 bg-slate-50 dark:bg-zinc-800 rounded-lg text-sm w-full h-24 resize-none border border-slate-300 dark:border-zinc-700"
              />
            </div>

            <div className="border-t pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-lg font-semibold tabular-nums">
                Total Amount: PKR {totalAmount.toLocaleString()}
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/dashboard/accounts/invoices")}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saveMutation.loading}>
                  {saveMutation.loading
                    ? isEditMode
                      ? "Updating..."
                      : "Creating..."
                    : isEditMode
                      ? "Update Invoice"
                      : "Create Invoice"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
