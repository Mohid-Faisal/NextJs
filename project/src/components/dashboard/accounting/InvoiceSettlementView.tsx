"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Info, Search, ShoppingCart, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TablePagination } from "@/components/TablePagination";
import { FormDialog, PageHeader } from "@/components/dashboard";
import { useApiMutation, useApiQuery } from "@/hooks";
import {
  findCashOrBankAccount,
  resolveDefaultPaymentAccounts,
  type ChartAccountLike,
} from "@/lib/accounts/defaultAccounts";
import { getStatusBadgeClass } from "@/lib/core/format";
import {
  parseDateInputAsLocalDate,
  toDatetimeLocalValue,
} from "@/lib/noteFormats";

export type SettlementMode = "vendor" | "customer";

interface SettlementInvoice {
  id: number;
  invoiceNumber: string;
  totalAmount: number;
  status: string;
  profile: string;
  invoiceDate: string;
  trackingNumber?: string;
  destination: string;
  remainingAmount?: number;
  customer?: { id: number; CompanyName: string; PersonName: string } | null;
  vendor?: { id: number; CompanyName: string; PersonName: string } | null;
  shipment?: { shipmentDate: string | Date } | null;
}

interface ChartOfAccount extends ChartAccountLike {
  code: string;
  type: string;
}

const SETTLEMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CHECK", label: "Check" },
  { value: "CREDIT_CARD", label: "Credit Card" },
];

export function InvoiceSettlementView({ mode }: { mode: SettlementMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isVendor = mode === "vendor";
  const profile = isVendor ? "Vendor" : "Customer";
  const baseRoute = isVendor
    ? "/dashboard/expense/payments"
    : "/dashboard/income/revenue";

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedInvoice, setSelectedInvoice] = useState<SettlementInvoice | null>(
    null
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dupWarning, setDupWarning] = useState<{
    message: string;
    duplicates: Array<{ id: number; date: string; amount: number; reference: string | null; reason: string }>;
  } | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [debitAccountId, setDebitAccountId] = useState(0);
  const [creditAccountId, setCreditAccountId] = useState(0);
  const [formData, setFormData] = useState({
    paymentAmount: "",
    paymentMethod: "CASH",
    reference: "",
    description: "",
    paymentDate: toDatetimeLocalValue(new Date()),
  });

  const fetchedParamRef = useRef<string | null>(null);
  const justCompletedRef = useRef(false);

  const invoiceParams = useMemo(
    () => ({
      page,
      limit: pageSize,
      profile,
      ...(statusFilter !== "All" ? { status: statusFilter } : {}),
      ...(searchTerm ? { search: searchTerm } : {}),
      sortField: "shipmentDate",
      sortOrder: "desc",
    }),
    [page, pageSize, profile, statusFilter, searchTerm]
  );

  const {
    data: invoicePayload,
    loading: invoicesLoading,
    refetch: refetchInvoices,
  } = useApiQuery<{ invoices?: SettlementInvoice[]; total?: number }>(
    "/api/accounts/invoices",
    invoiceParams
  );

  const {
    data: accounts = [],
    loading: accountsLoading,
    refetch: refetchAccounts,
  } = useApiQuery<ChartOfAccount[]>(
    "/api/chart-of-accounts",
    { limit: 1000 },
    {
      initialData: [],
      select: (raw: unknown) => {
        const obj = raw as { success?: boolean; data?: ChartOfAccount[] };
        return obj?.success && Array.isArray(obj.data) ? obj.data : [];
      },
      toastError: "Failed to load chart of accounts",
    }
  );

  const invoices = useMemo(
    () =>
      (invoicePayload?.invoices ?? []).filter((inv) => inv.profile === profile),
    [invoicePayload?.invoices, profile]
  );
  const total = invoicePayload?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const accountsInitialized = accounts.length > 0;

  const applyDefaultAccounts = useCallback(
    (list: ChartOfAccount[], method: string) => {
      if (list.length === 0) return;
      const resolved = resolveDefaultPaymentAccounts(
        list,
        isVendor ? "EXPENSE" : "INCOME",
        isVendor ? "Vendor Payment" : "Customer Payment",
        method
      );
      const fallbackCash = findCashOrBankAccount(list, "CASH");
      if (isVendor) {
        if (resolved.debitAccountId) setDebitAccountId(resolved.debitAccountId);
        setCreditAccountId(resolved.creditAccountId || fallbackCash?.id || 0);
      } else {
        setDebitAccountId(resolved.debitAccountId || fallbackCash?.id || 0);
        if (resolved.creditAccountId) setCreditAccountId(resolved.creditAccountId);
      }
    },
    [isVendor]
  );

  const openForInvoice = useCallback(
    (inv: SettlementInvoice, fallbackAmount?: string | null) => {
      setSelectedInvoice(inv);
      const rem = inv.remainingAmount;
      setFormData((prev) => ({
        ...prev,
        paymentAmount:
          rem !== undefined && rem > 0
            ? String(rem)
            : fallbackAmount || prev.paymentAmount,
        paymentDate: toDatetimeLocalValue(new Date()),
      }));
      if (accounts.length > 0) {
        applyDefaultAccounts(accounts, formData.paymentMethod);
      }
      setDialogOpen(true);
    },
    [accounts, applyDefaultAccounts, formData.paymentMethod]
  );

  useEffect(() => {
    if (accountsInitialized && selectedInvoice) {
      applyDefaultAccounts(accounts, formData.paymentMethod);
    }
  }, [
    accountsInitialized,
    accounts,
    selectedInvoice,
    formData.paymentMethod,
    applyDefaultAccounts,
  ]);

  // Pre-select invoice/bill from URL query parameters
  useEffect(() => {
    if (justCompletedRef.current) {
      justCompletedRef.current = false;
      return;
    }
    const targetNum =
      (isVendor ? searchParams.get("bill") : null) ||
      searchParams.get("invoice");
    const amountParam = searchParams.get("amount");

    if (!targetNum) {
      fetchedParamRef.current = null;
      return;
    }

    const localMatch = invoices.find((i) => i.invoiceNumber === targetNum);
    if (localMatch) {
      openForInvoice(localMatch, amountParam);
      fetchedParamRef.current = null;
      return;
    }

    if (fetchedParamRef.current === targetNum) return;
    fetchedParamRef.current = targetNum;

    const lookup = async () => {
      try {
        const sp = new URLSearchParams({
          page: "1",
          limit: "1000",
          profile,
          search: targetNum,
        });
        const res = await fetch(`/api/accounts/invoices?${sp.toString()}`);
        const json = await res.json();
        const found = (json.invoices || []).find(
          (i: SettlementInvoice) =>
            i.invoiceNumber === targetNum && i.profile === profile
        );
        if (found) openForInvoice(found, amountParam);
      } catch {
        fetchedParamRef.current = null;
      }
    };
    void lookup();
  }, [searchParams, invoices, isVendor, profile, openForInvoice]);

  const initMutation = useApiMutation<
    { action: string },
    { success?: boolean; message?: string; error?: string }
  >("/api/chart-of-accounts", {
    method: "PUT",
    onSuccess: (res) => {
      if (res.message) toast.success(res.message);
      void refetchAccounts();
    },
  });

  const handlePaymentSubmit = async (allowDuplicate = false) => {
    if (!selectedInvoice) return;
    if (!debitAccountId || !creditAccountId) {
      toast.error("Please select both debit and credit accounts.");
      return;
    }

    setSubmittingPayment(true);
    try {
      const resp = await fetch("/api/accounts/payments/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: selectedInvoice.invoiceNumber,
          paymentAmount: formData.paymentAmount,
          paymentType: isVendor ? "VENDOR_PAYMENT" : "CUSTOMER_PAYMENT",
          paymentMethod: formData.paymentMethod,
          reference: formData.reference,
          description: formData.description,
          paymentDate: parseDateInputAsLocalDate(formData.paymentDate).toISOString(),
          debitAccountId,
          creditAccountId,
          ...(allowDuplicate ? { allowDuplicate: true } : {}),
        }),
      });
      const res = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (resp.status === 409 && res.code === "POSSIBLE_DUPLICATE_PAYMENT") {
        setDupWarning({
          message: String(res.error || "Possible duplicate payment detected."),
          duplicates: Array.isArray(res.duplicates)
            ? (res.duplicates as Array<{ id: number; date: string; amount: number; reference: string | null; reason: string }>)
            : [],
        });
        return;
      }
      if (!resp.ok) {
        toast.error(String(res.error || res.message || `Request failed (${resp.status})`));
        return;
      }

      setDupWarning(null);
      toast.success(
        `${isVendor ? "Vendor" : "Customer"} payment processed successfully!`,
        {
          description: `Payment of PKR ${parseFloat(formData.paymentAmount).toLocaleString()} processed for invoice ${selectedInvoice.invoiceNumber}`,
        }
      );

      setSelectedInvoice(null);
      setDialogOpen(false);
      setFormData({
        paymentAmount: "",
        paymentMethod: "CASH",
        reference: "",
        description: "",
        paymentDate: toDatetimeLocalValue(new Date()),
      });
      justCompletedRef.current = true;
      window.dispatchEvent(new Event("accounting-health-updated"));

      const clean = new URLSearchParams(searchParams.toString());
      ["invoice", "invoiceId", "bill", "billId", "amount", "vendor", "customer", "status"].forEach(
        (k) => clean.delete(k)
      );
      const qs = clean.toString();
      router.replace(qs ? `${baseRoute}?${qs}` : baseRoute);
      setPage(1);
      void refetchInvoices();
    } catch {
      toast.error("Failed to process payment.");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const cashBankAccountOptions = useMemo(
    () =>
      accounts.filter((a) => {
        const lower = a.accountName.toLowerCase();
        if (formData.paymentMethod === "CASH") {
          return a.accountName === "Cash" || (a.category === "Asset" && lower.includes("cash"));
        }
        if (formData.paymentMethod === "BANK_TRANSFER") {
          return (
            a.accountName === "Bank Account" ||
            a.accountName === "Bank" ||
            (a.category === "Asset" && lower.includes("bank"))
          );
        }
        return (
          a.category === "Asset" &&
          (lower.includes("bank") || lower.includes("cash") || a.accountName === "Cash")
        );
      }),
    [accounts, formData.paymentMethod]
  );

  const counterPartyAccountOptions = useMemo(
    () =>
      accounts.filter((a) =>
        isVendor
          ? a.accountName === "Accounts Payable" || a.category === "Liability"
          : a.accountName === "Accounts Receivable" || a.category === "Asset"
      ),
    [accounts, isVendor]
  );

  const debitOptions = isVendor ? counterPartyAccountOptions : cashBankAccountOptions;
  const creditOptions = isVendor ? cashBankAccountOptions : counterPartyAccountOptions;

  return (
    <div className="w-full min-h-full p-4 sm:p-6 bg-white dark:bg-zinc-900">
      <PageHeader
        showBackButton
        title={isVendor ? "Vendor Payments" : "Customer Revenue"}
        description={
          isVendor
            ? "Process vendor payments and record expenses"
            : "Process customer payments and record revenue"
        }
        icon={
          isVendor ? (
            <ShoppingCart className="w-8 h-8 text-orange-600" />
          ) : (
            <TrendingUp className="w-8 h-8 text-green-600" />
          )
        }
      />

      <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Search className="w-5 h-5" />
            Select {profile} Invoice
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1">
              <Input
                placeholder={`Search invoices by number, tracking, or ${profile.toLowerCase()}...`}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="w-full sm:w-36">
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {["All", "Unpaid", "Paid", "Overdue", "Partial"].map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {invoicesLoading ? (
              <p className="text-muted-foreground text-center py-8 text-sm">
                Loading invoices...
              </p>
            ) : invoices.length === 0 ? (
              <p className="text-muted-foreground text-center py-8 text-sm">
                No {profile.toLowerCase()} invoices found.
              </p>
            ) : (
              invoices.map((inv) => {
                const partyName = isVendor
                  ? inv.vendor?.CompanyName || inv.vendor?.PersonName
                  : inv.customer?.CompanyName || inv.customer?.PersonName;
                const active = selectedInvoice?.id === inv.id;
                return (
                  <div
                    key={inv.id}
                    onClick={() => openForInvoice(inv)}
                    className={`p-3.5 border rounded-xl cursor-pointer transition-all ${
                      active
                        ? isVendor
                          ? "border-orange-500 bg-orange-50/70 dark:bg-orange-950/20"
                          : "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/20"
                        : "border-slate-200 dark:border-zinc-800 hover:border-indigo-300 dark:hover:border-indigo-700"
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2 mb-1">
                      <div>
                        <h3 className="font-semibold text-sm sm:text-base">
                          {inv.invoiceNumber}
                        </h3>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          {partyName || "-"}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${getStatusBadgeClass(inv.status)}`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm text-muted-foreground tabular-nums">
                      PKR {Number(inv.totalAmount || 0).toLocaleString()}
                      {inv.trackingNumber ? ` • ${inv.trackingNumber}` : ""}
                      {inv.remainingAmount !== undefined
                        ? ` • Remaining: PKR ${Number(inv.remainingAmount).toLocaleString()}`
                        : ""}
                      {inv.shipment?.shipmentDate
                        ? ` • ${new Date(inv.shipment.shipmentDate).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit" })}`
                        : ""}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <TablePagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(s) => typeof s === "number" && setPageSize(s)}
            entityName="invoices"
            showAllOption={false}
          />
        </CardContent>
      </Card>

      <FormDialog
        open={dialogOpen}
        onOpenChange={(next) => { setDialogOpen(next); if (!next) setDupWarning(null); }}
        title={`Process ${profile} Payment`}
        onSubmit={() => void handlePaymentSubmit(false)}
        submitLabel={`Process ${profile} Payment`}
        submitting={submittingPayment}
        submitDisabled={!selectedInvoice || accountsLoading}
        maxWidthClass="sm:max-w-2xl"
      >
        {selectedInvoice && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 flex flex-wrap justify-between gap-3 text-sm">
            <div className="space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Info className="h-4 w-4 text-indigo-600" />
                Invoice {selectedInvoice.invoiceNumber}
              </div>
              <div className="text-muted-foreground">
                Original: PKR {selectedInvoice.totalAmount.toLocaleString()}
              </div>
              {selectedInvoice.remainingAmount !== undefined && (
                <div
                  className={`font-semibold ${
                    isVendor ? "text-orange-600" : "text-emerald-600"
                  }`}
                >
                  Remaining: PKR {selectedInvoice.remainingAmount.toLocaleString()}
                </div>
              )}
            </div>
            <div className="text-right space-y-1 text-muted-foreground">
              <div>
                Status:{" "}
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${getStatusBadgeClass(selectedInvoice.status)}`}
                >
                  {selectedInvoice.status}
                </span>
              </div>
              {selectedInvoice.trackingNumber && (
                <div>Tracking: {selectedInvoice.trackingNumber}</div>
              )}
              <div>
                {profile}:{" "}
                {isVendor
                  ? selectedInvoice.vendor?.CompanyName ||
                    selectedInvoice.vendor?.PersonName
                  : selectedInvoice.customer?.CompanyName ||
                    selectedInvoice.customer?.PersonName}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="settle-amount">Payment Amount</Label>
            <Input
              id="settle-amount"
              type="number"
              step="0.01"
              value={formData.paymentAmount}
              onChange={(e) =>
                setFormData((p) => ({ ...p, paymentAmount: e.target.value }))
              }
              placeholder="Enter payment amount"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="settle-date">Payment Date &amp; Time</Label>
            <Input
              id="settle-date"
              type="datetime-local"
              value={formData.paymentDate}
              onChange={(e) =>
                setFormData((p) => ({ ...p, paymentDate: e.target.value }))
              }
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Payment Method</Label>
            <Select
              value={formData.paymentMethod}
              onValueChange={(v) => {
                setFormData((p) => ({ ...p, paymentMethod: v }));
                if (accountsInitialized) applyDefaultAccounts(accounts, v);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SETTLEMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="settle-ref">Reference</Label>
            <Input
              id="settle-ref"
              value={formData.reference}
              onChange={(e) =>
                setFormData((p) => ({ ...p, reference: e.target.value }))
              }
              placeholder="Payment reference"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settle-desc">Description</Label>
          <Input
            id="settle-desc"
            value={formData.description}
            onChange={(e) =>
              setFormData((p) => ({ ...p, description: e.target.value }))
            }
            placeholder="Payment description"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <Label>
              {isVendor
                ? "Debit Account (Accounts Payable)"
                : "Debit Account (Cash / Bank Received)"}
            </Label>
            <Select
              value={debitAccountId ? String(debitAccountId) : ""}
              onValueChange={(v) => setDebitAccountId(parseInt(v, 10))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select debit account" />
              </SelectTrigger>
              <SelectContent>
                {(debitOptions.length > 0 ? debitOptions : accounts).map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.code} - {a.accountName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>
              {isVendor
                ? "Credit Account (Cash / Bank Paid)"
                : "Credit Account (Accounts Receivable)"}
            </Label>
            <Select
              value={creditAccountId ? String(creditAccountId) : ""}
              onValueChange={(v) => setCreditAccountId(parseInt(v, 10))}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select credit account" />
              </SelectTrigger>
              <SelectContent>
                {(creditOptions.length > 0 ? creditOptions : accounts).map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.code} - {a.accountName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {!accountsInitialized && !accountsLoading && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3 text-xs">
            <span>Chart of accounts not initialized.</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={initMutation.loading}
              onClick={() => void initMutation.mutate({ action: "initialize" })}
            >
              Initialize Chart of Accounts
            </Button>
          </div>
        )}
        {dupWarning && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 space-y-2 text-xs text-rose-900 dark:text-rose-200">
            <p className="font-semibold">Possible Duplicate Payment Detected</p>
            <p>{dupWarning.message}</p>
            {dupWarning.duplicates.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
                {dupWarning.duplicates.slice(0, 5).map((d) => (
                  <li key={d.id}>
                    #{d.id} · {d.date} · PKR {Math.round(d.amount).toLocaleString()} · ref {d.reference || "-"}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={submittingPayment}
                onClick={() => void handlePaymentSubmit(true)}
              >
                Save Anyway
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setDupWarning(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </FormDialog>
    </div>
  );
}
