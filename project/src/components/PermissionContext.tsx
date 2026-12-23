"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { getClientSession } from "@/lib/clientSession";
import { resolveRoleName, type RoleName } from "@/lib/auth/roles";
import {
  getEffectiveExpiry,
  isTrialExpired as checkTrialExpired,
} from "@/lib/saas/trialStatus";

interface PermissionContextType {
  role: RoleName | null;
  orgRole: string | null;
  platformRole: string | null;
  permissions: string[];
  hasPermission: (code: string) => boolean;
  planFeatures: Record<string, any> | null;
  hasFeature: (key: string) => boolean;
  loading: boolean;
  isTrialExpired: boolean;
  currency: string;
}

const PermissionContext = createContext<PermissionContextType>({
  role: null,
  orgRole: null,
  platformRole: null,
  permissions: [],
  hasPermission: () => false,
  planFeatures: null,
  hasFeature: () => false,
  loading: true,
  isTrialExpired: false,
  currency: "PKR",
});

export const usePermissions = () => useContext(PermissionContext);

const routePermissions: Record<string, string> = {
  "/dashboard/add-shipment": "create_shipment",
  "/dashboard/shipments": "view_shipments",
  "/dashboard/rate-calculator": "view_shipments",
  "/dashboard/customers": "view_customers",
  "/dashboard/recipients": "view_customers",
  "/dashboard/vendors": "view_vendors",
  "/dashboard/income/invoices": "manage_billing",
  "/dashboard/income/revenue": "view_revenue",
  "/dashboard/income/credit-notes": "manage_billing",
  "/dashboard/expense/bills": "manage_billing",
  "/dashboard/expense/payments": "manage_billing",
  "/dashboard/expense/debit-notes": "manage_billing",
  "/dashboard/accounts/payments": "view_revenue",
  "/dashboard/chart-of-accounts": "manage_billing",
  "/dashboard/accounts/account-books": "manage_billing",
  "/dashboard/journal-entries": "manage_billing",
  "/dashboard/accounts/balance-sheet": "manage_billing",
  "/dashboard/accounts/income-statement": "manage_billing",
  "/dashboard/reports": "view_analytics",
  "/dashboard/settings/branding": "view_config",
  "/dashboard/settings/manage-zones": "manage_statuses",
  "/dashboard/settings/manage-rate-list": "manage_billing",
  "/dashboard/settings/remote-area-lookup": "view_map",
  "/dashboard/settings/hscodes": "manage_hscodes",
  "/dashboard/configuration": "view_config",
};

export const getRequiredPermission = (path: string): string | null => {
  if (path === "/dashboard") return "view_dashboard";
  
  for (const [route, permission] of Object.entries(routePermissions)) {
    if (path === route || path.startsWith(route + "/")) {
      return permission;
    }
  }
  return null;
};

export const PermissionProvider = ({ children }: { children: React.ReactNode }) => {
  const [role, setRole] = useState<RoleName | null>(null);
  const [orgRole, setOrgRole] = useState<string | null>(null);
  const [platformRole, setPlatformRole] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [planFeatures, setPlanFeatures] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [isTrialExpired, setIsTrialExpired] = useState(false);
  const [currency, setCurrency] = useState("PKR");

  useEffect(() => {
    const fetchPermissionsAndPlan = async () => {
      try {
        // SECURITY: session JWT is httpOnly now — resolve role from the
        // server-side session endpoint instead of decoding the token.
        const user = await getClientSession();
        if (!user) {
          setLoading(false);
          return;
        }

        // 1. Resolve role from the authenticated session
        let resolvedRole = "Employee";
        const uOrgRole = user.orgRole || null;
        const uPlatformRole = user.platformRole || null;

        setOrgRole(uOrgRole);
        setPlatformRole(uPlatformRole);

        resolvedRole = resolveRoleName(uOrgRole, uPlatformRole);
        setRole(resolvedRole as any);

        // 2. Fetch permissions mapping
        try {
          const res = await fetch("/api/settings/custom?key=settings_role_permissions");
          if (res.ok) {
            const data = await res.json();
            if (data.value) {
              try {
                const mapping = JSON.parse(data.value);
                const list = mapping[resolvedRole] || [];
                setPermissions(list);
              } catch (parseErr) {
                console.error("Error parsing permissions mapping:", parseErr);
              }
            }
          }
        } catch (permErr) {
          console.error("Error fetching permissions mapping:", permErr);
        }

        // 3. Fetch current org to get plan features - with cache busting query param
        try {
          const orgRes = await fetch(`/api/org/current?t=${Date.now()}`, { cache: "no-store" });
          if (orgRes.ok) {
            const orgData = await orgRes.json();
            if (orgData && orgData.organization) {
              const orgId = orgData.organization.id;
              const sub = orgData.organization.subscription;
              setCurrency(orgData.organization.currency || "PKR");
              const normalizedOrg = {
                id: orgId,
                name: orgData.organization.name,
                slug: orgData.organization.slug,
                status: orgData.organization.status,
                createdAt: orgData.organization.createdAt,
                subscriptionStatus: sub?.status ?? null,
                trialEndsAt: sub?.trialEndsAt ?? null,
                plan: sub?.plan ?? null,
              };
              const effectiveExpiry = getEffectiveExpiry(normalizedOrg);
              const isTrialActive =
                sub?.status === "trialing" &&
                effectiveExpiry !== null &&
                effectiveExpiry.getTime() >= Date.now();
              const trialEnded =
                user.platformRole !== "SUPER_ADMIN" &&
                checkTrialExpired(normalizedOrg);
              setIsTrialExpired(trialEnded);

              if (orgId === 1 || isTrialActive) {
                setPlanFeatures({
                  accounts: true,
                  bulkUpload: true,
                  map: true,
                  analytics: true,
                  activityLogs: true,
                  customersPage: true,
                  vendorsPage: true,
                  recipientsPage: true,
                });
              } else {
                let features = sub?.plan?.features || {};
                if (typeof features === "string") {
                  try {
                    features = JSON.parse(features);
                  } catch {
                    features = {};
                  }
                }
                setPlanFeatures(features);
              }
            }
          } else {
            console.error("Failed to fetch current organization features: status", orgRes.status);
          }
        } catch (orgErr) {
          console.error("Error fetching organization features:", orgErr);
        }
      } catch (err) {
        console.error("Error loading permissions context:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchPermissionsAndPlan();
  }, []);

  const hasPermission = (code: string): boolean => {
    if (loading) return false;
    if (platformRole === "SUPER_ADMIN") return true;
    if (orgRole === "OWNER") return true;
    return permissions.includes(code);
  };

  const hasFeature = (key: string): boolean => {
    if (loading) return false;
    if (platformRole === "SUPER_ADMIN") return true;
    if (key === "accounts") {
      if (!planFeatures) return false;
      return !!planFeatures.accounts;
    }
    return true;
  };

  return (
    <PermissionContext.Provider
      value={{
        role,
        orgRole,
        platformRole,
        permissions,
        hasPermission,
        planFeatures,
        hasFeature,
        loading,
        isTrialExpired,
        currency,
      }}
    >
      {children}
    </PermissionContext.Provider>
  );
};
