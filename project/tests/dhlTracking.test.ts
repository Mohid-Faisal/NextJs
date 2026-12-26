import { describe, expect, it } from "vitest";
import {
  fetchDhlTracking,
  isDhlShipment,
  mapDhlEventToStage,
  maskSecret,
  mergeDhlEventsIntoHistory,
} from "@/lib/carriers/dhlTracking";

describe("maskSecret", () => {
  it("masks API keys safely", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("short")).toBe("••••");
    expect(maskSecret("abcdefgh12345678")).toBe("abcd••••5678");
  });
});

describe("isDhlShipment", () => {
  it("detects DHL across serviceMode, vendor, shippingMode, and agency", () => {
    expect(isDhlShipment({ serviceMode: "DHL_LHE" })).toBe(true);
    expect(isDhlShipment({ vendor: "DHL Express Pakistan" })).toBe(true);
    expect(isDhlShipment({ shippingMode: "Air", serviceMode: "UPS" })).toBe(false);
    expect(isDhlShipment({ vendor: "FedEx", serviceMode: "FEDEX_DXB" })).toBe(false);
  });
});

describe("mapDhlEventToStage", () => {
  it("maps DHL Unified status codes and descriptions to app stages", () => {
    expect(mapDhlEventToStage("pre-transit", "Shipment information received")).toBe("Booked");
    expect(mapDhlEventToStage("transit", "Shipment picked up")).toBe("Picked Up");
    expect(mapDhlEventToStage("transit", "Departed facility in BAHRAIN")).toBe("In Transit");
    expect(mapDhlEventToStage("transit", "Arrived at DHL Delivery Facility LONDON")).toBe("Arrived at Destination");
    expect(mapDhlEventToStage("transit", "With delivery courier")).toBe("Out for Delivery");
    expect(mapDhlEventToStage("delivered", "Delivered - Signed for by JOHN")).toBe("Delivered");
  });
});

describe("mergeDhlEventsIntoHistory", () => {
  it("appends only new events, keeps manual entries, deduplicates on re-sync, and sorts chronologically", () => {
    const existing = [
      { status: "Booked", timestamp: "2026-12-20T08:00:00.000Z", location: "Lahore, PK", description: "Manual booking" },
    ];
    const dhlEvents = [
      { status: "In Transit", timestamp: "2026-12-22T10:30:00.000Z", location: "Dubai, AE", description: "Departed hub" },
      { status: "Picked Up", timestamp: "2026-12-20T14:15:00.000Z", location: "Lahore, PK", description: "Picked up" },
    ];

    const first = mergeDhlEventsIntoHistory(existing, dhlEvents);
    expect(first.addedCount).toBe(2);
    expect(first.latestStatus).toBe("In Transit");
    expect(first.merged.map((e) => e.status)).toEqual(["Booked", "Picked Up", "In Transit"]);

    const second = mergeDhlEventsIntoHistory(first.merged, dhlEvents);
    expect(second.addedCount).toBe(0);
    expect(second.merged.length).toBe(3);
  });
});

describe("fetchDhlTracking", () => {
  it("parses a 200 DHL Unified API response into sorted milestones", async () => {
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          shipments: [
            {
              id: "1234567890",
              service: "express",
              status: { statusCode: "delivered", description: "Delivered" },
              events: [
                {
                  timestamp: "2026-12-24T12:00:00Z",
                  statusCode: "delivered",
                  description: "Delivered - Signed",
                  location: { address: { addressLocality: "London", countryCode: "GB" } },
                },
                {
                  timestamp: "2026-12-20T09:00:00Z",
                  statusCode: "pre-transit",
                  description: "Shipment information received",
                  location: { address: { addressLocality: "Lahore", countryCode: "PK" } },
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const res = await fetchDhlTracking("1234567890", "dummy-test-key", mockFetch as typeof fetch);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.service).toBe("express");
      expect(res.events.map((e) => e.status)).toEqual(["Booked", "Delivered"]);
      expect(res.events[1].location).toBe("London, GB");
    }
  });

  it("returns actionable error guidance on 401/403, 404, and 429", async () => {
    const authRes = await fetchDhlTracking(
      "123",
      "dummy-key",
      (async () => new Response("{}", { status: 401 })) as typeof fetch
    );
    expect(authRes.ok).toBe(false);
    if (!authRes.ok) {
      expect(authRes.code).toBe("DHL_AUTH_ERROR");
      expect(authRes.error).toContain("Shipment Tracking - Unified");
    }

    const notFoundRes = await fetchDhlTracking(
      "123",
      "dummy-key",
      (async () => new Response("{}", { status: 404 })) as typeof fetch
    );
    expect(notFoundRes.ok).toBe(false);
    if (!notFoundRes.ok) expect(notFoundRes.code).toBe("DHL_NOT_FOUND");

    const rlRes = await fetchDhlTracking(
      "123",
      "dummy-key",
      (async () => new Response("{}", { status: 429 })) as typeof fetch
    );
    expect(rlRes.ok).toBe(false);
    if (!rlRes.ok) expect(rlRes.code).toBe("DHL_RATE_LIMITED");
  });
});
