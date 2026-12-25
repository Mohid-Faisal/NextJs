"use client";

import { Suspense, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CountryFlagSelect, StateSelect, CitySelect } from "@/components/ui/location-pickers";
import { DashboardLoading } from "@/components/dashboard";
import { useApiQuery } from "@/hooks";
import { lookupLocationByPostal } from "@/lib/postalCodes";

export type PartyEntity = "customer" | "vendor" | "recipient";

export interface PartyRecord {
  id?: number;
  CompanyName?: string | null;
  PersonName?: string | null;
  Email?: string | null;
  Phone?: string | null;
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

interface PartyFormState {
  companyname: string; personname: string; email: string; phone: string;
  username: string; password: string; documentType: string; documentNumber: string;
  documentExpiry: string; country: string; state: string; city: string;
  zip: string; address: string; activestatus: string;
}

const ENTITY_META = {
  customer: { singular: "Customer", createUrl: "/api/add-customers", itemUrl: (id: number | string) => `/api/customers/${id}`, responseKey: "customer", listHref: "/dashboard/customers" },
  vendor: { singular: "Vendor", createUrl: "/api/add-vendors", itemUrl: (id: number | string) => `/api/vendors/${id}`, responseKey: "vendor", listHref: "/dashboard/vendors" },
  recipient: { singular: "Recipient", createUrl: "/api/add-recipients", itemUrl: (id: number | string) => `/api/recipients/${id}`, responseKey: "recipient", listHref: "/dashboard/recipients" },
} as const;

const BASIC_FIELDS: Array<{ name: keyof PartyFormState; label: string; type?: string; placeholder?: string; required?: boolean }> = [
  { name: "companyname", label: "Company Name", required: true },
  { name: "personname", label: "Person Name" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone", placeholder: "0301 2345678" },
];

const DOC_TYPES = [
  { value: "CNIC", label: "CNIC" },
  { value: "Passport", label: "Passport" },
  { value: "NTN", label: "NTN" },
  { value: "DriverLicense", label: "Driver License" },
  { value: "others", label: "others" },
];

function Field({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function buildInitialState(entity: PartyEntity, initial?: PartyRecord | null): PartyFormState {
  return {
    companyname: initial?.CompanyName || "", personname: initial?.PersonName || "",
    email: initial?.Email || "", phone: initial?.Phone || "", username: "", password: "",
    documentType: initial?.DocumentType || "", documentNumber: initial?.DocumentNumber || "",
    documentExpiry: initial?.DocumentExpiry || "", country: initial?.Country || "",
    state: initial?.State || "", city: initial?.City || "", zip: initial?.Zip || "",
    address: initial?.Address || "",
    activestatus: initial?.ActiveStatus || (entity === "customer" ? "Active" : ""),
  };
}

export interface PartyFormProps {
  entity: PartyEntity;
  mode: "create" | "edit";
  entityId?: number | string;
  initialData?: PartyRecord | null;
  disabled?: boolean;
  compact?: boolean;
  requirePersonAndCountry?: boolean;
  showAccountAndAttachment?: boolean;
  cancelLabel?: string;
  submitLabel?: string;
  onCancel?: () => void;
  onSuccess?: () => void;
}

export function PartyForm({
  entity, mode, entityId, initialData, disabled = false, compact = false,
  requirePersonAndCountry = true, showAccountAndAttachment = entity === "customer" && mode === "create",
  cancelLabel = "Cancel", submitLabel, onCancel, onSuccess,
}: PartyFormProps) {
  const meta = ENTITY_META[entity];
  const isCustomer = entity === "customer";
  const isEdit = mode === "edit";

  const [form, setForm] = useState<PartyFormState>(() => buildInitialState(entity, initialData));
  const [registerAccount, setRegisterAccount] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === "zip" && form.country && value.trim().length >= 3) {
      void lookupLocationByPostal(form.country, value).then((loc) => {
        if (loc) setForm((prev) => ({ ...prev, city: loc.city || prev.city, state: loc.stateCode || prev.state }));
      });
    }
  };

  const submitForm = async () => {
    if (!form.companyname.trim()) return void toast.error("Company Name is required.");
    if (requirePersonAndCountry && !form.personname.trim()) return void toast.error("Person Name is required.");
    if (requirePersonAndCountry && !form.country) return void toast.error("Country is required.");
    if (showAccountAndAttachment && registerAccount) {
      if (!form.username.trim()) return void toast.error("Username is required.");
      if (!form.password.trim()) return void toast.error("Password is required.");
    }

    setSubmitting(true);
    try {
      const url = isEdit && entityId ? meta.itemUrl(entityId) : meta.createUrl;
      const method = isEdit ? "PUT" : "POST";
      let init: RequestInit;
      if (isCustomer) {
        const fd = new FormData();
        if (!isEdit && file) fd.append("file", file);
        const payload = isEdit
          ? {
              companyname: form.companyname, personname: form.personname, email: form.email, phone: form.phone,
              documenttype: form.documentType, documentnumber: form.documentNumber, documentexpiry: form.documentExpiry,
              country: form.country, state: form.state, city: form.city, zip: form.zip, address: form.address,
              activestatus: form.activestatus || "Active",
            }
          : { ...form, activestatus: form.activestatus || "Active" };
        fd.append("form", JSON.stringify(payload));
        init = { method, body: fd };
      } else {
        const { companyname, personname, email, phone, country, state, city, zip, address } = form;
        init = {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyname, personname, email, phone, country, state, city, zip, address }),
        };
      }

      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success(`${meta.singular} ${isEdit ? "updated" : "added"} successfully!`);
        if (!isEdit) {
          setForm(buildInitialState(entity, null));
          setRegisterAccount(false);
          setFile(null);
        }
        onSuccess?.();
      } else {
        toast.error(data.message || data.error || `Failed to ${isEdit ? "update" : "add"} ${meta.singular.toLowerCase()}`);
      }
    } catch {
      toast.error(`Failed to ${isEdit ? "update" : "add"} ${meta.singular.toLowerCase()}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => { e.preventDefault(); void submitForm(); };
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") { e.preventDefault(); void submitForm(); } };
  const gap = compact ? "gap-3.5" : "gap-5";
  const busy = disabled || submitting;

  return (
    <form onSubmit={handleSubmit} className={compact ? "space-y-4" : "space-y-6"}>
      <div className={`grid grid-cols-1 md:grid-cols-2 ${gap}`}>
        {BASIC_FIELDS.map((f) => (
          <Field key={f.name} id={`${entity}-${f.name}`} label={f.label}>
            <Input
              id={`${entity}-${f.name}`} name={f.name} type={f.type} placeholder={f.placeholder}
              value={form[f.name]} onChange={handleChange} onKeyDown={handleKeyDown}
              disabled={busy} required={f.required} autoFocus={!compact && f.name === "companyname"}
            />
          </Field>
        ))}
      </div>

      {isCustomer && (
        <div className={`grid grid-cols-1 md:grid-cols-3 ${gap}`}>
          <Field id={`${entity}-documentType`} label="Document Type">
            <Select value={form.documentType || undefined} onValueChange={(v) => setForm((p) => ({ ...p, documentType: v }))} disabled={busy}>
              <SelectTrigger id={`${entity}-documentType`} className="w-full"><SelectValue placeholder="Select Document Type" /></SelectTrigger>
              <SelectContent>{DOC_TYPES.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id={`${entity}-documentNumber`} label="Document Number">
            <Input id={`${entity}-documentNumber`} name="documentNumber" value={form.documentNumber} onChange={handleChange} onKeyDown={handleKeyDown} disabled={busy} />
          </Field>
          <Field id={`${entity}-documentExpiry`} label="Expiry">
            <Input id={`${entity}-documentExpiry`} name="documentExpiry" value={form.documentExpiry} onChange={handleChange} onKeyDown={handleKeyDown} placeholder="YYYY-MM-DD" disabled={busy} />
          </Field>
        </div>
      )}

      {showAccountAndAttachment && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Register a user account for this client</span>
              <Switch checked={registerAccount} onCheckedChange={setRegisterAccount} />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor={`${entity}-fileUpload`} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-md cursor-pointer hover:bg-blue-700 transition">
                <Paperclip className="w-4 h-4" /> Attach Files
              </label>
              {file && <span className="text-xs text-muted-foreground truncate max-w-[180px]">{file.name}</span>}
              <input id={`${entity}-fileUpload`} type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="hidden" />
            </div>
          </div>
          {registerAccount && (
            <div className={`grid grid-cols-1 md:grid-cols-2 ${gap}`}>
              <Field id={`${entity}-username`} label="Username">
                <Input id={`${entity}-username`} name="username" value={form.username} onChange={handleChange} onKeyDown={handleKeyDown} required />
              </Field>
              <Field id={`${entity}-password`} label="Password">
                <Input id={`${entity}-password`} name="password" type="password" value={form.password} onChange={handleChange} onKeyDown={handleKeyDown} required />
              </Field>
            </div>
          )}
        </>
      )}

      <div className={`grid grid-cols-1 md:grid-cols-3 ${gap}`}>
        <Field label="Country">
          <CountryFlagSelect valueType="isoCode" value={form.country} disabled={busy} placeholder="Select a country" onValueChange={(v) => setForm((p) => ({ ...p, country: v, state: "", city: "" }))} />
        </Field>
        <Field label="State/Province">
          <StateSelect countryCode={form.country} value={form.state} disabled={busy || !form.country} placeholder="Select a state/Province" onValueChange={(v) => setForm((p) => ({ ...p, state: v, city: "" }))} />
        </Field>
        <Field label="City">
          <CitySelect
            countryCode={form.country} stateCode={form.state} value={form.city} disabled={busy || !form.country}
            allowCustom placeholder="Select a city"
            onValueChange={(v) => setForm((p) => ({ ...p, city: v }))}
            onSelectWithPostal={({ city, postalCode, stateCode }) =>
              setForm((p) => ({ ...p, city, ...(postalCode ? { zip: postalCode } : {}), ...(stateCode ? { state: stateCode } : {}) }))
            }
          />
        </Field>
      </div>

      <div className={`grid grid-cols-1 md:grid-cols-3 ${gap}`}>
        <Field id={`${entity}-zip`} label="Zip Code">
          <Input id={`${entity}-zip`} name="zip" value={form.zip} onChange={handleChange} onKeyDown={handleKeyDown} disabled={busy} />
        </Field>
        <Field id={`${entity}-address`} label="Address">
          <Input id={`${entity}-address`} name="address" value={form.address} onChange={handleChange} onKeyDown={handleKeyDown} disabled={busy} />
        </Field>
        {isCustomer && (
          <Field id={`${entity}-activestatus`} label="Active Status">
            <Select value={form.activestatus || undefined} onValueChange={(v) => setForm((p) => ({ ...p, activestatus: v }))} disabled={busy}>
              <SelectTrigger id={`${entity}-activestatus`} className="w-full"><SelectValue placeholder="Select status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>

      <div className="flex justify-end gap-3 pt-2">
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>{cancelLabel}</Button>}
        <Button type="submit" disabled={busy}>{submitting ? "Saving..." : submitLabel || (isEdit ? `Update ${meta.singular}` : "Save")}</Button>
      </div>
    </form>
  );
}

function PartyFormPageInner({ entity }: { entity: PartyEntity }) {
  const router = useRouter();
  const id = useSearchParams().get("id");
  const isEdit = Boolean(id);
  const meta = ENTITY_META[entity];

  const { data: record, loading } = useApiQuery<PartyRecord | null, Record<string, PartyRecord | undefined>>(
    isEdit && id ? meta.itemUrl(id) : null,
    undefined,
    { enabled: isEdit && Boolean(id), select: (raw) => raw[meta.responseKey] ?? null, toastError: `Failed to load ${meta.singular.toLowerCase()} data` }
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <Card className="w-full border-border shadow-sm rounded-2xl">
        <CardContent className="p-6 sm:p-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-6 text-center">
            {isEdit ? `Edit ${meta.singular}` : `Add ${meta.singular}`}
          </h1>
          {isEdit && loading ? (
            <DashboardLoading variant="cards" cards={2} className="p-0" />
          ) : (
            <PartyForm
              key={`${entity}-${id ?? "new"}-${record?.id ?? 0}`}
              entity={entity} mode={isEdit ? "edit" : "create"} entityId={id ?? undefined} initialData={record}
              cancelLabel="Back" submitLabel="Save" onCancel={() => router.back()}
              onSuccess={() => { if (isEdit && entity === "customer") router.push(meta.listHref); }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function PartyFormPage({ entity }: { entity: PartyEntity }) {
  return (
    <Suspense fallback={<DashboardLoading variant="cards" cards={2} />}>
      <PartyFormPageInner entity={entity} />
    </Suspense>
  );
}
