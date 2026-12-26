import { Country } from "country-state-city";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import { nextJournalEntryNumber } from "@/lib/core/tenant";
import {
  buildShipmentDebitTransactionLineDescription,
  generateVendorInvoiceNumber,
  money,
} from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";

export { generateVendorInvoiceNumber, buildShipmentDebitTransactionLineDescription };

const CORE_ACCOUNT_NAMES = ["Cash", "Accounts Receivable", "Accounts Payable", "Logistics Services Revenue", "Vendor Expense"];

type PartyKind = "customer" | "vendor";
type TxType = "CUSTOMER_DEBIT" | "CUSTOMER_CREDIT" | "VENDOR_DEBIT" | "VENDOR_CREDIT" | "COMPANY_DEBIT" | "COMPANY_CREDIT";

const JOURNAL_RULES: Record<TxType, [string, string, string, string]> = {
  CUSTOMER_DEBIT: ["ar", "Debit: Customer owes money", "rev", "Credit: Revenue earned"],
  CUSTOMER_CREDIT: ["cash", "Debit: Cash received", "ar", "Credit: Accounts receivable reduced"],
  VENDOR_DEBIT: ["exp", "Debit: Expense incurred", "ap", "Credit: Accounts payable increased"],
  VENDOR_CREDIT: ["ap", "Debit: Accounts payable reduced", "cash", "Credit: Cash paid"],
  COMPANY_DEBIT: ["cash", "Debit: Cash received", "rev", "Credit: Revenue earned"],
  COMPANY_CREDIT: ["exp", "Debit: Expense incurred", "cash", "Credit: Cash paid"],
};

function normalizeZoneKey(raw: string | number | null | undefined): string {
  if (raw == null) return "";
  const str = String(raw).trim();
  const m = str.match(/Zone\s*(\d+[A-Za-z]?)/i);
  return (m ? m[1] : str.replace(/^Zone\s*/i, "").trim() || str).replace(/^0+(\d)/, "$1").toUpperCase();
}

function docTypeFromPackaging(packaging?: string | null): string {
  const p = String(packaging || "").trim().toLowerCase();
  if (p === "document" || p === "doc") return "Document";
  if (p === "fedex pak" || p === "fedexpak") return "FedEx Pak";
  return p === "envelope" ? "Envelope" : "Non Document";
}

const invoiceRefOr = (invoiceNumber: string) => [
  { reference: invoiceNumber },
  { invoice: invoiceNumber },
  { reference: { startsWith: `Invoice: ${invoiceNumber}` } },
];

/** Generate a unique, org-scoped invoice number backed by the atomic OrgSequence counter. */
export async function generateInvoiceNumber(prismaClient: any, organizationId?: number): Promise<string> {
  const [{ nextSequenceNumber }, { prisma }] = await Promise.all([import("@/lib/sequences"), import("@/lib/prisma")]);
  const orgId = organizationId ?? 1;
  const key = "invoice_number";
  const orgScope = organizationId != null ? { organizationId } : {};

  const existing = await prisma.orgSequence.findUnique({
    where: { organizationId_key: { organizationId: orgId, key } },
    select: { nextNumber: true },
  });

  if (!existing) {
    const [recentShipments, recentInvoices] = await Promise.all([
      prismaClient.shipment.findMany({ where: { ...orgScope, invoiceNumber: { not: null } }, orderBy: { id: "desc" }, take: 500, select: { invoiceNumber: true } }),
      prismaClient.invoice.findMany({ where: orgScope, orderBy: { id: "desc" }, take: 500, select: { invoiceNumber: true } }),
    ]);
    const nums = [...recentShipments, ...recentInvoices]
      .map((r: { invoiceNumber: string | null }) => r.invoiceNumber)
      .filter((v): v is string => !!v && /^\d+$/.test(v.trim()))
      .map((v) => parseInt(v.trim(), 10))
      .filter((n) => !isNaN(n));
    const seed = nums.length > 0 ? Math.max(Math.max(...nums) + 5, 600000) : 600000;
    try {
      await prisma.orgSequence.create({ data: { organizationId: orgId, key, nextNumber: seed + 1 } });
      return seed.toString().padStart(6, "0");
    } catch {
      // Lost race to seed — fall through to atomic increment.
    }
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = Math.max(await nextSequenceNumber(prismaClient, orgId, key), 600000).toString().padStart(6, "0");
    const pair = [candidate, generateVendorInvoiceNumber(candidate)];
    const [inv, ship] = await Promise.all([
      prismaClient.invoice.findFirst({ where: { ...orgScope, invoiceNumber: { in: pair } }, select: { id: true } }),
      prismaClient.shipment.findFirst({ where: { ...orgScope, invoiceNumber: { in: pair } }, select: { id: true } }),
    ]);
    if (!inv && !ship) return candidate;
  }

  return Math.max(await nextSequenceNumber(prismaClient, orgId, key), 600000).toString().padStart(6, "0");
}

export async function lookupVendorRate(
  prismaClient: any,
  params: { organizationId: number; vendor?: string | null; serviceMode?: string | null; destination?: string | null; packaging?: string | null; weight?: number | string | null }
): Promise<{ vendorPrice: number; fixedCharge: number; zone: string; service: string; vendor: string; weight: number } | null> {
  try {
    const orgId = params.organizationId;
    const weightNumber = parseFloat(String(params.weight ?? 0));
    const rawDest = String(params.destination ?? "").trim();
    if (!orgId || !rawDest || isNaN(weightNumber) || weightNumber <= 0) return null;

    const docType = docTypeFromPackaging(params.packaging);
    const vendorName = String(params.vendor ?? "").trim();
    const serviceName = String(params.serviceMode ?? "").trim();
    const matchedCountry = Country.getAllCountries().find(
      (c) => c.isoCode.toLowerCase() === rawDest.toLowerCase() || c.name.toLowerCase() === rawDest.toLowerCase()
    );
    const destIso = matchedCountry?.isoCode || rawDest;
    const destName = matchedCountry?.name || rawDest;
    const destOr: any[] = [
      { code: { equals: destIso } },
      { country: { equals: destName } },
      { country: { contains: destName } },
      ...(rawDest.length >= 2 ? [{ code: { contains: rawDest } }, { country: { contains: rawDest } }] : []),
    ];

    const candidateServices = new Set<string>(serviceName ? [serviceName.toLowerCase()] : []);
    const [vsRows, zoneRows] = await Promise.all([
      vendorName
        ? prismaClient.vendorservice.findMany({ where: { organizationId: orgId, vendor: { equals: vendorName } }, select: { service: true } })
        : Promise.resolve([]),
      prismaClient.zone.findMany({ where: { organizationId: orgId, OR: destOr }, select: { zone: true, country: true, code: true, service: true } }),
    ]);
    for (const vs of vsRows) if (vs.service) candidateServices.add(vs.service.trim().toLowerCase());
    if (!zoneRows?.length) return null;

    const filteredZones = candidateServices.size > 0
      ? zoneRows.filter((z: any) => candidateServices.has(String(z.service || "").trim().toLowerCase()))
      : zoneRows;
    const activeZones = filteredZones.length > 0 ? filteredZones : zoneRows;

    const targetZoneKeys = new Set<string>();
    const zoneServicePairs = new Set<string>();
    for (const z of activeZones) {
      const zk = normalizeZoneKey(z.zone);
      const zs = String(z.service || "").trim().toLowerCase();
      if (zk) {
        targetZoneKeys.add(zk);
        if (zs) zoneServicePairs.add(`${zs}|${zk}`);
      }
    }
    if (targetZoneKeys.size === 0) return null;

    const baseWhere: any = {
      organizationId: orgId,
      docType: { equals: docType },
      weight: { gte: weightNumber },
      ...(vendorName ? { vendor: { equals: vendorName } } : {}),
    };
    let rateRows = await prismaClient.rate.findMany({
      where: { ...baseWhere, ...(serviceName ? { service: { equals: serviceName } } : {}) },
      orderBy: [{ weight: "asc" }, { price: "asc" }],
    });
    if (rateRows.length === 0 && vendorName && serviceName) {
      rateRows = await prismaClient.rate.findMany({ where: baseWhere, orderBy: [{ weight: "asc" }, { price: "asc" }] });
    }

    const matchedRates = rateRows.filter((r: any) => {
      const rz = normalizeZoneKey(r.zone);
      return zoneServicePairs.has(`${String(r.service || "").trim().toLowerCase()}|${rz}`) || targetZoneKeys.has(rz);
    });
    if (matchedRates.length === 0) return null;

    const minWeight = Number(matchedRates[0].weight);
    const bestRate = matchedRates
      .filter((r: any) => Math.abs(Number(r.weight) - minWeight) < 1e-6)
      .reduce((best: any, curr: any) => (curr.price < best.price ? curr : best));

    const fixedChargeRow = await prismaClient.fixedCharge.findFirst({
      where: { organizationId: orgId, weight: { gte: weightNumber } },
      orderBy: { weight: "asc" },
    });

    return {
      vendorPrice: money(bestRate.price),
      fixedCharge: money(fixedChargeRow?.fixedCharge),
      zone: normalizeZoneKey(bestRate.zone),
      service: bestRate.service,
      vendor: bestRate.vendor,
      weight: Number(bestRate.weight) || weightNumber,
    };
  } catch (err) {
    console.error("lookupVendorRate error:", err);
    return null;
  }
}

export interface LedgerLinkIds {
  paymentId?: number | null;
  invoiceId?: number | null;
}

async function addPartyTransaction(
  prisma: any, kind: PartyKind, partyId: number, type: "CREDIT" | "DEBIT", amount: number,
  description: string, reference?: string, invoice?: string, date?: Date | string, organizationId?: number,
  links?: LedgerLinkIds
) {
  const amountNum = Number(amount) || 0;
  // Customer receivable: CREDIT increases, DEBIT decreases. Vendor payable: DEBIT increases, CREDIT decreases.
  const delta = (kind === "customer" ? type === "CREDIT" : type === "DEBIT") ? amountNum : -amountNum;
  const partyModel = kind === "customer" ? prisma.customers : prisma.vendors;
  const txModel = kind === "customer" ? prisma.customerTransaction : prisma.vendorTransaction;
  const fk = kind === "customer" ? "customerId" : "vendorId";

  const updated = await partyModel.update({ where: { id: partyId }, data: { currentBalance: { increment: delta } }, select: { currentBalance: true } });
  const newBalance = Number(updated.currentBalance);
  const previousBalance = newBalance - delta;

  await txModel.create({
    data: {
      [fk]: partyId, type, amount: amountNum, description,
      reference: reference ?? invoice ?? null, invoice: invoice ?? null,
      previousBalance, newBalance,
      createdAt: date ? parseDateInputAsLocalDate(date) : new Date(),
      ...(organizationId != null ? { organizationId } : {}),
      ...(links?.paymentId != null ? { paymentId: links.paymentId } : {}),
      ...(links?.invoiceId != null ? { invoiceId: links.invoiceId } : {}),
    },
  });
  return { previousBalance, newBalance };
}

export function addCustomerTransaction(
  prisma: any, customerId: number, type: "CREDIT" | "DEBIT", amount: number,
  description: string, reference?: string, invoice?: string, date?: Date | string, organizationId?: number,
  links?: LedgerLinkIds
) {
  return addPartyTransaction(prisma, "customer", customerId, type, amount, description, reference, invoice, date, organizationId, links);
}

export function addVendorTransaction(
  prisma: any, vendorId: number, type: "CREDIT" | "DEBIT", amount: number,
  description: string, reference?: string, invoice?: string, date?: Date | string, organizationId?: number,
  links?: LedgerLinkIds
) {
  return addPartyTransaction(prisma, "vendor", vendorId, type, amount, description, reference, invoice, date, organizationId, links);
}

export async function syncShipmentInvoiceDebitTransactionDescriptions(
  prisma: any,
  params: { lineDescription: string; invoices: Array<{ customerId: number | null; vendorId: number | null; invoiceNumber: string }> }
) {
  const isCreditRef = (ref?: string | null, inv?: string | null) => (ref ?? "").startsWith("CREDIT-") || (inv ?? "").startsWith("CREDIT-");
  const syncSide = async (model: any, fk: string, partyId: number, invoiceNumber: string) => {
    const candidates = await model.findMany({ where: { [fk]: partyId, type: "DEBIT", OR: invoiceRefOr(invoiceNumber) }, orderBy: { createdAt: "asc" } });
    const row =
      candidates.find((c: any) => !isCreditRef(c.reference, c.invoice) && c.description?.startsWith("Tracking:")) ??
      candidates.find((c: any) => !isCreditRef(c.reference, c.invoice));
    if (row) await model.update({ where: { id: row.id }, data: { description: params.lineDescription } });
  };
  for (const inv of params.invoices) {
    if (inv.customerId) await syncSide(prisma.customerTransaction, "customerId", inv.customerId, inv.invoiceNumber);
    if (inv.vendorId) await syncSide(prisma.vendorTransaction, "vendorId", inv.vendorId, inv.invoiceNumber);
  }
}

async function syncPartyInvoiceBalance(
  prisma: any, kind: PartyKind, invoice: any, oldAmountNum: number, newAmountNum: number,
  oldPartyId: number | null | undefined, newPartyId: number | null | undefined, orgScope: Record<string, unknown>
): Promise<boolean> {
  const partyChanged = oldPartyId !== undefined && oldPartyId !== newPartyId;
  const amountDiff = newAmountNum - oldAmountNum;
  const isCustomer = kind === "customer";
  const sign = isCustomer ? -1 : 1;
  const partyModel = isCustomer ? prisma.customers : prisma.vendors;
  const txModel = isCustomer ? prisma.customerTransaction : prisma.vendorTransaction;
  const fk = isCustomer ? "customerId" : "vendorId";
  const currentPartyId = isCustomer ? invoice.customerId : invoice.vendorId;
  const currentParty = isCustomer ? invoice.customer : invoice.vendor;
  const txDate = invoice.shipment?.shipmentDate || new Date();

  if (partyChanged) {
    if (oldPartyId) {
      const oldParty = await partyModel.findUnique({ where: { id: oldPartyId } });
      if (oldParty) {
        const prev = Number(oldParty.currentBalance) || 0;
        const next = prev - sign * oldAmountNum;
        await partyModel.update({ where: { id: oldPartyId }, data: { currentBalance: next } });
        const existingDebit = await txModel.findFirst({ where: { [fk]: oldPartyId, type: "DEBIT", OR: invoiceRefOr(invoice.invoiceNumber) } });
        if (existingDebit) {
          await txModel.delete({ where: { id: existingDebit.id } });
        } else {
          await txModel.create({
            data: {
              ...orgScope, [fk]: oldPartyId, type: "CREDIT", amount: oldAmountNum,
              description: `Invoice ${invoice.invoiceNumber} reassigned from ${kind}`,
              reference: invoice.invoiceNumber, invoice: invoice.invoiceNumber,
              previousBalance: prev, newBalance: next, ...(isCustomer ? { createdAt: txDate } : {}),
            },
          });
        }
      }
    }
    if (newPartyId) {
      const newParty = await partyModel.findUnique({ where: { id: newPartyId } });
      if (newParty) {
        const prev = Number(newParty.currentBalance) || 0;
        const next = prev + sign * newAmountNum;
        await partyModel.update({ where: { id: newPartyId }, data: { currentBalance: next } });
        await txModel.create({
          data: {
            ...orgScope, [fk]: newPartyId, type: "DEBIT", amount: newAmountNum,
            description: `Invoice ${invoice.invoiceNumber} assigned to ${kind}`,
            reference: invoice.invoiceNumber, invoice: invoice.invoiceNumber,
            previousBalance: prev, newBalance: next, ...(isCustomer ? { createdAt: txDate } : {}),
          },
        });
      }
    }
    return true;
  }

  if (amountDiff !== 0 && currentPartyId && currentParty) {
    const updated = await partyModel.update({ where: { id: currentPartyId }, data: { currentBalance: { increment: sign * amountDiff } }, select: { currentBalance: true } });
    const newBal = Number(updated.currentBalance) || 0;
    const existingTx = await txModel.findFirst({ where: { [fk]: currentPartyId, type: "DEBIT", OR: invoiceRefOr(invoice.invoiceNumber) } });

    if (existingTx) {
      const prevBal = Number(existingTx.previousBalance) || 0;
      await txModel.update({
        where: { id: existingTx.id },
        data: { type: "DEBIT", amount: Math.abs(newAmountNum), previousBalance: prevBal, newBalance: prevBal + sign * Math.abs(newAmountNum), createdAt: txDate },
      });
    } else {
      await txModel.create({
        data: {
          ...orgScope, [fk]: currentPartyId, type: "DEBIT", amount: Math.abs(newAmountNum),
          description: `Invoice ${invoice.invoiceNumber} amount updated from ${oldAmountNum.toFixed(2)} to ${newAmountNum.toFixed(2)}`,
          reference: invoice.invoiceNumber, invoice: invoice.invoiceNumber,
          previousBalance: newBal - sign * amountDiff, newBalance: newBal, createdAt: txDate,
        },
      });
    }
    return true;
  }
  return false;
}

export async function updateInvoiceBalance(
  prisma: any, invoiceId: number, oldAmount: number, newAmount: number,
  oldCustomerId?: number | null, newCustomerId?: number | null, oldVendorId?: number | null, newVendorId?: number | null
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { customer: true, vendor: true, shipment: { select: { shipmentDate: true } } },
  });
  if (!invoice) throw new Error("Invoice not found");

  const oldNum = Number(oldAmount) || 0;
  const newNum = Number(newAmount) || 0;
  const custChanged = oldCustomerId !== undefined && oldCustomerId !== newCustomerId;
  const venChanged = oldVendorId !== undefined && oldVendorId !== newVendorId;
  if (newNum - oldNum === 0 && !custChanged && !venChanged) return { customerUpdated: false, vendorUpdated: false };

  const orgScope = invoice.organizationId != null ? { organizationId: invoice.organizationId } : {};
  const isVendor = invoice.profile === "Vendor" || (!invoice.profile && Boolean((invoice.vendorId || newVendorId || oldVendorId) && !invoice.customerId));

  return {
    customerUpdated: !isVendor ? await syncPartyInvoiceBalance(prisma, "customer", invoice, oldNum, newNum, oldCustomerId, newCustomerId, orgScope) : false,
    vendorUpdated: isVendor ? await syncPartyInvoiceBalance(prisma, "vendor", invoice, oldNum, newNum, oldVendorId, newVendorId, orgScope) : false,
  };
}

export async function createJournalEntryForTransaction(
  prisma: any, type: TxType, amount: number, description: string,
  reference?: string, invoice?: string, date?: Date | string, organizationId?: number,
  links?: LedgerLinkIds
) {
  try {
    const orgFilter = organizationId != null ? { organizationId } : {};
    if (!Number.isFinite(amount) || amount <= 0) {
      console.warn(`Skipping ${type} journal entry for ${reference || invoice}: non-positive amount ${amount}`);
      return null;
    }

    let entryNumber = "JE-0001";
    if (organizationId != null) {
      entryNumber = await nextJournalEntryNumber(prisma, organizationId);
    } else {
      const lastEntry = await prisma.journalEntry.findFirst({ where: orgFilter, orderBy: { entryNumber: "desc" } });
      if (lastEntry) {
        const n = parseInt(String(lastEntry.entryNumber).split("-")[1], 10);
        entryNumber = `JE-${String((Number.isFinite(n) ? n : 0) + 1).padStart(4, "0")}`;
      }
    }

    const fetchCoreAccounts = () => prisma.chartOfAccount.findMany({ where: { ...orgFilter, accountName: { in: CORE_ACCOUNT_NAMES } } });
    let accounts = await fetchCoreAccounts();
    if (accounts.length === 0 && organizationId != null) {
      try {
        await prisma.chartOfAccount.createMany({ data: defaultAccounts.map((a) => ({ ...a, organizationId, isActive: true })) });
        accounts = await fetchCoreAccounts();
      } catch (err) {
        console.error(`Failed to initialize default accounts for organization ${organizationId}:`, err);
      }
    }

    const byKey: Record<string, any> = {
      cash: accounts.find((a: any) => a.accountName === "Cash"),
      ar: accounts.find((a: any) => a.accountName === "Accounts Receivable"),
      ap: accounts.find((a: any) => a.accountName === "Accounts Payable"),
      rev: accounts.find((a: any) => a.accountName === "Logistics Services Revenue") || accounts.find((a: any) => a.category === "Revenue"),
      exp: accounts.find((a: any) => a.accountName === "Vendor Expense") || accounts.find((a: any) => a.category === "Expense"),
    };

    const writeEntry = async (tx: any) => {
      const entryDate = date ? parseDateInputAsLocalDate(date) : new Date();
      const existing = reference && !reference.startsWith("Transaction-")
        ? await tx.journalEntry.findFirst({ where: { ...orgFilter, reference }, include: { lines: true } })
        : null;

      if (existing) {
        await tx.journalEntry.update({ where: { id: existing.id }, data: { date: entryDate, description, totalDebit: amount, totalCredit: amount, updatedAt: new Date() } });
        for (const line of existing.lines) {
          if (line.debitAmount > 0) await tx.journalEntryLine.update({ where: { id: line.id }, data: { debitAmount: amount } });
          else if (line.creditAmount > 0) await tx.journalEntryLine.update({ where: { id: line.id }, data: { creditAmount: amount } });
        }
        return existing;
      }

      const entry = await tx.journalEntry.create({
        data: {
          ...orgFilter, entryNumber, date: entryDate, description,
          reference: reference || `Transaction-${Date.now()}`,
          ...(links?.paymentId != null ? { paymentId: links.paymentId } : {}),
          ...(links?.invoiceId != null ? { invoiceId: links.invoiceId } : {}),
          totalDebit: amount, totalCredit: amount, isPosted: true, postedAt: entryDate,
        },
      });
      const [debitKey, debitDesc, creditKey, creditDesc] = JOURNAL_RULES[type];
      if (byKey[debitKey] && byKey[creditKey]) {
        await Promise.all([
          tx.journalEntryLine.create({ data: { journalEntryId: entry.id, accountId: byKey[debitKey].id, debitAmount: amount, creditAmount: 0, description: debitDesc, reference } }),
          tx.journalEntryLine.create({ data: { journalEntryId: entry.id, accountId: byKey[creditKey].id, debitAmount: 0, creditAmount: amount, description: creditDesc, reference } }),
        ]);
      }
      return entry;
    };

    return typeof prisma.$transaction === "function" ? await prisma.$transaction(writeEntry) : await writeEntry(prisma);
  } catch (error) {
    console.error("Error creating journal entry for transaction:", error);
    throw error;
  }
}

async function updatePartyJournalEntry(
  prisma: any, kind: PartyKind, newAmount: number, invoiceNumber: string, description: string, organizationId?: number, newDate?: Date
) {
  const isVendor = kind === "vendor";
  const newAmountNum = Number(newAmount) || 0;
  const orgFilter = organizationId != null ? { organizationId } : {};

  try {
    const existing = await prisma.journalEntry.findFirst({
      where: { ...orgFilter, reference: invoiceNumber },
      include: { lines: { include: { account: { select: { code: true } } } } },
    });
    const wrongCodes = isVendor ? ["1200", "4000"] : ["2000", "5000"];
    const hasWrongTypes = existing?.lines?.some((l: any) => wrongCodes.includes(l.account?.code));

    if (existing && hasWrongTypes) await prisma.journalEntry.delete({ where: { id: existing.id } });

    if (existing && !hasWrongTypes) {
      if (newAmountNum <= 0) {
        await prisma.journalEntry.delete({ where: { id: existing.id } });
        return;
      }
      await prisma.journalEntry.update({
        where: { id: existing.id },
        data: { description, totalDebit: newAmountNum, totalCredit: newAmountNum, updatedAt: new Date(), ...(newDate ? { date: newDate, postedAt: newDate } : {}) },
      });
      for (const line of existing.lines) {
        if (Number(line.debitAmount) > 0 || line.description?.includes("Debit")) {
          await prisma.journalEntryLine.update({ where: { id: line.id }, data: { debitAmount: newAmountNum } });
        } else if (Number(line.creditAmount) > 0 || line.description?.includes("Credit")) {
          await prisma.journalEntryLine.update({ where: { id: line.id }, data: { creditAmount: newAmountNum } });
        }
      }
      if (newDate) {
        const txModel = isVendor ? prisma.vendorTransaction : prisma.customerTransaction;
        await txModel.updateMany({ where: { ...orgFilter, reference: invoiceNumber, type: "DEBIT" }, data: { createdAt: newDate } });
      }
    } else if (newAmountNum > 0) {
      const inv = await prisma.invoice.findFirst({
        where: { ...orgFilter, invoiceNumber },
        include: { shipment: { select: { shipmentDate: true, trackingId: true } } },
      });
      const entryDate = newDate || inv?.shipment?.shipmentDate || inv?.invoiceDate || new Date();
      const tracking = inv?.shipment?.trackingId || inv?.trackingNumber || invoiceNumber;
      await createJournalEntryForTransaction(
        prisma,
        isVendor ? "VENDOR_DEBIT" : "CUSTOMER_DEBIT",
        newAmountNum,
        description || `${isVendor ? "Vendor" : "Customer"} invoice for shipment ${tracking}`,
        invoiceNumber,
        invoiceNumber,
        entryDate,
        organizationId
      );
    }
  } catch (error) {
    console.error(`Error updating ${kind} journal entry for invoice ${invoiceNumber}:`, error);
    throw error;
  }
}

export async function updateJournalEntriesForInvoice(
  prisma: any, invoiceId: number, _oldAmount: number, newAmount: number,
  oldCustomerId: number | null, newCustomerId: number | null, oldVendorId: number | null, newVendorId: number | null,
  invoiceNumber: string, description: string, organizationId?: number, newDate?: Date
) {
  try {
    const newAmountNum = Number(newAmount) || 0;
    const rec = invoiceId ? await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { profile: true, customerId: true, vendorId: true } }) : null;
    const isVendor = rec?.profile === "Vendor" || (!rec?.profile && Boolean((newVendorId || oldVendorId || rec?.vendorId) && !(newCustomerId || oldCustomerId || rec?.customerId)));
    const effectiveCustId = newCustomerId || oldCustomerId || rec?.customerId || null;

    if (!isVendor && effectiveCustId) {
      await updatePartyJournalEntry(prisma, "customer", newAmountNum, invoiceNumber, description, organizationId, newDate);
    } else if (isVendor) {
      await updatePartyJournalEntry(prisma, "vendor", newAmountNum, invoiceNumber, description, organizationId, newDate);
    }
    return { customerUpdated: !isVendor && !!effectiveCustId, vendorUpdated: isVendor };
  } catch (error) {
    console.error(`Error updating journal entries for invoice ${invoiceNumber}:`, error);
    throw error;
  }
}

export async function updateVendorJournalEntry(
  prisma: any, _vendorId: number, _oldAmount: number, newAmount: number,
  invoiceNumber: string, description: string, organizationId?: number, newDate?: Date
) {
  return updatePartyJournalEntry(prisma, "vendor", newAmount, invoiceNumber, description, organizationId, newDate);
}

export async function checkRemoteArea(
  prisma: any, country: string, city?: string, zip?: string, organizationId?: number
): Promise<{ isRemote: boolean; companies: string[] }> {
  try {
    if (!country) return { isRemote: false, companies: [] };
    const remoteAreas = await prisma.remoteArea.findMany({
      where: organizationId != null ? { organizationId } : undefined,
      orderBy: { uploadedAt: "desc" },
    });
    if (!remoteAreas?.length) return { isRemote: false, companies: [] };

    const searchName = (Country.getCountryByCode(country)?.name || country).toLowerCase();
    const searchCode = country.toLowerCase();
    let matching = remoteAreas.filter((a: any) => {
      const ac = (a.country?.toLowerCase() || "").trim();
      const ai = (a.iataCode?.toLowerCase() || "").trim();
      return ac === searchCode || ac === searchName || ai === searchCode || ac.includes(searchName) || searchName.includes(ac);
    });
    if (matching.length === 0) matching = remoteAreas.filter((a: any) => (a.iataCode?.toLowerCase() || "").trim() === searchCode);
    if (matching.length === 0) return { isRemote: false, companies: [] };

    const companies = new Set<string>();
    const zipVal = zip?.trim() || "";
    const zipNum = zipVal ? parseFloat(zipVal) : NaN;
    const cityLower = city?.trim().toLowerCase() || "";

    for (const a of matching) {
      if (!a.company) continue;
      if (zipVal) {
        const lowStr = String(a.low || "").trim();
        const highStr = String(a.high || "").trim();
        const low = parseFloat(lowStr);
        const high = parseFloat(highStr);
        if ((!isNaN(zipNum) && !isNaN(low) && !isNaN(high) && zipNum >= low && zipNum <= high) || lowStr.includes(zipVal) || highStr.includes(zipVal)) {
          companies.add(a.company);
        }
      }
      if (cityLower && a.city?.toLowerCase() === cityLower) companies.add(a.company);
    }

    const list = Array.from(companies);
    return { isRemote: list.length > 0, companies: list };
  } catch (error) {
    console.error("Error checking remote area:", error);
    return { isRemote: false, companies: [] };
  }
}
