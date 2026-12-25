import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const DEMO_EMAIL = "demo@psswe.com";
const DEMO_PASSWORD = "DemoUser@123";
const DEMO_ORG_SLUG = "pss-demo";

type VendorTuple = [string, string, string, string, string, string, string, string, string];
type CustomerTuple = [string, string, string, string, string, string, string];
type CoaTuple = [string, string, string, string, string, string, string];
type ShipmentTuple = [
  string, string, string, string, string, string, string, string, string,
  string, number, number, number, string, number, boolean, string,
];

const DEFAULT_VENDORS: VendorTuple[] = [
  ["DHL Express", "John Smith", "contact@dhl.demo", "+49 228 1820", "Germany", "Hesse", "Frankfurt", "60313", "Frankfurt Airport"],
  ["FedEx Express", "Jane Doe", "contact@fedex.demo", "+1 800 463 3339", "USA", "TN", "Memphis", "38118", "Memphis Intl Airport"],
  ["Skynet Express", "Ali Khan", "contact@skynet.demo", "+92 21 111 759 638", "Pakistan", "Sindh", "Karachi", "75200", "Shahrah-e-Faisal"],
  ["Aramex Express", "Tariq Ali", "contact@aramex.demo", "+971 600 544000", "UAE", "Dubai", "Dubai", "00000", "Dubai Airport Free Zone"],
  ["Maersk Line", "Soren Larsen", "contact@maersk.demo", "+45 33 63 33 63", "Denmark", "Capital", "Copenhagen", "1098", "Esplanaden 50"],
  ["MSC Lines", "Gianni Aponte", "contact@msc.demo", "+41 22 703 8888", "Switzerland", "Geneva", "Geneva", "1206", "12-14 Chemin Rieu"],
  ["Saudia Cargo", "Fahad Al Saud", "contact@saudiacargo.demo", "+966 9200 03111", "Saudi Arabia", "Makkah", "Jeddah", "21231", "King Abdulaziz Intl Airport"],
  ["Turkish Cargo", "Ahmet Yilmaz", "contact@turkishcargo.demo", "+90 850 333 0777", "Turkey", "Istanbul", "Istanbul", "34283", "Istanbul Airport"],
  ["Qatar Cargo", "Hassan Al Thani", "contact@qrcargo.demo", "+974 4423 5077", "Qatar", "Doha", "Doha", "22550", "Hamad Intl Airport"],
  ["Lufthansa Cargo", "Klaus Becker", "contact@lhcargo.demo", "+49 180 6 747 100", "Germany", "Hesse", "Frankfurt", "60546", "Frankfurt Airport"],
];

const DEFAULT_CUSTOMERS: CustomerTuple[] = [
  ["Apex Global Logistics Demo", "John Doe", "john@apexlogistics.demo", "+92 300 1234567", "Pakistan", "Karachi", "Suite 404, Business Plaza, Karachi"],
  ["TechCorp Middle East FZE", "Ahmed Al-Mansoor", "ahmed@techcorp.ae", "+971 4 800 9000", "United Arab Emirates", "Dubai", "Office 12, Tech Tower, Business Bay, Dubai"],
  ["London Fashion Hub Ltd", "Sarah Jenkins", "sarah@londonfashion.uk", "+44 20 7946 0912", "United Kingdom", "London", "45 Oxford Street, London"],
  ["Gulf Electronics Trading", "Tariq Al-Zahrani", "tariq@gulfelectronics.sa", "+966 11 400 3322", "Saudi Arabia", "Riyadh", "Olaya Street, Riyadh"],
  ["Crescent Textile Mills", "Muhammad Bilal", "bilal@crescenttextile.pk", "+92 41 855 1100", "Pakistan", "Faisalabad", "Sheikhupura Road, Faisalabad"],
  ["Silk Road Import & Export", "Emre Yilmaz", "emre@silkroad.tr", "+90 212 500 4433", "Turkey", "Istanbul", "Levent Business District, Istanbul"],
  ["EuroTech Industrial Supplies", "Karl Mueller", "karl@eurotech.de", "+49 69 900 1122", "Germany", "Frankfurt", "Kaiserstrasse 88, Frankfurt"],
  ["Pacific International Freight", "Chen Wei", "chen@pacificfreight.sg", "+65 6700 8899", "Singapore", "Singapore", "Marina Bay Financial Centre, Singapore"],
  ["Atlas Trading Solutions", "David Miller", "david@atlastrading.ca", "+1 416 555 0199", "Canada", "Toronto", "100 Bay Street, Toronto"],
  ["Horizon Garment Exports", "Zubair Hashmi", "zubair@horizongarments.pk", "+92 42 357 8899", "Pakistan", "Lahore", "Gulberg III, Lahore"],
  ["Tokyo Medical Devices", "Kenji Sato", "sato@tokyomedical.jp", "+81 3 5555 1234", "Japan", "Tokyo", "Chiyoda-ku, Tokyo"],
  ["North America Cargo Corp", "Robert Davis", "robert@nacargo.us", "+1 212 555 0144", "United States", "New York", "5th Avenue, New York"],
];

const DEFAULT_COA: CoaTuple[] = [
  ["1101", "Cash & Bank Account", "Asset", "Current Asset", "Increase", "Decrease", "Main operating account"],
  ["1102", "Accounts Receivable", "Asset", "Current Asset", "Increase", "Decrease", "Customer receivables"],
  ["2101", "Accounts Payable", "Liability", "Current Liability", "Decrease", "Increase", "Vendor payables"],
  ["3101", "Owner's Equity", "Equity", "Equity", "Decrease", "Increase", "Business equity"],
  ["4101", "Logistics Services Revenue", "Revenue", "Operating Revenue", "Decrease", "Increase", "Core revenue"],
  ["5101", "Cost of Services", "Expense", "COGS", "Increase", "Decrease", "Direct costs of shipments"],
  ["5201", "Operating Expenses", "Expense", "Operating Expense", "Increase", "Decrease", "General OPEX"],
  ["5301", "Fuel & Surcharges", "Expense", "Operating Expense", "Increase", "Decrease", "Fuel and external surcharges"],
];

const DEMO_SHIPMENTS: ShipmentTuple[] = [
  ["DEMO-1001", "Apex Global Logistics Demo", "Apex Global Logistics Demo", "Suite 404, Business Plaza, Karachi", "TechCorp Middle East FZE", "Office 12, Tech Tower, Business Bay, Dubai, UAE", "Dubai UAE", "Air Express", "Skynet Express", "Delivered", 3.5, 14500, 9425, "PAID", 14500, true, "2026-05-12"],
  ["DEMO-1002", "Apex Global Logistics Demo", "Apex Global Logistics Demo", "Suite 404, Business Plaza, Karachi", "London Fashion Hub Ltd", "45 Oxford Street, London, UK", "London UK", "Air Cargo", "DHL Express", "Delivered", 12.0, 38000, 24700, "PAID", 38000, true, "2026-05-18"],
  ["DEMO-1003", "Horizon Garment Exports", "Horizon Garment Exports", "Gulberg III, Lahore", "North America Cargo Corp", "5th Avenue, New York, USA", "New York USA", "Air Express", "FedEx Express", "Delivered", 8.5, 52000, 33800, "PARTIAL", 26000, true, "2026-05-25"],
  ["DEMO-1004", "Crescent Textile Mills", "Crescent Textile Mills", "Sheikhupura Road, Faisalabad", "Gulf Electronics Trading", "Olaya Street, Riyadh, Saudi Arabia", "Riyadh SA", "Air Cargo", "Aramex Express", "In Transit", 5.0, 24000, 15600, "UNPAID", 0, false, "2026-06-05"],
  ["DEMO-1005", "Apex Global Logistics Demo", "Apex Global Logistics Demo", "Karachi Port Terminal", "Atlas Trading Solutions", "100 Bay Street, Toronto, Canada", "Toronto Canada", "Sea Freight", "Maersk Line", "In Transit", 240.0, 115000, 74750, "PAID", 115000, true, "2026-06-10"],
  ["DEMO-1006", "EuroTech Industrial Supplies", "Sialkot Surgical Goods", "Small Industrial Estate, Sialkot", "EuroTech Industrial Supplies", "Kaiserstrasse 88, Frankfurt, Germany", "Frankfurt Germany", "Air Express", "DHL Express", "Delivered", 14.2, 42500, 27625, "PAID", 42500, true, "2026-06-18"],
  ["DEMO-1007", "Crescent Textile Mills", "Crescent Textile Mills", "Faisalabad Industrial Area", "Manchester Garment Dist", "Deansgate, Manchester, UK", "Manchester UK", "Air Cargo", "FedEx Express", "In Transit", 9.0, 29800, 19370, "UNPAID", 0, false, "2026-06-22"],
  ["DEMO-1008", "TechCorp Middle East FZE", "TechCorp Middle East FZE", "Business Bay, Dubai", "Pacific International Freight", "Marina Bay Centre, Singapore", "Singapore", "Air Express", "Skynet Express", "Delivered", 4.0, 18200, 11830, "PAID", 18200, true, "2026-07-01"],
  ["DEMO-1009", "Gulf Electronics Trading", "Multan Mango Traders", "Industrial Estate, Multan", "Jeddah Fresh Market", "King Abdulaziz Road, Jeddah, Saudi Arabia", "Jeddah SA", "Air Cargo", "Saudia Cargo", "Delivered", 11.5, 31000, 20150, "PARTIAL", 15500, false, "2026-07-08"],
  ["DEMO-1010", "Pacific International Freight", "Gujranwala Utensils Co", "GT Road, Gujranwala", "Sydney Kitchenware", "George Street, Sydney, Australia", "Sydney Australia", "Sea Freight", "MSC Lines", "In Transit", 185.0, 98000, 63700, "PAID", 98000, true, "2026-07-12"],
  ["DEMO-1011", "Silk Road Import & Export", "Apex Global Logistics Demo", "I.I. Chundrigar Road, Karachi", "Silk Road Import & Export", "Levent District, Istanbul, Turkey", "Istanbul Turkey", "Air Cargo", "Turkish Cargo", "In Transit", 7.8, 27400, 17810, "PAID", 27400, true, "2026-07-18"],
  ["DEMO-1012", "Horizon Garment Exports", "Horizon Garment Exports", "Gulberg III, Lahore", "Tokyo Medical Devices", "Chiyoda-ku, Tokyo, Japan", "Tokyo Japan", "Air Express", "DHL Express", "Delivered", 6.2, 49000, 31850, "UNPAID", 0, false, "2026-07-25"],
  ["DEMO-1013", "Atlas Trading Solutions", "Peshawar Handicrafts", "University Road, Peshawar", "Doha Souq Trader", "Souq Waqif, Doha, Qatar", "Doha Qatar", "Air Cargo", "Qatar Cargo", "In Transit", 8.0, 22000, 14300, "UNPAID", 0, false, "2026-07-28"],
  ["DEMO-1014", "London Fashion Hub Ltd", "Apex Global Logistics Demo", "Karachi Cargo Complex", "Muscat Commercial Corp", "Ruwi District, Muscat, Oman", "Muscat Oman", "Air Express", "Aramex Express", "Delivered", 3.0, 16500, 10725, "PAID", 16500, true, "2026-07-30"],
  ["DEMO-1015", "North America Cargo Corp", "Rawalpindi Pharma Express", "Saddar, Rawalpindi", "Berlin Health Supplies", "Alexanderplatz, Berlin, Germany", "Berlin Germany", "Air Cargo", "Lufthansa Cargo", "Pending", 10.5, 36000, 23400, "UNPAID", 0, false, "2026-08-01"],
];

const DEMO_OPEX: Array<[string, number, string, string]> = [
  ["Utilities", 18500, "2026-06-30", "5201"],
  ["Office Rent", 45000, "2026-07-01", "5201"],
  ["Fuel Surcharge Adjustment", 6500, "2026-07-15", "5301"],
];

export async function ensureDemoAccountExists() {
  try {
    let org = await prisma.organization.findUnique({ where: { slug: DEMO_ORG_SLUG }, include: { subscription: true } });
    if (!org) {
      org = await prisma.organization.create({
        data: { name: "Demo Workspace (Shared)", slug: DEMO_ORG_SLUG, status: "active", currency: "PKR", invoicePrefix: "DEMO-", website: "https://proximasmart.com" },
        include: { subscription: true },
      });
    }

    const plan = (await prisma.plan.findFirst({ where: { code: "enterprise" } })) ?? (await prisma.plan.findFirst());
    if (plan && !org.subscription) {
      await prisma.subscription.create({
        data: { organizationId: org.id, planId: plan.id, status: "active", currentPeriodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) },
      });
    }

    const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, 10);
    const user = await prisma.user.upsert({
      where: { email: DEMO_EMAIL },
      create: { name: "Demo User", email: DEMO_EMAIL, password: hashedPassword, role: "ADMIN", status: "ACTIVE", isApproved: true, platformRole: null },
      update: { status: "ACTIVE", isApproved: true, password: hashedPassword },
    });

    await prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
      create: { organizationId: org.id, userId: user.id, role: "OWNER" },
      update: { role: "OWNER" },
    });

    const oldShipment = await prisma.shipment.findFirst({
      where: { organizationId: org.id, NOT: { trackingId: { startsWith: "DEMO-100" } }, createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    });
    if (oldShipment) await resetDemoUserEntries();
    return { user, org };
  } catch (error) {
    console.error("Error ensuring demo account exists:", error);
    throw error;
  }
}

export async function resetDemoUserEntries() {
  try {
    const org = await prisma.organization.findUnique({ where: { slug: DEMO_ORG_SLUG } });
    if (!org) return;

    await prisma.journalEntryLine.deleteMany({ where: { journalEntry: { organizationId: org.id } } });
    await Promise.all([
      prisma.journalEntry.deleteMany({ where: { organizationId: org.id } }),
      prisma.customerTransaction.deleteMany({ where: { organizationId: org.id } }),
      prisma.vendorTransaction.deleteMany({ where: { organizationId: org.id } }),
      prisma.payment.deleteMany({ where: { organizationId: org.id } }),
      prisma.invoice.deleteMany({ where: { organizationId: org.id } }),
      prisma.shipment.deleteMany({ where: { organizationId: org.id, NOT: { trackingId: { startsWith: "DEMO-10" } } } }),
      prisma.vendors.deleteMany({ where: { organizationId: org.id, NOT: { CompanyName: { in: DEFAULT_VENDORS.map((v) => v[0]) } } } }),
      prisma.customers.deleteMany({ where: { organizationId: org.id, NOT: { CompanyName: { in: DEFAULT_CUSTOMERS.map((c) => c[0]) } } } }),
    ]);

    for (const [CompanyName, PersonName, Email, Phone, Country, State, City, Zip, Address] of DEFAULT_VENDORS) {
      await prisma.vendors.upsert({
        where: { organizationId_CompanyName: { organizationId: org.id, CompanyName } },
        create: { CompanyName, PersonName, Email, Phone, Country, State, City, Zip, Address, organizationId: org.id, currentBalance: 0, creditLimit: 500000 },
        update: { currentBalance: 0 },
      });
    }
    for (const [CompanyName, PersonName, Email, Phone, Country, City, Address] of DEFAULT_CUSTOMERS) {
      await prisma.customers.upsert({
        where: { organizationId_CompanyName: { organizationId: org.id, CompanyName } },
        create: { CompanyName, PersonName, Email, Phone, Country, City, Address, organizationId: org.id, DocumentType: "NTN", DocumentNumber: "1234567-8", State: "Capital", Zip: "10000", ActiveStatus: "Active", FilePath: "", currentBalance: 0, creditLimit: 500000 },
        update: { currentBalance: 0 },
      });
    }
    for (const [code, accountName, category, type, debitRule, creditRule, description] of DEFAULT_COA) {
      await prisma.chartOfAccount.upsert({
        where: { organizationId_code: { organizationId: org.id, code } },
        create: { code, accountName, category, type, debitRule, creditRule, description, organizationId: org.id },
        update: { accountName },
      });
    }

    const [coaList, customersCache, vendorsCache] = await Promise.all([
      prisma.chartOfAccount.findMany({ where: { organizationId: org.id } }),
      prisma.customers.findMany({ where: { organizationId: org.id } }),
      prisma.vendors.findMany({ where: { organizationId: org.id } }),
    ]);

    const acctId = (code: string) => {
      const id = coaList.find((a) => a.code === code)?.id;
      if (!id) throw new Error(`Account ${code} not found`);
      return id;
    };
    const seq = (prefix: string) => { let n = 1; return () => `${prefix}-${String(n++).padStart(3, "0")}`; };
    const [nextJe, nextCt, nextVt, nextPay, nextVPay] = ["DEMO-JE", "DEMO-CT", "DEMO-VT", "DEMO-PAY", "DEMO-VPAY"].map(seq);

    const postJe = (date: Date, description: string, reference: string, amount: number, drCode: string, drDesc: string, crCode: string, crDesc: string) =>
      prisma.journalEntry.create({
        data: {
          organizationId: org.id, entryNumber: nextJe(), date, description, reference, totalDebit: amount, totalCredit: amount, isPosted: true, postedAt: new Date(),
          lines: { create: [{ accountId: acctId(drCode), debitAmount: amount, description: drDesc }, { accountId: acctId(crCode), creditAmount: amount, description: crDesc }] },
        },
      });

    for (const [idx, row] of DEMO_SHIPMENTS.entries()) {
      const [trackingId, custName, senderName, senderAddress, recipientName, recipientAddress, destination, shippingMode, vendor, deliveryStatus, weight, totalCost, cos, invoiceStatus, paidByCustomer, vendorPaid, shipDateStr] = row;
      try {
        const shipDate = new Date(shipDateStr);
        const shipment = await prisma.shipment.upsert({
          where: { organizationId_trackingId: { organizationId: org.id, trackingId } },
          create: {
            organizationId: org.id, trackingId, invoiceNumber: trackingId, referenceNumber: `REF-889${String(idx + 1).padStart(2, "0")}`,
            senderName, senderAddress, recipientName, recipientAddress, destination, deliveryStatus, shippingMode, vendor, weight,
            totalCost, subtotal: totalCost, price: totalCost, cos, shipmentDate: shipDate, packageDescription: "General Cargo Logistics", trackingStatus: "Dispatched", amount: 1,
          },
          update: { totalCost, cos, shipmentDate: shipDate },
        });
        const cust = customersCache.find((c) => c.CompanyName === custName);
        const vend = vendorsCache.find((v) => v.CompanyName === vendor);
        if (!cust || !vend) throw new Error(`Missing party for ${trackingId}`);

        const vendorInv = `DEMO-V-${trackingId.split("-")[1]}`;
        await Promise.all([
          prisma.invoice.create({ data: { organizationId: org.id, invoiceNumber: trackingId, invoiceDate: shipDate, destination, weight, profile: "Customer", lineItems: [{ description: "Freight Charges", amount: totalCost }], customerId: cust.id, shipmentId: shipment.id, status: invoiceStatus, totalAmount: totalCost, currency: "PKR" } }),
          prisma.invoice.create({ data: { organizationId: org.id, invoiceNumber: vendorInv, invoiceDate: shipDate, destination, weight, profile: "Vendor", lineItems: [{ description: "Carrier Cost", amount: cos }], vendorId: vend.id, shipmentId: shipment.id, status: vendorPaid ? "PAID" : "UNPAID", totalAmount: cos, currency: "PKR" } }),
        ]);

        const prevCust = cust.currentBalance; cust.currentBalance -= totalCost;
        const prevVend = vend.currentBalance; vend.currentBalance += cos;
        await prisma.customerTransaction.create({ data: { organizationId: org.id, customerId: cust.id, type: "DEBIT", amount: totalCost, description: `Invoice ${trackingId}`, reference: nextCt(), invoice: trackingId, previousBalance: prevCust, newBalance: cust.currentBalance } });
        await prisma.vendorTransaction.create({ data: { organizationId: org.id, vendorId: vend.id, type: "DEBIT", amount: cos, description: `Bill ${vendorInv}`, reference: nextVt(), invoice: vendorInv, previousBalance: prevVend, newBalance: vend.currentBalance } });
        await postJe(shipDate, `Sales Revenue for ${trackingId}`, trackingId, totalCost, "1102", "Accounts Receivable", "4101", "Revenue");
        await postJe(shipDate, `Cost of Sales for ${vendorInv}`, vendorInv, cos, "5101", "Cost of Services", "2101", "Accounts Payable");

        if (paidByCustomer > 0) {
          const pRef = nextPay();
          const pcb = cust.currentBalance; cust.currentBalance += paidByCustomer;
          await prisma.payment.create({ data: { organizationId: org.id, transactionType: "INCOME", category: "Freight Charge", date: shipDate, amount: paidByCustomer, fromPartyType: "CUSTOMER", fromCustomerId: cust.id, fromCustomer: cust.CompanyName, toPartyType: "US", toVendor: "Us", mode: "BANK_TRANSFER", reference: pRef, invoice: trackingId, description: `Payment for ${trackingId}` } });
          await prisma.customerTransaction.create({ data: { organizationId: org.id, customerId: cust.id, type: "CREDIT", amount: paidByCustomer, description: `Payment Recv ${pRef}`, reference: nextCt(), invoice: trackingId, previousBalance: pcb, newBalance: cust.currentBalance } });
          await postJe(shipDate, `Payment received for ${trackingId}`, pRef, paidByCustomer, "1101", "Cash/Bank", "1102", "Accounts Receivable");
        }
        if (vendorPaid) {
          const vpRef = nextVPay();
          const pvb = vend.currentBalance; vend.currentBalance -= cos;
          await prisma.payment.create({ data: { organizationId: org.id, transactionType: "EXPENSE", category: "Freight Carrier", date: shipDate, amount: cos, fromPartyType: "US", fromCustomer: "Us", toPartyType: "VENDOR", toVendorId: vend.id, toVendor: vend.CompanyName, mode: "BANK_TRANSFER", reference: vpRef, invoice: vendorInv, description: `Settlement for ${vendorInv}` } });
          await prisma.vendorTransaction.create({ data: { organizationId: org.id, vendorId: vend.id, type: "CREDIT", amount: cos, description: `Payment Sent ${vpRef}`, reference: nextVt(), invoice: vendorInv, previousBalance: pvb, newBalance: vend.currentBalance } });
          await postJe(shipDate, `Vendor payment for ${vendorInv}`, vpRef, cos, "2101", "Accounts Payable", "1101", "Cash/Bank");
        }
      } catch (err) {
        console.error(`Error processing shipment ${trackingId}:`, err);
      }
    }

    for (const [idx, [desc, amt, dateStr, acct]] of DEMO_OPEX.entries()) {
      try {
        const oRef = `DEMO-OPEX-00${idx + 1}`;
        const date = new Date(dateStr);
        await prisma.payment.create({ data: { organizationId: org.id, transactionType: "EXPENSE", category: "Operating Expense", date, amount: amt, fromPartyType: "US", fromCustomer: "Us", toPartyType: "US", toVendor: "Us", mode: "BANK_TRANSFER", reference: oRef, description: desc } });
        await postJe(date, desc, oRef, amt, acct, desc, "1101", "Cash/Bank");
      } catch (err) {
        console.error(`Error processing OPEX ${desc}:`, err);
      }
    }

    await Promise.all([
      ...customersCache.map((c) => prisma.customers.update({ where: { id: c.id }, data: { currentBalance: c.currentBalance } })),
      ...vendorsCache.map((v) => prisma.vendors.update({ where: { id: v.id }, data: { currentBalance: v.currentBalance } })),
    ]);
  } catch (error) {
    console.error("Error resetting demo account entries:", error);
  }
}
