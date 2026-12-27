"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu, Bell, Maximize2, Minimize2, Search, Package, Globe, User, Users,
  CreditCard, Shield, Activity, Languages, Sun, Moon, Monitor, LogOut, ArrowRight, ChevronRight,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRegional } from "@/components/RegionalContext";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { clearCachedPermissionState, usePermissions } from "@/components/PermissionContext";
import { getClientSession, clearClientSessionCache, clearOrgCurrentCache, fetchOrgCurrentCached } from "@/lib/clientSession";

const TOP_LANGUAGES = [
  { name: "Indonesian", nativeName: "Bahasa Indonesia", code: "id", flag: "id" },
  { name: "German", nativeName: "Deutsch", code: "de", flag: "de" },
  { name: "English", nativeName: "English", code: "en", flag: "gb" },
  { name: "Spanish", nativeName: "Español", code: "es", flag: "es" },
  { name: "French", nativeName: "Français", code: "fr", flag: "fr" },
  { name: "Portuguese", nativeName: "Português", code: "pt", flag: "pt" },
  { name: "Turkish", nativeName: "Türkçe", code: "tr", flag: "tr" },
  { name: "Russian", nativeName: "Русский", code: "ru", flag: "ru" },
  { name: "Arabic", nativeName: "العربية", code: "ar", flag: "sa" },
  { name: "Urdu", nativeName: "اردو", code: "ur", flag: "pk" },
  { name: "Hindi", nativeName: "हिन्दी", code: "hi", flag: "in" },
  { name: "Chinese (Simplified)", nativeName: "中文", code: "zh-CN", flag: "cn" },
  { name: "Japanese", nativeName: "日本語", code: "ja", flag: "jp" },
] as const;

type GtWindow = Window & {
  __pssGtDomPatched?: boolean;
  googleTranslateElementInit?: () => void;
  google?: { translate?: { TranslateElement?: new (cfg: Record<string, unknown>, id: string) => unknown } };
};
type VendorDoc = Document & {
  webkitFullscreenEnabled?: boolean; mozFullScreenEnabled?: boolean; msFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element; mozFullScreenElement?: Element; msFullscreenElement?: Element;
  webkitExitFullscreen?: () => Promise<void>; mozCancelFullScreen?: () => Promise<void>; msExitFullscreen?: () => Promise<void>;
};
type VendorElem = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>; mozRequestFullScreen?: () => Promise<void>; msRequestFullscreen?: () => Promise<void>;
};

const MENU_LINK_CLS = "flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground";
const THEME_OPTIONS = [
  { id: "light", label: "Light theme", Icon: Sun },
  { id: "dark", label: "Dark theme", Icon: Moon },
  { id: "system", label: "System theme", Icon: Monitor },
] as const;

export default function Navbar({ onToggleSidebar, isSidebarOpen }: { onToggleSidebar: () => void; isSidebarOpen: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { hasFeature } = usePermissions();
  const { theme, setTheme } = useTheme();
  const { currency, countryCode, timeZone } = useRegional();

  const [userName, setUserName] = useState("User");
  const [userEmail, setUserEmail] = useState("");
  const [orgRole, setOrgRole] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [publicToolsDisabled, setPublicToolsDisabled] = useState(true);
  const [language, setLanguage] = useState("English");
  const [languageDialogOpen, setLanguageDialogOpen] = useState(false);
  const [languageSearch, setLanguageSearch] = useState("");
  const [mktNotifications, setMktNotifications] = useState<{
    unreadCount: number; openInquiriesCount: number;
    items: Array<{ id: string; kind: "rfq" | "quote" | "message"; title: string; subtitle: string; createdAt: string; href: string }>;
  }>({ unreadCount: 0, openInquiriesCount: 0, items: [] });

  const applyGoogleTranslate = useCallback((langCode: string) => {
    if (typeof window === "undefined") return;
    const w = window as GtWindow;
    if (!w.__pssGtDomPatched && typeof Node !== "undefined") {
      w.__pssGtDomPatched = true;
      const origRemoveChild = Node.prototype.removeChild;
      Node.prototype.removeChild = function <T extends Node>(child: T): T {
        return child.parentNode !== this ? child : (origRemoveChild.apply(this, [child]) as T);
      };
      const origInsertBefore = Node.prototype.insertBefore;
      Node.prototype.insertBefore = function <T extends Node>(newNode: T, ref: Node | null): T {
        return ref && ref.parentNode !== this ? newNode : (origInsertBefore.apply(this, [newNode, ref]) as T);
      };
    }

    const setCookie = (value: string, expired = false) => {
      const exp = expired ? "expires=Thu, 01 Jan 1970 00:00:00 UTC; " : "";
      document.cookie = `googtrans=${value}; ${exp}path=/;`;
      const host = window.location.hostname;
      if (host && host !== "localhost") {
        document.cookie = `googtrans=${value}; ${exp}path=/; domain=${host};`;
        const parts = host.split(".");
        if (parts.length >= 2) document.cookie = `googtrans=${value}; ${exp}path=/; domain=.${parts.slice(-2).join(".")};`;
      }
    };

    if (langCode === "en") {
      setCookie("", true);
      const combo = document.querySelector<HTMLSelectElement>(".goog-te-combo");
      if (combo && combo.value && combo.value !== "en") {
        combo.value = "en";
        combo.dispatchEvent(new Event("change", { bubbles: true }));
        window.location.reload();
      }
      return;
    }

    setCookie(`/en/${langCode}`);
    const triggerCombo = () => {
      const combo = document.querySelector<HTMLSelectElement>(".goog-te-combo");
      if (!combo) return false;
      combo.value = langCode;
      combo.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    };
    if (triggerCombo()) return;

    const waitCombo = (left = 20) => { if (!triggerCombo() && left > 0) window.setTimeout(() => waitCombo(left - 1), 250); };
    w.googleTranslateElementInit = () => {
      const Ctor = w.google?.translate?.TranslateElement;
      if (!Ctor) return;
      const el = document.getElementById("google_translate_element");
      if (el && !el.hasChildNodes()) {
        new Ctor({ pageLanguage: "en", includedLanguages: TOP_LANGUAGES.map((l) => l.code).join(","), autoDisplay: false }, "google_translate_element");
      }
      waitCombo(20);
    };

    if (!document.getElementById("google-translate-script")) {
      const script = document.createElement("script");
      script.id = "google-translate-script";
      script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
      script.async = true;
      document.body.appendChild(script);
    } else if (w.google?.translate?.TranslateElement) {
      w.googleTranslateElementInit();
    } else {
      waitCombo(20);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem("pss_language");
    const match = saved
      ? TOP_LANGUAGES.find((l) => l.name === saved)
      : typeof navigator !== "undefined" && navigator.language
        ? TOP_LANGUAGES.find((l) => navigator.language.toLowerCase() === l.code.toLowerCase()) ||
          TOP_LANGUAGES.find((l) => navigator.language.toLowerCase().startsWith(`${l.code.split("-")[0].toLowerCase()}-`))
        : undefined;
    if (saved) setLanguage(saved);
    if (match) {
      if (!saved && match.code !== "en") setLanguage(match.name);
      document.documentElement.lang = match.code;
      if (match.code !== "en") applyGoogleTranslate(match.code);
    }
  }, [applyGoogleTranslate]);

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    setLanguageDialogOpen(false);
    setLanguageSearch("");
    if (typeof window !== "undefined") {
      window.localStorage.setItem("pss_language", nextLang);
      const match = TOP_LANGUAGES.find((l) => l.name === nextLang);
      if (match) { document.documentElement.lang = match.code; applyGoogleTranslate(match.code); }
    }
    toast.success(`Language changed to ${nextLang}`);
  };

  const doc = typeof document !== "undefined" ? (document as VendorDoc) : null;
  const isFullscreenSupported = Boolean(doc && (doc.fullscreenEnabled || doc.webkitFullscreenEnabled || doc.mozFullScreenEnabled || doc.msFullscreenEnabled));

  const toggleFullscreen = async () => {
    if (!doc) return;
    const root = doc.documentElement as VendorElem;
    try {
      if (!isFullscreen) await (root.requestFullscreen?.() ?? root.webkitRequestFullscreen?.() ?? root.mozRequestFullScreen?.() ?? root.msRequestFullscreen?.());
      else await (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.() ?? doc.mozCancelFullScreen?.() ?? doc.msExitFullscreen?.());
    } catch (err) { console.error("Error toggling fullscreen:", err); }
  };

  useEffect(() => {
    const events = ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange", "MSFullscreenChange"] as const;
    const sync = () => {
      const d = document as VendorDoc;
      setIsFullscreen(Boolean(d.fullscreenElement || d.webkitFullscreenElement || d.mozFullScreenElement || d.msFullscreenElement));
    };
    events.forEach((ev) => document.addEventListener(ev, sync));
    return () => { events.forEach((ev) => document.removeEventListener(ev, sync)); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    getClientSession().then((user) => {
      if (cancelled || !user) return;
      setUserName(user.name || "User");
      setUserEmail((user.email || "").trim().toLowerCase());
      setOrgRole(user.orgRole || "");
      setIsSuperAdmin(user.platformRole === "SUPER_ADMIN");
    });
    return () => { cancelled = true; };
  }, []);

  const loadOrg = useCallback(async (force = false) => {
    try {
      if (force) clearOrgCurrentCache();
      const data = await fetchOrgCurrentCached({ force });
      if (data?.success && data.organization) {
        setLogoUrl(data.organization.logoUrl || null);
        setCompanyName(data.organization.name || "");
      }
    } catch (e) { console.error("Failed to load navbar org logo", e); }
  }, []);

  useEffect(() => {
    void loadOrg(false);
    const onBrandingUpdated = () => { void loadOrg(true); };
    window.addEventListener("orgBrandingUpdated", onBrandingUpdated);
    return () => window.removeEventListener("orgBrandingUpdated", onBrandingUpdated);
  }, [loadOrg]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const loadNotifications = async () => {
      try {
        const res = await fetch("/api/marketplace/notifications", {
          cache: "no-store",
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && data) {
          const unreadCount = Number(data.unreadCount ?? 0);
          const openInquiriesCount = Number(data.openInquiriesCount ?? 0);
          const items = Array.isArray(data.items) ? data.items : [];
          setMktNotifications((prev) => {
            if (
              prev.unreadCount === unreadCount &&
              prev.openInquiriesCount === openInquiriesCount &&
              prev.items.length === items.length &&
              prev.items.every((it, idx) => it.id === items[idx]?.id)
            ) {
              return prev;
            }
            return { unreadCount, openInquiriesCount, items };
          });
        }
      } catch { /* ignore */ }
    };
    void loadNotifications();
    const id = setInterval(() => { if (document.visibilityState === "visible") void loadNotifications(); }, 60000);
    return () => { active = false; controller.abort(); clearInterval(id); };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/public-tools", { cache: "no-store", credentials: "include", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (active && data) setPublicToolsDisabled(Boolean(data.disabled)); })
      .catch((e) => {
        if (!(e instanceof Error && e.name === "AbortError")) {
          console.error("Failed to load public tools flag", e);
        }
      });
    return () => { active = false; controller.abort(); };
  }, []);

  const handleTogglePublicTools = useCallback(async () => {
    const prev = publicToolsDisabled;
    setPublicToolsDisabled(!prev);
    try {
      const res = await fetch("/api/public-tools", {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ disabled: !prev }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPublicToolsDisabled(prev); console.error("Failed to update public tools flag", data?.error || res.status); return; }
      setPublicToolsDisabled(Boolean(data?.disabled));
    } catch (e) { setPublicToolsDisabled(prev); console.error("Failed to update public tools flag", e); }
  }, [publicToolsDisabled]);

  const handleLogout = useCallback(async () => {
    clearClientSessionCache();
    clearCachedPermissionState();
    try { await fetch("/api/logout", { method: "POST" }); } catch { /* redirect anyway */ }
    router.push("/auth/login");
  }, [router]);

  const profileMenuItems = useMemo(
    () => [
      { href: "/dashboard/settings/billing", label: "Plan & Billing", Icon: CreditCard, show: true },
      { href: "/dashboard/profile", label: "Account information", Icon: User, show: true },
      { href: "/dashboard/users", label: "Users, Teams & Roles", Icon: Users, show: isSuperAdmin || orgRole === "OWNER" },
      { href: "/dashboard/account/security", label: "Security", Icon: Shield, show: true },
      { href: "/dashboard/account/activity", label: "Account activity", Icon: Activity, show: true },
      { href: "/dashboard/account/notifications", label: "Notification settings", Icon: Bell, show: true },
    ],
    [isSuperAdmin, orgRole]
  );

  const filteredLangs = useMemo(() => {
    const langQuery = languageSearch.trim().toLowerCase();
    return TOP_LANGUAGES.filter(
      (l) => !langQuery || l.name.toLowerCase().includes(langQuery) || l.nativeName.toLowerCase().includes(langQuery) || l.code.toLowerCase().includes(langQuery)
    );
  }, [languageSearch]);

  return (
    <header className="w-full h-16 bg-white dark:bg-card border-b border-gray-200 dark:border-zinc-700 px-6 flex items-center justify-between shadow-sm z-50 transition-all duration-300 ease-in-out">
      <div className="flex items-center gap-4 relative">
        <button onClick={onToggleSidebar} className={`text-gray-700 dark:text-gray-300 hover:text-gray-900 text-2xl focus:outline-none transition-transform duration-300 ${isSidebarOpen ? "rotate-0" : "rotate-90"}`}>
          <Menu className="w-6 h-6" />
        </button>
        <Link href="/dashboard" className={`transition-all duration-300 ease-in-out ${isSidebarOpen ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-4 pointer-events-none"}`}>
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={`${companyName} Logo`} className="h-12 w-auto object-contain max-w-[180px]" />
          ) : isSuperAdmin ? (
            <Image src="/logo_final.png" alt="PSS Logo" width={160} height={56} priority className="h-14 w-auto object-contain" />
          ) : (
            <div className="flex items-center gap-2.5 h-11 px-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/20 text-foreground shadow-xs font-semibold text-xs transition-all hover:bg-slate-100/50 dark:hover:bg-zinc-900/40">
              <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-655 dark:text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                {companyName ? companyName[0].toUpperCase() : "O"}
              </div>
              <span className="max-w-[120px] truncate text-slate-800 dark:text-slate-200 font-bold uppercase tracking-wide">{companyName || "Org"}</span>
            </div>
          )}
        </Link>
      </div>

      <div className="flex items-center gap-4 lg:gap-5">
        <Link href="/tracking" className="flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-emerald-500 to-teal-600 text-white hover:from-emerald-600 hover:to-teal-700" title="Track Shipment">
          <Package className="w-5 h-5" /><span className="text-sm font-medium">Tracking</span>
        </Link>
        <Link href="/marketplace" className="relative flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-[#0057FF] to-indigo-600 text-white hover:from-[#0046D5] hover:to-indigo-700 shadow-xs" title="Global Courier, Cargo & Freight Marketplace">
          <Globe className="w-5 h-5" /><span className="text-sm font-medium">Marketplace</span>
          {mktNotifications.unreadCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-amber-400 text-[#0B1F3A] text-[11px] font-extrabold tabular-nums">
              {mktNotifications.unreadCount > 99 ? "99+" : mktNotifications.unreadCount}
            </span>
          )}
        </Link>
        {hasFeature("map") && (
          <Link href="/dashboard/remote-area-lookup" className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-purple-500 to-pink-600 text-white hover:from-purple-600 hover:to-pink-700 ${pathname.startsWith("/dashboard/remote-area-lookup") ? "ring-2 ring-purple-300 dark:ring-purple-700" : ""}`} title="Remote Area Lookup">
            <Search className="w-5 h-5" /><span className="text-sm font-medium">Remote Area Lookup</span>
          </Link>
        )}
        {isSuperAdmin && (
          <button type="button" onClick={() => void handleTogglePublicTools()} className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors duration-200 ${publicToolsDisabled ? "border-red-400 text-red-600 bg-red-50" : "border-emerald-400 text-emerald-700 bg-emerald-50"}`} title="Toggle public tools availability for all visitors">
            {publicToolsDisabled ? "Public tools OFF" : "Public tools ON"}
          </button>
        )}
        {isFullscreenSupported && (
          <button onClick={toggleFullscreen} className="text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-gray-100 transition-colors duration-200 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700" title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}>
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Marketplace & Platform Notifications" className="relative text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white transition cursor-pointer focus:outline-none">
              <Bell className="w-6 h-6" />
              {mktNotifications.unreadCount > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full tabular-nums">
                  {mktNotifications.unreadCount > 99 ? "99+" : mktNotifications.unreadCount}
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80 mt-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-lg p-2 text-foreground">
            <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-100 dark:border-zinc-800">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">Marketplace Activity</p>
                <p className="text-[11px] text-muted-foreground">{mktNotifications.openInquiriesCount} open shipping RFQs live</p>
              </div>
              <Link href="/marketplace" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0057FF] hover:underline">Open<ArrowRight className="w-3 h-3" /></Link>
            </div>
            <div className="max-h-72 overflow-y-auto py-1 space-y-1">
              {mktNotifications.items.length === 0 ? (
                <p className="px-3 py-4 text-xs text-center text-muted-foreground">No recent marketplace notifications yet.</p>
              ) : mktNotifications.items.map((item) => (
                <DropdownMenuItem key={item.id} asChild>
                  <Link href={item.href} className="flex flex-col items-start gap-0.5 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 cursor-pointer">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 line-clamp-1">{item.title}</span>
                    <span className="text-[11px] text-muted-foreground line-clamp-1">{item.subtitle}</span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="focus:outline-none flex items-center justify-center">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950/80 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-sm font-semibold text-blue-600 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900 transition-colors shadow-xs">
                {userName[0]?.toUpperCase()}
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 mt-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-xl p-2 text-foreground">
            <div className="px-3 py-2.5 text-sm">
              <div className="font-bold text-slate-900 dark:text-slate-100 text-base leading-tight">{userName}</div>
              <div className="text-xs text-muted-foreground truncate mt-0.5">{userEmail}</div>
              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mt-1.5 uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded w-max">
                {orgRole === "OWNER" ? "Org Owner" : isSuperAdmin ? "Super Admin" : "User / Staff"}
              </div>
            </div>
            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1" />

            {profileMenuItems.filter((i) => i.show).map(({ href, label, Icon }) => (
              <DropdownMenuItem key={href} asChild>
                <Link href={href} className={MENU_LINK_CLS}><Icon className="w-4 h-4 text-slate-500" />{label}</Link>
              </DropdownMenuItem>
            ))}

            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1.5" />

            <DropdownMenuItem asChild>
              <Link href="/dashboard/settings/organization" title={`Time Zone: ${timeZone}`} className={`${MENU_LINK_CLS} justify-between gap-2`}>
                <span className="flex items-center gap-2.5"><Globe className="w-4 h-4 text-slate-500" />Region &amp; Currency</span>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">{countryCode} · {currency}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setLanguageDialogOpen(true); }} className={`${MENU_LINK_CLS} justify-between gap-2`}>
              <span className="flex items-center gap-2.5"><Languages className="w-4 h-4 text-slate-500" />Language</span>
              <span className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{language}<ChevronRight className="w-3.5 h-3.5 opacity-60" /></span>
            </DropdownMenuItem>

            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-foreground">
              <span className="flex items-center gap-2.5"><Sun className="w-4 h-4 text-slate-500" />Theme</span>
              <div className="inline-flex items-center rounded-full border border-slate-200 dark:border-zinc-700 bg-slate-100/80 dark:bg-zinc-900 p-0.5">
                {THEME_OPTIONS.map(({ id, label, Icon }) => (
                  <button key={id} type="button" aria-label={label} onClick={() => setTheme(id)} className={`p-1.5 rounded-full transition-all cursor-pointer ${(theme || "system") === id ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>

            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1.5" />
            <DropdownMenuItem onClick={handleLogout} className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/20 text-sm font-medium text-red-600 dark:text-red-400 transition-colors cursor-pointer">
              <LogOut className="w-4 h-4" />Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div id="google_translate_element" className="fixed -left-[9999px] -top-[9999px] w-px h-px overflow-hidden opacity-0 pointer-events-none" aria-hidden="true" />

      <Dialog open={languageDialogOpen} onOpenChange={(o) => { setLanguageDialogOpen(o); if (!o) setLanguageSearch(""); }}>
        <DialogContent className="sm:max-w-sm rounded-2xl p-5 notranslate">
          <DialogHeader className="text-left space-y-1">
            <DialogTitle className="text-lg font-bold">Select a language</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Your dashboard will be displayed in this language on this device.</DialogDescription>
          </DialogHeader>
          <div className="relative mt-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input type="text" value={languageSearch} onChange={(e) => setLanguageSearch(e.target.value)} placeholder="Search for a language" className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="max-h-[340px] overflow-y-auto space-y-1 pr-1 mt-1">
            {filteredLangs.map((lang) => (
              <button key={lang.code} type="button" onClick={() => handleLanguageChange(lang.name)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${language === lang.name ? "bg-slate-100 dark:bg-zinc-800" : "hover:bg-slate-50 dark:hover:bg-zinc-900"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://flagcdn.com/w40/${lang.flag}.png`} srcSet={`https://flagcdn.com/w80/${lang.flag}.png 2x`} alt={lang.name} className="w-6 h-6 rounded-full object-cover shrink-0 border border-border/60" />
                <span className="text-sm font-semibold text-foreground truncate">{lang.nativeName}</span>
                <span className="text-sm text-muted-foreground truncate">{lang.name}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}
