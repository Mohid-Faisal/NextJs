import { NextResponse } from "next/server";
import { Country } from "country-state-city";
import { parseWorkbook, getFirstWorksheet, sheetToMatrix } from "@/lib/excel";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import {
  buildShipmentDebitTransactionLineDescription,
  getColumnIndex,
  parseAmount,
  parseFlexibleDate,
} from "@/lib/core/format";
import { generateInvoiceNumber } from "@/lib/server/ledger";
import {
  assertShipmentQuota,
  buildInitialTrackingHistory,
  computeBalanceApplication,
  createShipmentInvoicesAndLedger,
} from "@/lib/shipments/shipmentService";

const ALLOWED_EXCEL_TYPES = [
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

const REQUIRED_COLUMNS = [
  "date", "tracking", "sender", "receiver", "country", "vendor", "serviceMode", "price",
] as const;

export const POST = createHandler(
  { permission: "create_shipment", errorMessage: "Failed to process bulk upload" },
  async ({ req, session }) => {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ success: false, message: "File is required" }, { status: 400 });
    }
    if (!ALLOWED_EXCEL_TYPES.includes(file.type)) {
      return NextResponse.json(
        { success: false, message: "Invalid file type. Please upload an Excel file." },
        { status: 400 }
      );
    }

    const workbook = await parseWorkbook(Buffer.from(await file.arrayBuffer()));
    const sheet = getFirstWorksheet(workbook);
    const raw: unknown[][] = sheet ? sheetToMatrix(sheet) : [];
    const headers = (raw[0] || []).map((c) => String(c ?? ""));

    const col = {
      date: getColumnIndex(headers, "date", ["shipment date"]),
      reference: getColumnIndex(headers, "reference", ["ref", "reference number", "referencenumber"]),
      tracking: getColumnIndex(headers, "tracking", ["tracking id", "trackingid"]),
      sender: getColumnIndex(headers, "sender", ["sender name", "sendername"]),
      receiver: getColumnIndex(headers, "receiver", ["recipient", "receiver name", "receivername"]),
      country: getColumnIndex(headers, "country", ["destination", "dest"]),
      shippingMode: getColumnIndex(headers, "shipping mode", ["shippingmode", "mode"]),
      type: getColumnIndex(headers, "type", ["packaging", "doc type", "doctype"]),
      vendor: getColumnIndex(headers, "vendor", ["vendor name", "vendorname"]),
      serviceMode: getColumnIndex(headers, "service mode", ["servicemode", "service"]),
      status: getColumnIndex(headers, "status", ["delivery status", "deliverystatus"]),
      pcs: getColumnIndex(headers, "pcs", ["pieces", "amount", "qty", "quantity"]),
      description: getColumnIndex(headers, "description", ["desc", "package description", "packagedescription"]),
      weight: getColumnIndex(headers, "weigl", ["weight", "weigh"]),
      vendorWeight: getColumnIndex(headers, "vendor weigl", ["vendor weight", "vendorweight"]),
      price: getColumnIndex(headers, "price", ["total", "total price", "totalprice"]),
      cos: getColumnIndex(headers, "cos", ["cost of service", "costofservice", "cost"]),
    };

    const missing = REQUIRED_COLUMNS.filter((k) => col[k] === -1);
    if (missing.length > 0) {
      return NextResponse.json(
        { success: false, message: `Missing required columns: ${missing.join(", ")}` },
        { status: 400 }
      );
    }

    const allCountries = Country.getAllCountries();
    const countryByLower = new Map(allCountries.map((c) => [c.name.toLowerCase(), c.isoCode]));
    const shipmentsData: Array<{
      trackingId: string; referenceNumber: string; senderName: string; receiverName: string;
      countryCode: string; shippingMode: string; type: string; vendorName: string;
      serviceMode: string; status: string; pcs: number; description: string;
      weight: number; vendorWeight: number; price: number; cos: number; shipmentDate: Date;
    }> = [];
    const parseErrors: string[] = [];

    for (let i = 1; i < raw.length; i++) {
      const row = raw[i];
      if (!row || row.every((c) => c === null || c === undefined || c === "")) continue;
      try {
        const cell = (idx: number, fallback = "") => (idx !== -1 ? String(row[idx] ?? fallback).trim() : fallback);
        const trackingId = cell(col.tracking);
        const senderName = cell(col.sender);
        const receiverName = cell(col.receiver);
        const countryName = cell(col.country);
        const vendorName = cell(col.vendor);
        const serviceMode = cell(col.serviceMode);

        if (!trackingId || !senderName || !receiverName || !countryName || !vendorName || !serviceMode) {
          parseErrors.push(`Row ${i + 1}: Missing required fields`);
          continue;
        }

        const shipmentDate = parseFlexibleDate(row[col.date]);
        if (!shipmentDate) {
          parseErrors.push(`Row ${i + 1}: Invalid date format - ${row[col.date]}`);
          continue;
        }

        const weight = parseFloat(cell(col.weight, "0")) || 0;
        const vendorWeight = parseFloat(cell(col.vendorWeight, String(weight))) || weight;
        shipmentsData.push({
          trackingId,
          referenceNumber: cell(col.reference),
          senderName,
          receiverName,
          countryCode: countryByLower.get(countryName.toLowerCase()) ?? countryName,
          shippingMode: cell(col.shippingMode, "Courier") || "Courier",
          type: cell(col.type, "Document") || "Document",
          vendorName,
          serviceMode,
          status: cell(col.status, "Pending") || "Pending",
          pcs: parseFloat(cell(col.pcs, "1")) || 1,
          description: cell(col.description),
          weight,
          vendorWeight,
          price: parseAmount(row[col.price]) ?? 0,
          cos: parseAmount(row[col.cos]) ?? 0,
          shipmentDate,
        });
      } catch (err: any) {
        parseErrors.push(`Row ${i + 1}: ${err?.message || "Error parsing row"}`);
      }
    }

    if (shipmentsData.length === 0) {
      return NextResponse.json(
        { success: false, message: "No valid shipment data found in Excel file.", errors: parseErrors },
        { status: 400 }
      );
    }

    const quotaError = await assertShipmentQuota(session, { batchSize: shipmentsData.length });
    if (quotaError) return quotaError;

    const [allCustomers, allRecipients, allVendors] = await Promise.all([
      prisma.customers.findMany({ where: orgWhere(session), select: { id: true, CompanyName: true, currentBalance: true } }),
      prisma.recipients.findMany({ where: orgWhere(session), select: { id: true, CompanyName: true } }),
      prisma.vendors.findMany({ where: orgWhere(session), select: { id: true, CompanyName: true, currentBalance: true } }),
    ]);

    const customerMap = new Map(allCustomers.map((c) => [c.CompanyName.trim().toLowerCase(), c]));
    const recipientMap = new Map(allRecipients.map((r) => [r.CompanyName.trim().toLowerCase(), r]));
    const vendorMap = new Map(allVendors.map((v) => [v.CompanyName.trim().toLowerCase(), v]));

    const results = { success: 0, failed: 0, skipped: 0, errors: [] as string[] };

    for (const s of shipmentsData) {
      try {
        const dup = await prisma.shipment.findFirst({
          where: orgWhere(session, { trackingId: s.trackingId }),
          select: { id: true },
        });
        if (dup) {
          results.skipped++;
          results.errors.push(`Tracking ID ${s.trackingId} already exists`);
          continue;
        }

        const custKey = s.senderName.toLowerCase();
        let customer = customerMap.get(custKey);
        if (!customer) {
          const maxCust = await prisma.customers.findFirst({ orderBy: { id: "desc" }, select: { id: true } });
          const baseData = orgData(session, {
            CompanyName: s.senderName, PersonName: s.senderName,
            Email: "", Phone: "", DocumentType: "", DocumentNumber: "",
            Country: "Pakistan", State: "", City: "", Zip: "", Address: "",
            ActiveStatus: "Active", FilePath: "", currentBalance: 0,
          });
          try {
            customer = await prisma.customers.create({
              data: { id: maxCust ? maxCust.id + 1 : 1000, ...baseData },
              select: { id: true, CompanyName: true, currentBalance: true },
            });
          } catch (err: any) {
            if (err?.code !== "P2002") throw err;
            customer = await prisma.customers.create({
              data: baseData,
              select: { id: true, CompanyName: true, currentBalance: true },
            });
          }
          customerMap.set(custKey, customer);
        }

        const recKey = s.receiverName.toLowerCase();
        if (!recipientMap.has(recKey)) {
          const recipient = await prisma.recipients.create({
            data: orgData(session, {
              CompanyName: s.receiverName, PersonName: s.receiverName,
              Email: "", Phone: "", Country: s.countryCode, State: "", City: "", Zip: "", Address: "",
            }),
            select: { id: true, CompanyName: true },
          });
          recipientMap.set(recKey, recipient);
        }

        const vendKey = s.vendorName.toLowerCase();
        let vendor = vendorMap.get(vendKey);
        if (!vendor) {
          vendor = await prisma.vendors.create({
            data: orgData(session, {
              CompanyName: s.vendorName, PersonName: s.vendorName,
              Email: "", Phone: "", Country: "Pakistan", State: "", City: "", Zip: "", Address: "",
              currentBalance: 0,
            }),
            select: { id: true, CompanyName: true, currentBalance: true },
          });
          vendorMap.set(vendKey, vendor);
        }

        const invoiceNumber = await generateInvoiceNumber(prisma, session.organizationId);
        const customerTotalCost = Math.round(s.price);
        const vendorTotalCost = s.cos > 0 ? Math.round(s.cos) : Math.round(s.price * 0.8);
        const packagesArray = [{
          id: "1", amount: s.pcs, packageDescription: s.description || "Shipping Service",
          weight: s.weight, length: 0, width: 0, height: 0, weightVol: s.weight,
          fixedCharge: 0, decValue: 0, vendorWeight: s.vendorWeight || s.weight, remarks: "",
        }];
        const packageTotalsObj = { amount: s.pcs, weight: s.weight, weightVol: s.weight, fixedCharge: 0, decValue: 0 };

        await prisma.$transaction(
          async (tx) => {
            const shipment = await tx.shipment.create({
              data: orgData(session, {
                trackingId: s.trackingId,
                invoiceNumber,
                referenceNumber: s.referenceNumber || "",
                shipmentDate: s.shipmentDate,
                agency: "PSS",
                office: "LHE",
                senderName: s.senderName,
                senderAddress: s.senderName,
                recipientName: s.receiverName,
                recipientAddress: s.receiverName,
                destination: s.countryCode,
                deliveryStatus: s.status,
                shippingMode: s.shippingMode,
                packaging: s.type,
                vendor: s.vendorName,
                serviceMode: s.serviceMode,
                amount: s.pcs,
                packageDescription: s.description,
                weight: s.weight,
                weightVol: s.weight,
                price: s.price,
                cos: s.cos || 0,
                totalCost: customerTotalCost,
                subtotal: s.price,
                invoiceStatus: "Unpaid",
                totalPackages: s.pcs,
                totalWeight: s.weight,
                totalWeightVol: s.weight,
                manualRate: s.cos > 0,
                packages: JSON.stringify(packagesArray),
                packageTotals: JSON.stringify(packageTotalsObj),
                trackingStatusHistory: buildInitialTrackingHistory(s.shipmentDate) as unknown as object,
                trackingStatus: "Picked Up",
              }) as any,
            });

            const [freshCust, freshVend] = await Promise.all([
              tx.customers.findUnique({ where: { id: customer.id }, select: { currentBalance: true } }),
              tx.vendors.findUnique({ where: { id: vendor.id }, select: { currentBalance: true } }),
            ]);
            const custApp = computeBalanceApplication(
              "customer",
              Number(freshCust?.currentBalance ?? customer.currentBalance) || 0,
              customerTotalCost
            );
            const vendApp = computeBalanceApplication(
              "vendor",
              Number(freshVend?.currentBalance ?? vendor.currentBalance) || 0,
              vendorTotalCost
            );

            await createShipmentInvoicesAndLedger(tx, session, {
              shipmentId: shipment.id,
              invoiceNumber,
              invoiceDate: s.shipmentDate,
              trackingId: s.trackingId,
              destination: s.countryCode,
              weight: s.weight,
              customerId: customer.id,
              vendorId: vendor.id,
              customerTotalCost,
              vendorTotalCost,
              customerInvoiceStatus: custApp.invoiceStatus,
              vendorInvoiceStatus: vendApp.invoiceStatus,
              customerLineItems: [{ description: s.description || "Shipping Service", value: Math.round(s.price) }],
              vendorLineItems: [{ description: "Vendor Service", value: vendorTotalCost }],
              fscCharges: 0,
              discount: 0,
              vendorDiscount: 0,
              vendorDisclaimer: "Vendor invoice",
              debitDescription: buildShipmentDebitTransactionLineDescription(
                s.trackingId, s.countryCode, s.type, s.weight
              ),
            });
          },
          { timeout: 30000 }
        );

        results.success++;
      } catch (err: any) {
        results.failed++;
        results.errors.push(`Tracking ${s.trackingId}: ${err?.message || "Unknown error"}`);
      }
    }

    return ok({
      success: true,
      message: `Processed ${results.success} shipments successfully. ${results.failed} failed, ${results.skipped} skipped.`,
      results: { ...results, errors: results.errors.slice(0, 50) },
    });
  }
);
