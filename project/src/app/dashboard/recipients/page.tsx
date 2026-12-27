"use client";

import { useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, PlusCircle, Send, Trash2, User } from "lucide-react";
import type { Recipients } from "@prisma/client";
import type { ColumnOption } from "@/components/TableViewOptions";
import { CountPill, PartyDirectoryView } from "@/components/dashboard/crm/PartyDirectoryView";
import { Button } from "@/components/ui/button";
import { resolveCountryName } from "@/lib/core/format";
import type { QueryParams } from "@/hooks";

const ViewRecipientDialog = dynamic(() => import("@/components/ViewRecipientDialog"), { ssr: false });

type RecipientTab = "all" | "remote";
type RecipientRow = Recipients & { sentCount?: number; remoteAreaCompanies?: string | null };
type RecipientsResponse = { recipients?: RecipientRow[]; total?: number; remoteTotal?: number };

const COLUMN_OPTIONS: ColumnOption[] = [
  { id: "id", label: "ID" }, { id: "CompanyName", label: "Company Name" }, { id: "PersonName", label: "Contact Person" },
  { id: "Phone", label: "Phone" }, { id: "City", label: "City" }, { id: "Country", label: "Country" },
  { id: "sentCount", label: "Sent" }, { id: "actions", label: "Actions" },
];

const IMPORT_TEMPLATE = {
  label: "Recipients", filename: "recipients_template.csv",
  headers: ["CompanyName", "PersonName", "Email", "Phone", "Country", "State", "City", "Zip", "Address"],
  sampleRows: [["Beta LLC", "Jane Smith", "jane@beta.com", "+198765432", "United Kingdom", "London", "London", "EC1A 1BB", "456 Regent St"]],
};

export default function RecipientsPage() {
  const router = useRouter();
  const grandTotalRef = useRef(0);
  const getTabParams = useCallback((tab: RecipientTab): QueryParams => (tab === "remote" ? { onlyRemote: "true" } : {}), []);

  return (
    <PartyDirectoryView<RecipientRow, RecipientsResponse, RecipientTab>
      entity="recipient" title="Recipients" description="Manage delivery consignees and remote locations"
      icon={<User className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />} apiUrl="/api/recipients" responseKey="recipients"
      entityName="recipients" searchPlaceholder="Search by company, contact person..."
      columnOptions={COLUMN_OPTIONS} initialTab="all"
      getTabParams={getTabParams}
      getTabSubtitle={(tab) => (tab === "all" ? "Showing all registered recipients" : "Showing only remote recipients")}
      rowClassName={(row) => (row.isRemoteArea ? "bg-red-50/70 dark:bg-red-950/30 hover:bg-red-50 dark:hover:bg-red-950/40" : "")}
      buildHeaderTabs={({ response, total, activeTab, selectTab }) => {
        if (activeTab === "all" && typeof response?.total === "number") grandTotalRef.current = response.total;
        return [
          {
            id: "all", label: "All Recipients", value: activeTab === "all" ? total : grandTotalRef.current,
            minWidthClass: "min-w-[130px]", valueClassName: "text-blue-600 dark:text-blue-300",
            activeClassName: "bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-sm",
            active: activeTab === "all", onClick: () => selectTab("all"),
          },
          {
            id: "remote", label: "Remote Recipients", value: response?.remoteTotal ?? 0,
            minWidthClass: "min-w-[130px]", valueClassName: "text-red-600 dark:text-red-300",
            activeClassName: "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 shadow-sm",
            hoverClassName: "hover:bg-red-50/60 dark:hover:bg-red-900/20 hover:text-red-700 dark:hover:text-red-300",
            active: activeTab === "remote", onClick: () => selectTab("remote"),
          },
        ];
      }}
      columns={(helpers) => [
        { id: "id", header: "ID", sortKey: "id", className: "font-medium tabular-nums", cell: (r) => r.id },
        {
          id: "CompanyName", header: "Company Name", sortKey: "CompanyName",
          cell: (r) => r.isRemoteArea && r.remoteAreaCompanies
            ? <button type="button" onClick={() => helpers.openView(r)} className="text-left text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer">{r.CompanyName}</button>
            : <span className="font-semibold">{r.CompanyName}</span>,
        },
        { id: "PersonName", header: "Contact Person", sortKey: "PersonName", cell: (r) => r.PersonName || "—" },
        { id: "Phone", header: "Phone", sortKey: "Phone", className: "whitespace-nowrap tabular-nums", cell: (r) => r.Phone || "—" },
        { id: "City", header: "City", sortKey: "City", cell: (r) => r.City || "—" },
        { id: "Country", header: "Country", sortKey: "Country", cell: (r) => resolveCountryName(r.Country) || "—" },
        { id: "sentCount", header: "Sent", cell: (r) => <CountPill icon={<Send className="w-3 h-3" />} count={r.sentCount ?? 0} /> },
      ]}
      exportConfig={{
        title: "Recipients Report", filename: "recipients",
        headers: ["ID", "Company Name", "Contact Person", "Phone", "City", "Country"],
        mapRow: (r) => [r.id, r.CompanyName, r.PersonName, r.Phone, r.City, resolveCountryName(r.Country)],
      }}
      importTemplate={IMPORT_TEMPLATE}
      renderPrimaryAction={() => (
        <Button asChild size="sm" className="h-9 bg-blue-500 hover:bg-blue-600 text-white gap-1.5 text-xs font-semibold px-3 rounded-lg shadow-sm shrink-0">
          <Link href="/dashboard/recipients/add-recipients"><PlusCircle className="w-4 h-4" /><span>Add New</span></Link>
        </Button>
      )}
      buildRowActions={(helpers) => [
        { label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: (r) => router.push(`/dashboard/recipients/add-recipients?id=${r.id}`) },
        { label: "View", icon: <Eye className="h-4 w-4" />, onClick: helpers.openView },
        { label: "Delete", icon: <Trash2 className="h-4 w-4" />, variant: "destructive", onClick: helpers.openDelete },
      ]}
      renderExtraDialogs={({ viewing, closeView }) =>
        viewing ? (
          <ViewRecipientDialog recipient={{ ...viewing, createdAt: String(viewing.createdAt) }} open={Boolean(viewing)} onOpenChange={(o) => !o && closeView()} />
        ) : null
      }
    />
  );
}
