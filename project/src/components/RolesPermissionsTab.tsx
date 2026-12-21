"use client";

import React, { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { motion } from "framer-motion";
import {
  Shield,
  ShieldCheck,
  Search,
  ChevronDown,
  ChevronRight,
  User,
  Building,
  Briefcase,
} from "lucide-react";

type RoleName = "Customer" | "Vendor" | "Employee" | "Admin" | "Super Admin";

interface PermissionItem {
  name: string;
  code: string;
}

interface PermissionCategory {
  name: string;
  code: string;
  permissions: PermissionItem[];
}

const permissionCategories: PermissionCategory[] = [
  {
    name: "Dashboard",
    code: "dashboard",
    permissions: [
      { name: "View activity", code: "view_activity" },
      { name: "View analytics", code: "view_analytics" },
      { name: "View KPIs", code: "view_kpis" },
      { name: "View map", code: "view_map" },
      { name: "View revenue", code: "view_revenue" },
      { name: "View dashboard", code: "view_dashboard" },
    ],
  },
  {
    name: "Shipments",
    code: "shipments",
    permissions: [
      { name: "View shipments", code: "view_shipments" },
      { name: "Create shipment", code: "create_shipment" },
      { name: "Edit shipment", code: "edit_shipment" },
      { name: "Delete shipment", code: "delete_shipment" },
      { name: "Bulk delete", code: "bulk_delete" },
      { name: "Export shipments", code: "export_shipments" },
      { name: "Update status", code: "update_status" },
    ],
  },
  {
    name: "Customers & Vendors",
    code: "contacts",
    permissions: [
      { name: "View customers", code: "view_customers" },
      { name: "Manage customers", code: "manage_customers" },
      { name: "View vendors", code: "view_vendors" },
      { name: "Manage vendors", code: "manage_vendors" },
    ],
  },
  {
    name: "Settings & Config",
    code: "settings",
    permissions: [
      { name: "View configuration", code: "view_config" },
      { name: "Manage statuses", code: "manage_statuses" },
      { name: "Manage services", code: "manage_services" },
      { name: "Manage HS codes", code: "manage_hscodes" },
      { name: "Manage billing", code: "manage_billing" },
    ],
  },
];

const MANAGED_ROLES: RoleName[] = ["Customer", "Vendor", "Employee", "Admin"];

export default function RolesPermissionsTab() {
  const [loading, setLoading] = useState(true);
  const [permSearch, setPermSearch] = useState("");
  const [orgPlan, setOrgPlan] = useState<any>(null);

  const [rolePermissions, setRolePermissions] = useState<Record<RoleName, string[]>>({
    Customer: [],
    Vendor: [],
    Employee: [],
    Admin: [],
    "Super Admin": [],
  });

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    dashboard: false,
    shipments: false,
    contacts: false,
    settings: false,
  });

  const getPlanAllowedPermissionsCount = () => {
    let count = 0;
    permissionCategories.forEach((category) => {
      category.permissions.forEach((p) => {
        if (orgPlan) {
          const features = orgPlan.features || {};
          if (p.code === "view_revenue" || p.code === "manage_billing") {
            if (features.accounts !== true) return;
          }
          if (p.code === "bulk_delete") {
            if (features.bulkUpload !== true) return;
          }
        }
        count++;
      });
    });
    return count || 1;
  };

  useEffect(() => {
    let cancelled = false;
    const fetchPermissionsAndPlan = async () => {
      setLoading(true);
      try {
        const [permRes, orgRes] = await Promise.all([
          fetch("/api/settings/custom?key=settings_role_permissions"),
          fetch("/api/org/current"),
        ]);

        if (!cancelled && permRes.ok) {
          const data = await permRes.json();
          if (data.value) {
            setRolePermissions(JSON.parse(data.value));
          }
        }

        if (!cancelled && orgRes.ok) {
          const orgData = await orgRes.json();
          if (orgData.success && orgData.organization) {
            setOrgPlan(orgData.organization.subscription?.plan || null);
          }
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          toast.error("Failed to load permissions data");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchPermissionsAndPlan();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTogglePermission = async (role: RoleName, code: string, checked: boolean) => {
    if (role === "Super Admin") return;

    const updatedRoles = { ...rolePermissions };
    const list = updatedRoles[role] || [];
    if (checked) {
      if (!list.includes(code)) {
        updatedRoles[role] = [...list, code];
      }
    } else {
      updatedRoles[role] = list.filter((item) => item !== code);
    }

    setRolePermissions(updatedRoles);

    try {
      await fetch("/api/settings/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: "settings_role_permissions",
          value: JSON.stringify(updatedRoles),
        }),
      });
      toast.success(`Permissions updated for role ${role}`);
    } catch {
      toast.error("Failed to sync permissions mapping to database");
    }
  };

  const getRoleCardClass = (role: RoleName) => {
    switch (role) {
      case "Customer":
        return {
          bg: "bg-pink-50/50 dark:bg-pink-950/10 border-pink-100 dark:border-pink-900/30",
          iconBg: "bg-pink-100 dark:bg-pink-900 text-pink-600 dark:text-pink-300",
        };
      case "Vendor":
        return {
          bg: "bg-amber-50/50 dark:bg-amber-955/10 border-amber-100 dark:border-amber-900/30",
          iconBg: "bg-amber-100 dark:bg-amber-900 text-amber-600 dark:text-amber-300",
        };
      case "Employee":
        return {
          bg: "bg-emerald-50/50 dark:bg-emerald-950/10 border-emerald-100 dark:border-emerald-900/30",
          iconBg: "bg-emerald-100 dark:bg-emerald-900 text-emerald-600 dark:text-emerald-300",
        };
      case "Admin":
        return {
          bg: "bg-blue-50/50 dark:bg-blue-950/10 border-blue-100 dark:border-blue-900/30",
          iconBg: "bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-300",
        };
      case "Super Admin":
        return {
          bg: "bg-indigo-50/50 dark:bg-indigo-950/10 border-indigo-100 dark:border-indigo-900/30",
          iconBg: "bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-300",
        };
    }
  };

  const getRoleIcon = (role: RoleName) => {
    switch (role) {
      case "Customer":
        return User;
      case "Vendor":
        return Building;
      case "Employee":
        return Briefcase;
      case "Admin":
        return ShieldCheck;
      case "Super Admin":
        return Shield;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[300px] w-full text-sm text-gray-500">
        Loading Roles & Permissions...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Role Indicator Cards with Circular Bars */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-blue-600 dark:text-blue-400 font-medium">
          Configure system capabilities across 4 standard user roles
        </p>

        <div className="flex items-center gap-3 flex-wrap w-full xl:flex-1 xl:justify-end transition-all duration-300">
          {MANAGED_ROLES.map((r) => {
            const styles = getRoleCardClass(r);
            const Icon = getRoleIcon(r);
            const permList = rolePermissions[r] || [];
            const maxAllowedCount = getPlanAllowedPermissionsCount();
            const allowedPermList = permList.filter((code) => {
              if (orgPlan) {
                const features = orgPlan.features || {};
                if (code === "view_revenue" || code === "manage_billing") {
                  return features.accounts === true;
                }
                if (code === "bulk_delete") {
                  return features.bulkUpload === true;
                }
              }
              return true;
            });
            const checkedCount = allowedPermList.length;
            const progressPct = Math.round((checkedCount / maxAllowedCount) * 100);
            const strokeDashoffset = 81.68 - (progressPct / 100) * 81.68;

            return (
              <div
                key={r}
                className={`shadow-sm border rounded-xl p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900 ${styles?.bg} h-[76px] flex-1 min-w-[130px] max-w-[220px] transition-all duration-300`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 ${styles?.iconBg}`}>
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider truncate">
                      {r}
                    </h4>
                    <p className="text-sm font-extrabold text-gray-900 dark:text-white mt-0.5">
                      {checkedCount}/{maxAllowedCount}
                    </p>
                  </div>
                </div>
                <div className="relative flex items-center justify-center shrink-0 w-9 h-9">
                  <svg className="w-9 h-9 transform -rotate-90">
                    <circle
                      cx="18"
                      cy="18"
                      r="13"
                      className="stroke-gray-100 dark:stroke-zinc-800"
                      strokeWidth="2.5"
                      fill="transparent"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="13"
                      className={`${
                        r === "Customer"
                          ? "stroke-pink-500"
                          : r === "Vendor"
                          ? "stroke-amber-500"
                          : r === "Employee"
                          ? "stroke-emerald-500"
                          : "stroke-blue-500"
                      } transition-all duration-300`}
                      strokeWidth="2.5"
                      strokeDasharray={81.68}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      fill="transparent"
                    />
                  </svg>
                  <span className="absolute text-[8.5px] font-bold text-gray-700 dark:text-zinc-300">
                    {progressPct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Permissions Matrix */}
      <Card className="border border-gray-150 dark:border-zinc-800 shadow-sm rounded-xl overflow-hidden bg-white dark:bg-zinc-900">
        <div className="p-6 border-b border-gray-155 dark:border-zinc-800/60 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">
              Roles & Permissions Matrix
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              Toggle checkboxes to immediately add or revoke capabilities
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder="Search permissions..."
              value={permSearch}
              onChange={(e) => setPermSearch(e.target.value)}
              className="pl-9 h-9 text-sm rounded-lg border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900"
            />
          </div>
        </div>

        <div className="p-0 overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-y-1 sm:border-spacing-y-2 px-6 pb-6">
            <thead>
              <tr className="text-xs font-bold text-gray-500 dark:text-zinc-400 uppercase">
                <th className="px-5 py-4 w-1/3">Feature / Permission</th>
                {MANAGED_ROLES.map((r) => (
                  <th key={r} className="px-5 py-4 text-center font-bold text-gray-900 dark:text-white">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-sm">
              {permissionCategories.map((category) => {
                const isCollapsed = collapsedSections[category.code];
                const filteredPerms = category.permissions.filter((p) => {
                  const matchesSearch = p.name.toLowerCase().includes(permSearch.toLowerCase());
                  if (!matchesSearch) return false;
                  if (orgPlan) {
                    const features = orgPlan.features || {};
                    if (p.code === "view_revenue" || p.code === "manage_billing") {
                      return features.accounts === true;
                    }
                    if (p.code === "bulk_delete") {
                      return features.bulkUpload === true;
                    }
                  }
                  return true;
                });

                if (filteredPerms.length === 0) return null;

                return (
                  <React.Fragment key={category.code}>
                    <tr
                      className="bg-gray-50 dark:bg-zinc-800/30 text-gray-750 dark:text-zinc-300 cursor-pointer select-none font-semibold rounded-lg"
                      onClick={() => {
                        setCollapsedSections((prev) => ({
                          ...prev,
                          [category.code]: !prev[category.code],
                        }));
                      }}
                    >
                      <td colSpan={5} className="px-5 py-3 rounded-lg flex items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-gray-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-gray-400" />
                        )}
                        <span className="text-xs uppercase tracking-wider font-bold text-gray-650 dark:text-gray-400">
                          {category.name}
                        </span>
                        <span className="bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 text-xs px-2 py-0.5 rounded-full font-bold">
                          {filteredPerms.length}
                        </span>
                      </td>
                    </tr>

                    {!isCollapsed &&
                      filteredPerms.map((perm, idx) => (
                        <motion.tr
                          key={perm.code}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.02 }}
                          className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/10 text-gray-750 dark:text-zinc-300 border-b border-gray-100/50 dark:border-zinc-800/50"
                        >
                          <td className="px-5 py-3.5 pl-9 font-medium text-gray-800 dark:text-gray-200">
                            {perm.name}
                          </td>
                          {MANAGED_ROLES.map((role) => {
                            const isChecked = (rolePermissions[role] || []).includes(perm.code);

                            return (
                              <td key={role} className="px-5 py-3.5 text-center">
                                <div className="flex justify-center items-center">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={(checked) =>
                                      handleTogglePermission(role, perm.code, !!checked)
                                    }
                                    className="h-4 w-4 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white dark:data-[state=checked]:bg-blue-500 dark:data-[state=checked]:border-blue-500 dark:data-[state=checked]:text-white border-gray-300 dark:border-zinc-700"
                                  />
                                </div>
                              </td>
                            );
                          })}
                        </motion.tr>
                      ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
