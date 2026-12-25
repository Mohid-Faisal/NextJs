"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bell, FileText, Mail, MessageSquare, Plus, Radio, Save, Trash2, Webhook, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/dashboard";
import { Field, SegmentedToggle, SelectField } from "@/components/dashboard/settings";

type TabId = "rules" | "templates" | "channels";
type ChannelKey = "email" | "whatsapp" | "webhook";
interface NotificationRule { event: string; email: boolean; whatsapp: boolean; webhook: boolean }
interface NotificationTemplate { event: string; emailSubject: string; emailBody: string; whatsappBody: string }
interface NotificationChannels {
  email: { enabled: boolean; senderName: string; senderEmail: string; replyTo: string };
  whatsapp: { enabled: boolean; provider: string; phoneNumberId: string; apiToken: string };
  webhook: { enabled: boolean; url: string; secret: string };
}

const DEFAULT_RULES: NotificationRule[] = [
  { event: "Shipment Created", email: true, whatsapp: false, webhook: false },
  { event: "Out for Delivery", email: true, whatsapp: false, webhook: false },
  { event: "Delivered", email: true, whatsapp: false, webhook: false },
  { event: "Exception", email: true, whatsapp: false, webhook: false },
];
const DEFAULT_CHANNELS: NotificationChannels = {
  email: { enabled: true, senderName: "Logistics Notifications", senderEmail: "", replyTo: "" },
  whatsapp: { enabled: false, provider: "Meta Cloud API", phoneNumberId: "", apiToken: "" },
  webhook: { enabled: false, url: "", secret: "" },
};
const TEMPLATE_VARS = ["{{trackingNumber}}", "{{customerName}}", "{{status}}", "{{origin}}", "{{destination}}"];
const RULE_COLS: Array<{ key: ChannelKey; label: string }> = [
  { key: "email", label: "Email" }, { key: "whatsapp", label: "WhatsApp" }, { key: "webhook", label: "Webhook" },
];

export default function AccountNotificationsPage() {
  const [activeTab, setActiveTab] = useState<TabId>("rules");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<NotificationRule[]>(DEFAULT_RULES);
  const [newEventName, setNewEventName] = useState("");
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [selectedEvent, setSelectedEvent] = useState("Shipment Created");
  const [channels, setChannels] = useState<NotificationChannels>(DEFAULT_CHANNELS);

  useEffect(() => {
    void (async () => {
      try {
        const [rR, tR, cR] = await Promise.all([
          fetch("/api/settings/custom?key=settings_notifications"),
          fetch("/api/settings/custom?key=settings_notification_templates"),
          fetch("/api/settings/custom?key=settings_notification_channels"),
        ]);
        const readVal = async (r: Response): Promise<string | undefined> =>
          r.ok ? ((await r.json()) as { value?: string }).value : undefined;
        const [rVal, tVal, cVal] = await Promise.all([readVal(rR), readVal(tR), readVal(cR)]);
        if (rVal) setRules(JSON.parse(rVal) as NotificationRule[]);
        if (tVal) {
          const parsed = JSON.parse(tVal) as NotificationTemplate[];
          setTemplates(parsed);
          if (parsed.length > 0) setSelectedEvent(parsed[0].event);
        }
        if (cVal) setChannels({ ...DEFAULT_CHANNELS, ...JSON.parse(cVal) });
      } catch {
        toast.error("Failed to load notification settings");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const saveKey = async (key: string, value: unknown, okMsg?: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/custom", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value: JSON.stringify(value) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save notification settings");
        return false;
      }
      if (okMsg) toast.success(okMsg);
      return true;
    } catch {
      toast.error("Failed to save notification settings");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (idx: number, ch: ChannelKey, val: boolean) => {
    const prev = rules;
    const next = rules.map((r, i) => (i === idx ? { ...r, [ch]: val } : r));
    setRules(next);
    if (!(await saveKey("settings_notifications", next, "Notification rule updated"))) setRules(prev);
  };

  const addRule = async () => {
    const trimmed = newEventName.trim();
    if (!trimmed) return void toast.error("Please enter an event name");
    if (rules.some((r) => r.event.toLowerCase() === trimmed.toLowerCase())) return void toast.error("A rule for this event already exists");
    const nextRules = [...rules, { event: trimmed, email: true, whatsapp: false, webhook: false }];
    setRules(nextRules);
    setNewEventName("");
    const ok = await saveKey("settings_notifications", nextRules, `Added rule for "${trimmed}"`);
    if (ok && !templates.some((t) => t.event.toLowerCase() === trimmed.toLowerCase())) {
      const nextTemplates = [...templates, {
        event: trimmed, emailSubject: `${trimmed}: Shipment {{trackingNumber}}`,
        emailBody: `Hello {{customerName}},\n\nUpdate for shipment {{trackingNumber}}: ${trimmed}.`,
        whatsappBody: `Hi {{customerName}}, update for shipment {{trackingNumber}}: ${trimmed}.`,
      }];
      setTemplates(nextTemplates);
      await saveKey("settings_notification_templates", nextTemplates);
    }
  };

  const deleteRule = async (idx: number) => {
    const prev = rules;
    const next = rules.filter((_, i) => i !== idx);
    setRules(next);
    if (!(await saveKey("settings_notifications", next, `Removed rule for "${prev[idx].event}"`))) setRules(prev);
  };

  const activeTemplate: NotificationTemplate = templates.find((t) => t.event === selectedEvent) ?? {
    event: selectedEvent, emailSubject: "", emailBody: "", whatsappBody: "",
  };
  const patchTemplate = (p: Partial<NotificationTemplate>) =>
    setTemplates((prev) => prev.some((t) => t.event === selectedEvent) ? prev.map((t) => (t.event === selectedEvent ? { ...t, ...p } : t)) : [...prev, { ...activeTemplate, ...p }]);
  const patchChannel = <K extends ChannelKey>(k: K, p: Partial<NotificationChannels[K]>) =>
    setChannels((prev) => ({ ...prev, [k]: { ...prev[k], ...p } }));

  const saveChannels = async () => {
    if (channels.webhook.enabled && channels.webhook.url.trim()) {
      try { new URL(channels.webhook.url.trim()); } catch { return void toast.error("Please enter a valid Webhook URL (including https://)"); }
    }
    await saveKey("settings_notification_channels", channels, "Notification channels saved");
  };

  const allEvents = Array.from(new Set([...rules.map((r) => r.event), ...templates.map((t) => t.event)]));

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <PageHeader showBackButton backHref="/dashboard" title="Notification Settings" description="Manage notification rules, message templates, and delivery channels." icon={<Bell className="w-6 h-6 text-indigo-600" />} />

      <SegmentedToggle
        value={activeTab}
        onChange={setActiveTab}
        className="max-w-md w-full grid grid-cols-3 p-1"
        activeClassName="bg-white dark:bg-zinc-800 shadow-sm text-indigo-600 dark:text-indigo-400"
        options={[
          { id: "rules", label: <span className="inline-flex items-center gap-1.5"><Bell className="w-3.5 h-3.5" />Rules</span> },
          { id: "templates", label: <span className="inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" />Templates</span> },
          { id: "channels", label: <span className="inline-flex items-center gap-1.5"><Radio className="w-3.5 h-3.5" />Channels</span> },
        ]}
      />

      {loading ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Loading notification settings...</CardContent></Card>
      ) : activeTab === "rules" ? (
        <Card className="rounded-xl">
          <CardHeader className="border-b pb-5"><CardTitle className="text-xl font-bold">Notification Rules</CardTitle><CardDescription>Choose which delivery channels trigger for each shipment event.</CardDescription></CardHeader>
          <CardContent className="pt-6 space-y-5">
            <div className="flex flex-col sm:flex-row gap-3">
              <Input value={newEventName} onChange={(e) => setNewEventName(e.target.value)} placeholder="Add custom event (e.g. Customs Cleared)" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addRule(); } }} />
              <Button type="button" onClick={() => void addRule()} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"><Plus className="w-4 h-4 mr-1.5" />Add Rule</Button>
            </div>
            <div className="overflow-x-auto border rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 dark:bg-zinc-800/40 text-xs font-bold text-muted-foreground border-b">
                    <th className="px-5 py-3.5 w-1/3">Event</th>
                    {RULE_COLS.map((c) => <th key={c.key} className="px-5 py-3.5">{c.label}</th>)}
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-sm">
                  {rules.map((row, idx) => (
                    <tr key={row.event} className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/20">
                      <td className="px-5 py-3.5 font-semibold">{row.event}</td>
                      {RULE_COLS.map((c) => (
                        <td key={c.key} className="px-5 py-3.5">
                          <Switch checked={row[c.key]} onCheckedChange={(v) => void toggleRule(idx, c.key, v)} className="data-[state=checked]:bg-indigo-600" />
                        </td>
                      ))}
                      <td className="px-5 py-3.5 text-right">
                        <Button type="button" variant="ghost" size="icon" onClick={() => void deleteRule(idx)} className="text-muted-foreground hover:text-red-600" aria-label={`Delete ${row.event} rule`}><Trash2 className="w-4 h-4" /></Button>
                      </td>
                    </tr>
                  ))}
                  {rules.length === 0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">No notification rules configured yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : activeTab === "templates" ? (
        <Card className="rounded-xl">
          <CardHeader className="border-b pb-5"><CardTitle className="text-xl font-bold">Notification Templates</CardTitle><CardDescription>Customize Email and WhatsApp message content for each event.</CardDescription></CardHeader>
          <CardContent className="pt-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <SelectField label="Event" value={selectedEvent} onValueChange={setSelectedEvent} options={allEvents} placeholder="Select event" />
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Available Variables</Label>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATE_VARS.map((tok) => (
                    <Badge key={tok} variant="secondary" className="font-mono text-xs cursor-pointer" onClick={() => { void navigator.clipboard?.writeText(tok); toast.success(`Copied ${tok}`); }}>{tok}</Badge>
                  ))}
                </div>
              </div>
            </div>
            <Field label="Email Subject" htmlFor="email-subject"><Input id="email-subject" value={activeTemplate.emailSubject} onChange={(e) => patchTemplate({ emailSubject: e.target.value })} placeholder="Shipment {{trackingNumber}} update" /></Field>
            <Field label="Email Body" htmlFor="email-body"><Textarea id="email-body" rows={5} value={activeTemplate.emailBody} onChange={(e) => patchTemplate({ emailBody: e.target.value })} placeholder="Hello {{customerName}}, ..." /></Field>
            <Field label="WhatsApp Message" htmlFor="whatsapp-body"><Textarea id="whatsapp-body" rows={3} value={activeTemplate.whatsappBody} onChange={(e) => patchTemplate({ whatsappBody: e.target.value })} placeholder="Hi {{customerName}}, your shipment {{trackingNumber}} ..." /></Field>
            <div className="flex justify-end">
              <Button type="button" onClick={() => void saveKey("settings_notification_templates", templates, "Notification templates saved")} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white"><Save className="w-4 h-4 mr-1.5" />{saving ? "Saving..." : "Save Templates"}</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          <ChannelCard icon={Mail} iconClass="bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400" title="Email Channel" description="Configure sender identity for automated notification emails." enabled={channels.email.enabled} onToggle={(enabled) => patchChannel("email", { enabled })} cols="md:grid-cols-3">
            <Field label="Sender Name"><Input value={channels.email.senderName} onChange={(e) => patchChannel("email", { senderName: e.target.value })} placeholder="Logistics Notifications" /></Field>
            <Field label="Sender Email"><Input type="email" value={channels.email.senderEmail} onChange={(e) => patchChannel("email", { senderEmail: e.target.value })} placeholder="notifications@company.com" /></Field>
            <Field label="Reply-To Email"><Input type="email" value={channels.email.replyTo} onChange={(e) => patchChannel("email", { replyTo: e.target.value })} placeholder="support@company.com" /></Field>
          </ChannelCard>
          <ChannelCard icon={MessageSquare} iconClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" title="WhatsApp Channel" description="Connect your WhatsApp Business API credentials for alerts." enabled={channels.whatsapp.enabled} onToggle={(enabled) => patchChannel("whatsapp", { enabled })} cols="md:grid-cols-3">
            <SelectField label="Provider" value={channels.whatsapp.provider} onValueChange={(provider) => patchChannel("whatsapp", { provider })} options={["Meta Cloud API", "Twilio", "360dialog"]} />
            <Field label="Phone Number / Sender ID"><Input value={channels.whatsapp.phoneNumberId} onChange={(e) => patchChannel("whatsapp", { phoneNumberId: e.target.value })} placeholder="+1 555 019 2834" /></Field>
            <Field label="API Token"><Input type="password" value={channels.whatsapp.apiToken} onChange={(e) => patchChannel("whatsapp", { apiToken: e.target.value })} placeholder="Enter provider API token" /></Field>
          </ChannelCard>
          <ChannelCard icon={Webhook} iconClass="bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400" title="Webhook Channel" description="Send JSON event payloads to an external HTTP endpoint." enabled={channels.webhook.enabled} onToggle={(enabled) => patchChannel("webhook", { enabled })} cols="md:grid-cols-2">
            <Field label="Endpoint URL"><Input type="url" value={channels.webhook.url} onChange={(e) => patchChannel("webhook", { url: e.target.value })} placeholder="https://api.example.com/webhooks/shipments" /></Field>
            <Field label="Signing Secret"><Input type="password" value={channels.webhook.secret} onChange={(e) => patchChannel("webhook", { secret: e.target.value })} placeholder="whsec_..." /></Field>
          </ChannelCard>
          <div className="flex justify-end">
            <Button type="button" onClick={() => void saveChannels()} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white"><Save className="w-4 h-4 mr-1.5" />{saving ? "Saving..." : "Save Channels"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChannelCard({ icon: Icon, iconClass, title, description, enabled, onToggle, cols, children }: {
  icon: LucideIcon; iconClass: string; title: string; description: string; enabled: boolean; onToggle: (v: boolean) => void; cols: string; children: ReactNode;
}) {
  return (
    <Card className="rounded-xl">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${iconClass}`}><Icon className="w-5 h-5" /></div>
          <div><CardTitle className="text-lg">{title}</CardTitle><CardDescription>{description}</CardDescription></div>
        </div>
        <Switch checked={enabled} onCheckedChange={onToggle} className="data-[state=checked]:bg-indigo-600" />
      </CardHeader>
      <CardContent className={`grid grid-cols-1 ${cols} gap-4`}>{children}</CardContent>
    </Card>
  );
}
