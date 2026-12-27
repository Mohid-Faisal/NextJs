"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchOrgCurrentCached, getClientSession } from "@/lib/clientSession";
import { resolveRoleName, type RoleName } from "@/lib/auth/roles";
import {
  getEffectiveExpiry,
  isTrialExpired as checkTrialExpired,
} from "@/lib/saas/trialStatus";

const PERM_SESSION_CACHE_KEY = "pss_perm_ctx_v1";
const PERM_SESSION_CACHE_TTL_MS = 5 * 60_000;

interface CachedPermissionState {
  userId: number;
  organizationId: number;
  orgRole: string | null;
  platformRole: string | null;
  role: RoleName;
  permissions: string[];
  planFeatures: Record<string, any> | null;
  isTrialExpired: boolean;
  currency: string;
  savedAt: number;
}

function readCachedPermissionState(): CachedPermissionState | null {
  try {
    const raw = window.sessionStorage.getItem(PERM_SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPermissionState;
    if (!parsed || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > PERM_SESSION_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedPermissionState(state: CachedPermissionState) {
  try {
    window.sessionStorage.setItem(PERM_SESSION_CACHE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function clearCachedPermissionState() {
  try {
    window.sessionStorage.removeItem(PERM_SESSION_CACHE_KEY);
  } catch {
    // Ignore
  }
}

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
    let cancelled = false;
    const controller = new AbortController();

    // Hydrate from sessionStorage immediately so navigation/reloads don't stall on
    // "Checking permissions...", then always revalidate in background.
    const cached = readCachedPermissionState();
    if (cached) {
      setOrgRole(cached.orgRole);
      setPlatformRole(cached.platformRole);
      setRole(cached.role);
      setPermissions(cached.permissions);
      setPlanFeatures(cached.planFeatures);
      setIsTrialExpired(cached.isTrialExpired);
      setCurrency(cached.currency);
      setLoading(false);
    }

    const fetchPermissionsAndPlan = async () => {
      try {
        // Fire session check, role permissions mapping, and shared org/current fetch in parallel.
        const [user, permRes, orgData] = await Promise.all([
          getClientSession(),
          fetch("/api/settings/custom?key=settings_role_permissions", { signal: controller.signal }).catch((permErr) => {
            if (permErr instanceof Error && permErr.name === "AbortError") return null;
            console.error("Error fetching permissions mapping:", permErr);
            return null;
          }),
          fetchOrgCurrentCached().catch((orgErr) => {
            console.error("Error fetching organization features:", orgErr);
            return null;
          }),
        ]);

        if (cancelled) return;

        if (!user) {
          clearCachedPermissionState();
          setRole(null);
          setOrgRole(null);
          setPlatformRole(null);
          setPermissions([]);
          setPlanFeatures(null);
          setIsTrialExpired(false);
          setLoading(false);
          return;
        }

        // 1. Resolve role from the authenticated session
        const uOrgRole = user.orgRole || null;
        const uPlatformRole = user.platformRole || null;
        const resolvedRole = resolveRoleName(uOrgRole, uPlatformRole) as RoleName;

        // If cached state belonged to a different user or org, reset before applying fresh data
        const identityChanged =
          cached &&
          (cached.userId !== user.id ||
            cached.organizationId !== user.organizationId ||
            cached.orgRole !== uOrgRole ||
            cached.platformRole !== uPlatformRole);

        setOrgRole(uOrgRole);
        setPlatformRole(uPlatformRole);
        setRole(resolvedRole);

        // 2. Parse permissions mapping
        let nextPermissions: string[] = identityChanged ? [] : (cached?.permissions ?? []);
        if (permRes && permRes.ok) {
          try {
            const data = await permRes.json();
            if (data.value) {
              try {
                const mapping = JSON.parse(data.value);
                nextPermissions = mapping[resolvedRole] || [];
              } catch (parseErr) {
                console.error("Error parsing permissions mapping:", parseErr);
              }
            } else {
              nextPermissions = [];
            }
          } catch (permErr) {
            console.error("Error parsing permissions response:", permErr);
          }
        }
        if (cancelled) return;
        setPermissions(nextPermissions);

        // 3. Apply shared /api/org/current response for plan features & trial status
        let nextCurrency = identityChanged ? "PKR" : (cached?.currency ?? "PKR");
        let nextTrialExpired = identityChanged ? false : (cached?.isTrialExpired ?? false);
        let nextPlanFeatures: Record<string, any> | null = identityChanged ? null : (cached?.planFeatures ?? null);

        if (orgData && orgData.organization) {
          const orgId = orgData.organization.id;
          const sub = orgData.organization.subscription;
          nextCurrency = orgData.organization.currency || "PKR";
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
          nextTrialExpired =
            user.platformRole !== "SUPER_ADMIN" &&
            checkTrialExpired(normalizedOrg);

          if (orgId === 1 || isTrialActive) {
            nextPlanFeatures = {
              accounts: true,
              bulkUpload: true,
              map: true,
              analytics: true,
              activityLogs: true,
              customersPage: true,
              vendorsPage: true,
              recipientsPage: true,
            };
          } else {
            let features: any = sub?.plan?.features || {};
            if (typeof features === "string") {
              try {
                features = JSON.parse(features);
              } catch {
                features = {};
              }
            }
            nextPlanFeatures = features;
          }

          setCurrency(nextCurrency);
          setIsTrialExpired(nextTrialExpired);
          setPlanFeatures(nextPlanFeatures);
        }

        if (orgData?.organization && permRes?.ok) {
          writeCachedPermissionState({
            userId: user.id,
            organizationId: user.organizationId,
            orgRole: uOrgRole,
            platformRole: uPlatformRole,
            role: resolvedRole,
            permissions: nextPermissions,
            planFeatures: nextPlanFeatures,
            isTrialExpired: nextTrialExpired,
            currency: nextCurrency,
            savedAt: Date.now(),
          });
        } else if (identityChanged) {
          clearCachedPermissionState();
        }
      } catch (err) {
        console.error("Error loading permissions context:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchPermissionsAndPlan();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (loading) return false;
      if (platformRole === "SUPER_ADMIN") return true;
      if (orgRole === "OWNER") return true;
      return permissions.includes(code);
    },
    [loading, platformRole, orgRole, permissions]
  );

  const hasFeature = useCallback(
    (key: string): boolean => {
      if (loading) return false;
      if (platformRole === "SUPER_ADMIN") return true;
      if (key === "accounts") {
        if (!planFeatures) return false;
        return !!planFeatures.accounts;
      }
      return true;
    },
    [loading, platformRole, planFeatures]
  );

  const value = useMemo<PermissionContextType>(
    () => ({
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
    }),
    [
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
    ]
  );

  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
};
