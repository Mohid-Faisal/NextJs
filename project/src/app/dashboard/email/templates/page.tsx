"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Clock, Copy, Download, Edit3, Mail, Plus, Star, Trash2, Upload } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FilterBar, FormDialog, PageHeader } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import { useApiMutation, useApiQuery } from "@/hooks";

interface EmailTemplate { id: number; name: string; subject: string; body: string; category: string; createdAt?: string; usageCount?: number; lastUsed?: string }

const CATEGORIES = ["Welcome", "Shipment", "Payment", "Notification", "Marketing", "Follow-up", "Reminder", "Thank You", "Announcement", "Other"];
const EMPTY_FORM = { name: "", subject: "", body: "", category: "" };

export default function EmailTemplatesPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [openModal, setOpenModal] = useState(false);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: templates = [], setData: setTemplates, loading } = useApiQuery<EmailTemplate[], { data?: EmailTemplate[] }>(
    "/api/email/templates", undefined, { select: (r) => r.data ?? [] }
  );
  const { mutate: requestTemplate, loading: saving } = useApiMutation<Record<string, unknown>, { data?: EmailTemplate }>(
    "/api/email/templates", { toastError: true }
  );

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return templates.filter(
      (t) => (t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)) &&
        (filterCategory === "all" || t.category === filterCategory)
    );
  }, [templates, searchTerm, filterCategory]);

  const closeForm = () => { setOpenModal(false); setEditing(null); setForm(EMPTY_FORM); };
  const openWith = (t: EmailTemplate | null, nextForm = EMPTY_FORM) => { setEditing(t); setForm(nextForm); setOpenModal(true); };

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.subject.trim() || !form.body.trim() || !form.category.trim()) {
      return void toast.error("Please fill in all fields");
    }
    if (editing) {
      if (await requestTemplate({ id: editing.id, ...form }, { method: "PUT" })) {
        setTemplates((prev) => (prev ?? []).map((t) => (t.id === editing.id ? { ...t, ...form } : t)));
        toast.success("Template updated successfully");
        closeForm();
      }
    } else {
      const res = await requestTemplate(form, { method: "POST" });
      if (res?.data) {
        setTemplates((prev) => [...(prev ?? []), res.data!]);
        toast.success("Template created successfully");
        closeForm();
      }
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this template?")) return;
    if (await requestTemplate(undefined, { url: `/api/email/templates?id=${id}`, method: "DELETE" })) {
      setTemplates((prev) => (prev ?? []).filter((t) => t.id !== id));
      toast.success("Template deleted successfully");
    }
  };

  const handleExport = (t: EmailTemplate) => {
    const link = document.createElement("a");
    link.href = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(t, null, 2))}`;
    link.download = `${t.name.replace(/\s+/g, "_")}_template.json`;
    link.click();
    toast.success("Template exported successfully!");
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const p = JSON.parse(String(ev.target?.result || "{}"));
          openWith(null, { name: String(p.name || ""), subject: String(p.subject || ""), body: String(p.body || ""), category: String(p.category || "") });
          toast.success("Template imported successfully!");
        } catch {
          toast.error("Invalid template file");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-slate-800 p-4 md:p-6">
      <div className="max-w-[98%] mx-auto space-y-5">
        <PageHeader
          backHref="/dashboard/email" backLabel="Email"
          title="Email Templates" description="Manage your email templates for consistent communication"
          icon={<div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg"><Mail className="w-6 h-6 text-blue-600" /></div>}
          actions={
            <>
              <Button type="button" variant="outline" size="sm" onClick={handleImport} className="gap-1.5"><Upload className="w-4 h-4" />Import</Button>
              <Button type="button" size="sm" onClick={() => openWith(null)} className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5"><Plus className="w-4 h-4" />New Template</Button>
            </>
          }
        />

        <FilterBar
          search={searchTerm} onSearchChange={setSearchTerm} searchPlaceholder="Search templates..."
          filters={[{
            id: "category", value: filterCategory, onChange: setFilterCategory, placeholder: "All Categories", className: "w-44",
            options: [{ value: "all", label: "All Categories" }, ...CATEGORIES.map((c) => ({ value: c, label: c }))],
          }]}
          extraRight={<span className="text-xs text-muted-foreground">{filtered.length} template(s)</span>}
        />

        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading templates...</div>
        ) : filtered.length === 0 ? (
          <Card className="py-12 text-center">
            <Mail className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-40" />
            <h3 className="font-semibold mb-1">No templates found</h3>
            <p className="text-sm text-muted-foreground">{searchTerm || filterCategory !== "all" ? "Try adjusting your search or filters" : "Create your first email template to get started"}</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((t) => (
              <Card key={t.id} className="rounded-2xl shadow-sm hover:shadow-md transition-shadow">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold truncate">{t.name}</h3>
                      <Badge variant="secondary" className="mt-1 text-[11px]">{t.category}</Badge>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Duplicate template" onClick={() => openWith(null, { name: `${t.name} (Copy)`, subject: t.subject, body: t.body, category: t.category })}><Copy className="w-4 h-4" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Export template" onClick={() => handleExport(t)}><Download className="w-4 h-4" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8" title="Edit template" onClick={() => openWith(t, { name: t.name, subject: t.subject, body: t.body, category: t.category })}><Edit3 className="w-4 h-4" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-rose-600" title="Delete template" onClick={() => void handleDelete(t.id)}><Trash2 className="w-4 h-4" /></Button>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-sm">
                    <p className="font-medium text-xs text-muted-foreground">Subject: <span className="text-foreground font-normal">{t.subject}</span></p>
                    <p className="text-xs text-muted-foreground line-clamp-3">{t.body}</p>
                  </div>
                  <div className="pt-3 border-t flex items-center justify-between text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "Unknown"}</span>
                    {t.usageCount !== undefined && <span className="inline-flex items-center gap-1"><Star className="w-3 h-3" />Used {t.usageCount} times</span>}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <FormDialog open={openModal} onOpenChange={(o) => !o && closeForm()} title={editing ? "Edit Template" : "Create New Template"} onSubmit={handleSubmit} submitLabel={editing ? "Update Template" : "Create Template"} submitting={saving} maxWidthClass="sm:max-w-xl">
          <Field label="Template Name *"><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Enter template name..." /></Field>
          <SelectField label="Category *" value={form.category} onValueChange={(category) => setForm((p) => ({ ...p, category }))} options={CATEGORIES} placeholder="Select category" />
          <Field label="Subject *"><Input value={form.subject} onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))} placeholder="Enter email subject..." /></Field>
          <Field label="Email Body *" hint="Available placeholders: {{name}}, {{email}}, {{role}}, {{status}}">
            <Textarea value={form.body} onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))} rows={7} placeholder="Enter email body... Use {{name}}, {{email}}, {{company}} as placeholders" />
          </Field>
        </FormDialog>
      </div>
    </div>
  );
}
