import { describe, expect, it } from "vitest";
import { evaluateInactiveCustomers } from "../src/lib/customers/inactiveDetection";

describe("evaluateInactiveCustomers", () => {
  const oneYearAgo = new Date("2025-12-24T00:00:00Z");

  it("keeps a customer active if they shipped within the last year via invoice even before their anniversary", () => {
    // Classic bug reproduction: joined Dec 20, 2024; shipped Dec 10, 2025.
    // Old buggy code compared against Dec 20, 2025 (createdAt + 1yr) and wrongly marked inactive!
    const result = evaluateInactiveCustomers(
      [
        {
          id: 1,
          organizationId: 10,
          CompanyName: "Custom Boxes",
          PersonName: "Ali",
          Email: "ali@customboxes.com",
          createdAt: new Date("2024-12-20T00:00:00Z"),
          invoices: [
            {
              shipment: {
                shipmentDate: new Date("2026-11-10T00:00:00Z"),
                trackingId: "TRK-1",
              },
            },
          ],
        },
      ],
      new Map(),
      oneYearAgo
    );

    expect(result).toHaveLength(0);
  });

  it("keeps a customer active if they have a recent shipment matched by senderName within the same org", () => {
    const senderMap = new Map<string, Date>([
      ["10:custom boxes", new Date("2026-08-15T00:00:00Z")],
    ]);

    const result = evaluateInactiveCustomers(
      [
        {
          id: 2,
          organizationId: 10,
          CompanyName: "Custom Boxes",
          PersonName: "Ali",
          Email: "ali@customboxes.com",
          createdAt: new Date("2023-05-01T00:00:00Z"),
          invoices: [], // unlinked shipment
        },
      ],
      senderMap,
      oneYearAgo
    );

    expect(result).toHaveLength(0);
  });

  it("isolates senderName matching by organizationId", () => {
    const senderMap = new Map<string, Date>([
      // Shipment belongs to org 99, NOT org 10
      ["99:custom boxes", new Date("2026-12-01T00:00:00Z")],
    ]);

    const result = evaluateInactiveCustomers(
      [
        {
          id: 3,
          organizationId: 10,
          CompanyName: "Custom Boxes",
          PersonName: "Ali",
          Email: "ali@customboxes.com",
          createdAt: new Date("2023-05-01T00:00:00Z"),
          invoices: [],
        },
      ],
      senderMap,
      oneYearAgo
    );

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(3);
    expect(result[0].lastShipmentDate).toBeNull();
  });

  it("marks customer inactive if latest shipment is older than one year from today", () => {
    const oldDate = new Date("2024-06-01T00:00:00Z");
    const result = evaluateInactiveCustomers(
      [
        {
          id: 4,
          organizationId: 10,
          CompanyName: "Dormant Co",
          PersonName: "Sara",
          Email: "sara@dormant.com",
          createdAt: new Date("2022-01-01T00:00:00Z"),
          invoices: [
            {
              shipment: {
                shipmentDate: oldDate,
                trackingId: "TRK-OLD",
              },
            },
          ],
        },
      ],
      new Map(),
      oneYearAgo
    );

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(4);
    expect(result[0].lastShipmentDate?.toISOString()).toBe(oldDate.toISOString());
  });
});
