// components/LayoutContent.tsx
"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "../components/Sidebar";
import Navbar from "../components/Navbar";
import { usePermissions, getRequiredPermission } from "@/components/PermissionContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Lock, Sparkles, ArrowUpRight } from "lucide-react";

import DemoBanner from "@/components/DemoBanner";

const routeFeatures: Record<string, string> = {
  "/dashboard/chart-of-accounts": "accounts",
  "/dashboard/accounts/account-books": "accounts",
  "/dashboard/journal-entries": "accounts",
  "/dashboard/accounts/balance-sheet": "accounts",
  "/dashboard/accounts/income-statement": "accounts",
  "/dashboard/settings/manage-rate-list": "accounts",
  "/dashboard/reports": "analytics",
  "/dashboard/remote-area-lookup": "map",
  "/dashboard/settings/remote-area-lookup": "map",
};

const LayoutContent = ({ children }: { children: React.ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const pathname = usePathname();
  const router = useRouter();
  const { hasPermission, hasFeature, loading, isTrialExpired } = usePermissions();

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const isAuthorized = useMemo(() => {
    const requiredPermission = getRequiredPermission(pathname);
    return requiredPermission ? hasPermission(requiredPermission) : true;
  }, [pathname, hasPermission]);

  // Plan feature check
  const isFeatureAllowed = useMemo(() => {
    if (
      pathname.startsWith("/dashboard/accounts") &&
      !pathname.startsWith("/dashboard/accounts/payments") &&
      !pathname.startsWith("/dashboard/accounts/transactions/customer") &&
      !pathname.startsWith("/dashboard/accounts/transactions/vendor")
    ) {
      return hasFeature("accounts");
    }
    for (const [route, featureKey] of Object.entries(routeFeatures)) {
      if (pathname === route || pathname.startsWith(route + "/")) {
        return hasFeature(featureKey);
      }
    }
    return true;
  }, [pathname, hasFeature]);

  // Prevent document scroll so only main content area scrolls (fixes double vertical scroll)
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
    };
  }, []);

  return (
    <>
      {/* Navbar */}
      <div className="fixed top-0 left-0 right-0 z-50 no-print">
        <Navbar onToggleSidebar={handleToggleSidebar} isSidebarOpen={sidebarOpen} />
      </div>

      {/* Sidebar + Main */}
      <div className="flex pt-[64px] h-screen overflow-hidden no-print">
        {/* Sidebar with transition and width toggle */}
        <aside
          className={`${
            sidebarOpen ? "w-64" : "w-20"
          } transition-all duration-300 ease-in-out h-[calc(100vh-64px)] fixed top-[64px] left-0 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 z-40`}
        >
          <Suspense fallback={<div className="p-4 text-xs text-gray-400">Loading Menu...</div>}>
            <Sidebar isOpen={sidebarOpen} />
          </Suspense>
        </aside>

        {/* Page content - min-w-0 so flex child can shrink; overflow-x-hidden to prevent horizontal scroll */}
        <main
          className={`w-full min-w-0 flex-1 bg-gray-105 dark:bg-gray-950 overflow-y-auto overflow-x-hidden h-[calc(100vh-64px)] transition-all duration-300 ease-in-out ${
            sidebarOpen ? "ml-64" : "ml-20"
          }`}
        >
          <DemoBanner />
          {loading ? (
            <div className="flex items-center justify-center min-h-[400px] w-full text-sm text-gray-500">
              Checking permissions...
            </div>
          ) : !isFeatureAllowed ? (
            <div className="flex items-center justify-center min-h-[calc(100vh-120px)] w-full p-4 bg-slate-50/40 dark:bg-zinc-950/10">
              <Card className="max-w-lg w-full shadow-xl border border-indigo-100 dark:border-indigo-950/30 bg-white dark:bg-zinc-905 rounded-2xl overflow-hidden relative">
                <div className="absolute top-0 right-0 p-4 opacity-15">
                  <Sparkles className="w-24 h-24 text-indigo-500 animate-pulse" />
                </div>
                <div className="h-2 bg-indigo-600" />
                <CardContent className="pt-8 pb-8 px-8 flex flex-col items-center text-center">
                  <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 flex items-center justify-center mb-6 shadow-sm">
                    <Sparkles className="w-8 h-8" />
                  </div>
                  <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">Plan Upgrade Required</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-3 leading-relaxed">
                    The requested page is part of our premium features. Upgrade your subscription plan to unlock access and supercharge your logistics dashboard!
                  </p>
                  <Button 
                    onClick={() => router.push("/dashboard/settings/billing")} 
                    className="mt-6 bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold flex items-center gap-2 shadow-md shadow-indigo-200 dark:shadow-none py-5 px-6 rounded-xl"
                  >
                    Upgrade Plan <ArrowUpRight className="w-4 h-4" />
                  </Button>
                </CardContent>
              </Card>
            </div>
          ) : !isAuthorized ? (
            <div className="flex items-center justify-center min-h-[calc(100vh-120px)] w-full p-4 bg-gray-50 dark:bg-zinc-950">
              <Card className="max-w-md w-full shadow-lg border border-red-100 dark:border-red-950/30 bg-white dark:bg-zinc-900 rounded-xl overflow-hidden">
                <div className="h-2 bg-red-500" />
                <CardContent className="pt-6 pb-6 px-6 flex flex-col items-center text-center">
                  <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/20 text-red-500 flex items-center justify-center mb-4">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Access Denied</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
                    You do not have permission to view this section. Please contact your organization administrator to request access.
                  </p>
                  <Button onClick={() => router.push("/dashboard")} className="mt-6 bg-[#4F46E5] hover:bg-[#4338CA] text-white">
                    Back to Dashboard
                  </Button>
                </CardContent>
              </Card>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      {/* Global Trial Expired Modal overlay */}
      {isTrialExpired && !pathname.startsWith("/dashboard/settings/billing") && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md">
          <div
            className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-3xl overflow-hidden p-8 text-center flex flex-col items-center animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-6">
              <Sparkles className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-gray-800 dark:text-white leading-tight">
              Your Free Trial Has Ended
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
              Your 7-day free trial has ended, and creating or editing records is paused. Your data is safely preserved — choose a plan to restore full access immediately.
            </p>
            <Button
              onClick={() => router.push("/dashboard/settings/billing")}
              className="mt-6 w-full py-6 rounded-xl font-bold bg-[#4F46E5] hover:bg-[#4338CA] text-white shadow-md shadow-indigo-500/10 cursor-pointer"
            >
              Choose Plan &amp; Upgrade
            </Button>
          </div>
        </div>
      )}
    </>
  );
};

export default LayoutContent;
