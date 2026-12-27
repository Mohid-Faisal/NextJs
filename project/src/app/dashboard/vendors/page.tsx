"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Briefcase, DollarSign, Eye, Pencil, PlusCircle, Trash2, Wallet } from "lucide-react";
import type { Vendors } from "@prisma/client";
import type { DataTableColumn } from "@/components/dashboard";
import type { ColumnOption } from "@/components/TableViewOptions";
import { BalancePill, PartyDirectoryView } from "@/components/dashboard/crm/PartyDirectoryView";
import { Button } from "@/components/ui/button";
import { resolveCountryName } from "@/lib/core/format";

const ViewVendorDialog = dynamic(() => import("@/components/ViewVendorDialog"), { ssr: false });

const COLUMN_OPTIONS: ColumnOption[] = [
  { id: "id", label: "ID" }, { id: "CompanyName", label: "Company Name" }, { id: "PersonName", label: "Contact Person" },
  { id: "Phone", label: "Phone" }, { id: "City", label: "City" }, { id: "Country", label: "Country" },
  { id: "currentBalance", label: "Balance" }, { id: "actions", label: "Actions" },
];

const COLUMNS: DataTableColumn<Vendors>[] = [
  { id: "id", header: "ID", sortKey: "id", className: "font-medium tabular-nums", cell: (v) => v.id },
  { id: "CompanyName", header: "Company Name", sortKey: "CompanyName", className: "font-semibold", cell: (v) => v.CompanyName },
  { id: "PersonName", header: "Contact Person", sortKey: "PersonName", cell: (v) => v.PersonName || "—" },
  { id: "Phone", header: "Phone", sortKey: "Phone", className: "whitespace-nowrap tabular-nums", cell: (v) => v.Phone || "—" },
  { id: "City", header: "City", sortKey: "City", cell: (v) => v.City || "—" },
  { id: "Country", header: "Country", sortKey: "Country", cell: (v) => resolveCountryName(v.Country) || "—" },
  { id: "currentBalance", header: "Balance", sortKey: "currentBalance", className: "whitespace-nowrap", cell: (v) => <BalancePill balance={v.currentBalance} /> },
];

const IMPORT_TEMPLATE = {
  label: "Vendors", filename: "vendors_template.csv",
  headers: ["CompanyName", "PersonName", "Email", "Phone", "Country", "State", "City", "Zip", "Address", "currentBalance", "creditLimit"],
  sampleRows: [["Omega Supply", "Bob Johnson", "bob@omega.com", "+111222333", "Canada", "Ontario", "Toronto", "M5V 2T6", "789 King St", "0", "10000"]],
};

export default function VendorsPage() {
  const router = useRouter();
  return (
    <PartyDirectoryView<Vendors, { vendors?: Vendors[]; total?: number }>
      entity="vendor" title="All Vendors" description="Manage third-party logistics and carrier vendors"
      icon={<Briefcase className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />} apiUrl="/api/vendors" responseKey="vendors"
      entityName="vendors" searchPlaceholder="Search by company, person name..."
      columns={COLUMNS} columnOptions={COLUMN_OPTIONS}
      getTabSubtitle={() => "Showing all vendor accounts"}
      buildHeaderTabs={({ total }) => [
        { id: "total", label: "Total Vendors", value: total, minWidthClass: "min-w-[120px]", valueClassName: "text-blue-600 dark:text-blue-300" },
      ]}
      exportConfig={{
        title: "Vendors Report", filename: "vendors",
        headers: ["ID", "Company Name", "Contact Person", "Phone", "City", "Country"],
        mapRow: (v) => [v.id, v.CompanyName, v.PersonName, v.Phone, v.City, resolveCountryName(v.Country)],
      }}
      importTemplate={IMPORT_TEMPLATE}
      startingBalance={{ apiPath: (id) => `/api/accounts/transactions/vendor/${id}`, negativeIsDebit: false, hint: "Negative = you owe them, Positive = they owe you" }}
      renderPrimaryAction={() => (
        <Button asChild size="sm" className="h-9 bg-blue-500 hover:bg-blue-600 text-white gap-1.5 text-xs font-semibold px-3 rounded-lg shadow-sm shrink-0">
          <Link href="/dashboard/vendors/add-vendors"><PlusCircle className="w-4 h-4" /><span>Add New</span></Link>
        </Button>
      )}
      buildRowActions={(helpers) => [
        { label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: (r) => router.push(`/dashboard/vendors/add-vendors?id=${r.id}`) },
        { label: "View", icon: <Eye className="h-4 w-4" />, onClick: helpers.openView },
        { label: "Transactions", icon: <DollarSign className="h-4 w-4" />, onClick: (r) => router.push(`/dashboard/accounts/transactions/vendor/${r.id}`) },
        { label: "Set Starting Balance", icon: <Wallet className="h-4 w-4" />, onClick: helpers.openStartingBalance },
        { label: "Delete", icon: <Trash2 className="h-4 w-4" />, variant: "destructive", onClick: helpers.openDelete },
      ]}
      renderExtraDialogs={({ viewing, closeView }) =>
        viewing ? (
          <ViewVendorDialog vendor={{ ...viewing, createdAt: String(viewing.createdAt) }} open={Boolean(viewing)} onOpenChange={(o) => !o && closeView()} />
        ) : null
      }
    />
  );
}
