"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadialGauge } from "@/components/ui/radial-gauge";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Shield, ShieldCheck, Search, ChevronDown, ChevronRight, User, Building, Briefcase } from "lucide-react";

type RoleName = "Customer" | "Vendor" | "Employee" | "Admin" | "Super Admin";
type OrgPlan = { features?: { accounts?: boolean; bulkUpload?: boolean } } | null;

const PERMISSION_CATEGORIES = [
  {
    name: "Dashboard", code: "dashboard",
    permissions: [
      { name: "View activity", code: "view_activity" }, { name: "View analytics", code: "view_analytics" },
      { name: "View KPIs", code: "view_kpis" }, { name: "View map", code: "view_map" },
      { name: "View revenue", code: "view_revenue" }, { name: "View dashboard", code: "view_dashboard" },
    ],
  },
  {
    name: "Shipments", code: "shipments",
    permissions: [
      { name: "View shipments", code: "view_shipments" }, { name: "Create shipment", code: "create_shipment" },
      { name: "Edit shipment", code: "edit_shipment" }, { name: "Delete shipment", code: "delete_shipment" },
      { name: "Bulk delete", code: "bulk_delete" }, { name: "Export shipments", code: "export_shipments" },
      { name: "Update status", code: "update_status" },
    ],
  },
  {
    name: "Customers & Vendors", code: "contacts",
    permissions: [
      { name: "View customers", code: "view_customers" }, { name: "Manage customers", code: "manage_customers" },
      { name: "View vendors", code: "view_vendors" }, { name: "Manage vendors", code: "manage_vendors" },
    ],
  },
  {
    name: "Settings & Config", code: "settings",
    permissions: [
      { name: "View configuration", code: "view_config" }, { name: "Manage statuses", code: "manage_statuses" },
      { name: "Manage services", code: "manage_services" }, { name: "Manage HS codes", code: "manage_hscodes" },
      { name: "Manage billing", code: "manage_billing" },
    ],
  },
];

const MANAGED_ROLES: RoleName[] = ["Customer", "Vendor", "Employee", "Admin"];

const ROLE_META: Record<RoleName, { bg: string; iconBg: string; stroke: string; Icon: typeof User }> = {
  Customer: { bg: "bg-pink-50/50 dark:bg-pink-950/10 border-pink-100 dark:border-pink-900/30", iconBg: "bg-pink-100 dark:bg-pink-900 text-pink-600 dark:text-pink-300", stroke: "stroke-pink-500", Icon: User },
  Vendor: { bg: "bg-amber-50/50 dark:bg-amber-955/10 border-amber-100 dark:border-amber-900/30", iconBg: "bg-amber-100 dark:bg-amber-900 text-amber-600 dark:text-amber-300", stroke: "stroke-amber-500", Icon: Building },
  Employee: { bg: "bg-emerald-50/50 dark:bg-emerald-950/10 border-emerald-100 dark:border-emerald-900/30", iconBg: "bg-emerald-100 dark:bg-emerald-900 text-emerald-600 dark:text-emerald-300", stroke: "stroke-emerald-500", Icon: Briefcase },
  Admin: { bg: "bg-blue-50/50 dark:bg-blue-950/10 border-blue-100 dark:border-blue-900/30", iconBg: "bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-300", stroke: "stroke-blue-500", Icon: ShieldCheck },
  "Super Admin": { bg: "bg-indigo-50/50 dark:bg-indigo-950/10 border-indigo-100 dark:border-indigo-900/30", iconBg: "bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-300", stroke: "stroke-indigo-500", Icon: Shield },
};

export default function RolesPermissionsTab() {
  const [loading, setLoading] = useState(true);
  const [permSearch, setPermSearch] = useState("");
  const [orgPlan, setOrgPlan] = useState<OrgPlan>(null);
  const [rolePermissions, setRolePermissions] = useState<Record<RoleName, string[]>>({
    Customer: [], Vendor: [], Employee: [], Admin: [], "Super Admin": [],
  });
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    dashboard: false, shipments: false, contacts: false, settings: false,
  });

  const isAllowedByPlan = useCallback((code: string) => {
    if (!orgPlan) return true;
    const features = orgPlan.features || {};
    if (code === "view_revenue" || code === "manage_billing") return features.accounts === true;
    if (code === "bulk_delete") return features.bulkUpload === true;
    return true;
  }, [orgPlan]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [permRes, orgRes] = await Promise.all([
          fetch("/api/settings/custom?key=settings_role_permissions"),
          fetch("/api/org/current"),
        ]);
        if (!cancelled && permRes.ok) {
          const data = await permRes.json();
          if (data.value) setRolePermissions(JSON.parse(data.value));
        }
        if (!cancelled && orgRes.ok) {
          const orgData = await orgRes.json();
          if (orgData.success && orgData.organization) setOrgPlan(orgData.organization.subscription?.plan || null);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) toast.error("Failed to load permissions data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleTogglePermission = async (role: RoleName, code: string, checked: boolean) => {
    if (role === "Super Admin") return;
    const list = rolePermissions[role] || [];
    const updatedRoles = {
      ...rolePermissions,
      [role]: checked ? (list.includes(code) ? list : [...list, code]) : list.filter((item) => item !== code),
    };
    setRolePermissions(updatedRoles);
    try {
      await fetch("/api/settings/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "settings_role_permissions", value: JSON.stringify(updatedRoles) }),
      });
      toast.success(`Permissions updated for role ${role}`);
    } catch {
      toast.error("Failed to sync permissions mapping to database");
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center min-h-[300px] w-full text-sm text-gray-500">Loading Roles &amp; Permissions...</div>;
  }

  const maxAllowedCount = PERMISSION_CATEGORIES.reduce((sum, cat) => sum + cat.permissions.filter((p) => isAllowedByPlan(p.code)).length, 0) || 1;
  const q = permSearch.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <p className="text-sm text-blue-600 dark:text-blue-400 font-medium">Configure system capabilities across 4 standard user roles</p>
        <div className="flex items-center gap-3 flex-wrap w-full xl:flex-1 xl:justify-end transition-all duration-300">
          {MANAGED_ROLES.map((r) => {
            const { bg, iconBg, stroke, Icon } = ROLE_META[r];
            const checkedCount = (rolePermissions[r] || []).filter(isAllowedByPlan).length;
            const progressPct = Math.round((checkedCount / maxAllowedCount) * 100);
            return (
              <div key={r} className={`shadow-sm border rounded-xl p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-zinc-900 ${bg} h-[76px] flex-1 min-w-[130px] max-w-[220px] transition-all duration-300`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-8.5 h-8.5 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}><Icon className="w-4.5 h-4.5" /></div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider truncate">{r}</h4>
                    <p className="text-sm font-extrabold text-gray-900 dark:text-white mt-0.5">{checkedCount}/{maxAllowedCount}</p>
                  </div>
                </div>
                <RadialGauge
                  value={progressPct}
                  size={36}
                  strokeWidth={2.5}
                  strokeClassName={stroke}
                  trackClassName="text-gray-100 dark:text-zinc-800"
                  label={`${progressPct}%`}
                  labelClassName="text-[8.5px] font-bold text-gray-700 dark:text-zinc-300"
                />
              </div>
            );
          })}
        </div>
      </div>

      <Card className="border border-gray-150 dark:border-zinc-800 shadow-sm rounded-xl overflow-hidden bg-white dark:bg-zinc-900">
        <div className="p-6 border-b border-gray-155 dark:border-zinc-800/60 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Roles &amp; Permissions Matrix</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Toggle checkboxes to immediately add or revoke capabilities</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input placeholder="Search permissions..." value={permSearch} onChange={(e) => setPermSearch(e.target.value)} className="pl-9 h-9 text-sm rounded-lg border-gray-300 dark:border-zinc-800 bg-white dark:bg-zinc-900" />
          </div>
        </div>

        <div className="p-0 overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-y-1 sm:border-spacing-y-2 px-6 pb-6">
            <thead>
              <tr className="text-xs font-bold text-gray-500 dark:text-zinc-400 uppercase">
                <th className="px-5 py-4 w-1/3">Feature / Permission</th>
                {MANAGED_ROLES.map((r) => <th key={r} className="px-5 py-4 text-center font-bold text-gray-900 dark:text-white">{r}</th>)}
              </tr>
            </thead>
            <tbody className="text-sm">
              {PERMISSION_CATEGORIES.map((category) => {
                const isCollapsed = collapsedSections[category.code];
                const filteredPerms = category.permissions.filter((p) => p.name.toLowerCase().includes(q) && isAllowedByPlan(p.code));
                if (filteredPerms.length === 0) return null;
                return (
                  <React.Fragment key={category.code}>
                    <tr className="bg-gray-50 dark:bg-zinc-800/30 text-gray-750 dark:text-zinc-300 cursor-pointer select-none font-semibold rounded-lg" onClick={() => setCollapsedSections((p) => ({ ...p, [category.code]: !p[category.code] }))}>
                      <td colSpan={5} className="px-5 py-3 rounded-lg flex items-center gap-2">
                        {isCollapsed ? <ChevronRight className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                        <span className="text-xs uppercase tracking-wider font-bold text-gray-650 dark:text-gray-400">{category.name}</span>
                        <span className="bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 text-xs px-2 py-0.5 rounded-full font-bold">{filteredPerms.length}</span>
                      </td>
                    </tr>
                    {!isCollapsed && filteredPerms.map((perm, idx) => (
                      <motion.tr key={perm.code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.02 }} className="hover:bg-gray-50/50 dark:hover:bg-zinc-800/10 text-gray-750 dark:text-zinc-300 border-b border-gray-100/50 dark:border-zinc-800/50">
                        <td className="px-5 py-3.5 pl-9 font-medium text-gray-800 dark:text-gray-200">{perm.name}</td>
                        {MANAGED_ROLES.map((role) => (
                          <td key={role} className="px-5 py-3.5 text-center">
                            <div className="flex justify-center items-center">
                              <Checkbox
                                checked={(rolePermissions[role] || []).includes(perm.code)}
                                onCheckedChange={(checked) => void handleTogglePermission(role, perm.code, Boolean(checked))}
                                className="h-4 w-4 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600 data-[state=checked]:text-white dark:data-[state=checked]:bg-blue-500 dark:data-[state=checked]:border-blue-500 dark:data-[state=checked]:text-white border-gray-300 dark:border-zinc-700"
                              />
                            </div>
                          </td>
                        ))}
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
