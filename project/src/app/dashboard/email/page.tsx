"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { BarChart3, Copy, Edit3, Eye, History, Loader2, Mail, Search, Send, Settings, User as UserIcon, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FormDialog, PageHeader } from "@/components/dashboard";
import { Field, SelectField } from "@/components/dashboard/settings";
import { useApiMutation, useApiQuery } from "@/hooks";

interface EmailUser { id: number; name: string; email: string; role: string; status: string; company?: string }
interface EmailTemplate { id: number; name: string; subject: string; body: string; category: string }

const PLACEHOLDERS = ["{{name}}", "{{email}}", "{{role}}", "{{status}}", "{{company}}", "{{date}}", "{{time}}"];
const ROLE_OPTS = [{ value: "all", label: "All Roles" }, { value: "Customer", label: "Customer" }, { value: "Vendor", label: "Vendor" }, { value: "User", label: "User" }];
const STATUS_OPTS = [{ value: "all", label: "All Status" }, { value: "Active", label: "Active" }, { value: "Inactive", label: "Inactive" }];

function interpolate(text: string, u?: EmailUser): string {
  if (!text) return "";
  const map: Record<string, string> = {
    "{{name}}": u?.name || "{{name}}", "{{email}}": u?.email || "{{email}}",
    "{{role}}": u?.role || "{{role}}", "{{status}}": u?.status || "{{status}}",
    "{{company}}": u?.company || "{{company}}", "{{date}}": new Date().toLocaleDateString(), "{{time}}": new Date().toLocaleTimeString(),
  };
  return Object.entries(map).reduce((acc, [k, v]) => acc.replaceAll(k, v), text);
}

export default function EmailPage() {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [emailType, setEmailType] = useState<"single" | "bulk">("single");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedTemplate, setSelectedTemplate] = useState<EmailTemplate | null>(null);
  const [modal, setModal] = useState<"preview" | "history" | "templates" | null>(null);

  const { data: users = [] } = useApiQuery<EmailUser[], { data?: { users?: EmailUser[] } }>("/api/email/users", undefined, {
    select: (r) => r.data?.users ?? [], toastError: "Failed to load users",
  });
  const { data: templates = [] } = useApiQuery<EmailTemplate[], { data?: EmailTemplate[] }>("/api/email/templates", undefined, {
    select: (r) => r.data ?? [],
  });
  const { mutate: sendEmail, loading: sending } = useApiMutation<
    { recipients: Array<{ id: number; email: string }>; subject: string; body: string; emailType: "single" | "bulk" },
    { message?: string }
  >("/api/email/send", { method: "POST", errorMessage: "Failed to send email" });

  const filteredUsers = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return users.filter(
      (u) => (u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)) &&
        (filterRole === "all" || u.role === filterRole) && (filterStatus === "all" || u.status === filterStatus)
    );
  }, [users, searchTerm, filterRole, filterStatus]);

  const selectedUsers = useMemo(() => users.filter((u) => selectedIds.has(u.id)), [users, selectedIds]);

  const toggleUser = (id: number) =>
    setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const copyText = (text: string) => { void navigator.clipboard.writeText(text); toast.success("Copied to clipboard!"); };

  const handleSend = async () => {
    if (selectedIds.size === 0) return void toast.error("Please select at least one recipient");
    if (!subject.trim()) return void toast.error("Please enter an email subject");
    if (!body.trim()) return void toast.error("Please enter an email body");
    const res = await sendEmail({ recipients: selectedUsers.map((u) => ({ id: u.id, email: u.email })), subject, body, emailType });
    if (res) {
      toast.success(res.message || "Email sent successfully");
      setSelectedIds(new Set());
      setSubject("");
      setBody("");
      setSelectedTemplate(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-slate-800 p-4 md:p-6">
      <div className="max-w-[98%] mx-auto space-y-6">
        <PageHeader
          title="Email Management"
          description="Send customized emails to your users, customers, and vendors"
          icon={<div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg"><Mail className="w-6 h-6 text-blue-600" /></div>}
          actions={
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setModal("history")} className="gap-1.5"><History className="w-4 h-4" />History</Button>
              <Button asChild size="sm" variant="secondary" className="gap-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
                <Link href="/dashboard/email/templates"><Settings className="w-4 h-4" />Templates</Link>
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2 rounded-2xl shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>Compose Email</CardTitle>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => (selectedIds.size === 0 ? toast.error("Please select at least one recipient to preview") : setModal("preview"))}><Eye className="w-4 h-4" />Preview</Button>
                <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => setModal("templates")}><Edit3 className="w-4 h-4" />Templates</Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <Field label="Email Type">
                <div className="flex gap-2">
                  {(["single", "bulk"] as const).map((t) => (
                    <Button key={t} type="button" size="sm" variant={emailType === t ? "default" : "outline"} onClick={() => setEmailType(t)} className="capitalize">{t} Email</Button>
                  ))}
                </div>
              </Field>

              {selectedUsers.length > 0 && (
                <div className="p-3.5 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-800 text-xs space-y-1 text-blue-800 dark:text-blue-200">
                  <div className="font-semibold flex items-center gap-1.5"><Users className="w-4 h-4" />{selectedUsers.length} recipient(s) selected</div>
                  <div className="truncate"><strong>Emails:</strong> {selectedUsers.map((u) => u.email).join(", ")}</div>
                  <div><strong>Roles:</strong> {Array.from(new Set(selectedUsers.map((u) => u.role))).join(", ")}</div>
                </div>
              )}

              <Field label="Subject *"><Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Enter email subject..." /></Field>

              {selectedTemplate && (
                <div className="p-3 bg-blue-50/70 dark:bg-blue-950/20 rounded-lg border border-blue-200 dark:border-blue-800 space-y-1.5">
                  <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">Template Variables ({selectedTemplate.name})</p>
                  <div className="flex flex-wrap gap-1.5">
                    {PLACEHOLDERS.map((v) => <Badge key={v} variant="secondary" className="font-mono text-xs cursor-pointer" onClick={() => copyText(v)}>{v}</Badge>)}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Message *</Label>
                  <Button type="button" size="sm" variant="ghost" onClick={() => copyText(body)} className="h-7 text-xs gap-1"><Copy className="w-3 h-3" />Copy</Button>
                </div>
                <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} placeholder="Enter your message here... Use {{name}}, {{email}}, {{role}}, {{status}} as placeholders" />
                <p className="text-xs text-muted-foreground">Available placeholders: {PLACEHOLDERS.join(", ")}</p>
              </div>

              <Button type="button" onClick={() => void handleSend()} disabled={sending || selectedIds.size === 0} className="w-full bg-blue-600 hover:bg-blue-700 text-white gap-2">
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending ? "Sending..." : `Send Email${selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}`}
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-2xl shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle>Select Recipients</CardTitle>
              <button type="button" onClick={() => setSelectedIds(selectedIds.size === filteredUsers.length && filteredUsers.length > 0 ? new Set() : new Set(filteredUsers.map((u) => u.id)))} className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer">
                {selectedIds.size === filteredUsers.length && filteredUsers.length > 0 ? "Deselect All" : "Select All"}
              </button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2.5">
                <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" /><Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search users..." className="pl-9" /></div>
                <div className="grid grid-cols-2 gap-2">
                  <SelectField value={filterRole} onValueChange={setFilterRole} options={ROLE_OPTS} triggerClassName="h-9 text-xs" />
                  <SelectField value={filterStatus} onValueChange={setFilterStatus} options={STATUS_OPTS} triggerClassName="h-9 text-xs" />
                </div>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filteredUsers.map((u) => {
                  const checked = selectedIds.has(u.id);
                  return (
                    <div key={u.id} onClick={() => toggleUser(u.id)} className={`p-3 rounded-lg border cursor-pointer flex items-center gap-3 ${checked ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30" : "border-border hover:border-slate-300"}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleUser(u.id)} onClick={(e) => e.stopPropagation()} className="w-4 h-4 accent-blue-600" />
                      <div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center shrink-0"><UserIcon className="w-4 h-4 text-muted-foreground" /></div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{u.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{u.email}</p>
                        <div className="flex gap-1.5 mt-1"><Badge variant="secondary" className="text-[10px]">{u.role}</Badge><Badge variant={u.status === "Active" ? "default" : "destructive"} className="text-[10px]">{u.status}</Badge></div>
                      </div>
                    </div>
                  );
                })}
                {filteredUsers.length === 0 && <div className="text-center py-8 text-muted-foreground text-sm"><Users className="w-10 h-10 mx-auto mb-2 opacity-40" />No users found</div>}
              </div>
            </CardContent>
          </Card>
        </div>

        <FormDialog open={modal === "preview"} onOpenChange={(o) => !o && setModal(null)} title="Email Preview" cancelLabel="Close" maxWidthClass="sm:max-w-2xl">
          <div className="space-y-3 text-sm">
            <div className="p-3 bg-muted/40 rounded-lg"><p className="font-semibold mb-1">Recipients ({selectedUsers.length})</p><p className="text-muted-foreground">{selectedUsers.map((u) => u.email).join(", ")}</p></div>
            <div className="p-3 bg-muted/40 rounded-lg"><p className="font-semibold mb-1">Subject</p><p className="text-muted-foreground">{subject}</p></div>
            <div className="p-3 bg-muted/40 rounded-lg"><p className="font-semibold mb-1">Message Preview</p><p className="text-muted-foreground whitespace-pre-wrap">{interpolate(body, selectedUsers[0])}</p></div>
          </div>
        </FormDialog>

        <FormDialog open={modal === "history"} onOpenChange={(o) => !o && setModal(null)} title="Email History" cancelLabel="Close">
          <div className="text-center py-8"><BarChart3 className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-50" /><h3 className="font-semibold mb-1">Email History Coming Soon</h3><p className="text-sm text-muted-foreground">Track your email campaigns and view delivery statistics</p></div>
        </FormDialog>

        <FormDialog open={modal === "templates"} onOpenChange={(o) => !o && setModal(null)} title="Email Templates" cancelLabel="Close" maxWidthClass="sm:max-w-3xl">
          {templates.length === 0 ? <p className="text-center py-8 text-sm text-muted-foreground">No templates configured yet.</p> : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {templates.map((t) => (
                <div key={t.id} onClick={() => { setSelectedTemplate(t); setSubject(t.subject); setBody(t.body); setModal(null); }} className="p-3.5 border rounded-lg hover:border-blue-400 cursor-pointer space-y-1.5">
                  <Badge variant="secondary" className="text-[11px]">{t.category}</Badge>
                  <h4 className="font-semibold text-sm">{t.name}</h4>
                  <p className="text-xs text-muted-foreground">{t.subject}</p>
                  <p className="text-xs text-muted-foreground/80 line-clamp-2">{t.body}</p>
                </div>
              ))}
            </div>
          )}
        </FormDialog>
      </div>
    </div>
  );
}
