"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MarketplaceNotificationItem, NotificationPreference } from "@/lib/marketplace/types";
import { MKT_BTN_PRIMARY, mktFetch } from "./shared";

const PREF_TOGGLES = [
  ["inAppEnabled", "In-App Notifications"],
  ["emailEnabled", "Email Notifications"],
  ["whatsappEnabled", "WhatsApp Business Alerts"],
  ["rfqUpdates", "RFQ Match & Expiry Alerts"],
  ["quoteUpdates", "New & Revised Quote Alerts"],
  ["messageUpdates", "Direct Message Alerts"],
] as const;

export default function MarketplaceNotificationCenter({
  isAuthenticated, onSelectInquiry,
}: {
  isAuthenticated: boolean; onSelectInquiry: (inquiryId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"feed" | "prefs">("feed");
  const [notifications, setNotifications] = useState<MarketplaceNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState<NotificationPreference | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    const res = await mktFetch<{ inAppNotifications?: MarketplaceNotificationItem[]; inAppUnreadCount?: number; preferences?: NotificationPreference }>("/api/marketplace/notifications", { silent: true });
    if (!res.ok) return;
    setNotifications(res.data.inAppNotifications ?? []);
    setUnreadCount(Number(res.data.inAppUnreadCount ?? 0));
    if (res.data.preferences) setPrefs(res.data.preferences);
  }, [isAuthenticated]);

  useEffect(() => { void loadNotifications(); }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    const res = await mktFetch("/api/marketplace/notifications", { method: "PATCH", body: { markAllRead: true }, silent: true });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSavingPrefs(true);
    const res = await mktFetch("/api/marketplace/notifications", {
      method: "PATCH", body: { preferences: prefs }, fallbackError: "Unable to save notification preferences.",
    });
    setSavingPrefs(false);
    if (!res.ok) return;
    toast.success("Notification preferences saved!");
    setTab("feed");
  };

  if (!isAuthenticated) return null;

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); void loadNotifications(); }} aria-label="Notification Centre" className="relative inline-flex items-center justify-center h-9 w-9 rounded-lg border border-blue-200/80 dark:border-zinc-800 bg-[#F8FBFF] dark:bg-zinc-900 text-[#0B1F3A] dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-zinc-800 cursor-pointer">
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 rounded-full bg-[#0057FF] text-white text-[10px] font-bold px-1.5 min-w-[18px] h-[18px] flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg bg-white dark:bg-zinc-900">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2"><Bell className="w-4 h-4 text-[#0057FF]" />Notification Centre</span>
              <div className="flex items-center gap-1.5">
                <Button type="button" size="sm" variant={tab === "feed" ? "default" : "outline"} onClick={() => setTab("feed")} className="h-7 text-xs cursor-pointer">Inbox ({unreadCount})</Button>
                <Button type="button" size="sm" variant={tab === "prefs" ? "default" : "outline"} onClick={() => setTab("prefs")} className="h-7 text-xs cursor-pointer"><Settings2 className="w-3.5 h-3.5 mr-1" />Preferences</Button>
              </div>
            </DialogTitle>
            <DialogDescription>Real-time in-app, email, and WhatsApp Business alerts linked to your RFQs, quotes, and shipments.</DialogDescription>
          </DialogHeader>

          {tab === "feed" ? (
            <div className="space-y-3">
              {unreadCount > 0 && (
                <div className="flex justify-end">
                  <Button type="button" size="sm" variant="ghost" onClick={() => void handleMarkAllRead()} className="h-7 text-xs text-[#0057FF] cursor-pointer"><CheckCheck className="w-3.5 h-3.5 mr-1" />Mark all read</Button>
                </div>
              )}
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">No notifications yet. Activity on your RFQs, quotes, and messages will appear here.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {notifications.map((n) => (
                    <button key={n.id} type="button" onClick={() => { if (n.inquiryId) { onSelectInquiry(n.inquiryId); setOpen(false); } }} className={`w-full text-left rounded-xl border p-3 text-xs transition-colors cursor-pointer ${n.isRead ? "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950" : "border-blue-200 bg-blue-50/70 dark:border-blue-800/70 dark:bg-blue-950/30"}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0B1F3A] dark:text-white">{n.title}</span>
                        <span className="text-[10px] font-bold uppercase text-[#0057FF]">{n.category}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{n.body}</p>
                      <p className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : prefs && (
            <form onSubmit={handleSavePrefs} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-[#0B1F3A] dark:text-slate-200">WhatsApp Business Number (with country code)</label>
                <Input value={prefs.whatsappNumber ?? ""} onChange={(e) => setPrefs({ ...prefs, whatsappNumber: e.target.value })} placeholder="+92 300 0000000" className="h-9 text-xs" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PREF_TOGGLES.map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                    <Checkbox checked={prefs[key]} onCheckedChange={(v) => setPrefs({ ...prefs, [key]: Boolean(v) })} />{label}
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={savingPrefs} className={`rounded-lg text-xs ${MKT_BTN_PRIMARY}`}>{savingPrefs ? "Saving..." : "Save Preferences"}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
