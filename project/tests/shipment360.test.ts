import { describe, expect, it } from "vitest";
import {
  buildMilestones,
  buildShipment360Analytics,
  computeBenchmark,
  parsePackages,
  parseTrackingHistory,
} from "../src/lib/shipments/shipment360";

describe("parsePackages", () => {
  it("falls back to shipment scalar dimensions when packages JSON is empty", () => {
    const pkgs = parsePackages(null, {
      description: "Garments",
      quantity: 2,
      weight: 10,
      length: 50,
      width: 40,
      height: 30,
      declaredValue: 15000,
    });
    expect(pkgs).toHaveLength(1);
    expect(pkgs[0].volWeight).toBe(12); // (50*40*30)/5000
    expect(pkgs[0].cbm).toBe(0.06);
  });

  it("parses JSON string multi-package arrays", () => {
    const pkgs = parsePackages(
      JSON.stringify([
        { description: "Box A", amount: 2, weight: 5, length: 20, width: 20, height: 20 },
        { description: "Box B", amount: 1, weight: 8, length: 30, width: 30, height: 20 },
      ]),
      { description: null, quantity: 1, weight: 0, length: 0, width: 0, height: 0, declaredValue: 0 }
    );
    expect(pkgs).toHaveLength(2);
    expect(pkgs[0].quantity).toBe(2);
    expect(pkgs[1].weight).toBe(8);
  });
});

describe("buildMilestones", () => {
  it("computes completed/current/pending states and dwell hours", () => {
    const history = parseTrackingHistory([
      { status: "Booked", timestamp: "2026-12-01T00:00:00Z", location: "Lahore" },
      { status: "Picked Up", timestamp: "2026-12-01T12:00:00Z", location: "Lahore" },
      { status: "In Transit", timestamp: "2026-12-02T12:00:00Z", location: "Dubai" },
    ]);
    const steps = buildMilestones("In Transit", history, "2026-12-01T00:00:00Z");
    expect(steps[0].state).toBe("completed");
    expect(steps[1].dwellHoursFromPrev).toBe(12);
    expect(steps[2].state).toBe("current");
    expect(steps[2].dwellHoursFromPrev).toBe(24);
    expect(steps[5].state).toBe("pending");
  });
});

describe("computeBenchmark", () => {
  it("averages cost, weight, rev/kg, and margin across peer shipments", () => {
    const b = computeBenchmark("UK Lane", [
      {
        id: 2,
        trackingId: "T2",
        invoiceNumber: "600002",
        senderName: "A",
        recipientName: "B",
        destination: "GB",
        vendor: "DHL",
        serviceMode: "Express",
        weight: 10,
        totalWeight: 10,
        totalCost: 20000,
        cos: 15000,
        deliveryStatus: "Delivered",
        trackingStatus: "Delivered",
        invoiceStatus: "Paid",
        trackingStatusHistory: [
          { status: "Delivered", timestamp: "2026-12-05T00:00:00Z" },
        ],
        shipmentDate: "2026-12-01T00:00:00Z",
      },
    ]);
    expect(b.sampleSize).toBe(1);
    expect(b.avgRevPerKg).toBe(2000);
    expect(b.avgMarginPct).toBe(25);
    expect(b.avgTransitDays).toBe(4);
  });
});

describe("buildShipment360Analytics", () => {
  const now = new Date("2026-12-20T00:00:00Z");

  it("computes unit economics, volumetric billing flag, health score, and peer deltas", () => {
    const res = buildShipment360Analytics({
      shipment: {
        id: 1,
        trackingId: "TRK-999",
        invoiceNumber: "600100",
        referenceNumber: "REF-9",
        agency: "HQ",
        office: "LHR",
        senderName: "Acme Exports",
        senderAddress: "Lahore",
        recipientName: "London Buyer",
        recipientAddress: "London",
        destination: "GB",
        deliveryTime: "3-5 days",
        invoiceStatus: "Paid",
        deliveryStatus: "Delivered",
        trackingStatus: "Delivered",
        trackingStatusHistory: [
          { status: "Booked", timestamp: "2026-12-01T00:00:00Z" },
          { status: "Delivered", timestamp: "2026-12-04T00:00:00Z" },
        ],
        shippingMode: "Air",
        packaging: "Box",
        vendor: "DHL",
        serviceMode: "Express",
        amount: 1,
        packageDescription: "Textiles",
        weight: 10,
        length: 50,
        width: 40,
        height: 30,
        weightVol: 12,
        fixedCharge: 1000,
        decValue: 60000,
        price: 25000,
        discount: 0,
        fuelSurcharge: 4000,
        insurance: 0,
        customs: 0,
        tax: 0,
        declaredValue: 60000,
        reissue: 0,
        profitPercentage: 20,
        cos: 21000,
        totalCost: 30000,
        subtotal: 30000,
        manualRate: false,
        totalPackages: 1,
        totalWeight: 10,
        totalWeightVol: 12,
        shipmentDate: "2026-12-01T00:00:00Z",
        packages: null,
        createdAt: "2026-12-01T00:00:00Z",
      },
      currency: "PKR",
      invoices: [
        {
          id: 11,
          invoiceNumber: "600100",
          invoiceDate: "2026-12-01T00:00:00Z",
          profile: "Customer",
          status: "Paid",
          totalAmount: 30000,
          currency: "PKR",
          customerId: 7,
          vendorId: null,
          allocations: [{ amount: 30000, paymentId: 5 }],
        },
      ],
      payments: [
        {
          id: 5,
          transactionType: "INCOME",
          date: "2026-12-03T00:00:00Z",
          amount: 30000,
          mode: "BANK_TRANSFER",
          reference: "PAY-5",
          invoice: "600100",
          description: "Paid",
          allocations: [{ invoiceId: 11, amount: 30000 }],
        },
      ],
      notes: [],
      lanePeers: [
        {
          id: 2,
          trackingId: "TRK-998",
          invoiceNumber: "600090",
          senderName: "Other Co",
          recipientName: "Buyer 2",
          destination: "GB",
          vendor: "DHL",
          serviceMode: "Express",
          weight: 10,
          totalWeight: 10,
          totalCost: 20000,
          cos: 16000,
          deliveryStatus: "Delivered",
          trackingStatus: "Delivered",
          invoiceStatus: "Paid",
          trackingStatusHistory: [],
          shipmentDate: "2026-11-15T00:00:00Z",
        },
      ],
      customerPeers: [],
      vendorPeers: [],
      now,
    });

    expect(res.kpis.revenue).toBe(30000);
    expect(res.kpis.vendorCost).toBe(21000);
    expect(res.kpis.grossProfit).toBe(9000);
    expect(res.kpis.grossMarginPct).toBe(30);
    expect(res.kpis.chargeableWeightKg).toBe(12);
    expect(res.kpis.isVolumetricBilled).toBe(true);
    expect(res.kpis.revPerKg).toBe(2500);
    expect(res.kpis.transitDays).toBe(3);
    expect(res.health.score).toBeGreaterThanOrEqual(82);
    expect(res.insights.some((i) => i.id === "volumetric-weight")).toBe(true);
    expect(res.insights.some((i) => i.id === "uninsured-high-value")).toBe(true);
  });

  it("uses package physical weight for actualWeightKg even when shipment.totalWeight holds chargeable weight", () => {
    const res = buildShipment360Analytics({
      shipment: {
        id: 4284,
        trackingId: "1903697633",
        invoiceNumber: "619207",
        referenceNumber: "REF-4284",
        agency: null,
        office: null,
        senderName: "We Custom Boxes",
        senderAddress: "",
        recipientName: "Rosewood Miramar",
        recipientAddress: "",
        destination: "US",
        deliveryTime: null,
        invoiceStatus: "Unpaid",
        deliveryStatus: "Picked Up",
        trackingStatus: "Picked Up",
        trackingStatusHistory: [],
        shippingMode: "Air",
        packaging: "Box",
        vendor: "Movers Group",
        serviceMode: "DHL_PK",
        amount: 1,
        packageDescription: "Printed Material",
        weight: 10,
        length: 30,
        width: 41,
        height: 45,
        weightVol: 11.5,
        fixedCharge: 0,
        decValue: 30,
        price: 65000,
        discount: 0,
        fuelSurcharge: 0,
        insurance: 0,
        customs: 0,
        tax: 0,
        declaredValue: 30,
        reissue: 0,
        profitPercentage: 0,
        cos: 62000,
        totalCost: 65000,
        subtotal: 65000,
        manualRate: true,
        totalPackages: 1,
        totalWeight: 11.5, // chargeable weight saved by add-shipment
        totalWeightVol: 11.5,
        shipmentDate: "2026-12-23T00:00:00Z",
        packages: [
          {
            description: "Printed Material",
            amount: 1,
            weight: 10,
            length: 30,
            width: 41,
            height: 45,
            weightVol: 11.5,
            decValue: 30,
          },
        ],
        createdAt: "2026-12-23T00:00:00Z",
      },
      currency: "PKR",
      invoices: [],
      payments: [],
      notes: [],
      lanePeers: [],
      customerPeers: [],
      vendorPeers: [],
      now,
    });

    expect(res.kpis.actualWeightKg).toBe(10);
    expect(res.kpis.volumetricWeightKg).toBe(11.5);
    expect(res.kpis.chargeableWeightKg).toBe(11.5);
    expect(res.kpis.isVolumetricBilled).toBe(true);
    expect(res.kpis.densityLabel).toBe("Volumetric-Heavy");
  });
});
