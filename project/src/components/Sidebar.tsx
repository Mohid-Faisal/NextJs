"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Users, Package, Settings, BarChart2, ShoppingCart, LayoutGrid, Globe, Truck, Plus,
  DollarSign, ChevronDown, ChevronUp, User, Building2, Search, FileText, FileCode,
  CreditCard, Book, BookOpen, ClipboardList, TrendingUp, Mail, Wallet,
  ArrowDownCircle, ArrowUpCircle, UserCheck, Crown, Palette, PieChart, ShieldCheck, KeyRound, Sliders,
} from "lucide-react";
import { usePermissions } from "@/components/PermissionContext";
import { getClientSession } from "@/lib/clientSession";

type IconComp = ComponentType<{ className?: string }>;
type SubLink = { href: string; label: string; icon: IconComp; visible?: boolean; badgeCount?: number };
type GroupKey = "shipments" | "income" | "expense" | "accounts" | "reports" | "settings";

const ACTIVE_TOP = "bg-sidebar-primary text-sidebar-primary-foreground";
const IDLE_TOP = "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";

export default function Sidebar({ isOpen }: { isOpen: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { hasPermission, hasFeature } = usePermissions();

  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [expiredTrialsCount, setExpiredTrialsCount] = useState(0);
  const [accountingHealthCount, setAccountingHealthCount] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    shipments: pathname.startsWith("/dashboard/shipments") || pathname.startsWith("/dashboard/add-shipment") || pathname.startsWith("/dashboard/rate-calculator"),
    income: pathname.startsWith("/dashboard/income"),
    expense: pathname.startsWith("/dashboard/expense"),
    accounts: pathname.startsWith("/dashboard/accounts"),
    reports: pathname.startsWith("/dashboard/reports") || pathname.startsWith("/dashboard/accounts/ledger") || pathname.startsWith("/dashboard/accounts/expenses"),
    settings:
      pathname.startsWith("/dashboard/shipment-settings") || pathname === "/dashboard/settings" ||
      pathname.startsWith("/dashboard/settings/branding") || pathname.startsWith("/dashboard/settings/api-keys") ||
      pathname.startsWith("/dashboard/settings/manage-") ||
      pathname.startsWith("/dashboard/settings/remote-area-lookup") || pathname.startsWith("/dashboard/settings/hscodes") ||
      pathname.startsWith("/dashboard/settings/services-statuses") ||
      pathname.startsWith("/dashboard/saas/carriers"),
  });

  const toggleGroup = (k: GroupKey) => setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));
  const shouldExpand = isOpen || isHovered;
  const labelCls = `whitespace-nowrap transition-all duration-200 ${shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"}`;

  const isLinkActive = useCallback((href: string) => {
    if (href.includes("?")) {
      const [path, queryStr] = href.split("?");
      if (pathname !== path) return false;
      for (const [key, value] of new URLSearchParams(queryStr).entries()) {
        if (searchParams.get(key) !== value) return false;
      }
      return true;
    }
    if (pathname === href) {
      if (href === "/dashboard/shipments" && searchParams.get("type")) return false;
      return true;
    }
    return href === "/dashboard/settings/manage-zones" && pathname.startsWith("/dashboard/settings/manage-rate-list");
  }, [pathname, searchParams]);

  useEffect(() => {
    let cancelled = false;
    getClientSession().then((user) => {
      if (!cancelled && user) setIsSuperAdmin(user.platformRole === "SUPER_ADMIN");
    });
    return () => { cancelled = true; };
  }, []);

  const lastApprovalsFetchRef = useRef(0);
  const lastAlertsFetchRef = useRef(0);
  const lastHealthFetchRef = useRef(0);
  const BADGE_COOLDOWN_MS = 60_000;

  useEffect(() => {
    if (!isSuperAdmin) return;
    let cancelled = false;
    const controller = new AbortController();
    const loadApprovals = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastApprovalsFetchRef.current < BADGE_COOLDOWN_MS) return;
      lastApprovalsFetchRef.current = now;
      try {
        const res = await fetch("/api/saas/pending-approvals", { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setPendingApprovalsCount(Array.isArray(data.users) ? data.users.length : 0);
      } catch { /* ignore */ }
    };
    const loadAlerts = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastAlertsFetchRef.current < BADGE_COOLDOWN_MS) return;
      lastAlertsFetchRef.current = now;
      try {
        const res = await fetch("/api/saas/alerts", { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setExpiredTrialsCount(Number(data.expiredTrialsCount) || 0);
      } catch { /* ignore */ }
    };
    const onApprovalsUpdated = () => { void loadApprovals(true); };
    const onAlertsUpdated = () => { void loadAlerts(true); };
    const timer = window.setTimeout(() => {
      void loadApprovals(false);
      void loadAlerts(false);
    }, 1200);
    window.addEventListener("pending-approvals-updated", onApprovalsUpdated);
    window.addEventListener("saas-alerts-updated", onAlertsUpdated);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("pending-approvals-updated", onApprovalsUpdated);
      window.removeEventListener("saas-alerts-updated", onAlertsUpdated);
    };
  }, [isSuperAdmin]);

  const canBillingOrRev = hasPermission("manage_billing") || hasPermission("view_revenue");
  const hasAccountsFeature = hasFeature("accounts");

  useEffect(() => {
    if (!canBillingOrRev || !hasAccountsFeature) return;
    let cancelled = false;
    const controller = new AbortController();
    const loadHealth = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastHealthFetchRef.current < BADGE_COOLDOWN_MS) return;
      lastHealthFetchRef.current = now;
      try {
        const res = await fetch("/api/accounts/health?summary=true", { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setAccountingHealthCount(Number(data.totalActionable) || 0);
      } catch { /* ignore */ }
    };
    const onHealthUpdated = () => { void loadHealth(true); };
    const timer = window.setTimeout(() => {
      void loadHealth(false);
    }, 1200);
    window.addEventListener("accounting-health-updated", onHealthUpdated);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("accounting-health-updated", onHealthUpdated);
    };
  }, [canBillingOrRev, hasAccountsFeature]);

  const renderTopLink = (
    href: string,
    label: string,
    Icon: IconComp,
    active: boolean,
    badge?: { count: number; color: string; pulse?: boolean; title?: string }
  ) => (
    <Link
      key={href}
      href={href}
      className={`relative flex items-center ${badge ? "justify-between" : "gap-4"} transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${active ? ACTIVE_TOP : IDLE_TOP}`}
    >
      {badge ? (
        <>
          <div className="flex items-center gap-4 min-w-0">
            <Icon className="w-5 h-5 shrink-0" />
            <span className={labelCls}>{label}</span>
          </div>
          {badge.count > 0 && shouldExpand && (
            <span title={badge.title} className={`ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-bold rounded-full ${badge.color} text-white shrink-0 ${badge.pulse ? "animate-pulse" : ""}`}>
              {badge.count > 99 ? "99+" : badge.count}
            </span>
          )}
          {badge.count > 0 && !shouldExpand && (
            <span className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${badge.color} ${badge.pulse ? "animate-pulse" : ""}`} />
          )}
        </>
      ) : (
        <>
          <Icon className="w-5 h-5 shrink-0" />
          <span className={labelCls}>{label}</span>
        </>
      )}
    </Link>
  );

  const renderGroup = (key: GroupKey, label: string, Icon: IconComp, active: boolean, items: SubLink[]) => {
    const expanded = openGroups[key];
    return (
      <div key={key}>
        <button
          onClick={() => toggleGroup(key)}
          className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${active ? ACTIVE_TOP : IDLE_TOP}`}
        >
          <div className="flex items-center gap-4">
            <Icon className="w-5 h-5 shrink-0" />
            <span className={labelCls}>{label}</span>
          </div>
          {shouldExpand && (expanded ? <ChevronUp className="w-4 h-4 ml-auto" /> : <ChevronDown className="w-4 h-4 ml-auto" />)}
        </button>
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-in-out ${
            expanded && shouldExpand ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="overflow-hidden">
            {expanded && shouldExpand && (
              <div className="pl-10 mt-2 space-y-1">
                {items.filter((i) => i.visible !== false).map(({ href, label: subLabel, icon: SubIcon, badgeCount }) => (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center justify-between gap-2 text-sm rounded-md px-3 py-2 transition-all ${
                      isLinkActive(href) ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <SubIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{subLabel}</span>
                    </span>
                    {badgeCount != null && badgeCount > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-amber-500 text-white shrink-0">
                        {badgeCount > 99 ? "99+" : badgeCount}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const staticPartyLinks = useMemo(
    () => [
      { href: "/dashboard/customers", label: "Customers", icon: User, visible: hasPermission("view_customers") },
      { href: "/dashboard/recipients", label: "Recipients", icon: Users, visible: hasPermission("view_customers") },
      { href: "/dashboard/vendors", label: "Vendors", icon: Building2, visible: hasPermission("view_vendors") },
    ],
    [hasPermission]
  );

  return (
    <aside
      className={`h-full bg-sidebar border-r border-sidebar-border transition-all duration-300 ease-in-out ${shouldExpand ? "w-64" : "w-20"}`}
      onMouseEnter={() => { if (!isOpen) setIsHovered(true); }}
      onMouseLeave={() => { if (!isOpen) setIsHovered(false); }}
    >
      <div className="flex flex-col h-full">
        <nav className="flex-1 px-2 py-6 space-y-2 overflow-y-auto scrollbar-hide">
          {renderTopLink("/dashboard", "Dashboard", LayoutGrid, pathname === "/dashboard")}

          {isSuperAdmin && renderTopLink(
            "/dashboard/saas/organizations", "SaaS Admin", Crown,
            pathname.startsWith("/dashboard/saas") && !pathname.startsWith("/dashboard/saas/pending-approvals") && !pathname.startsWith("/dashboard/saas/carriers"),
            { count: expiredTrialsCount, color: "bg-rose-500", pulse: true, title: `${expiredTrialsCount} expired trial${expiredTrialsCount === 1 ? "" : "s"}` }
          )}

          {isSuperAdmin && renderTopLink(
            "/dashboard/saas/pending-approvals", "Approvals", UserCheck,
            pathname.startsWith("/dashboard/saas/pending-approvals"),
            { count: pendingApprovalsCount, color: "bg-amber-500" }
          )}

          {hasPermission("view_shipments") && renderGroup(
            "shipments", "Shipments", Package,
            pathname.startsWith("/dashboard/shipments") || pathname.startsWith("/dashboard/add-shipment") || pathname.startsWith("/dashboard/rate-calculator"),
            [
              { href: "/dashboard/shipments", label: "All Shipments", icon: Package },
              { href: "/dashboard/shipments?type=domestic", label: "Domestic", icon: Truck },
              { href: "/dashboard/shipments?type=international", label: "International", icon: Globe },
              { href: "/dashboard/add-shipment", label: "Add Shipment", icon: Plus, visible: hasPermission("create_shipment") },
              { href: "/dashboard/rate-calculator", label: "Rate Calculator", icon: DollarSign },
            ]
          )}

          {staticPartyLinks.filter((l) => l.visible).map((l) => renderTopLink(l.href, l.label, l.icon, pathname === l.href))}

          {canBillingOrRev && renderGroup(
            "income", "Income", TrendingUp,
            pathname.startsWith("/dashboard/income") || pathname.startsWith("/dashboard/accounts/revenue"),
            [
              { href: "/dashboard/income/invoices", label: "Invoices", icon: FileText, visible: canBillingOrRev },
              { href: "/dashboard/income/revenue", label: "Revenue", icon: TrendingUp, visible: hasPermission("view_revenue") },
              { href: "/dashboard/income/credit-notes", label: "Adjustments", icon: FileText, visible: hasPermission("manage_billing") },
            ]
          )}

          {canBillingOrRev && renderGroup(
            "expense", "Expense", ShoppingCart,
            pathname.startsWith("/dashboard/expense") && !pathname.startsWith("/dashboard/accounts/payments"),
            [
              { href: "/dashboard/expense/bills", label: "Bills", icon: FileText, visible: hasPermission("manage_billing") },
              { href: "/dashboard/expense/payments", label: "Payments", icon: CreditCard, visible: canBillingOrRev },
              { href: "/dashboard/expense/debit-notes", label: "Adjustments", icon: FileText, visible: hasPermission("manage_billing") },
            ]
          )}

          {canBillingOrRev && renderTopLink(
            "/dashboard/accounts/payments", "Transactions", CreditCard,
            pathname.startsWith("/dashboard/transactions") || pathname.startsWith("/dashboard/accounts/payments")
          )}

          {canBillingOrRev && hasAccountsFeature && renderGroup(
            "accounts", "Accounting & Finance", DollarSign,
            pathname.startsWith("/dashboard/accounts") && !pathname.startsWith("/dashboard/accounts/payments") && !pathname.startsWith("/dashboard/accounts/ledger"),
            [
              { href: "/dashboard/accounts/financial-summary", label: "Financial Summary", icon: PieChart },
              { href: "/dashboard/accounts/health", label: "Accounting Health", icon: ShieldCheck, badgeCount: accountingHealthCount },
              { href: "/dashboard/chart-of-accounts", label: "Chart of Accounts", icon: ClipboardList },
              { href: "/dashboard/accounts/account-books", label: "Account Books", icon: BookOpen },
              { href: "/dashboard/journal-entries", label: "Journal Entries", icon: Book },
              { href: "/dashboard/accounts/balance-sheet", label: "Balance Sheet", icon: BarChart2 },
              { href: "/dashboard/accounts/income-statement", label: "Income Statement", icon: TrendingUp },
            ].map((item) => ({ ...item, visible: hasPermission("manage_billing") }))
          )}

          {(hasPermission("view_analytics") || hasPermission("view_revenue")) && hasAccountsFeature && renderGroup(
            "reports", "Reports", ClipboardList,
            pathname.startsWith("/dashboard/reports") || pathname.startsWith("/dashboard/accounts/ledger") || pathname.startsWith("/dashboard/accounts/expenses"),
            [
              { href: "/dashboard/accounts/customer-balances", label: "Customer Balances", icon: Wallet },
              { href: "/dashboard/accounts/vendor-balances", label: "Vendor Balances", icon: Wallet },
              { href: "/dashboard/accounts/payments-received", label: "Payments Received", icon: ArrowDownCircle, visible: hasPermission("view_revenue") },
              { href: "/dashboard/accounts/vendor-payments", label: "Vendor Payments", icon: ArrowUpCircle, visible: hasPermission("view_revenue") },
              { href: "/dashboard/accounts/expenses", label: "Expenses Detail", icon: PieChart },
            ]
          )}

          {(isSuperAdmin || hasPermission("view_config") || hasPermission("manage_statuses") || hasPermission("manage_services") || hasPermission("manage_billing") || hasPermission("view_map") || hasPermission("manage_hscodes")) && renderGroup(
            "settings", "Configuration", Settings,
            pathname.startsWith("/dashboard/shipment-settings") || pathname === "/dashboard/settings" || pathname.startsWith("/dashboard/settings/api-keys") || pathname.startsWith("/dashboard/settings/services-statuses") || pathname.startsWith("/dashboard/saas/carriers"),
            [
              { href: "/dashboard/settings", label: "Settings", icon: Settings },
              { href: "/dashboard/settings/services-statuses", label: "Services & Statuses", icon: Sliders, visible: hasPermission("manage_statuses") || hasPermission("manage_services") || hasPermission("view_config") },
              { href: "/dashboard/settings/branding", label: "Branding & Interface", icon: Palette, visible: hasPermission("view_config") },
              ...(isSuperAdmin ? [{ href: "/dashboard/saas/carriers", label: "Integrations", icon: Truck }] : []),
              { href: "/dashboard/settings/api-keys", label: "API Keys & Docs", icon: KeyRound, visible: hasPermission("view_config") },
              { href: "/dashboard/settings/manage-zones", label: "Zones & Rate Lists", icon: Globe, visible: hasPermission("manage_statuses") || hasPermission("manage_billing") },
              { href: "/dashboard/settings/remote-area-lookup", label: "Remote Area", icon: Search, visible: hasPermission("view_map") && hasFeature("map") },
              { href: "/dashboard/settings/hscodes", label: "HS Codes", icon: FileCode, visible: hasPermission("manage_hscodes") },
              ...(isSuperAdmin ? [{ href: "/dashboard/email", label: "Email", icon: Mail }] : []),
            ]
          )}
        </nav>
      </div>
    </aside>
  );
}
