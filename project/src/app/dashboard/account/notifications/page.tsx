"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  FileText,
  Mail,
  MessageSquare,
  Plus,
  Radio,
  Save,
  Trash2,
  Webhook,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

type NotificationTab = "rules" | "templates" | "channels";

interface NotificationRule {
  event: string;
  email: boolean;
  whatsapp: boolean;
  webhook: boolean;
}

interface NotificationTemplate {
  event: string;
  emailSubject: string;
  emailBody: string;
  whatsappBody: string;
}

interface NotificationChannels {
  email: {
    enabled: boolean;
    senderName: string;
    senderEmail: string;
    replyTo: string;
  };
  whatsapp: {
    enabled: boolean;
    provider: string;
    phoneNumberId: string;
    apiToken: string;
  };
  webhook: {
    enabled: boolean;
    url: string;
    secret: string;
  };
}

const DEFAULT_RULES: NotificationRule[] = [
  { event: "Shipment Created", email: true, whatsapp: false, webhook: false },
  { event: "Out for Delivery", email: true, whatsapp: false, webhook: false },
  { event: "Delivered", email: true, whatsapp: false, webhook: false },
  { event: "Exception", email: true, whatsapp: false, webhook: false },
];

const DEFAULT_CHANNELS: NotificationChannels = {
  email: {
    enabled: true,
    senderName: "Logistics Notifications",
    senderEmail: "",
    replyTo: "",
  },
  whatsapp: {
    enabled: false,
    provider: "Meta Cloud API",
    phoneNumberId: "",
    apiToken: "",
  },
  webhook: {
    enabled: false,
    url: "",
    secret: "",
  },
};

const TEMPLATE_VARIABLES = [
  "{{trackingNumber}}",
  "{{customerName}}",
  "{{status}}",
  "{{origin}}",
  "{{destination}}",
];

export default function AccountNotificationsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NotificationTab>("rules");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Rules state
  const [rules, setRules] = useState<NotificationRule[]>(DEFAULT_RULES);
  const [newEventName, setNewEventName] = useState("");

  // Templates state
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<string>("Shipment Created");

  // Channels state
  const [channels, setChannels] = useState<NotificationChannels>(DEFAULT_CHANNELS);

  useEffect(() => {
    void loadNotificationSettings();
  }, []);

  const loadNotificationSettings = async () => {
    setLoading(true);
    try {
      const [rulesRes, templatesRes, channelsRes] = await Promise.all([
        fetch("/api/settings/custom?key=settings_notifications"),
        fetch("/api/settings/custom?key=settings_notification_templates"),
        fetch("/api/settings/custom?key=settings_notification_channels"),
      ]);

      let loadedRules = DEFAULT_RULES;
      if (rulesRes.ok) {
        const d = await rulesRes.json();
        if (d.value) {
          loadedRules = JSON.parse(d.value);
          setRules(loadedRules);
        }
      }

      if (templatesRes.ok) {
        const d = await templatesRes.json();
        if (d.value) {
          const parsed: NotificationTemplate[] = JSON.parse(d.value);
          setTemplates(parsed);
          if (parsed.length > 0) {
            setSelectedEvent(parsed[0].event);
          }
        }
      }

      if (channelsRes.ok) {
        const d = await channelsRes.json();
        if (d.value) {
          setChannels({ ...DEFAULT_CHANNELS, ...JSON.parse(d.value) });
        }
      }
    } catch {
      toast.error("Failed to load notification settings");
    } finally {
      setLoading(false);
    }
  };

  const saveCustomSetting = async (key: string, value: unknown, successMessage: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: JSON.stringify(value) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Failed to save notification settings");
        return false;
      }
      toast.success(successMessage);
      return true;
    } catch {
      toast.error("Failed to save notification settings");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (
    index: number,
    channel: "email" | "whatsapp" | "webhook",
    val: boolean
  ) => {
    const previous = rules;
    const updated = rules.map((row, idx) =>
      idx === index ? { ...row, [channel]: val } : row
    );
    setRules(updated);

    const ok = await saveCustomSetting(
      "settings_notifications",
      updated,
      "Notification rule updated"
    );
    if (!ok) setRules(previous);
  };

  const handleAddRule = async () => {
    const trimmed = newEventName.trim();
    if (!trimmed) {
      toast.error("Please enter an event name");
      return;
    }
    if (rules.some((r) => r.event.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("A rule for this event already exists");
      return;
    }

    const updatedRules = [
      ...rules,
      { event: trimmed, email: true, whatsapp: false, webhook: false },
    ];
    setRules(updatedRules);
    setNewEventName("");

    const ok = await saveCustomSetting(
      "settings_notifications",
      updatedRules,
      `Added rule for "${trimmed}"`
    );
    if (ok && !templates.some((t) => t.event.toLowerCase() === trimmed.toLowerCase())) {
      const updatedTemplates = [
        ...templates,
        {
          event: trimmed,
          emailSubject: `${trimmed}: Shipment {{trackingNumber}}`,
          emailBody: `Hello {{customerName}},\n\nUpdate for shipment {{trackingNumber}}: ${trimmed}.`,
          whatsappBody: `Hi {{customerName}}, update for shipment {{trackingNumber}}: ${trimmed}.`,
        },
      ];
      setTemplates(updatedTemplates);
      await fetch("/api/settings/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "settings_notification_templates",
          value: JSON.stringify(updatedTemplates),
        }),
      });
    }
  };

  const handleDeleteRule = async (index: number) => {
    const target = rules[index];
    const updated = rules.filter((_, idx) => idx !== index);
    setRules(updated);
    const ok = await saveCustomSetting(
      "settings_notifications",
      updated,
      `Removed rule for "${target.event}"`
    );
    if (!ok) setRules(rules);
  };

  const activeTemplate =
    templates.find((t) => t.event === selectedEvent) || {
      event: selectedEvent,
      emailSubject: "",
      emailBody: "",
      whatsappBody: "",
    };

  const updateActiveTemplate = (patch: Partial<NotificationTemplate>) => {
    setTemplates((prev) => {
      const exists = prev.some((t) => t.event === selectedEvent);
      if (!exists) {
        return [...prev, { ...activeTemplate, ...patch }];
      }
      return prev.map((t) => (t.event === selectedEvent ? { ...t, ...patch } : t));
    });
  };

  const handleSaveTemplates = async () => {
    await saveCustomSetting(
      "settings_notification_templates",
      templates,
      "Notification templates saved"
    );
  };

  const handleSaveChannels = async () => {
    if (channels.webhook.enabled && channels.webhook.url.trim()) {
      try {
        new URL(channels.webhook.url.trim());
      } catch {
        toast.error("Please enter a valid Webhook URL (including https://)");
        return;
      }
    }
    await saveCustomSetting(
      "settings_notification_channels",
      channels,
      "Notification channels saved"
    );
  };

  const allTemplateEvents = Array.from(
    new Set([...rules.map((r) => r.event), ...templates.map((t) => t.event)])
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-indigo-600" />
              Notification Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Manage notification rules, message templates, and delivery channels.
            </p>
          </div>
        </div>
      </div>

      {/* Inner tab switcher: Rules, Templates, Channels */}
      <div className="flex border border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-900 rounded-lg p-1 max-w-md">
        {[
          { id: "rules" as const, label: "Rules", icon: Bell },
          { id: "templates" as const, label: "Templates", icon: FileText },
          { id: "channels" as const, label: "Channels", icon: Radio },
        ].map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm font-semibold rounded-md transition-all cursor-pointer ${
                active
                  ? "bg-white dark:bg-zinc-800 shadow-sm border border-gray-200/80 dark:border-zinc-700 text-indigo-600 dark:text-indigo-400"
                  : "text-gray-500 hover:text-gray-800 dark:text-zinc-400 dark:hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading notification settings...
          </CardContent>
        </Card>
      ) : (
        <>
          {/* TAB 1: RULES */}
          {activeTab === "rules" && (
            <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
              <CardHeader className="border-b border-gray-100 dark:border-zinc-800 pb-5">
                <CardTitle className="text-xl font-bold">Notification Rules</CardTitle>
                <CardDescription>
                  Choose which delivery channels trigger for each shipment event.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                <div className="flex flex-col sm:flex-row gap-3">
                  <Input
                    value={newEventName}
                    onChange={(e) => setNewEventName(e.target.value)}
                    placeholder="Add custom event (e.g. Customs Cleared)"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddRule();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    onClick={handleAddRule}
                    disabled={saving}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                  >
                    <Plus className="w-4 h-4 mr-1.5" />
                    Add Rule
                  </Button>
                </div>

                <div className="overflow-x-auto border border-gray-100 dark:border-zinc-800 rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-zinc-800/40 text-xs font-bold text-gray-500 dark:text-zinc-400 border-b border-gray-100 dark:border-zinc-800">
                        <th className="px-5 py-4 w-1/3">Event</th>
                        <th className="px-5 py-4">Email</th>
                        <th className="px-5 py-4">WhatsApp</th>
                        <th className="px-5 py-4">Webhook</th>
                        <th className="px-5 py-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-zinc-800 text-sm">
                      {rules.map((row, index) => (
                        <tr
                          key={row.event}
                          className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/20"
                        >
                          <td className="px-5 py-4 font-semibold text-gray-900 dark:text-white">
                            {row.event}
                          </td>
                          <td className="px-5 py-4">
                            <Switch
                              checked={row.email}
                              onCheckedChange={(val) =>
                                handleToggleRule(index, "email", val)
                              }
                              className="data-[state=checked]:bg-indigo-600"
                            />
                          </td>
                          <td className="px-5 py-4">
                            <Switch
                              checked={row.whatsapp}
                              onCheckedChange={(val) =>
                                handleToggleRule(index, "whatsapp", val)
                              }
                              className="data-[state=checked]:bg-indigo-600"
                            />
                          </td>
                          <td className="px-5 py-4">
                            <Switch
                              checked={row.webhook}
                              onCheckedChange={(val) =>
                                handleToggleRule(index, "webhook", val)
                              }
                              className="data-[state=checked]:bg-indigo-600"
                            />
                          </td>
                          <td className="px-5 py-4 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteRule(index)}
                              className="text-muted-foreground hover:text-red-600"
                              aria-label={`Delete ${row.event} rule`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                      {rules.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-5 py-8 text-center text-muted-foreground"
                          >
                            No notification rules configured yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* TAB 2: TEMPLATES */}
          {activeTab === "templates" && (
            <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
              <CardHeader className="border-b border-gray-100 dark:border-zinc-800 pb-5">
                <CardTitle className="text-xl font-bold">Notification Templates</CardTitle>
                <CardDescription>
                  Customize Email and WhatsApp message content for each event.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <div className="space-y-2">
                    <Label>Event</Label>
                    <Select value={selectedEvent} onValueChange={setSelectedEvent}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select event" />
                      </SelectTrigger>
                      <SelectContent>
                        {allTemplateEvents.map((ev) => (
                          <SelectItem key={ev} value={ev}>
                            {ev}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">
                      Available Variables
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {TEMPLATE_VARIABLES.map((token) => (
                        <Badge
                          key={token}
                          variant="secondary"
                          className="font-mono text-xs cursor-pointer"
                          onClick={() => {
                            navigator.clipboard?.writeText(token);
                            toast.success(`Copied ${token}`);
                          }}
                        >
                          {token}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email-subject">Email Subject</Label>
                  <Input
                    id="email-subject"
                    value={activeTemplate.emailSubject}
                    onChange={(e) =>
                      updateActiveTemplate({ emailSubject: e.target.value })
                    }
                    placeholder="Shipment {{trackingNumber}} update"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email-body">Email Body</Label>
                  <Textarea
                    id="email-body"
                    rows={5}
                    value={activeTemplate.emailBody}
                    onChange={(e) =>
                      updateActiveTemplate({ emailBody: e.target.value })
                    }
                    placeholder="Hello {{customerName}}, ..."
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="whatsapp-body">WhatsApp Message</Label>
                  <Textarea
                    id="whatsapp-body"
                    rows={3}
                    value={activeTemplate.whatsappBody}
                    onChange={(e) =>
                      updateActiveTemplate({ whatsappBody: e.target.value })
                    }
                    placeholder="Hi {{customerName}}, your shipment {{trackingNumber}} ..."
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleSaveTemplates}
                    disabled={saving}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white"
                  >
                    <Save className="w-4 h-4 mr-1.5" />
                    {saving ? "Saving..." : "Save Templates"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* TAB 3: CHANNELS */}
          {activeTab === "channels" && (
            <div className="space-y-6">
              {/* Email Channel */}
              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">Email Channel</CardTitle>
                      <CardDescription>
                        Configure sender identity for automated notification emails.
                      </CardDescription>
                    </div>
                  </div>
                  <Switch
                    checked={channels.email.enabled}
                    onCheckedChange={(val) =>
                      setChannels((prev) => ({
                        ...prev,
                        email: { ...prev.email, enabled: val },
                      }))
                    }
                    className="data-[state=checked]:bg-indigo-600"
                  />
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Sender Name</Label>
                    <Input
                      value={channels.email.senderName}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          email: { ...prev.email, senderName: e.target.value },
                        }))
                      }
                      placeholder="Logistics Notifications"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Sender Email</Label>
                    <Input
                      type="email"
                      value={channels.email.senderEmail}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          email: { ...prev.email, senderEmail: e.target.value },
                        }))
                      }
                      placeholder="notifications@company.com"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Reply-To Email</Label>
                    <Input
                      type="email"
                      value={channels.email.replyTo}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          email: { ...prev.email, replyTo: e.target.value },
                        }))
                      }
                      placeholder="support@company.com"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* WhatsApp Channel */}
              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">WhatsApp Channel</CardTitle>
                      <CardDescription>
                        Connect your WhatsApp Business API credentials for alerts.
                      </CardDescription>
                    </div>
                  </div>
                  <Switch
                    checked={channels.whatsapp.enabled}
                    onCheckedChange={(val) =>
                      setChannels((prev) => ({
                        ...prev,
                        whatsapp: { ...prev.whatsapp, enabled: val },
                      }))
                    }
                    className="data-[state=checked]:bg-indigo-600"
                  />
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Provider</Label>
                    <Select
                      value={channels.whatsapp.provider}
                      onValueChange={(val) =>
                        setChannels((prev) => ({
                          ...prev,
                          whatsapp: { ...prev.whatsapp, provider: val },
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Meta Cloud API">Meta Cloud API</SelectItem>
                        <SelectItem value="Twilio">Twilio</SelectItem>
                        <SelectItem value="360dialog">360dialog</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Phone Number / Sender ID</Label>
                    <Input
                      value={channels.whatsapp.phoneNumberId}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          whatsapp: { ...prev.whatsapp, phoneNumberId: e.target.value },
                        }))
                      }
                      placeholder="+1 555 019 2834"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>API Token</Label>
                    <Input
                      type="password"
                      value={channels.whatsapp.apiToken}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          whatsapp: { ...prev.whatsapp, apiToken: e.target.value },
                        }))
                      }
                      placeholder="Enter provider API token"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Webhook Channel */}
              <Card className="shadow-sm border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-xl">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
                      <Webhook className="w-5 h-5" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">Webhook Channel</CardTitle>
                      <CardDescription>
                        Send JSON event payloads to an external HTTP endpoint.
                      </CardDescription>
                    </div>
                  </div>
                  <Switch
                    checked={channels.webhook.enabled}
                    onCheckedChange={(val) =>
                      setChannels((prev) => ({
                        ...prev,
                        webhook: { ...prev.webhook, enabled: val },
                      }))
                    }
                    className="data-[state=checked]:bg-indigo-600"
                  />
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Endpoint URL</Label>
                    <Input
                      type="url"
                      value={channels.webhook.url}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          webhook: { ...prev.webhook, url: e.target.value },
                        }))
                      }
                      placeholder="https://api.example.com/webhooks/shipments"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Signing Secret</Label>
                    <Input
                      type="password"
                      value={channels.webhook.secret}
                      onChange={(e) =>
                        setChannels((prev) => ({
                          ...prev,
                          webhook: { ...prev.webhook, secret: e.target.value },
                        }))
                      }
                      placeholder="whsec_..."
                    />
                  </div>
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleSaveChannels}
                  disabled={saving}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <Save className="w-4 h-4 mr-1.5" />
                  {saving ? "Saving..." : "Save Channels"}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
