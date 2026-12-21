"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu, Bell, Maximize2, Minimize2, Search, Package, Globe,
  User, Users, CreditCard, Shield, Activity, Languages,
  Sun, Moon, Monitor, Sparkles, LogOut, ArrowRight, ChevronRight
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRegional } from "@/components/RegionalContext";
import { toast } from "sonner";
import BulkUploadModal from "./BulkUploadModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { usePermissions } from "@/components/PermissionContext";
import { getClientSession, clearClientSessionCache } from "@/lib/clientSession";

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

const Navbar = ({
  onToggleSidebar,
  isSidebarOpen,
}: {
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const { hasFeature } = usePermissions();
  const [userName, setUserName] = useState("User");
  const [userEmail, setUserEmail] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  // Default true to match server (public tools off until DB says otherwise)
  const [publicToolsDisabled, setPublicToolsDisabled] = useState(true);
  const [showPublicToolsToggle, setShowPublicToolsToggle] = useState(false);
  const [orgRole, setOrgRole] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("");
  const { theme, setTheme } = useTheme();
  const { currency, countryCode, timeZone } = useRegional();
  const [language, setLanguage] = useState("English");
  const [languageDialogOpen, setLanguageDialogOpen] = useState(false);
  const [languageSearch, setLanguageSearch] = useState("");
  const [creditsLabel, setCreditsLabel] = useState<string>("—");
  const [mktNotifications, setMktNotifications] = useState<{
    unreadCount: number;
    openInquiriesCount: number;
    items: Array<{
      id: string;
      kind: "rfq" | "quote" | "message";
      title: string;
      subtitle: string;
      createdAt: string;
      href: string;
    }>;
  }>({ unreadCount: 0, openInquiriesCount: 0, items: [] });

  const applyGoogleTranslate = useCallback((langCode: string) => {
    if (typeof window === "undefined") return;

    // Prevent React NotFoundError (removeChild / insertBefore) when Google Translate wraps text nodes in <font>
    const w = window as any;
    if (!w.__pssGtDomPatched && typeof Node !== "undefined") {
      w.__pssGtDomPatched = true;
      const origRemoveChild = Node.prototype.removeChild;
      Node.prototype.removeChild = function <T extends Node>(child: T): T {
        if (child.parentNode !== this) {
          return child;
        }
        return origRemoveChild.apply(this, [child]) as T;
      };
      const origInsertBefore = Node.prototype.insertBefore;
      Node.prototype.insertBefore = function <T extends Node>(
        newNode: T,
        referenceNode: Node | null
      ): T {
        if (referenceNode && referenceNode.parentNode !== this) {
          return newNode;
        }
        return origInsertBefore.apply(this, [newNode, referenceNode]) as T;
      };
    }

    const setGoogTransCookie = (value: string, expired = false) => {
      const expires = expired ? "expires=Thu, 01 Jan 1970 00:00:00 UTC; " : "";
      document.cookie = `googtrans=${value}; ${expires}path=/;`;
      const host = window.location.hostname;
      if (host && host !== "localhost") {
        document.cookie = `googtrans=${value}; ${expires}path=/; domain=${host};`;
        const parts = host.split(".");
        if (parts.length >= 2) {
          const rootDomain = `.${parts.slice(-2).join(".")}`;
          document.cookie = `googtrans=${value}; ${expires}path=/; domain=${rootDomain};`;
        }
      }
    };

    if (langCode === "en") {
      setGoogTransCookie("", true);
      const combo = document.querySelector(".goog-te-combo") as HTMLSelectElement | null;
      if (combo && combo.value && combo.value !== "en") {
        combo.value = "en";
        combo.dispatchEvent(new Event("change", { bubbles: true }));
        window.location.reload();
      }
      return;
    }

    const cookieVal = `/en/${langCode}`;
    setGoogTransCookie(cookieVal);

    const triggerCombo = () => {
      const combo = document.querySelector(".goog-te-combo") as HTMLSelectElement | null;
      if (combo) {
        combo.value = langCode;
        combo.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      }
      return false;
    };

    if (triggerCombo()) return;

    const waitForComboAndTrigger = (attemptsLeft = 20) => {
      if (triggerCombo() || attemptsLeft <= 0) return;
      window.setTimeout(() => waitForComboAndTrigger(attemptsLeft - 1), 250);
    };

    w.googleTranslateElementInit = () => {
      if (!w.google?.translate?.TranslateElement) return;
      const el = document.getElementById("google_translate_element");
      if (el && !el.hasChildNodes()) {
        new w.google.translate.TranslateElement(
          {
            pageLanguage: "en",
            includedLanguages: TOP_LANGUAGES.map((l) => l.code).join(","),
            autoDisplay: false,
          },
          "google_translate_element"
        );
      }
      waitForComboAndTrigger(20);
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
      waitForComboAndTrigger(20);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedLang = window.localStorage.getItem("pss_language");
    if (savedLang) {
      setLanguage(savedLang);
      const match = TOP_LANGUAGES.find((l) => l.name === savedLang);
      if (match) {
        document.documentElement.lang = match.code;
        if (match.code !== "en") {
          applyGoogleTranslate(match.code);
        }
      }
    } else if (typeof navigator !== "undefined" && navigator.language) {
      const navLang = navigator.language.toLowerCase();
      const match =
        TOP_LANGUAGES.find((l) => navLang === l.code.toLowerCase()) ||
        TOP_LANGUAGES.find((l) => navLang.startsWith(`${l.code.split("-")[0].toLowerCase()}-`));
      if (match && match.code !== "en") {
        setLanguage(match.name);
        document.documentElement.lang = match.code;
        applyGoogleTranslate(match.code);
      }
    }
    void (async () => {
      try {
        const res = await fetch("/api/org/usage");
        if (!res.ok) return;
        const data = await res.json();
        const max = data?.usage?.maxShipmentsPerMonth;
        const used = data?.usage?.shipmentsThisMonth ?? 0;
        if (typeof max === "number") {
          setCreditsLabel(max < 0 ? "Unlimited" : String(Math.max(0, max - used)));
        }
      } catch {
        // Ignore transient usage fetch error
      }
    })();
  }, []);

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    setLanguageDialogOpen(false);
    setLanguageSearch("");
    if (typeof window !== "undefined") {
      window.localStorage.setItem("pss_language", nextLang);
      const match = TOP_LANGUAGES.find((l) => l.name === nextLang);
      if (match) {
        document.documentElement.lang = match.code;
        applyGoogleTranslate(match.code);
      }
    }
    toast.success(`Language changed to ${nextLang}`);
  };

  // Check if fullscreen is supported
  const isFullscreenSupported = typeof document !== 'undefined' && 
    (document.fullscreenEnabled || 
     (document as any).webkitFullscreenEnabled || 
     (document as any).mozFullScreenEnabled || 
     (document as any).msFullscreenEnabled);

  // Toggle fullscreen
  const toggleFullscreen = async () => {
    try {
      if (!isFullscreen) {
        // Enter fullscreen
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else if ((document.documentElement as any).webkitRequestFullscreen) {
          await (document.documentElement as any).webkitRequestFullscreen();
        } else if ((document.documentElement as any).mozRequestFullScreen) {
          await (document.documentElement as any).mozRequestFullScreen();
        } else if ((document.documentElement as any).msRequestFullscreen) {
          await (document.documentElement as any).msRequestFullscreen();
        }
      } else {
        // Exit fullscreen
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else if ((document as any).mozCancelFullScreen) {
          await (document as any).mozCancelFullScreen();
        } else if ((document as any).msExitFullscreen) {
          await (document as any).msExitFullscreen();
        }
      }
    } catch (error) {
      console.error('Error toggling fullscreen:', error);
    }
  };

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      ));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  // Who may change the global flag (UI only; the POST endpoint enforces auth)
  useEffect(() => {
    let cancelled = false;
    getClientSession().then((user) => {
      if (cancelled) return;
      if (!user) return;
      const email = (user.email || "").trim().toLowerCase();
      setUserName(user.name || "User");
      setUserEmail(email);
      setOrgRole(user.orgRole || "");
      setIsSuperAdmin(user.platformRole === "SUPER_ADMIN");
      setShowPublicToolsToggle(user.platformRole === "SUPER_ADMIN");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadOrg = useCallback(async () => {
    try {
      const res = await fetch("/api/org/current");
      const data = await res.json();
      if (res.ok && data.success && data.organization) {
        setLogoUrl(data.organization.logoUrl || null);
        setCompanyName(data.organization.name || "");
      }
    } catch (e) {
      console.error("Failed to load navbar org logo", e);
    }
  }, []);

  useEffect(() => {
    loadOrg();

    const handleBrandingUpdate = () => {
      loadOrg();
    };
    window.addEventListener("orgBrandingUpdated", handleBrandingUpdate);
    return () => {
      window.removeEventListener("orgBrandingUpdated", handleBrandingUpdate);
    };
  }, [loadOrg]);

  const handleLogout = async () => {
    // Session cookie is httpOnly — clear it server-side.
    clearClientSessionCache();
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // ignore network errors; redirect anyway
    }
    router.push("/auth/login");
  };

  // Load integrated Marketplace notifications for top bar button & bell dropdown
  useEffect(() => {
    let active = true;
    const loadMarketplaceNotifications = async () => {
      try {
        const res = await fetch("/api/marketplace/notifications", {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && data) {
          setMktNotifications({
            unreadCount: Number(data.unreadCount ?? 0),
            openInquiriesCount: Number(data.openInquiriesCount ?? 0),
            items: Array.isArray(data.items) ? data.items : [],
          });
        }
      } catch {
        // Ignore transient network errors for background notifications
      }
    };

    void loadMarketplaceNotifications();
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadMarketplaceNotifications();
      }
    }, 60000);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, []);

  // Load public tools toggle from server (global for all users)
  useEffect(() => {
    const loadFlag = async () => {
      try {
        const res = await fetch("/api/public-tools", {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        setPublicToolsDisabled(!!data?.disabled);
      } catch (e) {
        console.error("Failed to load public tools flag", e);
      }
    };
    loadFlag();
  }, []);

  const handleTogglePublicTools = async () => {
    const prev = publicToolsDisabled;
    const next = !prev;
    setPublicToolsDisabled(next);
    try {
      const res = await fetch("/api/public-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ disabled: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPublicToolsDisabled(prev);
        console.error("Failed to update public tools flag", data?.error || res.status);
        return;
      }
      setPublicToolsDisabled(!!data?.disabled);
    } catch (e) {
      setPublicToolsDisabled(prev);
      console.error("Failed to update public tools flag", e);
    }
  };

  return (
    <header className="w-full h-16 bg-white dark:bg-card border-b border-gray-200 dark:border-zinc-700 px-6 flex items-center justify-between shadow-sm z-50 transition-all duration-300 ease-in-out">
      {/* Left section */}
      <div className="flex items-center gap-4 relative">
        <button
          onClick={onToggleSidebar}
          className={`text-gray-700 dark:text-gray-300 hover:text-gray-900 text-2xl focus:outline-none transition-transform duration-300 ${
            isSidebarOpen ? "rotate-0" : "rotate-90"
          }`}
        >
          <Menu className="w-6 h-6" />
        </button>

        <Link
          href="/dashboard"
          className={`transition-all duration-300 ease-in-out ${
            isSidebarOpen
              ? "opacity-100 translate-x-0"
              : "opacity-0 -translate-x-4 pointer-events-none"
          }`}
        >
          {logoUrl ? (
            <img 
              src={logoUrl} 
              alt={`${companyName} Logo`} 
              className="h-12 w-auto object-contain max-w-[180px]"
            />
          ) : isSuperAdmin ? (
            <Image 
              src="/logo_final.png" 
              alt="PSS Logo" 
              width={160}
              height={56}
              priority
              className="h-14 w-auto object-contain"
            />
          ) : (
            <div className="flex items-center gap-2.5 h-11 px-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900/20 text-foreground shadow-xs font-semibold text-xs transition-all hover:bg-slate-100/50 dark:hover:bg-zinc-900/40">
              <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-655 dark:text-indigo-300 flex items-center justify-center font-bold text-sm shrink-0">
                {companyName ? companyName[0].toUpperCase() : "O"}
              </div>
              <span className="max-w-[120px] truncate text-slate-800 dark:text-slate-200 font-bold uppercase tracking-wide">
                {companyName || "Org"}
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Right section */}
      <div className="flex items-center gap-4 lg:gap-5">
        {/* Tracking Page */}
        <Link
          href="/tracking"
          className="flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-emerald-500 to-teal-600 text-white hover:from-emerald-600 hover:to-teal-700"
          title="Track Shipment"
        >
          <Package className="w-5 h-5" />
          <span className="text-sm font-medium">Tracking</span>
        </Link>

        {/* Global Marketplace (placed between Tracking & Remote Area Lookup with integrated live notifications) */}
        <Link
          href="/marketplace"
          className="relative flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-[#0057FF] to-indigo-600 text-white hover:from-[#0046D5] hover:to-indigo-700 shadow-xs"
          title="Global Courier, Cargo & Freight Marketplace"
        >
          <Globe className="w-5 h-5" />
          <span className="text-sm font-medium">Marketplace</span>
          {mktNotifications.unreadCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-amber-400 text-[#0B1F3A] text-[11px] font-extrabold tabular-nums">
              {mktNotifications.unreadCount > 99 ? "99+" : mktNotifications.unreadCount}
            </span>
          )}
        </Link>

        {/* Remote Area Lookup */}
        {hasFeature("map") && (
          <Link
            href="/dashboard/remote-area-lookup"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors duration-200 bg-linear-to-r from-purple-500 to-pink-600 text-white hover:from-purple-600 hover:to-pink-700 ${
              pathname.startsWith("/dashboard/remote-area-lookup")
                ? "ring-2 ring-purple-300 dark:ring-purple-700"
                : ""
            }`}
            title="Remote Area Lookup"
          >
            <Search className="w-5 h-5" />
            <span className="text-sm font-medium">Remote Area Lookup</span>
          </Link>
        )}

        {showPublicToolsToggle && (
          <button
            type="button"
            onClick={() => void handleTogglePublicTools()}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors duration-200 ${
              publicToolsDisabled
                ? "border-red-400 text-red-600 bg-red-50"
                : "border-emerald-400 text-emerald-700 bg-emerald-50"
            }`}
            title="Toggle public tools availability for all visitors"
          >
            {publicToolsDisabled ? "Public tools OFF" : "Public tools ON"}
          </button>
        )}

        {/* Fullscreen button */}
        {isFullscreenSupported && (
          <button
            onClick={toggleFullscreen}
            className="text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-gray-100 transition-colors duration-200 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-5 h-5" />
            ) : (
              <Maximize2 className="w-5 h-5" />
            )}
          </button>
        )}

        {/* Integrated Marketplace Notifications Bell */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Marketplace & Platform Notifications"
              className="relative text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-white transition cursor-pointer focus:outline-none"
            >
              <Bell className="w-6 h-6" />
              {mktNotifications.unreadCount > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full tabular-nums">
                  {mktNotifications.unreadCount > 99 ? "99+" : mktNotifications.unreadCount}
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-80 mt-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-lg p-2 text-foreground"
          >
            <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-100 dark:border-zinc-800">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Marketplace Activity
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {mktNotifications.openInquiriesCount} open shipping RFQs live
                </p>
              </div>
              <Link
                href="/marketplace"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0057FF] hover:underline"
              >
                Open
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            <div className="max-h-72 overflow-y-auto py-1 space-y-1">
              {mktNotifications.items.length === 0 ? (
                <p className="px-3 py-4 text-xs text-center text-muted-foreground">
                  No recent marketplace notifications yet.
                </p>
              ) : (
                mktNotifications.items.map((item) => (
                  <DropdownMenuItem key={item.id} asChild>
                    <Link
                      href={item.href}
                      className="flex flex-col items-start gap-0.5 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 line-clamp-1">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-muted-foreground line-clamp-1">
                        {item.subtitle}
                      </span>
                    </Link>
                  </DropdownMenuItem>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Theme toggle removed from navbar and placed in configuration/branding page */}

        {/* Profile Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="focus:outline-none flex items-center justify-center">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-950/80 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-sm font-semibold text-blue-600 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900 transition-colors shadow-xs">
                {userName[0]?.toUpperCase()}
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 mt-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-xl p-2 text-foreground">
            {/* Account Header */}
            <div className="px-3 py-2.5 text-sm">
              <div className="font-bold text-slate-900 dark:text-slate-100 text-base leading-tight">
                {userName}
              </div>
              <div className="text-xs text-muted-foreground truncate mt-0.5">
                {userEmail}
              </div>
              <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mt-1.5 uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded w-max">
                {orgRole === "OWNER" ? "Org Owner" : isSuperAdmin ? "Super Admin" : "User / Staff"}
              </div>
            </div>
            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1" />

            {/* PSS Credits */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/settings/billing"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-slate-500" />
                  PSS Credits
                </span>
                <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {creditsLabel}
                </span>
              </Link>
            </DropdownMenuItem>

            {/* Plan & Billing */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/settings/billing"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <CreditCard className="w-4 h-4 text-slate-500" />
                Plan & Billing
              </Link>
            </DropdownMenuItem>

            {/* Account information */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/profile"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <User className="w-4 h-4 text-slate-500" />
                Account information
              </Link>
            </DropdownMenuItem>

            {/* Users, Teams & Roles */}
            {(isSuperAdmin || orgRole === "OWNER") && (
              <DropdownMenuItem asChild>
                <Link
                  href="/dashboard/users"
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
                >
                  <Users className="w-4 h-4 text-slate-500" />
                  Users, Teams &amp; Roles
                </Link>
              </DropdownMenuItem>
            )}

            {/* Security */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/account/security"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <Shield className="w-4 h-4 text-slate-500" />
                Security
              </Link>
            </DropdownMenuItem>

            {/* Account activity */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/account/activity"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <Activity className="w-4 h-4 text-slate-500" />
                Account activity
              </Link>
            </DropdownMenuItem>

            {/* Notification settings */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/account/notifications"
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <Bell className="w-4 h-4 text-slate-500" />
                Notification settings
              </Link>
            </DropdownMenuItem>

            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1.5" />

            {/* Regional & Multi-Currency */}
            <DropdownMenuItem asChild>
              <Link
                href="/dashboard/settings/organization"
                title={`Time Zone: ${timeZone}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
              >
                <span className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-slate-500" />
                  Region &amp; Currency
                </span>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                  {countryCode} · {currency}
                </span>
              </Link>
            </DropdownMenuItem>

            {/* Language */}
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                setLanguageDialogOpen(true);
              }}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer text-foreground"
            >
              <span className="flex items-center gap-2.5">
                <Languages className="w-4 h-4 text-slate-500" />
                Language
              </span>
              <span className="flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {language}
                <ChevronRight className="w-3.5 h-3.5 opacity-60" />
              </span>
            </DropdownMenuItem>

            {/* Theme 3-way Segmented Toggle */}
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-foreground">
              <span className="flex items-center gap-2.5">
                <Sun className="w-4 h-4 text-slate-500" />
                Theme
              </span>
              <div className="inline-flex items-center rounded-full border border-slate-200 dark:border-zinc-700 bg-slate-100/80 dark:bg-zinc-900 p-0.5">
                {[
                  { id: "light", label: "Light theme", Icon: Sun },
                  { id: "dark", label: "Dark theme", Icon: Moon },
                  { id: "system", label: "System theme", Icon: Monitor },
                ].map(({ id, label, Icon }) => {
                  const active = (theme || "system") === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={label}
                      onClick={() => setTheme(id)}
                      className={`p-1.5 rounded-full transition-all cursor-pointer ${
                        active
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <DropdownMenuSeparator className="bg-slate-100 dark:bg-zinc-800 my-1.5" />

            {/* Logout Trigger */}
            <DropdownMenuItem
              onClick={handleLogout}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/20 text-sm font-medium text-red-600 dark:text-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Bulk Upload Modal (triggered elsewhere, kept mounted for now) */}
      <BulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
      />

      {/* Off-screen Google Translate container (must not be display:none so widget initializes) */}
      <div
        id="google_translate_element"
        className="fixed -left-[9999px] -top-[9999px] w-px h-px overflow-hidden opacity-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* Select a Language Dialog */}
      <Dialog
        open={languageDialogOpen}
        onOpenChange={(open) => {
          setLanguageDialogOpen(open);
          if (!open) setLanguageSearch("");
        }}
      >
        <DialogContent className="sm:max-w-sm rounded-2xl p-5 notranslate">
          <DialogHeader className="text-left space-y-1">
            <DialogTitle className="text-lg font-bold">Select a language</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Your dashboard will be displayed in this language on this device.
            </DialogDescription>
          </DialogHeader>

          <div className="relative mt-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={languageSearch}
              onChange={(e) => setLanguageSearch(e.target.value)}
              placeholder="Search for a language"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div className="max-h-[340px] overflow-y-auto space-y-1 pr-1 mt-1">
            {TOP_LANGUAGES.filter((l) => {
              const q = languageSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                l.name.toLowerCase().includes(q) ||
                l.nativeName.toLowerCase().includes(q) ||
                l.code.toLowerCase().includes(q)
              );
            }).map((lang) => {
              const isSelected = language === lang.name;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleLanguageChange(lang.name)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-slate-100 dark:bg-zinc-800"
                      : "hover:bg-slate-50 dark:hover:bg-zinc-900"
                  }`}
                >
                  <img
                    src={`https://flagcdn.com/w40/${lang.flag}.png`}
                    srcSet={`https://flagcdn.com/w80/${lang.flag}.png 2x`}
                    alt={lang.name}
                    className="w-6 h-6 rounded-full object-cover shrink-0 border border-border/60"
                  />
                  <span className="text-sm font-semibold text-foreground truncate">
                    {lang.nativeName}
                  </span>
                  <span className="text-sm text-muted-foreground truncate">
                    {lang.name}
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
};

export default Navbar;
