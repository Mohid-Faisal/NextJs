import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/core/auth";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { HttpError } from "@/lib/api/handler";
import { generateVendorInvoiceNumber } from "@/lib/core/format";
import { assertPeriodOpen } from "@/lib/accounts/accountingGuards";
import { applyUnallocatedPartyCreditToInvoice, calculateInvoicePaymentStatus } from "@/lib/accounts/invoicePayments";
import { checkShipmentLimit } from "@/lib/billing/usage";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  addCustomerTransaction,
  addVendorTransaction,
  buildShipmentDebitTransactionLineDescription,
  createJournalEntryForTransaction,
  lookupVendorRate,
  syncShipmentInvoiceDebitTransactionDescriptions,
  updateInvoiceBalance,
  updateJournalEntriesForInvoice,
} from "@/lib/server/ledger";

export const TRACKING_STATUSES = [
  "Booked",
  "Picked Up",
  "In Transit",
  "Arrived at Destination",
  "Out for Delivery",
  "Delivered",
] as const;

export type TrackingHistoryEntry = {
  status: string;
  timestamp: string;
  description?: string;
  location?: string;
};

export interface InvoiceLineItem {
  description: string;
  value: number;
}

export interface BalanceApplicationResult {
  appliedBalance: number;
  remainingAmount: number;
  invoiceStatus: "Paid" | "Partial" | "Unpaid";
}

// ─── Tracking History Helpers ────────────────────────────────────────────────

export function parseTrackingHistory(raw: unknown): TrackingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is TrackingHistoryEntry =>
      e != null &&
      typeof e === "object" &&
      "status" in e &&
      typeof (e as TrackingHistoryEntry).status === "string" &&
      "timestamp" in e &&
      typeof (e as TrackingHistoryEntry).timestamp === "string"
  );
}

export function getLatestTrackingStatus(history: TrackingHistoryEntry[]): string | null {
  if (history.length === 0) return null;
  const sorted = [...history].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  return sorted[0]?.status ?? null;
}

export function buildInitialTrackingHistory(shipmentDate: Date): TrackingHistoryEntry[] {
  const bookingDateTime = new Date(shipmentDate.getTime() - 2.5 * 60 * 60 * 1000);
  return [
    { status: "Booked", timestamp: bookingDateTime.toISOString(), location: "Lahore, Pakistan" },
    { status: "Picked Up", timestamp: shipmentDate.toISOString(), location: "Lahore, Pakistan" },
  ];
}

// ─── Plan Quota & Demo Cap Guard ─────────────────────────────────────────────

export async function assertShipmentQuota(
  session: SessionPayload,
  opts: { batchSize?: number; enforceDemoCap?: boolean } = {}
): Promise<NextResponse | null> {
  const limit = await checkShipmentLimit(session.organizationId);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "limit_exceeded",
        reason: limit.reason,
        message: limit.message,
        limit: limit.limit,
        used: limit.used,
        planCode: limit.planCode,
      },
      { status: 402 }
    );
  }

  if (opts.batchSize && limit.limit > 0) {
    const remaining = Math.max(0, limit.limit - limit.used);
    if (opts.batchSize > remaining) {
      return NextResponse.json(
        {
          success: false,
          error: "limit_exceeded",
          reason: "limit_reached",
          message: `This file has ${opts.batchSize} shipments but your plan only allows ${remaining} more this month (limit ${limit.limit}). Upgrade your plan or upload fewer rows.`,
          limit: limit.limit,
          used: limit.used,
          planCode: limit.planCode,
        },
        { status: 402 }
      );
    }
  }

  if (opts.enforceDemoCap && session.email === "demo@psswe.com") {
    const demoCount = await prisma.shipment.count({
      where: { organizationId: session.organizationId },
    });
    if (demoCount >= 15) {
      return NextResponse.json(
        {
          success: false,
          error: "limit_exceeded",
          message:
            "Demo shipment creation limit reached (max 15). Please start a 14-Day Free Trial for unlimited shipments!",
        },
        { status: 403 }
      );
    }
  }

  return null;
}

// ─── Invoice Classification, Pricing & Balance Helpers ───────────────────────

export function isVendorInvoiceRecord(inv: {
  profile?: string | null;
  vendorId?: number | null;
  customerId?: number | null;
}): boolean {
  return inv.profile === "Vendor" || (!inv.profile && Boolean(inv.vendorId && !inv.customerId));
}

export function isCustomerInvoiceRecord(inv: {
  profile?: string | null;
  vendorId?: number | null;
  customerId?: number | null;
}): boolean {
  return inv.profile === "Customer" || (!inv.profile && Boolean(inv.customerId && !inv.vendorId));
}

export function parsePackageArray(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function buildShipmentLineItems(opts: {
  packages: unknown;
  baseAmount: number;
  forVendor: boolean;
  profitPercentage?: number;
  profitAmount?: number;
  appliedBalance?: number;
  defaultDescription?: string;
}): InvoiceLineItem[] {
  const defaultDesc = opts.defaultDescription ?? (opts.forVendor ? "Vendor Service" : "Shipping Service");
  const parsed = parsePackageArray(opts.packages);
  const items: InvoiceLineItem[] = [];

  if (parsed.length > 0) {
    const totalWeightVal = parsed.reduce(
      (sum, pkg) => sum + Math.max(Number(pkg.weight) || 0, Number(pkg.weightVol) || 0),
      0
    );
    for (const pkg of parsed) {
      const pkgWeight = Math.max(Number(pkg.weight) || 0, Number(pkg.weightVol) || 0);
      const ratio = totalWeightVal > 0 ? pkgWeight / totalWeightVal : 1 / parsed.length;
      items.push({
        description: String(pkg.packageDescription || defaultDesc),
        value: Math.round(opts.baseAmount * ratio),
      });
    }
  } else {
    items.push({ description: defaultDesc, value: Math.round(opts.baseAmount) });
  }

  if (!opts.forVendor && (opts.profitPercentage ?? 0) > 0) {
    items.push({ description: "Profit", value: Math.round(opts.profitAmount ?? 0) });
  }
  if ((opts.appliedBalance ?? 0) > 0) {
    items.push({ description: "Balance Applied", value: Math.round(-(opts.appliedBalance ?? 0)) });
  }
  return items;
}

export function computeBalanceApplication(
  party: "customer" | "vendor",
  partyBalance: number,
  totalCost: number
): BalanceApplicationResult {
  const availableCredit =
    party === "customer"
      ? partyBalance > 0
        ? partyBalance
        : 0
      : partyBalance < 0
        ? Math.abs(partyBalance)
        : 0;

  const appliedBalance = Math.min(availableCredit, totalCost);
  const remainingAmount = Math.max(0, totalCost - appliedBalance);
  const invoiceStatus: BalanceApplicationResult["invoiceStatus"] =
    remainingAmount === 0 && totalCost > 0
      ? "Paid"
      : appliedBalance > 0
        ? "Partial"
        : "Unpaid";

  return { appliedBalance, remainingAmount, invoiceStatus };
}

export async function resolveShipmentVendorCost(
  prismaClient: unknown,
  params: {
    organizationId: number;
    manualRate: boolean;
    cosPending?: boolean;
    cos: number;
    vendorPrice: number | null;
    existingCos?: number;
    existingVendorInvAmount?: number;
    vendor?: string | null;
    serviceMode?: string | null;
    destination?: string | null;
    packaging?: string | null;
    weight?: number;
    originalPrice: number;
    fixedCharge: number;
  }
): Promise<number> {
  // Option A strict Pending Vendor Cost: never guess or overwrite with rate table / selling price.
  if (params.cosPending) return 0;

  const fallbackCos = params.existingCos ?? 0;
  const fallbackInv = params.existingVendorInvAmount ?? 0;
  const vp = params.vendorPrice ?? 0;

  let cost = params.manualRate
    ? Math.round(params.cos > 0 ? params.cos : vp || fallbackCos || fallbackInv || 0)
    : params.vendorPrice !== null && vp > 0
      ? Math.round(vp)
      : Math.round(params.cos || fallbackCos || fallbackInv || 0);

  if (cost <= 0 && params.vendor && params.destination && (params.weight ?? 0) > 0) {
    const rateMatch = await lookupVendorRate(prismaClient, {
      organizationId: params.organizationId,
      vendor: params.vendor,
      serviceMode: params.serviceMode,
      destination: params.destination,
      packaging: params.packaging,
      weight: params.weight,
    });
    if (rateMatch && rateMatch.vendorPrice > 0) {
      cost = Math.round(rateMatch.vendorPrice);
    }
  }

  if (cost <= 0 && params.originalPrice > 0) {
    cost = Math.max(0, Math.round(params.originalPrice - params.fixedCharge));
  }

  return cost;
}

// ─── Party Lookups ───────────────────────────────────────────────────────────

export async function resolveCustomerInTx(
  tx: any,
  session: SessionPayload,
  opts: { directCustomerId?: unknown; senderName?: string | null }
): Promise<{ id: number; currentBalance: number } | null> {
  if (opts.directCustomerId) {
    const cust = await tx.customers.findFirst({
      where: orgWhere(session, { id: Number(opts.directCustomerId) }),
      select: { id: true, currentBalance: true },
    });
    if (cust) return { id: cust.id, currentBalance: Number(cust.currentBalance) || 0 };
  }
  const name = String(opts.senderName ?? "").trim();
  if (!name) return null;
  const cust = await tx.customers.findFirst({
    where: orgWhere(session, { OR: [{ CompanyName: name }, { PersonName: name }] }),
    select: { id: true, currentBalance: true },
  });
  return cust ? { id: cust.id, currentBalance: Number(cust.currentBalance) || 0 } : null;
}

export async function resolveVendorInTx(
  tx: any,
  session: SessionPayload,
  vendorName?: string | null
): Promise<{ id: number; currentBalance: number } | null> {
  const name = String(vendorName ?? "").trim();
  if (!name) return null;
  const v = await tx.vendors.findFirst({
    where: orgWhere(session, { CompanyName: { equals: name } }),
    select: { id: true, currentBalance: true },
  });
  return v ? { id: v.id, currentBalance: Number(v.currentBalance) || 0 } : null;
}

export async function findPartyByNameCascade<T>(
  delegate: { findFirst: (args: any) => Promise<T | null> },
  session: SessionPayload,
  name: string
): Promise<T | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const [byCompany, byPerson, byContains] = await Promise.all([
    delegate.findFirst({ where: orgWhere(session, { CompanyName: { equals: trimmed } }) }),
    delegate.findFirst({ where: orgWhere(session, { PersonName: { equals: trimmed } }) }),
    delegate.findFirst({
      where: orgWhere(session, {
        OR: [{ CompanyName: { contains: trimmed } }, { PersonName: { contains: trimmed } }],
      }),
    }),
  ]);
  return byCompany || byPerson || byContains;
}

// ─── Invoice + Ledger Creation Inside Shipment Transaction ───────────────────

export async function createShipmentInvoicesAndLedger(
  tx: any,
  session: SessionPayload,
  opts: {
    shipmentId: number;
    invoiceNumber: string;
    invoiceDate: Date;
    trackingId: string;
    destination: string;
    weight: number;
    customerId: number | null;
    vendorId: number | null;
    customerTotalCost: number;
    vendorTotalCost: number;
    customerInvoiceStatus: string;
    vendorInvoiceStatus: string;
    customerLineItems: InvoiceLineItem[];
    vendorLineItems: InvoiceLineItem[];
    fscCharges: number;
    discount: number;
    vendorDiscount?: number;
    vendorDisclaimer?: string;
    debitDescription: string;
  }
) {
  const vendorInvoiceNumber = generateVendorInvoiceNumber(opts.invoiceNumber);

  const customerInvoice = await tx.invoice.create({
    data: orgData(session, {
      invoiceNumber: opts.invoiceNumber,
      invoiceDate: opts.invoiceDate,
      trackingNumber: opts.trackingId,
      destination: opts.destination,
      weight: opts.weight,
      profile: "Customer",
      fscCharges: Math.round(opts.fscCharges),
      discount: Math.round(opts.discount),
      lineItems: opts.customerLineItems,
      customerId: opts.customerId,
      vendorId: null,
      shipmentId: opts.shipmentId,
      disclaimer: "Thank you for your business",
      totalAmount: opts.customerTotalCost,
      currency: "PKR",
      status: opts.customerInvoiceStatus,
    }),
  });

  const vendorInvoice = await tx.invoice.create({
    data: orgData(session, {
      invoiceNumber: vendorInvoiceNumber,
      invoiceDate: opts.invoiceDate,
      trackingNumber: opts.trackingId,
      destination: opts.destination,
      weight: opts.weight,
      profile: "Vendor",
      fscCharges: 0,
      discount: Math.round(opts.vendorDiscount ?? opts.discount),
      lineItems: opts.vendorLineItems,
      customerId: null,
      vendorId: opts.vendorId,
      shipmentId: opts.shipmentId,
      disclaimer: opts.vendorDisclaimer ?? "Vendor invoice - original cost without profit",
      totalAmount: opts.vendorTotalCost,
      currency: "PKR",
      status: opts.vendorInvoiceStatus,
    }),
  });

  const customerDebit =
    Number(customerInvoice?.totalAmount) > 0
      ? Number(customerInvoice.totalAmount)
      : opts.customerTotalCost;

  if (opts.customerId && customerDebit > 0) {
    await addCustomerTransaction(
      tx,
      opts.customerId,
      "DEBIT",
      customerDebit,
      opts.debitDescription,
      opts.invoiceNumber,
      opts.invoiceNumber,
      opts.invoiceDate,
      session.organizationId,
      { invoiceId: customerInvoice.id }
    );
  }
  if (customerDebit > 0) {
    await createJournalEntryForTransaction(
      tx,
      "CUSTOMER_DEBIT",
      customerDebit,
      `Customer invoice for shipment ${opts.trackingId}`,
      opts.invoiceNumber,
      opts.invoiceNumber,
      opts.invoiceDate,
      session.organizationId,
      { invoiceId: customerInvoice.id }
    );
  }

  const vendorDebit =
    Number(vendorInvoice?.totalAmount) > 0
      ? Number(vendorInvoice.totalAmount)
      : opts.vendorTotalCost;

  if (opts.vendorId && vendorDebit > 0) {
    await addVendorTransaction(
      tx,
      opts.vendorId,
      "DEBIT",
      vendorDebit,
      opts.debitDescription,
      vendorInvoiceNumber,
      vendorInvoiceNumber,
      opts.invoiceDate,
      session.organizationId,
      { invoiceId: vendorInvoice.id }
    );
  }
  if (vendorDebit > 0) {
    await createJournalEntryForTransaction(
      tx,
      "VENDOR_DEBIT",
      vendorDebit,
      `Vendor invoice for shipment ${opts.trackingId}`,
      vendorInvoiceNumber,
      vendorInvoiceNumber,
      opts.invoiceDate,
      session.organizationId,
      { invoiceId: vendorInvoice.id }
    );
  }

  return { customerInvoice, vendorInvoice, vendorInvoiceNumber };
}

// ─── Shipment Update Orchestration ───────────────────────────────────────────

export async function updateShipmentWithLedger(session: SessionPayload, body: Record<string, any>) {
  const {
    id, trackingId, referenceNumber, shipmentDate, agency, office,
    senderName, senderAddress, recipientName, recipientAddress, destination,
    deliveryStatus, shippingMode, packaging, vendor, serviceMode, amount,
    packageDescription, weight, length, width, height, weightVol, fixedCharge,
    decValue, price, discount, fuelSurcharge, insurance, customs, tax,
    declaredValue, reissue, profitPercentage, manualRate, cosPending, cos, packages,
    packageTotals, calculatedValues, totalPackages, totalWeight, totalWeightVol,
    totalCost, invoiceStatus,
  } = body;

  if (!id) {
    throw new HttpError(400, "Missing shipment ID", { message: "Missing shipment ID" });
  }

  const existingShipment = await prisma.shipment.findFirst({
    where: orgWhere(session, { id }),
    include: { invoices: true },
  });
  if (!existingShipment) {
    throw new HttpError(404, "Shipment not found", { message: "Shipment not found" });
  }

  const existingPriceNum = Number(existingShipment.price) || 0;
  const effectiveFuelSurcharge =
    fuelSurcharge !== undefined ? parseFloat(fuelSurcharge) : Number(existingShipment.fuelSurcharge) || 0;
  const effectiveDiscount =
    discount !== undefined ? parseFloat(discount) : Number(existingShipment.discount) || 0;
  const effectiveProfitPct =
    profitPercentage !== undefined ? parseFloat(profitPercentage) : Number(existingShipment.profitPercentage) || 0;
  const effectiveFixedCharge =
    fixedCharge !== undefined ? parseFloat(fixedCharge) : Number(existingShipment.fixedCharge) || 0;
  const effectiveTrackingId = trackingId !== undefined ? trackingId : existingShipment.trackingId;
  const effectiveDestination = destination !== undefined ? destination : existingShipment.destination;
  const effectiveTotalWeight =
    totalWeight !== undefined
      ? parseFloat(totalWeight)
      : Number(existingShipment.totalWeight) || Number(existingShipment.weight) || 0;

  const fuelSurchargeAmount = Math.round(effectiveFuelSurcharge || 0);
  const discountPercentage = effectiveDiscount || 0;
  const profitPercentageValue = effectiveProfitPct || 0;

  const priceWithProfit =
    price !== undefined
      ? Math.round(parseFloat(price) || 0)
      : Math.round(existingPriceNum * (1 + profitPercentageValue / 100));
  const originalPrice =
    price !== undefined
      ? profitPercentageValue > 0
        ? Math.round((priceWithProfit / (1 + profitPercentageValue / 100)) * 100) / 100
        : priceWithProfit
      : existingPriceNum;

  const discountAmount = Math.round((originalPrice * discountPercentage) / 100);
  const profitAmount = Math.round((originalPrice * profitPercentageValue) / 100);
  const customerTotalCost = Math.max(
    0,
    Math.round(priceWithProfit + fuelSurchargeAmount - discountAmount)
  );

  const existingCosPending = Boolean((existingShipment as any).cosPending);
  const effectiveCosPending =
    cosPending !== undefined ? Boolean(cosPending) : existingCosPending;
  const cosPendingChanged = cosPending !== undefined && effectiveCosPending !== existingCosPending;

  const effectiveManualRate =
    manualRate !== undefined ? Boolean(manualRate) : Boolean(existingShipment.manualRate);
  const effectiveCos =
    cos !== undefined ? parseFloat(String(cos)) || 0 : Number(existingShipment.cos) || 0;

  let parsedVendorPrice: number | null = null;
  if (body.vendorPrice !== undefined) {
    parsedVendorPrice = parseFloat(String(body.vendorPrice)) || 0;
  } else if (calculatedValues && typeof calculatedValues === "object" && calculatedValues.vendorPrice !== undefined) {
    parsedVendorPrice = parseFloat(String(calculatedValues.vendorPrice)) || 0;
  } else if (existingShipment.calculatedValues) {
    try {
      const existingCalc =
        typeof existingShipment.calculatedValues === "string"
          ? JSON.parse(existingShipment.calculatedValues)
          : (existingShipment.calculatedValues as Record<string, unknown>);
      if (existingCalc?.vendorPrice !== undefined) {
        parsedVendorPrice = parseFloat(String(existingCalc.vendorPrice)) || 0;
      }
    } catch {
      // ignore malformed historical JSON
    }
  }

  const existingVendorInv = existingShipment.invoices?.find(isVendorInvoiceRecord);
  const existingVendorInvAmount = Number(existingVendorInv?.totalAmount) || 0;
  const existingShipmentCos = Number(existingShipment.cos) || 0;

  const vendorTotalCost = await resolveShipmentVendorCost(prisma, {
    organizationId: session.organizationId,
    manualRate: effectiveManualRate,
    cosPending: effectiveCosPending,
    cos: effectiveCos,
    vendorPrice: parsedVendorPrice,
    existingCos: existingShipmentCos,
    existingVendorInvAmount,
    vendor: String((vendor !== undefined ? vendor : existingShipment.vendor) ?? "").trim(),
    serviceMode: String((serviceMode !== undefined ? serviceMode : existingShipment.serviceMode) ?? "").trim(),
    destination: effectiveDestination,
    packaging: String((packaging !== undefined ? packaging : existingShipment.packaging) ?? "").trim(),
    weight: effectiveTotalWeight,
    originalPrice,
    fixedCharge: effectiveFixedCharge,
  });

  const existingProfitPct = Number(existingShipment.profitPercentage) || 0;
  const existingExpectedPriceWithProfit =
    existingProfitPct > 0
      ? Math.round(existingPriceNum * (1 + existingProfitPct / 100))
      : Math.round(existingPriceNum);
  const incomingPriceNum =
    price !== undefined ? Math.round(parseFloat(price) || 0) : existingExpectedPriceWithProfit;

  const priceChanged =
    price !== undefined && Math.abs(incomingPriceNum - existingExpectedPriceWithProfit) > 1;
  const fuelChanged =
    fuelSurcharge !== undefined &&
    Math.abs(effectiveFuelSurcharge - (Number(existingShipment.fuelSurcharge) || 0)) > 0.01;
  const discountChanged =
    discount !== undefined &&
    Math.abs(effectiveDiscount - (Number(existingShipment.discount) || 0)) > 0.01;
  const profitPctChanged =
    profitPercentage !== undefined &&
    Math.abs(effectiveProfitPct - existingProfitPct) > 0.01;
  const totalCostChanged =
    totalCost !== undefined &&
    Math.abs((parseFloat(totalCost) || 0) - (Number(existingShipment.totalCost) || 0)) > 0.5;

  const customerPricingChanged =
    priceChanged || fuelChanged || discountChanged || profitPctChanged || totalCostChanged;

  const cosChanged =
    cos !== undefined && Math.abs((parseFloat(String(cos)) || 0) - existingShipmentCos) > 0.5;
  const vendorPriceChanged =
    body.vendorPrice !== undefined &&
    Math.abs((parseFloat(String(body.vendorPrice)) || 0) - existingVendorInvAmount) > 0.5;
  const vendorPricingChanged =
    cosPendingChanged ||
    (effectiveManualRate && cosChanged) ||
    (!effectiveManualRate && (vendorPriceChanged || priceChanged));

  const calculatedTotalCost =
    priceChanged || fuelChanged || discountChanged || profitPctChanged
      ? customerTotalCost
      : totalCostChanged
        ? Math.max(0, parseFloat(totalCost) || 0)
        : Number(existingShipment.totalCost) || 0;

  const shouldUpdateInvoices =
    customerPricingChanged ||
    vendorPricingChanged ||
    cosPendingChanged ||
    (trackingId !== undefined && trackingId !== existingShipment.trackingId) ||
    (destination !== undefined && destination !== existingShipment.destination) ||
    shipmentDate !== undefined ||
    (totalWeight !== undefined &&
      Math.abs(
        parseFloat(String(totalWeight)) -
          (Number(existingShipment.totalWeight ?? existingShipment.weight) || 0)
      ) > 1e-6) ||
    (packaging !== undefined && packaging !== (existingShipment.packaging ?? "")) ||
    (referenceNumber !== undefined &&
      String(referenceNumber).trim() !== (existingShipment.referenceNumber ?? "")) ||
    (serviceMode !== undefined && serviceMode !== (existingShipment.serviceMode ?? "")) ||
    (shippingMode !== undefined && shippingMode !== (existingShipment.shippingMode ?? "")) ||
    (vendor !== undefined && vendor !== (existingShipment.vendor ?? "")) ||
    packages !== undefined;

  const parsedShipmentDate = shipmentDate ? parseDateInputAsLocalDate(shipmentDate) : undefined;
  const effectivePackagesSource = packages !== undefined ? packages : existingShipment.packages;

  // Period lock applies only to financial/date edits, not pure tracking/delivery status updates.
  const touchesFinancials =
    customerPricingChanged ||
    vendorPricingChanged ||
    cosPendingChanged ||
    (vendor !== undefined && vendor !== (existingShipment.vendor ?? "")) ||
    (parsedShipmentDate !== undefined &&
      (!existingShipment.shipmentDate ||
        parsedShipmentDate.getTime() !== existingShipment.shipmentDate.getTime()));
  if (touchesFinancials) {
    await assertPeriodOpen(session.organizationId, existingShipment.shipmentDate, "update shipment");
    if (parsedShipmentDate) {
      await assertPeriodOpen(session.organizationId, parsedShipmentDate, "move shipment to date");
    }
  }

  const updatedShipment = await prisma.$transaction(async (tx) => {
    const [resolvedVendor, resolvedCustomer] = await Promise.all([
      resolveVendorInTx(tx, session, vendor !== undefined ? vendor : existingShipment.vendor),
      body.customerId || body.selectedSender?.id || senderName !== undefined
        ? resolveCustomerInTx(tx, session, {
            directCustomerId: body.customerId || body.selectedSender?.id,
            senderName,
          })
        : Promise.resolve(null),
    ]);
    const resolvedVendorId = resolvedVendor?.id;
    const resolvedCustomerId = resolvedCustomer?.id;

    const updated = await tx.shipment.update({
      where: { id },
      data: {
        trackingId,
        ...(referenceNumber !== undefined ? { referenceNumber: String(referenceNumber).trim() } : {}),
        shipmentDate: parsedShipmentDate,
        agency,
        office,
        senderName,
        senderAddress,
        recipientName,
        recipientAddress,
        destination,
        deliveryStatus,
        shippingMode,
        packaging,
        vendor,
        serviceMode,
        amount: amount ? parseInt(amount, 10) : undefined,
        packageDescription,
        weight: weight ? parseFloat(weight) : undefined,
        length: length ? parseFloat(length) : undefined,
        width: width ? parseFloat(width) : undefined,
        height: height ? parseFloat(height) : undefined,
        weightVol: weightVol ? parseFloat(weightVol) : undefined,
        fixedCharge: fixedCharge !== undefined ? parseFloat(fixedCharge) || 0 : undefined,
        decValue: decValue !== undefined ? parseFloat(decValue) || 0 : undefined,
        price: customerPricingChanged && price !== undefined ? originalPrice : undefined,
        discount: discount !== undefined ? parseFloat(discount) || 0 : undefined,
        fuelSurcharge: fuelSurcharge !== undefined ? parseFloat(fuelSurcharge) || 0 : undefined,
        insurance: insurance !== undefined ? parseFloat(insurance) || 0 : undefined,
        customs: customs !== undefined ? parseFloat(customs) || 0 : undefined,
        tax: tax !== undefined ? parseFloat(tax) || 0 : undefined,
        declaredValue: declaredValue !== undefined ? parseFloat(declaredValue) || 0 : undefined,
        reissue: reissue !== undefined ? parseFloat(reissue) || 0 : undefined,
        profitPercentage: profitPercentage !== undefined ? parseFloat(profitPercentage) || 0 : undefined,
        ...(effectiveCosPending
          ? { cos: 0, cosPending: true }
          : cos !== undefined || cosPendingChanged
            ? {
                cos: vendorTotalCost > 0 ? vendorTotalCost : Number(existingShipment.cos) || 0,
                ...(cosPending !== undefined ? { cosPending: false } : {}),
              }
            : {}),
        totalCost: calculatedTotalCost,
        manualRate: manualRate !== undefined ? Boolean(manualRate) : undefined,
        totalPackages: totalPackages ? parseInt(totalPackages, 10) : undefined,
        totalWeight: totalWeight ? parseFloat(totalWeight) : undefined,
        totalWeightVol: totalWeightVol ? parseFloat(totalWeightVol) : undefined,
        packages: packages ? JSON.stringify(packages) : undefined,
        packageTotals: packageTotals ? JSON.stringify(packageTotals) : undefined,
        calculatedValues: calculatedValues ? JSON.stringify(calculatedValues) : undefined,
        invoiceStatus,
      },
      include: { invoices: true },
    });

    // Propagate changed shipment date to related journal entries
    if (
      parsedShipmentDate &&
      (!existingShipment.shipmentDate ||
        parsedShipmentDate.getTime() !== existingShipment.shipmentDate.getTime())
    ) {
      const searchConditions: any[] = [];
      const invNums = updated.invoices.map((inv) => String(inv.invoiceNumber || "").trim()).filter(Boolean);
      if (invNums.length > 0) {
        searchConditions.push({
          reference: { in: [...invNums, ...invNums.map((num) => `CREDIT-${num}`)] },
        });
      }
      const cleanTracking = String(effectiveTrackingId || "").trim();
      if (cleanTracking.length >= 4 && !/^[.\-_/ ]+$/.test(cleanTracking)) {
        searchConditions.push(
          { reference: cleanTracking },
          { description: { contains: `shipment ${cleanTracking}` } }
        );
      }
      if (searchConditions.length > 0) {
        const relatedJEs = await tx.journalEntry.findMany({
          where: orgWhere(session, { OR: searchConditions }),
          select: { id: true },
        });
        if (relatedJEs.length > 0) {
          await tx.journalEntry.updateMany({
            where: { id: { in: relatedJEs.map((je) => je.id) } },
            data: { date: parsedShipmentDate, postedAt: parsedShipmentDate },
          });
        }
      }
    }

    // Update related invoices, balances & journal entries using ledger.ts helpers
    if (updated.invoices.length > 0 && shouldUpdateInvoices) {
      const txDate = parsedShipmentDate ?? existingShipment.shipmentDate ?? new Date();

      for (const invoice of updated.invoices) {
        const isVendorInvoice = isVendorInvoiceRecord(invoice);
        const oldAmount = Number(invoice.totalAmount) || 0;

        // Self-heal if a Vendor invoice previously had a bogus customerId attached
        if (isVendorInvoice && invoice.customerId != null) {
          const bogusDebits = await tx.customerTransaction.findMany({
            where: {
              customerId: invoice.customerId,
              type: "DEBIT",
              OR: [{ reference: invoice.invoiceNumber }, { invoice: invoice.invoiceNumber }],
            },
          });
          if (bogusDebits.length > 0) {
            const bogusSum = bogusDebits.reduce((s, t) => s + (Number(t.amount) || 0), 0);
            await tx.customerTransaction.deleteMany({
              where: { id: { in: bogusDebits.map((t) => t.id) } },
            });
            await tx.customers.update({
              where: { id: invoice.customerId },
              data: { currentBalance: { increment: bogusSum } },
            });
          }
        }

        const rawAmount = isVendorInvoice
          ? effectiveCosPending
            ? 0
            : vendorPricingChanged && vendorTotalCost > 0
              ? vendorTotalCost
              : oldAmount > 0
                ? oldAmount
                : vendorTotalCost
          : customerPricingChanged
            ? customerTotalCost
            : oldAmount;
        const finalAmount = typeof rawAmount === "number" && !Number.isNaN(rawAmount) ? rawAmount : oldAmount;

        // Guard: cannot revert a vendor bill back to Pending Cost if payments exist against it.
        if (isVendorInvoice && effectiveCosPending && !existingCosPending) {
          const [allocCount, directPayCount] = await Promise.all([
            tx.paymentAllocation.count({ where: { organizationId: session.organizationId, invoiceId: invoice.id } }),
            tx.payment.count({ where: orgWhere(session, { invoice: invoice.invoiceNumber, transactionType: "EXPENSE" }) }),
          ]);
          if (allocCount > 0 || directPayCount > 0) {
            throw new HttpError(
              409,
              `Cannot mark vendor bill ${invoice.invoiceNumber} as Pending Cost because payment(s) already exist against it.`
            );
          }
        }

        const rebuildLines = isVendorInvoice
          ? effectiveCosPending || packages !== undefined || vendorPricingChanged
          : packages !== undefined || customerPricingChanged;

        const nextLineItems =
          isVendorInvoice && effectiveCosPending
            ? [{ description: "Vendor Cost Pending (Update Later)", value: 0 }]
            : rebuildLines
              ? buildShipmentLineItems({
                  packages: effectivePackagesSource,
                  baseAmount: isVendorInvoice ? vendorTotalCost : originalPrice,
                  forVendor: isVendorInvoice,
                  profitPercentage: profitPercentageValue,
                  profitAmount,
                })
              : invoice.lineItems || [];

        let nextStatus = invoice.status;
        if (isVendorInvoice && effectiveCosPending) {
          nextStatus = "Pending Cost";
        } else if (isVendorInvoice && !effectiveCosPending && (invoice.status === "Pending Cost" || cosPendingChanged)) {
          const paySt = await calculateInvoicePaymentStatus(
            tx, invoice.invoiceNumber, finalAmount, session.organizationId, invoice.id
          );
          nextStatus = paySt.status;
        }

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            trackingNumber: effectiveTrackingId !== undefined ? effectiveTrackingId : invoice.trackingNumber,
            destination: effectiveDestination !== undefined ? effectiveDestination : invoice.destination,
            weight: effectiveTotalWeight || Number(invoice.weight) || 0,
            ...(parsedShipmentDate ? { invoiceDate: parsedShipmentDate } : {}),
            lineItems: nextLineItems as unknown as any,
            totalAmount: finalAmount,
            ...(isVendorInvoice && nextStatus !== invoice.status ? { status: nextStatus } : {}),
            ...(!isVendorInvoice && customerPricingChanged
              ? { fscCharges: fuelSurchargeAmount, discount: discountAmount }
              : {}),
            ...(isVendorInvoice
              ? { customerId: null, ...(resolvedVendorId != null ? { vendorId: resolvedVendorId } : {}) }
              : { ...(resolvedCustomerId != null ? { customerId: resolvedCustomerId } : {}) }),
            updatedAt: new Date(),
          },
        });

        const vendorReassigned =
          isVendorInvoice && resolvedVendorId != null && Boolean(invoice.vendorId) && resolvedVendorId !== invoice.vendorId;
        const customerReassigned =
          !isVendorInvoice && resolvedCustomerId != null && Boolean(invoice.customerId) && resolvedCustomerId !== invoice.customerId;

        if (vendorReassigned) {
          await updateInvoiceBalance(tx, invoice.id, oldAmount, finalAmount, null, null, invoice.vendorId, resolvedVendorId);
        }
        if (customerReassigned) {
          await updateInvoiceBalance(tx, invoice.id, oldAmount, finalAmount, invoice.customerId, resolvedCustomerId, null, null);
        }

        const effectiveCustomerId = !isVendorInvoice ? (resolvedCustomerId ?? invoice.customerId) : null;
        const effectiveVendorId = isVendorInvoice ? (resolvedVendorId ?? invoice.vendorId) : null;
        const lineDesc = buildShipmentDebitTransactionLineDescription(
          effectiveTrackingId || invoice.trackingNumber || "N/A",
          effectiveDestination || invoice.destination || "N/A",
          packaging || existingShipment.packaging || "Wpx",
          effectiveTotalWeight || Number(invoice.weight) || 0
        );

        if (!isVendorInvoice && effectiveCustomerId && finalAmount > 0) {
          const existingTx = await tx.customerTransaction.findFirst({
            where: {
              customerId: effectiveCustomerId,
              type: "DEBIT",
              OR: [{ reference: invoice.invoiceNumber }, { invoice: invoice.invoiceNumber }],
            },
          });
          if (!existingTx) {
            await addCustomerTransaction(
              tx, effectiveCustomerId, "DEBIT", finalAmount, lineDesc,
              invoice.invoiceNumber, invoice.invoiceNumber, txDate, session.organizationId
            );
          }
        }

        if (isVendorInvoice && effectiveCosPending) {
          // Strict Option A: reverse any existing vendor DEBIT row and JE so payable stays 0.
          const oldDebits = await tx.vendorTransaction.findMany({
            where: orgWhere(session, {
              type: "DEBIT",
              OR: [
                { invoiceId: invoice.id },
                { reference: invoice.invoiceNumber },
                { invoice: invoice.invoiceNumber },
              ],
            }),
          });
          if (oldDebits.length > 0) {
            for (const d of oldDebits) {
              await tx.vendors.update({
                where: { id: d.vendorId },
                data: { currentBalance: { decrement: Number(d.amount) || 0 } },
              });
            }
            await tx.vendorTransaction.deleteMany({ where: { id: { in: oldDebits.map((d) => d.id) } } });
          }
          const oldJes = await tx.journalEntry.findMany({
            where: orgWhere(session, {
              OR: [{ invoiceId: invoice.id }, { reference: invoice.invoiceNumber }],
            }),
            select: { id: true },
          });
          if (oldJes.length > 0) {
            const jeIds = oldJes.map((j) => j.id);
            await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: jeIds } } });
            await tx.journalEntry.deleteMany({ where: { id: { in: jeIds } } });
          }
          continue;
        }

        if (isVendorInvoice && effectiveVendorId && finalAmount > 0) {
          const existingVendorTx = await tx.vendorTransaction.findFirst({
            where: {
              vendorId: effectiveVendorId,
              type: "DEBIT",
              OR: [
                { invoiceId: invoice.id },
                { reference: invoice.invoiceNumber },
                { invoice: invoice.invoiceNumber },
              ],
            },
          });
          if (
            existingVendorTx &&
            Math.abs((Number(existingVendorTx.amount) || 0) - finalAmount) > 0.0001 &&
            Math.abs(oldAmount - finalAmount) <= 0.0001
          ) {
            const diff = finalAmount - (Number(existingVendorTx.amount) || 0);
            const prevBal = Number(existingVendorTx.previousBalance) || 0;
            await tx.vendorTransaction.update({
              where: { id: existingVendorTx.id },
              data: { amount: finalAmount, newBalance: prevBal + finalAmount, invoiceId: invoice.id },
            });
            await tx.vendors.update({
              where: { id: effectiveVendorId },
              data: { currentBalance: { increment: diff } },
            });
          } else if (!existingVendorTx) {
            await addVendorTransaction(
              tx, effectiveVendorId, "DEBIT", finalAmount, lineDesc,
              invoice.invoiceNumber, invoice.invoiceNumber, txDate, session.organizationId,
              { invoiceId: invoice.id }
            );
          }
        }

        try {
          const partyReassigned = vendorReassigned || customerReassigned;
          if (!partyReassigned && Math.abs(oldAmount - finalAmount) > 0.0001) {
            await updateInvoiceBalance(
              tx, invoice.id, oldAmount, finalAmount,
              effectiveCustomerId, effectiveCustomerId, effectiveVendorId, effectiveVendorId
            );
          }
          if (finalAmount > 0) {
            const jeDesc = `${isVendorInvoice ? "Vendor" : "Customer"} invoice for shipment ${effectiveTrackingId || invoice.trackingNumber || "N/A"}`;
            await updateJournalEntriesForInvoice(
              tx, invoice.id, oldAmount, finalAmount,
              effectiveCustomerId, effectiveCustomerId, effectiveVendorId, effectiveVendorId,
              invoice.invoiceNumber, jeDesc, session.organizationId, parsedShipmentDate
            );
          }
        } catch (balanceError) {
          console.error(`Error updating balances/JE for invoice ${invoice.invoiceNumber}:`, balanceError);
        }

        try {
          if (
            isVendorInvoice &&
            !effectiveCosPending &&
            finalAmount > 0 &&
            effectiveVendorId &&
            (invoice.status === "Pending Cost" || cosPendingChanged || Math.abs(oldAmount - finalAmount) > 0.0001)
          ) {
            await applyUnallocatedPartyCreditToInvoice(
              tx,
              session.organizationId,
              "vendor",
              effectiveVendorId,
              { id: invoice.id, invoiceNumber: invoice.invoiceNumber, totalAmount: finalAmount, shipmentId: null }
            );
            const vStatus = await calculateInvoicePaymentStatus(
              tx, invoice.invoiceNumber, finalAmount, session.organizationId, invoice.id, "Vendor"
            );
            if (vStatus.status !== nextStatus) {
              await tx.invoice.update({ where: { id: invoice.id }, data: { status: vStatus.status } });
            }
          } else if (
            !isVendorInvoice &&
            finalAmount > 0 &&
            effectiveCustomerId &&
            Math.abs(oldAmount - finalAmount) > 0.0001
          ) {
            await applyUnallocatedPartyCreditToInvoice(
              tx,
              session.organizationId,
              "customer",
              effectiveCustomerId,
              { id: invoice.id, invoiceNumber: invoice.invoiceNumber, totalAmount: finalAmount, shipmentId: updated.id }
            );
            const cStatus = await calculateInvoicePaymentStatus(
              tx, invoice.invoiceNumber, finalAmount, session.organizationId, invoice.id, "Customer"
            );
            if (cStatus.status !== nextStatus) {
              await tx.invoice.update({ where: { id: invoice.id }, data: { status: cStatus.status } });
              await tx.shipment.update({ where: { id: updated.id }, data: { invoiceStatus: cStatus.status } });
            }
          }
        } catch (creditError) {
          console.error(`Error applying unallocated credit for invoice ${invoice.invoiceNumber}:`, creditError);
        }
      }
    }

    if (updated.invoices.length > 0) {
      const wNum = Number(updated.totalWeight ?? updated.weight) || 0;
      await syncShipmentInvoiceDebitTransactionDescriptions(tx, {
        lineDescription: buildShipmentDebitTransactionLineDescription(
          String(updated.trackingId ?? ""),
          String(updated.destination ?? ""),
          String(updated.packaging ?? ""),
          wNum
        ),
        invoices: updated.invoices.map((inv) => ({
          customerId: inv.customerId,
          vendorId: inv.vendorId,
          invoiceNumber: inv.invoiceNumber,
        })),
      });
    }

    return updated;
  });

  return {
    shipment: updatedShipment,
    calculation:
      price !== undefined
        ? {
            originalPrice,
            priceWithProfit,
            fuelSurcharge: fuelSurchargeAmount,
            discountPercentage,
            discountAmount,
            profitPercentage: profitPercentageValue,
            profitAmount,
            customerTotalCost,
            vendorTotalCost,
            totalCost: calculatedTotalCost,
          }
        : undefined,
  };
}

// ─── Password + 2FA Verification & Cascade Delete ────────────────────────────

export async function verifyUserPassword(
  userId: number,
  password: string | undefined,
  missingMessage: string
) {
  if (!password) throw new HttpError(400, missingMessage);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");
  const matched = await bcrypt.compare(password, user.password);
  if (!matched) throw new HttpError(401, "Incorrect password");
  return user;
}

export async function verifyPending2FA(
  user: { id: number; status: string },
  verificationCode: string | undefined
): Promise<void> {
  if (!verificationCode) {
    throw new HttpError(400, "Verification code is required for shipment deletion");
  }
  if (!user.status.startsWith("PENDING_2FA_")) {
    throw new HttpError(400, "No pending verification found. Please request a new verification code.");
  }
  const [, , storedCode, tsRaw] = user.status.split("_");
  if (Date.now() - parseInt(tsRaw, 10) > 10 * 60 * 1000) {
    await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
    throw new HttpError(400, "Verification code has expired. Please request a new one.");
  }
  if (verificationCode !== storedCode) {
    throw new HttpError(401, "Invalid verification code");
  }
  // Intentionally keep PENDING_2FA_ active so bulk delete can reuse the code within 10 minutes.
}

async function recalculatePartyBalances(
  tx: any,
  session: SessionPayload,
  party: "customer" | "vendor",
  ids: Set<number>
): Promise<number> {
  const txDelegate = party === "customer" ? tx.customerTransaction : tx.vendorTransaction;
  const partyDelegate = party === "customer" ? tx.customers : tx.vendors;
  const fk = party === "customer" ? "customerId" : "vendorId";
  const debitSign = party === "customer" ? -1 : 1;

  let count = 0;
  for (const id of ids) {
    const rows = await txDelegate.findMany({
      where: orgWhere(session, { [fk]: id }),
      orderBy: { createdAt: "asc" },
    });
    const startingTx = rows.find((t: any) => t.reference?.startsWith("STARTING-BALANCE"));
    let balance = startingTx
      ? (startingTx.type === "DEBIT" ? debitSign : -debitSign) * Number(startingTx.amount || 0)
      : 0;

    for (const row of rows) {
      if (row.reference?.startsWith("STARTING-BALANCE")) continue;
      const amt = Number(row.amount || 0);
      if (row.type === "DEBIT") balance += debitSign * amt;
      else if (row.type === "CREDIT") balance -= debitSign * amt;
    }

    await partyDelegate.update({ where: { id }, data: { currentBalance: balance } });
    count++;
  }
  return count;
}

export async function deleteShipmentCascade(session: SessionPayload, shipmentId: number) {
  const shipment = await prisma.shipment.findFirst({ where: orgWhere(session, { id: shipmentId }) });
  if (!shipment) throw new HttpError(404, "Shipment not found");

  await assertPeriodOpen(session.organizationId, shipment.shipmentDate, "delete shipment");

  const trackingId = shipment.trackingId ?? "";
  const invoiceNumber = shipment.invoiceNumber ?? "";
  const invoiceNumberInt = invoiceNumber ? parseInt(invoiceNumber, 10) : NaN;
  const vendorInvoiceNumber = Number.isFinite(invoiceNumberInt) ? String(invoiceNumberInt + 2) : "";

  const invoiceOr: any[] = [{ shipmentId }];
  if (trackingId) invoiceOr.push({ trackingNumber: trackingId });
  if (invoiceNumber) invoiceOr.push({ invoiceNumber });

  const relatedInvoices = await prisma.invoice.findMany({
    where: orgWhere(session, { OR: invoiceOr }),
    include: { customer: true, vendor: true },
  });

  const allInvNums = Array.from(
    new Set(
      [invoiceNumber, vendorInvoiceNumber, ...relatedInvoices.map((i) => i.invoiceNumber)].filter(
        (n): n is string => typeof n === "string" && n.trim().length > 0
      )
    )
  );
  const invIds = relatedInvoices.map((i) => i.id);
  const [allocCount, directPaymentCount] = await Promise.all([
    invIds.length > 0
      ? prisma.paymentAllocation.count({ where: { organizationId: session.organizationId, invoiceId: { in: invIds } } })
      : Promise.resolve(0),
    allInvNums.length > 0
      ? prisma.payment.count({ where: orgWhere(session, { invoice: { in: allInvNums } }) })
      : Promise.resolve(0),
  ]);
  if (allocCount > 0 || directPaymentCount > 0) {
    throw new HttpError(
      409,
      "Cannot delete shipment because linked payment(s) exist on its invoice(s). Delete or reallocate those payments first."
    );
  }
  const custInvNums = Array.from(
    new Set(relatedInvoices.filter((i) => i.profile === "Customer").map((i) => i.invoiceNumber))
  );
  const vendInvNums = Array.from(
    new Set([
      ...relatedInvoices.filter((i) => i.profile === "Vendor").map((i) => i.invoiceNumber),
      ...(vendorInvoiceNumber ? [vendorInvoiceNumber] : []),
    ])
  );

  const jeOr: any[] = [];
  if (allInvNums.length > 0) {
    jeOr.push({ reference: { in: [...allInvNums, ...allInvNums.map((n) => `CREDIT-${n}`)] } });
  }
  if (trackingId) {
    jeOr.push(
      { reference: trackingId },
      { description: `Customer invoice for shipment ${trackingId}` },
      { description: `Vendor invoice for shipment ${trackingId}` }
    );
  }

  const buildPartyTxnOr = (invNums: string[], prefixes: string[]) => {
    const ors: any[] = [];
    if (invNums.length > 0) {
      ors.push({ invoice: { in: invNums } });
      ors.push({
        reference: {
          in: [...invNums, ...prefixes.flatMap((p) => invNums.map((n) => `${p}-${n}`))],
        },
      });
    }
    if (trackingId) {
      ors.push({ reference: trackingId }, { description: { contains: trackingId } });
    }
    return ors;
  };

  const custTxnOr = buildPartyTxnOr(custInvNums, ["CREDIT", "REFUND"]);
  const vendTxnOr = buildPartyTxnOr(vendInvNums, ["CREDIT", "ADJUST", "REFUND"]);

  const [relatedJEs, relatedCustTxns, relatedVendTxns] = await Promise.all([
    jeOr.length ? prisma.journalEntry.findMany({ where: orgWhere(session, { OR: jeOr }), select: { id: true } }) : [],
    custTxnOr.length ? prisma.customerTransaction.findMany({ where: orgWhere(session, { OR: custTxnOr }), select: { id: true, customerId: true } }) : [],
    vendTxnOr.length ? prisma.vendorTransaction.findMany({ where: orgWhere(session, { OR: vendTxnOr }), select: { id: true, vendorId: true } }) : [],
  ]);

  let customerBalancesRecalculated = 0;
  let vendorBalancesRecalculated = 0;

  await prisma.$transaction(
    async (tx) => {
      if (relatedJEs.length > 0) {
        const jeIds = relatedJEs.map((e) => e.id);
        await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: jeIds } } });
        await tx.journalEntry.deleteMany({ where: { id: { in: jeIds } } });
      }

      if (relatedCustTxns.length > 0) {
        await tx.customerTransaction.deleteMany({ where: { id: { in: relatedCustTxns.map((t) => t.id) } } });
      }
      const affectedCustIds = new Set<number>([
        ...relatedCustTxns.map((t) => t.customerId).filter((id): id is number => Boolean(id)),
        ...relatedInvoices.map((i) => i.customerId).filter((id): id is number => Boolean(id)),
      ]);
      customerBalancesRecalculated = await recalculatePartyBalances(tx, session, "customer", affectedCustIds);

      if (relatedVendTxns.length > 0) {
        await tx.vendorTransaction.deleteMany({ where: { id: { in: relatedVendTxns.map((t) => t.id) } } });
      }
      const affectedVendIds = new Set<number>([
        ...relatedVendTxns.map((t) => t.vendorId).filter((id): id is number => Boolean(id)),
        ...relatedInvoices.map((i) => i.vendorId).filter((id): id is number => Boolean(id)),
      ]);
      vendorBalancesRecalculated = await recalculatePartyBalances(tx, session, "vendor", affectedVendIds);

      if (relatedInvoices.length > 0) {
        const invIds = relatedInvoices.map((i) => i.id);
        await tx.paymentAllocation.deleteMany({ where: { invoiceId: { in: invIds } } });
        await tx.debitNote.deleteMany({ where: { billId: { in: invIds } } });
        await tx.creditNote.deleteMany({ where: { invoiceId: { in: invIds } } });
        await tx.invoice.deleteMany({ where: orgWhere(session, { OR: invoiceOr }) });
      }

      await tx.shipment.delete({ where: { id: shipmentId } });
    },
    { timeout: 30000 }
  );

  return {
    success: true,
    message: `Shipment deleted successfully. ${relatedInvoices.length} related invoices, ${relatedJEs.length} journal entries, ${relatedCustTxns.length} customer transactions, and ${relatedVendTxns.length} vendor transactions were deleted. ${customerBalancesRecalculated} customer balances and ${vendorBalancesRecalculated} vendor balances were recalculated.`,
    deletedInvoices: relatedInvoices.length,
    deletedJournalEntries: relatedJEs.length,
    deletedCustomerTransactions: relatedCustTxns.length,
    deletedVendorTransactions: relatedVendTxns.length,
    balanceRecalculations: {
      customers: customerBalancesRecalculated,
      vendors: vendorBalancesRecalculated,
    },
  };
}
