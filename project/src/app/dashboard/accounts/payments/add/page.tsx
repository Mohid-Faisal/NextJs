"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Info } from "lucide-react";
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
import { PageHeader } from "@/components/dashboard";
import { useApiMutation, useApiQuery } from "@/hooks";
import {
  PAYMENT_METHODS,
  PAYMENT_TRANSACTION_TYPES,
  STATIC_PAYMENT_CATEGORIES,
  resolveDefaultPaymentAccounts,
  type ChartAccountLike,
  type PaymentTransactionType,
} from "@/lib/accounts/defaultAccounts";
import {
  parseDateInputAsLocalDate,
  toDatetimeLocalValue,
} from "@/lib/noteFormats";

interface ChartOfAccount extends ChartAccountLike {
  code: string;
  type: string;
}

export default function AddPaymentPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditMode = searchParams.get("mode") === "edit";
  const paymentId = searchParams.get("id");

  const [formData, setFormData] = useState({
    transactionType: "EXPENSE" as PaymentTransactionType,
    category: "",
    date: toDatetimeLocalValue(new Date()),
    amount: "",
    description: "",
    reference: "",
    paymentMethod: "CASH",
    invoice: "",
  });

  const [debitAccountId, setDebitAccountId] = useState(0);
  const [creditAccountId, setCreditAccountId] = useState(0);
  const editLoadedRef = useRef(false);

  const {
    data: accounts = [],
    loading: accountsLoading,
    refetch: refetchAccounts,
  } = useApiQuery<ChartOfAccount[]>(
    "/api/chart-of-accounts",
    { limit: 1000 },
    {
      initialData: [],
      staleTimeMs: 5 * 60_000,
      select: (raw: unknown) => {
        const obj = raw as { success?: boolean; data?: ChartOfAccount[] };
        return obj?.success && Array.isArray(obj.data) ? obj.data : [];
      },
      toastError: "Failed to load chart of accounts",
    }
  );

  const categoriesByType = useMemo(() => {
    const expenseAccounts = accounts
      .filter((a) => a.category === "Expense")
      .map((a) => a.accountName)
      .sort();
    const revenueAccounts = accounts
      .filter((a) => a.category === "Revenue")
      .map((a) => a.accountName)
      .sort();
    return {
      EXPENSE: Array.from(
        new Set([...STATIC_PAYMENT_CATEGORIES.EXPENSE, ...expenseAccounts])
      ),
      INCOME: Array.from(
        new Set([...STATIC_PAYMENT_CATEGORIES.INCOME, ...revenueAccounts])
      ),
      TRANSFER: STATIC_PAYMENT_CATEGORIES.TRANSFER,
      EQUITY: STATIC_PAYMENT_CATEGORIES.EQUITY,
      ADJUSTMENT: STATIC_PAYMENT_CATEGORIES.ADJUSTMENT,
    };
  }, [accounts]);

  // Load existing payment + its journal entry lines in edit mode
  useEffect(() => {
    if (!isEditMode || !paymentId || accounts.length === 0 || editLoadedRef.current) {
      return;
    }
    editLoadedRef.current = true;

    const loadEdit = async () => {
      try {
        const res = await fetch(`/api/accounts/payments/${paymentId}`);
        const json = await res.json();
        if (!res.ok || !json.payment) return;
        const p = json.payment;

        setFormData({
          transactionType: (p.transactionType || "EXPENSE") as PaymentTransactionType,
          category: p.category || "",
          date: toDatetimeLocalValue(p.date),
          amount: String(p.amount ?? ""),
          description: p.description || "",
          reference: p.reference || "",
          paymentMethod: p.mode || "CASH",
          invoice: p.invoice || "",
        });

        const refs = [`Payment-${p.id}`, ...(p.reference && p.reference !== `Payment-${p.id}` ? [p.reference] : [])];
        for (const refKey of refs) {
          const jRes = await fetch(
            `/api/journal-entries?search=${encodeURIComponent(refKey)}&limit=50`
          );
          const jJson = await jRes.json();
          const list = Array.isArray(jJson?.data) ? jJson.data : [];
          const entry =
            list.find(
              (e: { reference?: string }) =>
                e.reference === refKey || e.reference?.includes(refKey)
            ) || list[0];
          if (entry?.lines?.length >= 2) {
            const dLine = entry.lines.find((l: { debitAmount: number }) => l.debitAmount > 0);
            const cLine = entry.lines.find((l: { creditAmount: number }) => l.creditAmount > 0);
            if (dLine?.accountId) setDebitAccountId(dLine.accountId);
            if (cLine?.accountId) setCreditAccountId(cLine.accountId);
            break;
          }
        }
      } catch {
        toast.error("Failed to load payment data");
      }
    };
    void loadEdit();
  }, [isEditMode, paymentId, accounts.length]);

  // Auto-resolve debit/credit accounts when creating a new transaction
  useEffect(() => {
    if (isEditMode || accounts.length === 0 || !formData.category) return;
    const { debitAccountId: dId, creditAccountId: cId } =
      resolveDefaultPaymentAccounts(
        accounts,
        formData.transactionType,
        formData.category,
        formData.paymentMethod
      );
    if (dId) setDebitAccountId(dId);
    if (cId) setCreditAccountId(cId);
  }, [
    isEditMode,
    accounts,
    formData.transactionType,
    formData.category,
    formData.paymentMethod,
  ]);

  const initMutation = useApiMutation<
    { action: string },
    { success?: boolean; message?: string }
  >("/api/chart-of-accounts", {
    method: "PUT",
    onSuccess: (res) => {
      if (res.message) toast.success(res.message);
      void refetchAccounts();
    },
  });

  const saveMutation = useApiMutation<
    Record<string, unknown>,
    { success?: boolean; message?: string }
  >(isEditMode && paymentId ? `/api/accounts/payments/${paymentId}` : "/api/accounts/payments", {
    method: isEditMode ? "PUT" : "POST",
    toastError: true,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }
    if (!debitAccountId || !creditAccountId) {
      toast.error("Please select both debit and credit accounts");
      return;
    }
    if (debitAccountId === creditAccountId) {
      toast.error("Debit and credit accounts must be different");
      return;
    }

    const basePayload = {
      transactionType: formData.transactionType,
      category: formData.category,
      date: parseDateInputAsLocalDate(formData.date).toISOString(),
      amount: parseFloat(formData.amount),
      description: formData.description,
      reference: formData.reference,
      paymentMethod: formData.paymentMethod,
      debitAccountId,
      creditAccountId,
    };

    const res = await saveMutation.mutate(
      isEditMode
        ? { ...basePayload, updateJournalEntry: true }
        : { ...basePayload, fromPartyType: "US", toPartyType: "US" }
    );

    if (res?.success) {
      toast.success(
        isEditMode
          ? "Payment updated successfully"
          : "Transaction added successfully"
      );
      router.push("/dashboard/accounts/payments");
    }
  };

  const debitAccount = accounts.find((a) => a.id === debitAccountId);
  const creditAccount = accounts.find((a) => a.id === creditAccountId);
  const availableCategories = categoriesByType[formData.transactionType] || [];
  const parsedAmount = parseFloat(formData.amount) || 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full bg-white dark:bg-zinc-900 min-h-full">
      <PageHeader
        showBackButton
        backHref="/dashboard/accounts/payments"
        title={isEditMode ? "Edit Transaction" : "Add Transaction"}
        description={
          isEditMode
            ? "Update transaction details and its linked journal entry"
            : "Create internal company transactions with chart of accounts integration"
        }
      />

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Transaction Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Transaction Type</Label>
                  <Select
                    value={formData.transactionType}
                    onValueChange={(v) => {
                      setFormData((p) => ({
                        ...p,
                        transactionType: v as PaymentTransactionType,
                        category: isEditMode ? p.category : "",
                      }));
                      if (!isEditMode) {
                        setDebitAccountId(0);
                        setCreditAccountId(0);
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_TRANSACTION_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label} — {t.description}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(v) => setFormData((p) => ({ ...p, category: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableCategories.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-amount">Amount</Label>
                  <Input
                    id="pay-amount"
                    type="number"
                    step="0.01"
                    value={formData.amount}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, amount: e.target.value }))
                    }
                    placeholder="0.00"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-date">Date &amp; Time</Label>
                  <Input
                    id="pay-date"
                    type="datetime-local"
                    value={formData.date}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, date: e.target.value }))
                    }
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Payment Method</Label>
                  <Select
                    value={formData.paymentMethod}
                    onValueChange={(v) =>
                      setFormData((p) => ({ ...p, paymentMethod: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAYMENT_METHODS.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-ref">Reference / TID</Label>
                  <Input
                    id="pay-ref"
                    value={formData.reference}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, reference: e.target.value }))
                    }
                    placeholder="Optional reference number"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-desc">Description</Label>
                <Input
                  id="pay-desc"
                  value={formData.description}
                  onChange={(e) =>
                    setFormData((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Transaction notes or description"
                />
              </div>

              <div className="pt-2 border-t space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">
                    Chart of Accounts (Double Entry)
                  </h3>
                  {!accountsLoading && accounts.length === 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={initMutation.loading}
                      onClick={() => void initMutation.mutate({ action: "initialize" })}
                    >
                      Initialize Chart of Accounts
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Debit Account</Label>
                    <Select
                      value={debitAccountId ? String(debitAccountId) : ""}
                      onValueChange={(v) => setDebitAccountId(parseInt(v, 10))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select debit account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={String(a.id)}>
                            {a.code} - {a.accountName} ({a.category})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Credit Account</Label>
                    <Select
                      value={creditAccountId ? String(creditAccountId) : ""}
                      onValueChange={(v) => setCreditAccountId(parseInt(v, 10))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select credit account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={String(a.id)}>
                            {a.code} - {a.accountName} ({a.category})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="h-4 w-4 text-indigo-600" />
                Journal Preview
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-zinc-800/60 space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Debit</span>
                  <span className="font-semibold text-right">
                    {debitAccount
                      ? `${debitAccount.code} ${debitAccount.accountName}`
                      : "Not selected"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Credit</span>
                  <span className="font-semibold text-right">
                    {creditAccount
                      ? `${creditAccount.code} ${creditAccount.accountName}`
                      : "Not selected"}
                  </span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-bold tabular-nums">
                    {parsedAmount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <Button type="submit" disabled={saveMutation.loading || accountsLoading}>
                  {saveMutation.loading
                    ? "Saving..."
                    : isEditMode
                      ? "Update Transaction"
                      : "Save Transaction"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/dashboard/accounts/payments")}
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
