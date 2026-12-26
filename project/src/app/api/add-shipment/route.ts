import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { withUniqueRetry } from "@/lib/core/format";
import { assertPeriodOpen } from "@/lib/accounts/accountingGuards";
import { applyUnallocatedPartyCreditToInvoice } from "@/lib/accounts/invoicePayments";
import { generateInvoiceNumber } from "@/lib/server/ledger";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  assertShipmentQuota,
  buildInitialTrackingHistory,
  buildShipmentLineItems,
  computeBalanceApplication,
  createShipmentInvoicesAndLedger,
  resolveCustomerInTx,
  resolveShipmentVendorCost,
  resolveVendorInTx,
} from "@/lib/shipments/shipmentService";

export const POST = createHandler(
  { permission: "create_shipment", errorMessage: "Failed to add shipment." },
  async ({ req, session }) => {
    const quotaError = await assertShipmentQuota(session, { enforceDemoCap: true });
    if (quotaError) return quotaError;

    const requestBody = await req.json();
    const {
      trackingId, referenceNumber, shipmentDate, agency, office,
      senderName, senderAddress, recipientName, recipientAddress, destination,
      deliveryTime, deliveryStatus, shippingMode, packaging, vendor, serviceMode,
      amount, packageDescription, weight, length, width, height, weightVol,
      fixedCharge, decValue, price, discount, fuelSurcharge, insurance, customs,
      tax, declaredValue, reissue, profitPercentage, cos, cosPending, manualRate, packages,
      packageTotals, calculatedValues, totalPackages, totalWeight, totalWeightVol,
      vendorPrice,
    } = requestBody;

    const finalSenderName = senderName || requestBody.selectedSender?.Company || "";
    const finalSenderAddress = senderAddress || requestBody.selectedSender?.Address || "";
    const finalRecipientName = recipientName || requestBody.selectedRecipient?.Company || "";
    const finalRecipientAddress = recipientAddress || requestBody.selectedRecipient?.Address || "";
    const finalDestination = destination || requestBody.selectedRecipient?.Country || "";

    if (!trackingId) {
      return NextResponse.json({ error: "Tracking ID is required" }, { status: 400 });
    }
    const existingTrackingId = await prisma.shipment.findFirst({
      where: orgWhere(session, { trackingId }),
      select: { id: true },
    });
    if (existingTrackingId) {
      return NextResponse.json({ error: "Tracking ID already exists" }, { status: 400 });
    }

    if (!finalDestination || !String(finalDestination).trim()) {
      return NextResponse.json({ success: false, message: "Destination is required." }, { status: 400 });
    }
    for (const [field, value] of [
      ["senderName", finalSenderName],
      ["senderAddress", finalSenderAddress],
      ["recipientName", finalRecipientName],
      ["recipientAddress", finalRecipientAddress],
    ] as const) {
      if (!value || !String(value).trim()) {
        return NextResponse.json({ success: false, message: `${field} is required.` }, { status: 400 });
      }
    }

    const priceWithProfit = Math.round(parseFloat(price) || 0);
    const fuelSurchargeAmount = Math.round(parseFloat(fuelSurcharge) || 0);
    const discountPercentage = parseFloat(discount) || 0;
    const profitPercentageValue = parseFloat(profitPercentage) || 0;
    const originalPrice =
      profitPercentageValue > 0
        ? Math.round((priceWithProfit / (1 + profitPercentageValue / 100)) * 100) / 100
        : priceWithProfit;
    const discountAmount = Math.round((originalPrice * discountPercentage) / 100);
    const profitAmount = Math.round((originalPrice * profitPercentageValue) / 100);
    const customerTotalCost = Math.round(priceWithProfit + fuelSurchargeAmount - discountAmount);

    const shipmentDateObj = shipmentDate ? parseDateInputAsLocalDate(shipmentDate) : new Date();
    await assertPeriodOpen(session.organizationId, shipmentDateObj, "create shipment");

    const isCosPending = Boolean(cosPending);
    const parsedCos = parseFloat(cos) || Number(calculatedValues?.cos) || 0;
    const parsedVendorPrice = parseFloat(vendorPrice) || Number(calculatedValues?.vendorPrice) || 0;
    const vendorTotalCost = await resolveShipmentVendorCost(prisma, {
      organizationId: session.organizationId,
      manualRate: Boolean(manualRate),
      cosPending: isCosPending,
      cos: parsedCos,
      vendorPrice: parsedVendorPrice > 0 ? parsedVendorPrice : null,
      vendor,
      serviceMode,
      destination: finalDestination,
      packaging,
      weight: parseFloat(totalWeight) || parseFloat(weight) || 0,
      originalPrice,
      fixedCharge: parseFloat(fixedCharge) || 0,
    });

    const subtotal = calculatedValues?.subtotal
      ? Math.round(calculatedValues.subtotal)
      : originalPrice;

    const baseCustomerLines = buildShipmentLineItems({
      packages,
      baseAmount: originalPrice,
      forVendor: false,
      profitPercentage: profitPercentageValue,
      profitAmount,
    });
    const baseVendorLines = isCosPending
      ? [{ description: "Vendor Cost Pending (Update Later)", value: 0 }]
      : buildShipmentLineItems({
          packages,
          baseAmount: vendorTotalCost,
          forVendor: true,
        });

    let invoiceNumber = await generateInvoiceNumber(prisma, session.organizationId);
    const initialTrackingHistory = buildInitialTrackingHistory(shipmentDateObj);
    const debitDescription = `${finalRecipientName ? `Consignee: ${finalRecipientName} | ` : ""}Tracking: ${trackingId} | Country: ${finalDestination} | Type: ${packaging} | Weight: ${totalWeight}Kg`;

    let txResult;
    try {
      txResult = await withUniqueRetry(
        async () =>
          prisma.$transaction(
            async (tx) => {
              const [customerRec, vendorRec] = await Promise.all([
                resolveCustomerInTx(tx, session, {
                  directCustomerId: requestBody.customerId || requestBody.selectedSender?.id,
                  senderName: finalSenderName,
                }),
                resolveVendorInTx(tx, session, vendor),
              ]);

              const customerId = customerRec?.id ?? null;
              const customerBalance = customerRec?.currentBalance ?? 0;
              const vendorId = vendorRec?.id ?? null;
              const vendorBalance = vendorRec?.currentBalance ?? 0;

              const custApp = computeBalanceApplication("customer", customerBalance, customerTotalCost);
              const vendApp = isCosPending
                ? { appliedBalance: 0, remainingAmount: 0, invoiceStatus: "Pending Cost" as const }
                : computeBalanceApplication("vendor", vendorBalance, vendorTotalCost);

              const shipment = await tx.shipment.create({
                data: orgData(session, {
                  trackingId,
                  referenceNumber: referenceNumber ? referenceNumber.trim() : "",
                  invoiceNumber,
                  shipmentDate: shipmentDateObj,
                  agency,
                  office,
                  senderName: finalSenderName,
                  senderAddress: finalSenderAddress,
                  recipientName: finalRecipientName,
                  recipientAddress: finalRecipientAddress,
                  destination: finalDestination,
                  deliveryTime,
                  invoiceStatus: custApp.invoiceStatus,
                  deliveryStatus,
                  shippingMode,
                  packaging,
                  vendor,
                  serviceMode,
                  amount: parseInt(amount, 10) || 1,
                  packageDescription,
                  weight: parseFloat(weight) || 0,
                  length: parseFloat(length) || 0,
                  width: parseFloat(width) || 0,
                  height: parseFloat(height) || 0,
                  weightVol: parseFloat(weightVol) || 0,
                  fixedCharge: parseFloat(fixedCharge) || 0,
                  decValue: parseFloat(decValue) || 0,
                  price: originalPrice,
                  discount: discountPercentage,
                  fuelSurcharge: fuelSurchargeAmount,
                  insurance: parseFloat(insurance) || 0,
                  customs: parseFloat(customs) || 0,
                  tax: parseFloat(tax) || 0,
                  declaredValue: parseFloat(declaredValue) || 0,
                  reissue: parseFloat(reissue) || 0,
                  profitPercentage: profitPercentageValue,
                  cos: isCosPending ? 0 : vendorTotalCost,
                  cosPending: isCosPending,
                  totalCost: customerTotalCost,
                  subtotal,
                  manualRate: Boolean(manualRate),
                  totalPackages: parseInt(totalPackages, 10) || 0,
                  totalWeight: parseFloat(totalWeight) || 0,
                  totalWeightVol: parseFloat(totalWeightVol) || 0,
                  packages: packages ? JSON.stringify(packages) : undefined,
                  packageTotals: packageTotals ? JSON.stringify(packageTotals) : undefined,
                  calculatedValues: calculatedValues ? JSON.stringify(calculatedValues) : undefined,
                  trackingStatusHistory: initialTrackingHistory as unknown as object,
                  trackingStatus: "Picked Up",
                }) as any,
              });

              const customerLineItems =
                custApp.appliedBalance > 0
                  ? [...baseCustomerLines, { description: "Balance Applied", value: Math.round(-custApp.appliedBalance) }]
                  : baseCustomerLines;
              const vendorLineItems =
                vendApp.appliedBalance > 0
                  ? [...baseVendorLines, { description: "Balance Applied", value: Math.round(-vendApp.appliedBalance) }]
                  : baseVendorLines;

              const { customerInvoice, vendorInvoice } = await createShipmentInvoicesAndLedger(tx, session, {
                shipmentId: shipment.id,
                invoiceNumber,
                invoiceDate: shipmentDateObj,
                trackingId,
                destination: finalDestination,
                weight: parseFloat(totalWeight) || 0,
                customerId,
                vendorId,
                customerTotalCost,
                vendorTotalCost,
                customerInvoiceStatus: custApp.invoiceStatus,
                vendorInvoiceStatus: vendApp.invoiceStatus,
                customerLineItems,
                vendorLineItems,
                fscCharges: fuelSurchargeAmount,
                discount: discountAmount,
                debitDescription,
              });

              if (customerId && customerTotalCost > 0) {
                const applied = await applyUnallocatedPartyCreditToInvoice(
                  tx,
                  session.organizationId,
                  "customer",
                  customerId,
                  {
                    id: customerInvoice.id,
                    invoiceNumber: customerInvoice.invoiceNumber,
                    totalAmount: customerTotalCost,
                    shipmentId: shipment.id,
                  }
                );
                if (applied.appliedAmount > 0) {
                  customerInvoice.status = applied.status;
                }
              }
              if (!isCosPending && vendorId && vendorTotalCost > 0) {
                const applied = await applyUnallocatedPartyCreditToInvoice(
                  tx,
                  session.organizationId,
                  "vendor",
                  vendorId,
                  {
                    id: vendorInvoice.id,
                    invoiceNumber: vendorInvoice.invoiceNumber,
                    totalAmount: vendorTotalCost,
                    shipmentId: null,
                  }
                );
                if (applied.appliedAmount > 0) {
                  vendorInvoice.status = applied.status;
                }
              }

              return {
                shipment,
                customerInvoice,
                vendorInvoice,
                customerBalance,
                custApp,
                vendorBalance,
                vendApp,
              };
            },
            { timeout: 30000 }
          ),
        {
          retries: 2,
          onRetry: async () => {
            invoiceNumber = await generateInvoiceNumber(prisma, session.organizationId);
          },
        }
      );
    } catch (error: any) {
      if (error?.code === "P2002") {
        const target = Array.isArray(error?.meta?.target)
          ? error.meta.target.join(",")
          : String(error?.meta?.target || "");
        if (target.includes("trackingId")) {
          throw new HttpError(409, "Tracking ID already exists. Please enter a unique Tracking ID.");
        }
        if (target.includes("invoiceNumber")) {
          throw new HttpError(409, "Invoice number collision detected. Please try submitting again.");
        }
      }
      throw error;
    }

    return ok({
      success: true,
      message: "Shipment added successfully.",
      shipment: txResult.shipment,
      invoices: { customer: txResult.customerInvoice, vendor: txResult.vendorInvoice },
      calculation: {
        originalPrice,
        priceWithProfit,
        fuelSurcharge: fuelSurchargeAmount,
        discountPercentage,
        discountAmount,
        profitPercentage: profitPercentageValue,
        profitAmount,
        customerTotalCost,
        vendorTotalCost,
        subtotal,
        customerBalance: txResult.customerBalance,
        appliedBalance: txResult.custApp.appliedBalance,
        remainingAmount: txResult.custApp.remainingAmount,
        invoiceStatus: txResult.custApp.invoiceStatus,
        vendorBalance: txResult.vendorBalance,
        vendorAppliedBalance: txResult.vendApp.appliedBalance,
        vendorRemainingAmount: txResult.vendApp.remainingAmount,
        vendorInvoiceStatus: txResult.vendApp.invoiceStatus,
      },
      receivedData: {
        trackingId,
        invoiceNumber,
        destination: finalDestination,
        totalPackages,
        totalWeight,
        totalWeightVol,
        calculatedValues,
      },
    });
  }
);
