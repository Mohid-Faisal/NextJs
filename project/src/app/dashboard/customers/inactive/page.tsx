"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle, Mail, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { DataTable, PageHeader, type DataTableColumn } from "@/components/dashboard";
import { Button } from "@/components/ui/button";
import { useApiMutation, useApiQuery } from "@/hooks";

interface InactiveCustomer {
  id: number; companyName: string; personName: string; email: string; lastShipmentDate: string; customerSince: string;
}

const EMPTY_CUSTOMERS: InactiveCustomer[] = [];

export default function InactiveCustomersPage() {
  const [reactivatingId, setReactivatingId] = useState<number | null>(null);
  const { data, setData, loading, refreshing, refetch } = useApiQuery<InactiveCustomer[], { customers?: InactiveCustomer[] }>(
    "/api/customers/reactivate", undefined, { initialData: EMPTY_CUSTOMERS, select: (r) => r.customers ?? [], toastError: "Failed to fetch inactive customers" }
  );
  const customers = data ?? EMPTY_CUSTOMERS;

  const checkInactive = useApiMutation<undefined, { customersMarkedInactive?: number }>("/api/customers/check-inactive", {
    method: "POST", errorMessage: "Failed to check inactive customers",
    onSuccess: (res) => { toast.success(`${res.customersMarkedInactive ?? 0} customers have been marked as inactive`); void refetch(); },
  });
  const reactivate = useApiMutation<{ customerId: number }, { success?: boolean }>("/api/customers/reactivate", {
    method: "POST", errorMessage: "Failed to reactivate customer",
  });

  const columns: DataTableColumn<InactiveCustomer>[] = [
    { id: "companyName", header: "Company Name", className: "font-medium", cell: (c) => c.companyName },
    { id: "personName", header: "Contact Person", cell: (c) => c.personName },
    {
      id: "email", header: "Email",
      cell: (c) => (
        <div className="flex items-center gap-2">
          <span>{c.email}</span>
          {c.email && <a href={`mailto:${c.email}`} className="text-blue-500 hover:text-blue-700" aria-label={`Email ${c.companyName}`}><Mail className="w-4 h-4" /></a>}
        </div>
      ),
    },
    { id: "lastShipmentDate", header: "Last Shipment", className: "text-muted-foreground", cell: (c) => c.lastShipmentDate },
    { id: "customerSince", header: "Customer Since", className: "text-muted-foreground", cell: (c) => c.customerSince },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <PageHeader
        title="Inactive Customers Management"
        description="Manage customers who have been marked as inactive due to no shipments in the past year."
        icon={<Users className="w-8 h-8 text-blue-600" />}
        onRefresh={() => void refetch()} refreshing={refreshing}
        actions={
          <Button type="button" size="sm" onClick={() => void checkInactive.mutate()} disabled={loading || checkInactive.loading} className="gap-1.5">
            <RefreshCw className={`w-4 h-4 ${checkInactive.loading ? "animate-spin" : ""}`} /> Check for Inactive Customers
          </Button>
        }
      />

      <DataTable
        data={customers} columns={columns} getRowId={(c) => c.id} loading={loading}
        emptyTitle="No inactive customers found" emptyDescription="All customers are currently active."
        rowActions={(customer) => (
          <Button
            type="button" size="sm" disabled={reactivatingId === customer.id}
            className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 h-8"
            onClick={async () => {
              setReactivatingId(customer.id);
              const res = await reactivate.mutate({ customerId: customer.id });
              setReactivatingId(null);
              if (res?.success) {
                toast.success(`Customer ${customer.companyName} has been reactivated`);
                setData((prev) => (prev ?? []).filter((c) => c.id !== customer.id));
              }
            }}
          >
            {reactivatingId === customer.id ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
            {reactivatingId === customer.id ? "Reactivating..." : "Reactivate"}
          </Button>
        )}
      />

      <div className="p-4 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
        <div className="text-sm text-blue-800 dark:text-blue-200 space-y-1">
          <h3 className="font-semibold">About Inactive Customers</h3>
          <p className="text-xs sm:text-sm text-blue-700 dark:text-blue-300">
            Customers are automatically marked as inactive if they have not had any shipments in the past year. You can reactivate customers manually when they resume business, or run the automated check immediately above.
          </p>
        </div>
      </div>
    </div>
  );
}
