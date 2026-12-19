"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Users,
  Package,
  Settings,
  BarChart2,
  ShoppingCart,
  LayoutGrid,
  Globe,
  Truck,
  Plus,
  DollarSign,
  ChevronDown,
  ChevronUp,
  User,
  Building2,
  Search,
  FileText,
  FileCode,
  CreditCard,
  Book,
  BookOpen,
  ClipboardList,
  TrendingUp,
  Mail,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  ShieldCheck,
  UserCheck,
  Crown,
  Palette,
  PieChart,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { usePermissions } from "@/components/PermissionContext";
import { getClientSession } from "@/lib/clientSession";

const links = [
  { href: "/dashboard/customers", label: "Customers", icon: User },
  { href: "/dashboard/recipients", label: "Recipients", icon: Users },
  { href: "/dashboard/vendors", label: "Vendors", icon: Building2 },
];

const adminLinks = [
  { href: "/dashboard/users", label: "Users & Teams", icon: Users },
  { href: "/dashboard/roles-permissions", label: "Roles & Permissions", icon: ShieldCheck },
  { href: "/dashboard/settings/billing", label: "Plan & Billing", icon: CreditCard },
];

const Sidebar = ({ isOpen }: { isOpen: boolean }) => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [orgRole, setOrgRole] = useState<string | null>(null);
  const { hasPermission, hasFeature } = usePermissions();
  const [isHovered, setIsHovered] = useState(false);
  const [shipmentOpen, setShipmentOpen] = useState(
    pathname.startsWith("/dashboard/shipments") ||
      pathname.startsWith("/dashboard/add-shipment") ||
      pathname.startsWith("/dashboard/rate-calculator")
  );
  const [accountsOpen, setAccountsOpen] = useState(
    pathname.startsWith("/dashboard/accounts")
  );

  const [incomeOpen, setIncomeOpen] = useState(
    pathname.startsWith("/dashboard/income")
  );
  const [expenseOpen, setExpenseOpen] = useState(
    pathname.startsWith("/dashboard/expense")
  );
  const [settingsOpen, setSettingsOpen] = useState(
    pathname.startsWith("/dashboard/shipment-settings") ||
      pathname === "/dashboard/settings" ||
      pathname.startsWith("/dashboard/settings/branding") ||
      pathname.startsWith("/dashboard/settings/manage-") ||
      pathname.startsWith("/dashboard/settings/remote-area-lookup") ||
      pathname.startsWith("/dashboard/settings/hscodes")
  );
  const [reportsOpen, setReportsOpen] = useState(
    pathname.startsWith("/dashboard/reports") || pathname.startsWith("/dashboard/accounts/ledger")
  );

  const isLinkActive = (href: string) => {
    if (href.includes("?")) {
      const [path, queryStr] = href.split("?");
      if (pathname !== path) return false;
      const linkParams = new URLSearchParams(queryStr);
      for (const [key, value] of linkParams.entries()) {
        if (searchParams.get(key) !== value) return false;
      }
      return true;
    }
    if (pathname === href) {
      if (href === "/dashboard/shipments" && searchParams.get("type")) {
        return false;
      }
      return true;
    }
    return false;
  };

  useEffect(() => {
    let cancelled = false;
    getClientSession().then((user) => {
      if (cancelled || !user) return;
      setIsSuperAdmin(user.platformRole === "SUPER_ADMIN");
      setOrgRole(user.orgRole || null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let cancelled = false;
    const loadCount = async () => {
      try {
        const res = await fetch("/api/saas/pending-approvals");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setPendingApprovalsCount(Array.isArray(data.users) ? data.users.length : 0);
        }
      } catch {
        // ignore sidebar badge fetch errors
      }
    };
    loadCount();
    const onUpdated = () => loadCount();
    window.addEventListener("pending-approvals-updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("pending-approvals-updated", onUpdated);
    };
  }, [isSuperAdmin, pathname]);

  const handleMouseEnter = () => {
    if (!isOpen) {
      setIsHovered(true);
    }
  };

  const handleMouseLeave = () => {
    if (!isOpen) {
      setIsHovered(false);
    }
  };

  // Determine if sidebar should be expanded (either permanently open or hovered)
  const shouldExpand = isOpen || isHovered;

  const subLinksShipment = [
    { href: "/dashboard/shipments", label: "All Shipments", icon: Package },
    { href: "/dashboard/shipments?type=domestic", label: "Domestic", icon: Truck },
    { href: "/dashboard/shipments?type=international", label: "International", icon: Globe },
    { href: "/dashboard/add-shipment", label: "Add Shipment", icon: Plus },
    {
      href: "/dashboard/rate-calculator",
      label: "Rate Calculator",
      icon: DollarSign,
    },
  ];
  const subLinksSettings = [
    {
      href: "/dashboard/settings",
      label: "Settings",
      icon: Settings,
    },
    {
      href: "/dashboard/settings/branding",
      label: "Branding & Interface",
      icon: Palette,
    },
    {
      href: "/dashboard/settings/manage-zones",
      label: "Zones & Rate Lists",
      icon: Globe,
    },
    {
      href: "/dashboard/settings/remote-area-lookup",
      label: "Remote Area",
      icon: Search,
    },
    {
      href: "/dashboard/settings/hscodes",
      label: "HS Codes",
      icon: FileCode,
    },
    ...(isSuperAdmin ? [{
      href: "/dashboard/email",
      label: "Email",
      icon: Mail,
    }] : []),
  ];

  const subLinksAccounts = [
    {
      href: "/dashboard/accounts/financial-summary",
      label: "Financial Summary",
      icon: PieChart,
    },
    {
      href: "/dashboard/chart-of-accounts",
      label: "Chart of Accounts",
      icon: ClipboardList,
    },
    {
      href: "/dashboard/accounts/account-books",
      label: "Account Books",
      icon: BookOpen,
    },
    {
      href: "/dashboard/journal-entries",
      label: "Journal Entries",
      icon: Book,
    },
    {
      href: "/dashboard/accounts/balance-sheet",
      label: "Balance Sheet",
      icon: BarChart2,
    },
    {
      href: "/dashboard/accounts/income-statement",
      label: "Income Statement",
      icon: TrendingUp,
    },
  ];

  const subLinksIncome = [
    { href: "/dashboard/income/invoices", label: "Invoices", icon: FileText },
    { href: "/dashboard/income/revenue", label: "Revenue", icon: TrendingUp },
    {
      href: "/dashboard/income/credit-notes",
      label: "Adjustments",
      icon: FileText,
    },
  ];

  const subLinksExpense = [
    { href: "/dashboard/expense/bills", label: "Bills", icon: FileText },
    {
      href: "/dashboard/expense/payments",
      label: "Payments",
      icon: CreditCard,
    },
    {
      href: "/dashboard/expense/debit-notes",
      label: "Adjustments",
      icon: FileText,
    },
  ];

  const subLinksReports = [
    { href: "/dashboard/accounts/customer-balances", label: "Customer Balances", icon: Wallet },
    { href: "/dashboard/accounts/vendor-balances", label: "Vendor Balances", icon: Wallet },
    { href: "/dashboard/accounts/payments-received", label: "Payments Received", icon: ArrowDownCircle },
    { href: "/dashboard/accounts/vendor-payments", label: "Vendor Payments", icon: ArrowUpCircle },
  ];

  return (
    <aside
      className={`h-full bg-sidebar border-r border-sidebar-border transition-all duration-300 ease-in-out ${
        shouldExpand ? "w-64" : "w-20"
      }`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="flex flex-col h-full">
        <nav className="flex-1 px-2 py-6 space-y-2 overflow-y-auto scrollbar-hide">
          {/* Add Shipment */}
          {/* <Link
            href="/dashboard/add-shipment"
            className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group 
    bg-rose-700 hover:bg-rose-900 text-white`}
          >
            <Plus className="w-5 h-5 flex-shrink-0" />
            <span
              className={`whitespace-nowrap transition-all duration-200 ${
                isOpen ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
              }`}
            >
              Add Shipment
            </span>
          </Link> */}

          {/* Dashboard */}
          <Link
            href="/dashboard"
            className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${
              pathname === "/dashboard"
                ? "bg-sidebar-primary text-sidebar-primary-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            }`}
          >
            <LayoutGrid className="w-5 h-5 shrink-0" />
            <span
              className={`whitespace-nowrap transition-all duration-200 ${
                shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
              }`}
            >
              Dashboard
            </span>
          </Link>

          {/* SaaS Admin Link */}
          {isSuperAdmin && (
            <Link
              href="/dashboard/saas/organizations"
              className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                pathname.startsWith("/dashboard/saas") &&
                !pathname.startsWith("/dashboard/saas/pending-approvals")
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }`}
            >
              <Crown className="w-5 h-5 shrink-0" />
              <span
                className={`whitespace-nowrap transition-all duration-200 ${
                  shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                }`}
              >
                SaaS Admin
              </span>
            </Link>
          )}

          {/* Pending Approvals (super admin only) */}
          {isSuperAdmin && (
            <Link
              href="/dashboard/saas/pending-approvals"
              className={`relative flex items-center justify-between transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${
                pathname.startsWith("/dashboard/saas/pending-approvals")
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <UserCheck className="w-5 h-5 shrink-0" />
                <span
                  className={`whitespace-nowrap transition-all duration-200 ${
                    shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                  }`}
                >
                  Approvals
                </span>
              </div>
              {pendingApprovalsCount > 0 && shouldExpand && (
                <span className="ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-bold rounded-full bg-amber-500 text-white shrink-0">
                  {pendingApprovalsCount > 99 ? "99+" : pendingApprovalsCount}
                </span>
              )}
              {pendingApprovalsCount > 0 && !shouldExpand && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </Link>
          )}


          {/* Shipments Collapsible */}
          {hasPermission("view_shipments") && (
            <div>
              <button
                onClick={() => setShipmentOpen(!shipmentOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/shipments") ||
                  pathname.startsWith("/dashboard/add-shipment") ||
                  pathname.startsWith("/dashboard/rate-calculator")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <Package className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Shipments
                  </span>
                </div>
                {shouldExpand &&
                  (shipmentOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {shipmentOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksShipment
                      .filter((sub) => sub.label !== "Add Shipment" || hasPermission("create_shipment"))
                      .map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            isLinkActive(href)
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Other Static Links */}
          {links
            .filter((link) => {
              if (link.href === "/dashboard/customers") return hasPermission("view_customers");
              if (link.href === "/dashboard/recipients") return hasPermission("view_customers");
              if (link.href === "/dashboard/vendors") return hasPermission("view_vendors");
              return true;
            })
            .map(({ href, label, icon: Icon }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${
                    isActive
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    {label}
                  </span>
                </Link>
              );
            })}

          {/* Income Collapsible */}
          {(hasPermission("view_revenue") || hasPermission("manage_billing")) && (
            <div>
              <button
                onClick={() => setIncomeOpen(!incomeOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/income") ||
                  pathname.startsWith("/dashboard/accounts/revenue")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <TrendingUp className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Income
                  </span>
                </div>
                {shouldExpand &&
                  (incomeOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {incomeOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksIncome
                      .filter((sub) => {
                        if (sub.label === "Revenue") return hasPermission("view_revenue");
                        if (sub.label === "Invoices") return hasPermission("manage_billing") || hasPermission("view_revenue");
                        if (sub.label === "Adjustments") return hasPermission("manage_billing");
                        return true;
                      })
                      .map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            isLinkActive(href)
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Expense Collapsible */}
          {(hasPermission("manage_billing") || hasPermission("view_revenue")) && (
            <div>
              <button
                onClick={() => setExpenseOpen(!expenseOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/expense") &&
                  !pathname.startsWith("/dashboard/accounts/payments")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <ShoppingCart className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Expense
                  </span>
                </div>
                {shouldExpand &&
                  (expenseOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {expenseOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksExpense
                      .filter((sub) => {
                        if (sub.label === "Payments") return hasPermission("manage_billing") || hasPermission("view_revenue");
                        if (sub.label === "Bills" || sub.label === "Adjustments") return hasPermission("manage_billing");
                        return true;
                      })
                      .map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            isLinkActive(href)
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {/* Transactions */}
          {(hasPermission("view_revenue") || hasPermission("manage_billing")) && (
            <Link
              href="/dashboard/accounts/payments"
              className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${
                pathname.startsWith("/dashboard/transactions") ||
                pathname.startsWith("/dashboard/accounts/payments")
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }`}
            >
              <CreditCard className="w-5 h-5 shrink-0" />
              <span
                className={`whitespace-nowrap transition-all duration-200 ${
                  shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                }`}
              >
                Transactions
              </span>
            </Link>
          )}

          {/* Accounts Collapsible */}
          {(hasPermission("manage_billing") || hasPermission("view_revenue")) && hasFeature("accounts") && (
            <div>
              <button
                onClick={() => setAccountsOpen(!accountsOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/accounts") &&
                  !pathname.startsWith("/dashboard/accounts/payments") &&
                  !pathname.startsWith("/dashboard/accounts/ledger")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <DollarSign className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Finance
                  </span>
                </div>
                {shouldExpand &&
                  (accountsOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {accountsOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksAccounts
                      .filter(() => hasPermission("manage_billing"))
                      .map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            isLinkActive(href)
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Reports Collapsible */}
          {(hasPermission("view_analytics") || hasPermission("view_revenue")) && hasFeature("accounts") && (
            <div>
              <button
                onClick={() => setReportsOpen(!reportsOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/reports") || pathname.startsWith("/dashboard/accounts/ledger")
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <ClipboardList className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Reports
                  </span>
                </div>
                {shouldExpand &&
                  (reportsOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {reportsOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksReports
                      .filter((sub) => {
                        if (sub.label.includes("Payments")) return hasPermission("view_revenue");
                        return hasPermission("view_analytics") || hasPermission("view_revenue");
                      })
                      .map(({ href, label, icon: Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            isLinkActive(href)
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                      ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Users & Teams, Roles & Permissions, Plan & Billing — after Reports, before Configuration */}
          {adminLinks
            .filter((link) => {
              if (link.href === "/dashboard/users") return isSuperAdmin || orgRole === "OWNER";
              if (link.href === "/dashboard/roles-permissions") return isSuperAdmin || orgRole === "OWNER";
              if (link.href === "/dashboard/settings/billing") return !isSuperAdmin && orgRole === "OWNER";
              return true;
            })
            .map(({ href, label, icon: Icon }) => {
              const isActive = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-4 transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 group ${
                    isActive
                      ? "bg-sidebar-primary text-sidebar-primary-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand
                        ? "opacity-100"
                        : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    {label}
                  </span>
                </Link>
              );
            })}

          {/* Settings Collapsible */}
          {(hasPermission("view_config") || hasPermission("manage_statuses") || hasPermission("manage_billing") || hasPermission("view_map") || hasPermission("manage_hscodes")) && (
            <div>
              <button
                onClick={() => setSettingsOpen(!settingsOpen)}
                className={`flex items-center justify-between w-full text-left transition-all duration-200 text-sm font-medium rounded-lg px-3 py-2 ${
                  pathname.startsWith("/dashboard/shipment-settings") ||
                  pathname === "/dashboard/settings"
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <div className="flex items-center gap-4">
                  <Settings className="w-5 h-5 shrink-0" />
                  <span
                    className={`whitespace-nowrap transition-all duration-200 ${
                      shouldExpand ? "opacity-100" : "opacity-0 w-0 overflow-hidden"
                    }`}
                  >
                    Configuration
                  </span>
                </div>
                {shouldExpand &&
                  (settingsOpen ? (
                    <ChevronUp className="w-4 h-4 ml-auto" />
                  ) : (
                    <ChevronDown className="w-4 h-4 ml-auto" />
                  ))}
              </button>

              <AnimatePresence>
                {settingsOpen && shouldExpand && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="pl-10 mt-2 space-y-1"
                  >
                    {subLinksSettings
                      .filter((sub) => {
                        if (sub.label === "Branding & Interface") return hasPermission("view_config");
                        if (sub.label === "Zones & Rate Lists") return hasPermission("manage_statuses") || hasPermission("manage_billing");
                        if (sub.label === "Remote Area") return hasPermission("view_map") && hasFeature("map");
                        if (sub.label === "HS Codes") return hasPermission("manage_hscodes");
                        return true;
                      })
                      .map(({ href, label, icon: Icon }) => {
                        const active =
                          isLinkActive(href) ||
                          (href === "/dashboard/settings/manage-zones" &&
                            pathname.startsWith("/dashboard/settings/manage-rate-list"));
                        return (
                        <Link
                          key={href}
                          href={href}
                          className={`flex items-center gap-3 text-sm rounded-md px-3 py-2 transition-all ${
                            active
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "text-sidebar-foreground hover:bg-sidebar-accent/50"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          {label}
                        </Link>
                        );
                      })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </nav>
      </div>
    </aside>
  );
};

export default Sidebar;
