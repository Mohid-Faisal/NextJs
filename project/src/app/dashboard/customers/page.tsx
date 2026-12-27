"use client";

import { useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { DollarSign, Eye, Inbox, Pencil, PlusCircle, Send, Trash2, Users, Wallet } from "lucide-react";
import type { Customers } from "@prisma/client";
import type { DataTableColumn } from "@/components/dashboard";
import type { ColumnOption } from "@/components/TableViewOptions";
import { BalancePill, CountPill, PartyDirectoryView } from "@/components/dashboard/crm/PartyDirectoryView";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getStatusBadgeClass } from "@/lib/core/format";
import { resolveCountryName } from "@/lib/core/geo";
import type { QueryParams } from "@/hooks";

const AddCustomerDialog = dynamic(() => import("@/components/AddCustomerDialog"), { ssr: false });
const ViewCustomerDialog = dynamic(() => import("@/components/ViewCustomerDialog"), { ssr: false });
const PartyForm = dynamic(
  () => import("@/components/dashboard/crm/PartyFormPage").then((m) => m.PartyForm),
  { ssr: false, loading: () => <div className="h-64 rounded-lg bg-slate-100/80 dark:bg-zinc-800/50 animate-pulse" /> }
);

type CustomerTab = "all" | "withBalance" | "active" | "inactive";
type CustomerRow = Customers & { sentCount?: number; shipmentCount?: number; receivedCount?: number };
type CustomersResponse = { customers?: CustomerRow[]; total?: number; grandTotal?: number; withBalanceTotal?: number; activeTotal?: number; inactiveTotal?: number };

const COLUMN_OPTIONS: ColumnOption[] = [
  { id: "id", label: "ID" }, { id: "CompanyName", label: "Company Name" }, { id: "PersonName", label: "Contact Person" },
  { id: "Phone", label: "Phone" }, { id: "CityCountry", label: "City / Country" }, { id: "sentCount", label: "Sent" },
  { id: "receivedCount", label: "Received" }, { id: "ActiveStatus", label: "Status" }, { id: "currentBalance", label: "Balance" },
  { id: "actions", label: "Actions" },
];

const TAB_SUBTITLES: Record<CustomerTab, string> = {
  all: "Showing all registered customers", withBalance: "Showing customers with a balance",
  active: "Showing only active customers", inactive: "Showing only inactive customers",
};

const IMPORT_TEMPLATE = {
  label: "Customers", filename: "customers_template.csv",
  headers: ["CompanyName", "PersonName", "Email", "Phone", "DocumentType", "DocumentNumber", "DocumentExpiry", "Country", "State", "City", "Zip", "Address", "ActiveStatus", "currentBalance", "creditLimit"],
  sampleRows: [["Acme Corp", "John Doe", "john@acme.com", "+123456789", "Tax ID", "TX123456", "", "United States", "New York", "New York", "10001", "123 Broadway", "Active", "0", "5000"]],
};

export default function CustomersPage() {
  const router = useRouter();
  const getTabParams = useCallback((tab: CustomerTab): QueryParams => {
    if (tab === "withBalance") return { onlyWithBalance: "true" };
    if (tab === "active") return { status: "Active" };
    if (tab === "inactive") return { status: "Inactive" };
    return {};
  }, []);

  const columns = useMemo<DataTableColumn<CustomerRow>[]>(() => [
    { id: "id", header: "ID", sortKey: "id", className: "font-bold text-[#0057FF] dark:text-sky-400 tabular-nums", cell: (c) => c.id },
    {
      id: "CompanyName", header: "Company Name", sortKey: "CompanyName", className: "font-semibold",
      cell: (c) => (
        <button type="button" onClick={() => router.push(`/dashboard/customers/${c.id}`)} className="text-left hover:text-[#0057FF] dark:hover:text-sky-400 hover:underline cursor-pointer" title="Open Customer 360° Profile & Business Intelligence">
          {c.CompanyName}
        </button>
      ),
    },
    { id: "PersonName", header: "Contact Person", sortKey: "PersonName", cell: (c) => c.PersonName || "—" },
    { id: "Phone", header: "Phone", sortKey: "Phone", className: "whitespace-nowrap tabular-nums", cell: (c) => c.Phone || "—" },
    {
      id: "CityCountry", header: "City / Country", sortKey: "City", className: "whitespace-nowrap",
      cell: (c) => <div><div className="font-semibold">{c.City || "—"}</div><div className="text-xs text-muted-foreground">{resolveCountryName(c.Country) || "—"}</div></div>,
    },
    { id: "sentCount", header: "Sent", cell: (c) => <CountPill icon={<Send className="w-3 h-3" />} count={c.sentCount ?? c.shipmentCount ?? 0} /> },
    { id: "receivedCount", header: "Received", cell: (c) => <CountPill icon={<Inbox className="w-3 h-3" />} count={c.receivedCount ?? 0} tone="purple" /> },
    { id: "ActiveStatus", header: "Status", sortKey: "ActiveStatus", cell: (c) => <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadgeClass(c.ActiveStatus)}`}>{c.ActiveStatus}</span> },
    { id: "currentBalance", header: "Balance", sortKey: "currentBalance", className: "whitespace-nowrap", cell: (c) => <BalancePill balance={c.currentBalance} /> },
  ], [router]);

  return (
    <PartyDirectoryView<CustomerRow, CustomersResponse, CustomerTab>
      entity="customer" title="Customers" description="Manage your clients and track their balances"
      icon={<Users className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />} apiUrl="/api/customers" responseKey="customers"
      entityName="customers" searchPlaceholder="Search by company, person name..."
      columns={columns} columnOptions={COLUMN_OPTIONS} initialTab="all"
      getTabParams={getTabParams} getTabSubtitle={(t) => TAB_SUBTITLES[t]}
      buildHeaderTabs={({ response, total, activeTab, selectTab }) => [
        { id: "all", label: "Total Customers", value: response?.grandTotal ?? total, valueClassName: "text-blue-600 dark:text-blue-300", active: activeTab === "all", onClick: () => selectTab("all") },
        { id: "withBalance", label: "With Balance", value: response?.withBalanceTotal ?? 0, valueClassName: "text-emerald-600 dark:text-emerald-300", hoverClassName: "hover:bg-emerald-50/60 dark:hover:bg-emerald-900/20", active: activeTab === "withBalance", onClick: () => selectTab("withBalance") },
        { id: "active", label: "Active", value: response?.activeTotal ?? 0, valueClassName: "text-indigo-600 dark:text-indigo-300", active: activeTab === "active", onClick: () => selectTab("active") },
        { id: "inactive", label: "Inactive", value: response?.inactiveTotal ?? 0, valueClassName: "text-rose-600 dark:text-rose-300", active: activeTab === "inactive", onClick: () => selectTab("inactive") },
      ]}
      exportConfig={{
        title: "Customers Report", filename: "customers",
        headers: ["ID", "Company Name", "Contact Person", "Phone", "City", "Country", "Status"],
        mapRow: (c) => [c.id, c.CompanyName, c.PersonName, c.Phone, c.City, resolveCountryName(c.Country), c.ActiveStatus],
      }}
      importTemplate={IMPORT_TEMPLATE}
      startingBalance={{ apiPath: (id) => `/api/accounts/transactions/customer/${id}`, negativeIsDebit: true, hint: "Negative = they owe you, Positive = you owe them" }}
      renderPrimaryAction={(refetch) => (
        <AddCustomerDialog triggerLabel={<span className="inline-flex items-center gap-1.5"><PlusCircle className="w-4 h-4" /><span>Add New</span></span>} onSuccess={refetch} />
      )}
      buildRowActions={(helpers) => [
        { label: "View 360° Profile", icon: <Eye className="h-4 w-4 text-indigo-600" />, onClick: (r) => router.push(`/dashboard/customers/${r.id}`) },
        { label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: helpers.openEdit },
        { label: "Transactions", icon: <DollarSign className="h-4 w-4" />, onClick: (r) => router.push(`/dashboard/accounts/transactions/customer/${r.id}`) },
        { label: "Set Starting Balance", icon: <Wallet className="h-4 w-4" />, onClick: helpers.openStartingBalance },
        { label: "Delete", icon: <Trash2 className="h-4 w-4" />, variant: "destructive", onClick: helpers.openDelete },
      ]}
      renderExtraDialogs={({ viewing, closeView, editing, closeEdit, refetch }) => (
        <>
          {viewing && (
            <ViewCustomerDialog customer={viewing} open={Boolean(viewing)} onOpenChange={(o) => !o && closeView()} />
          )}
          {editing && (
            <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && closeEdit()}>
              <DialogContent size="4xl" className="max-w-5xl w-full max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle className="text-xl font-bold">Edit Customer</DialogTitle></DialogHeader>
                <PartyForm
                  key={`edit-customer-${editing.id}`} entity="customer" mode="edit" entityId={editing.id} initialData={editing}
                  compact requirePersonAndCountry={false} submitLabel="Update Customer"
                  onCancel={closeEdit} onSuccess={() => { closeEdit(); refetch(); }}
                />
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
    />
  );
}
