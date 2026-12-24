"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Country, State, City } from "country-state-city";
import { toast } from "sonner";
import Customer360View from "@/components/customers/Customer360View";
import type { Customer360Data } from "@/components/customers/customer360Types";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function QuickEditCustomerForm({
  customer,
  onSuccess,
  onCancel,
}: {
  customer: Customer360Data["customer"];
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    companyname: customer.CompanyName || "",
    personname: customer.PersonName || "",
    email: customer.Email || "",
    phone: customer.Phone || "",
    documenttype: customer.DocumentType || "",
    documentnumber: customer.DocumentNumber || "",
    documentexpiry: customer.DocumentExpiry || "",
    country: customer.Country || "",
    state: customer.State || "",
    city: customer.City || "",
    zip: customer.Zip || "",
    address: customer.Address || "",
    activestatus: customer.ActiveStatus || "Active",
  });
  const [saving, setSaving] = useState(false);

  const countries = Country.getAllCountries();
  const [states, setStates] = useState<Array<{ isoCode: string; name: string }>>([]);
  const [cities, setCities] = useState<Array<{ name: string }>>([]);

  useEffect(() => {
    setStates(form.country ? State.getStatesOfCountry(form.country) : []);
  }, [form.country]);

  useEffect(() => {
    setCities(
      form.country && form.state
        ? City.getCitiesOfState(form.country, form.state)
        : []
    );
  }, [form.country, form.state]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("form", JSON.stringify(form));
      const res = await fetch(`/api/customers/${customer.id}`, {
        method: "PUT",
        body: formData,
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Customer updated successfully");
        onSuccess();
      } else {
        toast.error(json.message || json.error || "Failed to update customer");
      }
    } catch {
      toast.error("Failed to update customer");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="c360-company">Company</Label>
          <Input
            id="c360-company"
            value={form.companyname}
            onChange={(e) => setForm((p) => ({ ...p, companyname: e.target.value }))}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-person">Contact Person</Label>
          <Input
            id="c360-person"
            value={form.personname}
            onChange={(e) => setForm((p) => ({ ...p, personname: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-email">Email</Label>
          <Input
            id="c360-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-phone">Phone</Label>
          <Input
            id="c360-phone"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label>Document Type</Label>
          <Select
            value={form.documenttype}
            onValueChange={(v) => setForm((p) => ({ ...p, documenttype: v }))}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CNIC">CNIC</SelectItem>
              <SelectItem value="Passport">Passport</SelectItem>
              <SelectItem value="NTN">NTN</SelectItem>
              <SelectItem value="DriverLicense">Driver License</SelectItem>
              <SelectItem value="others">others</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-docnum">Document Number</Label>
          <Input
            id="c360-docnum"
            value={form.documentnumber}
            onChange={(e) => setForm((p) => ({ ...p, documentnumber: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-docexp">Expiry</Label>
          <Input
            id="c360-docexp"
            value={form.documentexpiry}
            onChange={(e) => setForm((p) => ({ ...p, documentexpiry: e.target.value }))}
            placeholder="YYYY-MM-DD"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label>Country</Label>
          <Select
            value={form.country}
            onValueChange={(v) =>
              setForm((p) => ({ ...p, country: v, state: "", city: "" }))
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Country" />
            </SelectTrigger>
            <SelectContent>
              {countries.map((c) => (
                <SelectItem key={c.isoCode} value={c.isoCode}>
                  {c.name} ({c.isoCode})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>State / Province</Label>
          <Select
            value={form.state}
            onValueChange={(v) => setForm((p) => ({ ...p, state: v, city: "" }))}
            disabled={!form.country}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="State" />
            </SelectTrigger>
            <SelectContent>
              {states.map((s) => (
                <SelectItem key={s.isoCode} value={s.isoCode}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>City</Label>
          <Select
            value={form.city}
            onValueChange={(v) => setForm((p) => ({ ...p, city: v }))}
            disabled={!form.state}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="City" />
            </SelectTrigger>
            <SelectContent>
              {cities.map((c) => (
                <SelectItem key={c.name} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="c360-zip">Zip</Label>
          <Input
            id="c360-zip"
            value={form.zip}
            onChange={(e) => setForm((p) => ({ ...p, zip: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c360-address">Address</Label>
          <Input
            id="c360-address"
            value={form.address}
            onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label>Status</Label>
          <Select
            value={form.activestatus}
            onValueChange={(v) => setForm((p) => ({ ...p, activestatus: v }))}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Active">Active</SelectItem>
              <SelectItem value="Inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save Changes"}
        </Button>
      </div>
    </form>
  );
}

export default function Customer360Page() {
  const params = useParams();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const customerId = parseInt(String(rawId || ""), 10);

  const [editingCustomer, setEditingCustomer] = useState<
    Customer360Data["customer"] | null
  >(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  if (isNaN(customerId) || customerId <= 0) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Invalid customer ID.
      </div>
    );
  }

  return (
    <>
      <Customer360View
        key={`${customerId}-${refreshNonce}`}
        customerId={customerId}
        mode="page"
        onEditCustomer={(c) => setEditingCustomer(c)}
      />

      <Dialog
        open={Boolean(editingCustomer)}
        onOpenChange={(open) => {
          if (!open) setEditingCustomer(null);
        }}
      >
        <DialogContent size="4xl" className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              Edit Customer Profile
            </DialogTitle>
          </DialogHeader>
          {editingCustomer && (
            <QuickEditCustomerForm
              customer={editingCustomer}
              onCancel={() => setEditingCustomer(null)}
              onSuccess={() => {
                setEditingCustomer(null);
                setRefreshNonce((n) => n + 1);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
