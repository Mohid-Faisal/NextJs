"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { CountryFlagSelect, StateSelect, CitySelect } from "@/components/ui/location-pickers";
import { lookupLocationByPostal } from "@/lib/postalCodes";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";

export interface EditableCustomerRecord {
  id: number;
  CompanyName?: string | null;
  PersonName?: string | null;
  Email?: string | null;
  Phone?: string | null;
  Username?: string | null;
  Password?: string | null;
  DocumentType?: string | null;
  DocumentNumber?: string | null;
  DocumentExpiry?: string | null;
  Country?: string | null;
  State?: string | null;
  City?: string | null;
  Zip?: string | null;
  Address?: string | null;
  ActiveStatus?: string | null;
}

const EMPTY_FORM = {
  companyname: "", personname: "", email: "", phone: "",
  username: "", password: "", documentType: "", documentNumber: "", documentExpiry: "",
  country: "", state: "", city: "", zip: "", address: "", activestatus: "",
};

const DOC_TYPES = [
  ["CNIC", "CNIC"], ["Passport", "Passport"], ["NTN", "NTN"],
  ["DriverLicense", "Driver License"], ["others", "others"],
] as const;

export function PartyFormDialog({
  kind,
  triggerLabel,
  onSuccess,
  customerToEdit = null,
  isEditMode = false,
}: {
  kind: "customer" | "recipient";
  triggerLabel?: React.ReactNode;
  onSuccess?: () => void;
  customerToEdit?: EditableCustomerRecord | null;
  isEditMode?: boolean;
}) {
  const isCustomer = kind === "customer";
  const label = isCustomer ? "Customer" : "Recipient";
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [registerAccount, setRegisterAccount] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (isCustomer && isEditMode && customerToEdit) {
      setForm({
        companyname: customerToEdit.CompanyName || "",
        personname: customerToEdit.PersonName || "",
        email: customerToEdit.Email || "",
        phone: customerToEdit.Phone || "",
        username: customerToEdit.Username || "",
        password: customerToEdit.Password || "",
        documentType: customerToEdit.DocumentType || "",
        documentNumber: customerToEdit.DocumentNumber || "",
        documentExpiry: customerToEdit.DocumentExpiry || "",
        country: customerToEdit.Country || "",
        state: customerToEdit.State || "",
        city: customerToEdit.City || "",
        zip: customerToEdit.Zip || "",
        address: customerToEdit.Address || "",
        activestatus: customerToEdit.ActiveStatus || "",
      });
    }
  }, [isCustomer, isEditMode, customerToEdit]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === "zip" && form.country && value.trim().length >= 3) {
      lookupLocationByPostal(form.country, value).then((loc) => {
        if (!loc) return;
        setForm((prev) => ({ ...prev, city: loc.city || prev.city, state: loc.stateCode || prev.state }));
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let res: Response;
    if (isCustomer) {
      const formData = new FormData();
      if (file) formData.append("file", file);
      formData.append("form", JSON.stringify(form));
      res = await fetch(isEditMode && customerToEdit ? `/api/customers/${customerToEdit.id}` : "/api/add-customers", {
        method: isEditMode ? "PUT" : "POST",
        body: formData,
      });
    } else {
      const { companyname, personname, email, phone, country, state, city, zip, address } = form;
      res = await fetch("/api/add-recipients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyname, personname, email, phone, country, state, city, zip, address }),
      });
    }
    const data = await res.json();
    if (data.success) {
      toast.success(isEditMode ? `${label} updated successfully!` : `${label} added successfully!`);
      if (!isEditMode) { setForm(EMPTY_FORM); setRegisterAccount(false); setFile(null); }
      setOpen(false);
      onSuccess?.();
    } else {
      toast.error(data.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="bg-blue-500 text-white hover:bg-blue-600 border-blue-500">
          {triggerLabel ?? `Add ${label}`}
        </Button>
      </DialogTrigger>
      <DialogContent size="4xl" className="max-w-6xl w-full max-h-[90vh] overflow-y-auto">
        <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} className="w-full">
          <DialogHeader>
            <DialogTitle className="text-2xl text-center mb-4">
              {isEditMode ? `Edit ${label}` : `Add ${label}`}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {([
                ["companyname", isCustomer ? "Company" : "Company Name", "text", undefined, true],
                ["personname", "Person Name", "text", undefined, false],
                ["email", "Email", "email", undefined, false],
                ["phone", "Phone", "text", "0301 2345678", false],
              ] as const).map(([name, lbl, type, ph, req]) => (
                <div key={name} className="space-y-1.5">
                  <Label htmlFor={name}>{lbl}</Label>
                  <Input id={name} name={name} type={type} value={form[name]} onChange={handleChange} placeholder={ph} required={req} />
                </div>
              ))}
            </div>

            {isCustomer && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="documentType">Document Type</Label>
                    <Select value={form.documentType || undefined} onValueChange={(v) => setForm((p) => ({ ...p, documentType: v }))}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Select Document Type" /></SelectTrigger>
                      <SelectContent>{DOC_TYPES.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="documentNumber">Document Number</Label>
                    <Input id="documentNumber" name="documentNumber" value={form.documentNumber} onChange={handleChange} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="documentExpiry">Expiry</Label>
                    <Input id="documentExpiry" name="documentExpiry" value={form.documentExpiry} onChange={handleChange} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">Register a user account for this client</span>
                    <Switch checked={registerAccount} onCheckedChange={setRegisterAccount} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium text-gray-700">Attach Files</span>
                    <label htmlFor="fileUpload" className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-md cursor-pointer hover:bg-blue-700 transition">
                      <Paperclip className="w-4 h-4" />Upload files
                    </label>
                    <input id="fileUpload" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="hidden" />
                  </div>
                </div>

                {registerAccount && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="username">Username</Label>
                      <Input id="username" name="username" value={form.username} onChange={handleChange} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password</Label>
                      <Input id="password" name="password" type="password" value={form.password} onChange={handleChange} required />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="country">Country</Label>
                <CountryFlagSelect valueType="isoCode" value={form.country} onValueChange={(v) => setForm((p) => ({ ...p, country: v, state: "", city: "" }))} placeholder="Select a country" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="state">State/Province</Label>
                <StateSelect countryCode={form.country} value={form.state} onValueChange={(v) => setForm((p) => ({ ...p, state: v, city: "" }))} disabled={!form.country} placeholder="Select a state/Province" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <CitySelect
                  countryCode={form.country}
                  stateCode={form.state}
                  value={form.city}
                  onValueChange={(v) => setForm((p) => ({ ...p, city: v }))}
                  onSelectWithPostal={({ city, postalCode, stateCode }) =>
                    setForm((p) => ({ ...p, city, ...(postalCode ? { zip: postalCode } : {}), ...(stateCode ? { state: stateCode } : {}) }))
                  }
                  disabled={!form.country}
                  allowCustom
                  placeholder="Select a city"
                />
              </div>
            </div>

            <div className={`grid grid-cols-1 ${isCustomer ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}>
              <div className="space-y-1.5">
                <Label htmlFor="zip">Zip Code</Label>
                <Input id="zip" name="zip" value={form.zip} onChange={handleChange} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="address">Address</Label>
                <Input id="address" name="address" value={form.address} onChange={handleChange} />
              </div>
              {isCustomer && (
                <div className="space-y-1.5">
                  <Label htmlFor="activestatus">Active Status</Label>
                  <Select value={form.activestatus || undefined} onValueChange={(v) => setForm((p) => ({ ...p, activestatus: v }))} required>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select status" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="Inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-4 pt-4">
              <Button type="reset" variant="ghost" className="text-sm px-4">Cancel</Button>
              <Button type="button" onClick={handleSubmit} className="text-sm px-4">
                {isEditMode ? `Update ${label}` : `Add ${label}`}
              </Button>
            </div>
          </form>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
