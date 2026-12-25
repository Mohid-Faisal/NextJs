"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Info, Search } from "lucide-react";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";

type DocOption = {
  value: string;
  id: number;
  invoiceNumber: string;
  totalAmount: number;
  currency: string;
  party: { id: number; PersonName: string; CompanyName: string };
};

type Account = { id: number; code: string; accountName: string; category: string };

export interface NoteAdjustmentDialogProps {
  kind: "credit" | "debit";
  onClose: () => void;
  onSuccess: () => void;
  editId?: number | null;
}

const KIND_CFG = {
  credit: {
    baseApi: "/api/credit-notes",
    searchApi: "/api/credit-notes/invoices",
    listKey: "invoices",
    docLabel: "Invoice",
    docIdAttr: "invoice",
    selectPh: "Search by invoice number...",
    searchPh: "Search by invoice no. or customer...",
    emptyHint: "Type invoice number or customer name to search",
    noneText: "No invoices found",
    defaultType: "CREDIT" as const,
    typeOrder: ["CREDIT", "DEBIT"] as const,
    infoColor: "text-blue-600 dark:text-blue-400",
    submitCls: "bg-green-600 hover:bg-green-700",
  },
  debit: {
    baseApi: "/api/debit-notes",
    searchApi: "/api/debit-notes/bills",
    listKey: "bills",
    docLabel: "Bill",
    docIdAttr: "bill",
    selectPh: "Search by bill / invoice number...",
    searchPh: "Search by invoice no. or vendor...",
    emptyHint: "Type invoice number or vendor name to search",
    noneText: "No bills found",
    defaultType: "DEBIT" as const,
    typeOrder: ["DEBIT", "CREDIT"] as const,
    infoColor: "text-orange-600 dark:text-orange-400",
    submitCls: "bg-orange-500 hover:bg-orange-700",
  },
};

export function NoteAdjustmentDialog({ kind, onClose, onSuccess, editId = null }: NoteAdjustmentDialogProps) {
  const cfg = KIND_CFG[kind];
  const isEditMode = editId != null;

  const [docs, setDocs] = useState<DocOption[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedDoc, setSelectedDoc] = useState("");
  const [selectedParty, setSelectedParty] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => toDatetimeLocalValue(new Date()));
  const [description, setDescription] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [entryType, setEntryType] = useState<"DEBIT" | "CREDIT">(cfg.defaultType);
  const [debitAccountId, setDebitAccountId] = useState("");
  const [creditAccountId, setCreditAccountId] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isSelectOpen, setIsSelectOpen] = useState(false);
  const [docsLoading, setDocsLoading] = useState(false);
  const [selectedDocDetails, setSelectedDocDetails] = useState<DocOption | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetch("/api/chart-of-accounts?limit=1000")
      .then((r) => r.json())
      .then((d) => { if (d.success && d.data) setAccounts(d.data); })
      .catch((err) => console.error("Error fetching accounts:", err));
  }, []);

  const fetchDocsBySearch = useCallback(async (term: string) => {
    const q = term.trim();
    if (!q) { setDocs([]); return; }
    setDocsLoading(true);
    try {
      const res = await fetch(`${cfg.searchApi}?search=${encodeURIComponent(q)}`);
      const data = await res.json();
      const raw = (data[cfg.listKey] || []) as Array<{
        id: number; invoiceNumber: string; totalAmount: number; currency: string;
        customer?: DocOption["party"]; vendor?: DocOption["party"];
      }>;
      setDocs(raw.map((item) => ({
        value: kind === "credit" ? item.invoiceNumber : String(item.id),
        id: item.id,
        invoiceNumber: item.invoiceNumber,
        totalAmount: item.totalAmount,
        currency: item.currency,
        party: (kind === "credit" ? item.customer : item.vendor) || { id: 0, PersonName: "", CompanyName: "" },
      })));
    } catch (err) {
      console.error(`Error fetching ${cfg.listKey}:`, err);
      setDocs([]);
    } finally {
      setDocsLoading(false);
    }
  }, [cfg.listKey, cfg.searchApi, kind]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!isSelectOpen) return;
    debounceRef.current = setTimeout(() => { void fetchDocsBySearch(searchTerm); }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [searchTerm, isSelectOpen, fetchDocsBySearch]);

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    setEditLoading(true);
    (async () => {
      try {
        const res = await fetch(`${cfg.baseApi}/${editId}`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) { alert(data.error || "Failed to load adjustment"); onClose(); return; }

        if (kind === "credit") {
          const invNum = data.invoiceNumber as string | null;
          if (invNum && data.customer) {
            setSelectedDocDetails({ value: invNum, id: data.invoice?.id ?? 0, invoiceNumber: invNum, totalAmount: Number(data.amount), currency: data.currency ?? "PKR", party: data.customer });
            setSelectedDoc(invNum);
          } else { setSelectedDocDetails(null); setSelectedDoc(""); }
          setSelectedParty(String(data.customerId));
          setEntryType(data.type === "DEBIT" ? "DEBIT" : "CREDIT");
        } else {
          const bid = data.billId as number | null;
          if (bid != null && data.vendor) {
            const val = String(bid);
            setSelectedDocDetails({ value: val, id: bid, invoiceNumber: data.billInvoiceNumber ?? data.bill?.invoiceNumber ?? "", totalAmount: Number(data.amount), currency: data.currency ?? "USD", party: data.vendor });
            setSelectedDoc(val);
          } else { setSelectedDocDetails(null); setSelectedDoc(""); }
          setSelectedParty(String(data.vendorId));
          setEntryType(data.type === "CREDIT" ? "CREDIT" : "DEBIT");
        }
        setAmount(String(data.amount));
        setDate(toDatetimeLocalValue(data.date));
        setDescription((data.descriptionDetail as string) || "");
        if (data.debitAccountId != null) setDebitAccountId(String(data.debitAccountId));
        if (data.creditAccountId != null) setCreditAccountId(String(data.creditAccountId));
      } catch {
        if (!cancelled) { alert("Failed to load adjustment"); onClose(); }
      } finally {
        if (!cancelled) setEditLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [cfg.baseApi, editId, kind, onClose]);

  const mergedOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: DocOption[] = [];
    for (const item of [...(selectedDocDetails ? [selectedDocDetails] : []), ...docs]) {
      if (!seen.has(item.value)) { out.push(item); seen.add(item.value); }
    }
    return out;
  }, [docs, selectedDocDetails]);

  useEffect(() => {
    if (isEditMode || !selectedDoc) return;
    const match = selectedDocDetails || docs.find((d) => d.value === selectedDoc);
    if (match) { setSelectedParty(String(match.party.id)); setAmount(String(match.totalAmount)); }
  }, [selectedDoc, docs, selectedDocDetails, isEditMode]);

  useEffect(() => {
    if (isSelectOpen) setTimeout(() => searchInputRef.current?.focus(), 100);
  }, [isSelectOpen]);

  useEffect(() => {
    if (isEditMode || accounts.length === 0) return;
    const findAcc = (cat: string, ...needles: string[]) =>
      accounts.find((a) => a.category === cat && needles.some((n) => a.accountName.toLowerCase().includes(n))) ||
      accounts.find((a) => a.category === cat);
    const cash = accounts.find((a) => a.category === "Asset" && a.accountName.toLowerCase().includes("cash"));
    const isExpenseEntry = (kind === "credit" && entryType === "CREDIT") || (kind === "debit" && entryType === "DEBIT");

    if (isExpenseEntry) {
      const exp = kind === "credit" ? findAcc("Expense", "misc", "other expense") : findAcc("Expense", "vendor");
      if (exp) setDebitAccountId(String(exp.id));
      if (cash) setCreditAccountId(String(cash.id));
    } else {
      const rev = kind === "credit" ? findAcc("Revenue", "logistic") : findAcc("Revenue", "other revenue");
      if (cash) setDebitAccountId(String(cash.id));
      if (rev) setCreditAccountId(String(rev.id));
    }
  }, [entryType, accounts, isEditMode, kind]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty || !amount || !date || !debitAccountId || !creditAccountId) {
      alert("Please fill in all required fields including account selections");
      return;
    }
    setIsLoading(true);
    try {
      const parsed = parseFloat(amount);
      const numericAmount = kind === "debit" ? Math.abs(parsed) : parsed;
      const prefixedDescription = description ? `Adjustment: ${description}` : "Adjustment";
      const common = {
        amount: numericAmount,
        date: parseDateInputAsLocalDate(date).toISOString(),
        description: prefixedDescription,
        debitAccountId: parseInt(debitAccountId, 10),
        creditAccountId: parseInt(creditAccountId, 10),
      };
      const createExtra = kind === "credit"
        ? { invoiceNumber: selectedDoc || null, customerId: selectedParty, type: entryType }
        : { billId: selectedDoc || null, vendorId: selectedParty, type: entryType };

      const response = await fetch(isEditMode ? `${cfg.baseApi}/${editId}` : cfg.baseApi, {
        method: isEditMode ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEditMode ? common : { ...createExtra, ...common }),
      });
      if (response.ok) onSuccess();
      else {
        const err = await response.json();
        alert(err.error || (isEditMode ? "Failed to update adjustment" : "Failed to create adjustment"));
      }
    } catch (error) {
      console.error(isEditMode ? "Error updating adjustment:" : "Error creating adjustment:", error);
      alert(isEditMode ? "Failed to update adjustment" : "Failed to create adjustment");
    } finally {
      setIsLoading(false);
    }
  };

  if (isEditMode && editLoading) {
    return <div className="p-6 text-center text-sm text-muted-foreground">Loading adjustment...</div>;
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
          {isEditMode ? "Edit Adjustment" : "Create New Adjustment"}
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={cfg.docIdAttr} className="text-sm font-medium">{cfg.docLabel} <span className="text-red-500">*</span></Label>
          <Select
            disabled={isEditMode}
            value={selectedDoc}
            onValueChange={(value) => {
              const found = docs.find((d) => d.value === value) ?? selectedDocDetails;
              if (found) setSelectedDocDetails(found);
              setSelectedDoc(value);
              setIsSelectOpen(false);
              setSearchTerm("");
            }}
            open={isSelectOpen}
            onOpenChange={(open) => { setIsSelectOpen(open); if (!open) setSearchTerm(""); }}
          >
            <SelectTrigger className="w-full min-w-0 [&>svg]:shrink-0">
              <div className="flex min-w-0 flex-1 items-center text-left">
                {selectedDocDetails ? (
                  <span className="truncate text-sm" title={`${selectedDocDetails.invoiceNumber} — ${selectedDocDetails.party.PersonName || selectedDocDetails.party.CompanyName}`}>
                    {selectedDocDetails.invoiceNumber} — {selectedDocDetails.party.PersonName || selectedDocDetails.party.CompanyName}{" "}
                    <span className="text-muted-foreground">({selectedDocDetails.currency} {selectedDocDetails.totalAmount.toLocaleString()})</span>
                  </span>
                ) : <SelectValue placeholder={cfg.selectPh} />}
              </div>
            </SelectTrigger>
            <SelectContent className="z-[100] w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-trigger-width)]" position="popper" align="start" sideOffset={2}>
              <div className="p-2 border-b min-w-0 overflow-hidden">
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 shrink-0" />
                  <Input
                    ref={searchInputRef}
                    type="text"
                    placeholder={cfg.searchPh}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="pl-8 h-9 min-w-0 w-full"
                  />
                </div>
              </div>
              <div className="max-h-[300px] overflow-y-auto overflow-x-hidden min-w-0">
                {docsLoading ? (
                  <div className="px-2 py-6 text-center text-sm text-gray-500 break-words">Searching...</div>
                ) : !searchTerm.trim() && mergedOptions.length === 0 ? (
                  <div className="px-2 py-6 text-center text-sm text-gray-500 break-words">{cfg.emptyHint}</div>
                ) : mergedOptions.length === 0 ? (
                  <div className="px-2 py-6 text-center text-sm text-gray-500">{cfg.noneText}</div>
                ) : mergedOptions.map((item) => (
                  <SelectItem key={`${item.id}-${item.value}`} value={item.value} className="truncate max-w-full">
                    <span className="truncate block">
                      {item.invoiceNumber} - {item.party.PersonName || item.party.CompanyName} ({item.currency} {item.totalAmount.toLocaleString()})
                    </span>
                  </SelectItem>
                ))}
              </div>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="amount" className="text-sm font-medium">Amount <span className="text-red-500">*</span></Label>
          <Input id="amount" type="number" step="0.01" placeholder="Enter Amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          <div className="space-y-2">
            <Label htmlFor="date" className="text-sm font-medium">Date &amp; Time <span className="text-red-500">*</span></Label>
            <Input id="date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className="h-10" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="type" className="text-sm font-medium">Type <span className="text-red-500">*</span></Label>
            <Select disabled={isEditMode} value={entryType} onValueChange={(v) => setEntryType(v as "DEBIT" | "CREDIT")}>
              <SelectTrigger id="type" className="w-full h-10"><SelectValue placeholder="Select Type" /></SelectTrigger>
              <SelectContent className="z-[100]">
                {cfg.typeOrder.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="description" className="text-sm font-medium">Description</Label>
          <Textarea id="description" placeholder="Enter Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </div>

        <div className="space-y-4">
          <div className="flex items-start gap-2">
            <Info className={`h-5 w-5 ${cfg.infoColor} mt-0.5 shrink-0`} />
            <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Select Accounts:</h4>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {([
              ["debitAccount", "Debit Account", debitAccountId, setDebitAccountId],
              ["creditAccount", "Credit Account", creditAccountId, setCreditAccountId],
            ] as const).map(([id, label, val, setter]) => (
              <div key={id} className="space-y-2">
                <Label htmlFor={id} className="text-sm font-medium">{label} <span className="text-red-500">*</span></Label>
                <Select value={val} onValueChange={setter}>
                  <SelectTrigger className="w-full"><SelectValue placeholder={`Select ${label}`} /></SelectTrigger>
                  <SelectContent className="z-[100]">
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={String(acc.id)}>{acc.code} - {acc.accountName} ({acc.category})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" disabled={isLoading} className={`flex-1 ${cfg.submitCls}`}>
            {isLoading ? (isEditMode ? "Saving…" : "Creating…") : isEditMode ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </div>
  );
}
