import { describe, expect, it } from "vitest";
import {
  BUILTIN_CARRIERS,
  detectCarrierForShipment,
  fetchCarrierTracking,
  type PlatformCarrierConfig,
} from "@/lib/carriers/carrierRegistry";

const mkCfg = (
  id: string,
  overrides: Partial<PlatformCarrierConfig> = {}
): PlatformCarrierConfig => {
  const builtin = BUILTIN_CARRIERS[id as keyof typeof BUILTIN_CARRIERS];
  return {
    id,
    isCustom: !builtin,
    name: builtin?.name ?? "Custom Carrier",
    description: builtin?.description ?? "",
    enabled: true,
    sandbox: true,
    apiKey: "test-key",
    apiSecret: "test-secret",
    accountNumber: "123456",
    matchKeywords: builtin?.matchKeywords ?? [],
    trackingUrlTemplate: "",
    sandboxUrlTemplate: "",
    authHeaderName: "Authorization",
    authPrefix: "Bearer ",
    needsSecret: builtin?.needsSecret ?? false,
    keyLabel: builtin?.keyLabel ?? "API KEY",
    accountLabel: builtin?.accountLabel ?? "ACCOUNT NUMBER",
    howToConfigure: builtin?.howToConfigure ?? [],
    ...overrides,
  };
};

describe("detectCarrierForShipment", () => {
  const carriers = [
    mkCfg("dhl"),
    mkCfg("fedex"),
    mkCfg("ups"),
    mkCfg("usps"),
    mkCfg("custom:dpd-uk", { name: "DPD UK", matchKeywords: ["DPD"] }),
  ];

  it("matches built-in carriers, 1Z UPS heuristic, and custom keyword overrides", () => {
    expect(detectCarrierForShipment({ serviceMode: "DHL_LHE" }, carriers)?.id).toBe("dhl");
    expect(detectCarrierForShipment({ vendor: "FedEx Priority" }, carriers)?.id).toBe("fedex");
    expect(detectCarrierForShipment({ trackingId: "1Z999AA10123456784" }, carriers)?.id).toBe("ups");
    expect(detectCarrierForShipment({ serviceMode: "USPS" }, carriers)?.id).toBe("usps");
    expect(detectCarrierForShipment({ serviceMode: "DPD_LHR" }, carriers)?.id).toBe("custom:dpd-uk");
    expect(detectCarrierForShipment({ serviceMode: "UNKNOWN" }, carriers)).toBeNull();
  });
});

describe("fetchCarrierTracking adapters", () => {
  it("parses FedEx OAuth + Track API v1 response", async () => {
    const mockFetch = async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/oauth/token")) {
        return new Response(JSON.stringify({ access_token: "fx-tok", expires_in: 3600 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          output: {
            completeTrackResults: [
              {
                trackResults: [
                  {
                    serviceDetail: { description: "FedEx International Priority" },
                    latestStatusDetail: { description: "Delivered" },
                    scanEvents: [
                      {
                        date: "2026-12-22T12:00:00Z",
                        derivedStatusCode: "DL",
                        eventDescription: "Delivered",
                        scanLocation: { city: "New York", stateOrProvinceCode: "NY", countryCode: "US" },
                      },
                      {
                        date: "2026-12-20T09:00:00Z",
                        derivedStatusCode: "PU",
                        eventDescription: "Picked up",
                        scanLocation: { city: "Lahore", countryCode: "PK" },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        }),
        { status: 200 }
      );
    };

    const res = await fetchCarrierTracking(mkCfg("fedex"), "777712345678", mockFetch as typeof fetch);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.events.map((e) => e.status)).toEqual(["Picked Up", "Delivered"]);
      expect(res.events[1].location).toBe("New York, NY, US");
    }
  });

  it("parses UPS OAuth + Track API v1 response", async () => {
    const mockFetch = async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/oauth/token")) {
        return new Response(JSON.stringify({ access_token: "ups-tok", expires_in: 3600 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          trackResponse: {
            shipment: [
              {
                package: [
                  {
                    service: { description: "UPS Worldwide Saver" },
                    currentStatus: { description: "Delivered" },
                    activity: [
                      {
                        date: "20261224",
                        time: "143000",
                        status: { type: "D", description: "Delivered" },
                        location: { address: { city: "London", countryCode: "GB" } },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        }),
        { status: 200 }
      );
    };

    const res = await fetchCarrierTracking(mkCfg("ups"), "1Z999AA10123456784", mockFetch as typeof fetch);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.events.length).toBe(1);
      expect(res.events[0].status).toBe("Delivered");
      expect(res.events[0].location).toBe("London, GB");
    }
  });

  it("parses Custom REST carrier JSON response with auth header", async () => {
    let seenAuth = "";
    const mockFetch = async (_url: string | URL | Request, init?: RequestInit) => {
      const h = init?.headers as Record<string, string> | undefined;
      seenAuth = h?.["X-Custom-Key"] ?? "";
      return new Response(
        JSON.stringify({
          events: [
            { timestamp: "2026-12-21T10:00:00Z", status: "In transit", location: "Dubai, AE" },
          ],
        }),
        { status: 200 }
      );
    };

    const cfg = mkCfg("custom:skynet", {
      name: "Skynet",
      trackingUrlTemplate: "https://api.example.com/track/{trackingNumber}",
      authHeaderName: "X-Custom-Key",
      authPrefix: "",
      apiKey: "secret-123",
    });
    const res = await fetchCarrierTracking(cfg, "SN123", mockFetch as typeof fetch);
    expect(seenAuth).toBe("secret-123");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.events[0].status).toBe("In Transit");
  });
});
