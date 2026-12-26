import { describe, expect, it } from "vitest";
import {
  API_KEY_PREFIX,
  authenticateApiKey,
  extractApiKeyFromRequest,
  generateApiKey,
  hashApiKey,
} from "@/lib/api/apiKeys";
import { formatPublicTrackingShipment } from "@/lib/api/trackingV1";

describe("apiKey crypto helpers", () => {
  it("generates prefixed keys with matching SHA-256 hashes", () => {
    const k = generateApiKey();
    expect(k.rawKey.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(k.keyPrefix).toBe(k.rawKey.slice(0, 16));
    expect(k.keyHash).toBe(hashApiKey(k.rawKey));
    expect(k.keyHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("extracts keys from Authorization Bearer or X-API-Key headers", () => {
    const bearer = new Request("https://example.com/api/v1/tracking/123", {
      headers: { Authorization: "Bearer pss_live_abc123" },
    });
    expect(extractApiKeyFromRequest(bearer)).toBe("pss_live_abc123");

    const xKey = new Request("https://example.com/api/v1/tracking/123", {
      headers: { "X-API-Key": "pss_live_xyz789" },
    });
    expect(extractApiKeyFromRequest(xKey)).toBe("pss_live_xyz789");

    const none = new Request("https://example.com/api/v1/tracking/123");
    expect(extractApiKeyFromRequest(none)).toBeNull();
  });
});

describe("formatPublicTrackingShipment", () => {
  it("sorts events ascending, computes total pieces, and strips internal accounting/address fields", () => {
    const rawShipment = {
      trackingId: "1Z999",
      invoiceNumber: "609462",
      referenceNumber: "ORD-88",
      office: "Lahore HQ",
      destination: "US",
      deliveryStatus: "Active",
      trackingStatus: "In Transit",
      trackingStatusHistory: [
        { status: "In Transit", timestamp: "2026-12-22T10:00:00.000Z", location: "Dubai Hub", description: "Departed" },
        { status: "Booked", timestamp: "2026-12-20T08:00:00.000Z", location: "Lahore, Pakistan", description: "" },
      ],
      shippingMode: "Air",
      serviceMode: "Express",
      packaging: "Wpx",
      shipmentDate: new Date("2026-12-20T08:00:00.000Z"),
      deliveryTime: "3-5 Days",
      weight: 5,
      totalWeight: 12.5,
      totalPackages: 1,
      packages: JSON.stringify([{ amount: 2 }, { pieces: 3 }]),
      packageDescription: "Apparel",
      recipientName: "Acme Corp",
      // Sensitive internal fields that must never appear in the public payload
      cos: 15000,
      price: 25000,
      totalCost: 27000,
      profitPercentage: 30,
      vendor: "Secret Carrier",
      senderAddress: "123 Internal St",
      recipientAddress: "456 Private Ave",
    };

    const formatted = formatPublicTrackingShipment(rawShipment, {
      CompanyName: "Acme Corp",
      City: "New York",
      Country: "US",
    }) as unknown as Record<string, unknown>;

    expect(formatted.trackingNumber).toBe("1Z999");
    expect(formatted.pieces).toBe(5);
    expect(formatted.origin).toBe("Lahore, Pakistan");
    expect((formatted.events as Array<{ status: string }>).map((e) => e.status)).toEqual([
      "Booked",
      "In Transit",
    ]);
    for (const forbidden of ["cos", "price", "totalCost", "profitPercentage", "vendor", "senderAddress", "recipientAddress"]) {
      expect(forbidden in formatted).toBe(false);
    }
  });
});

describe("authenticateApiKey", () => {
  const generated = generateApiKey();
  const baseRecord = {
    id: 10,
    organizationId: 2,
    name: "ERP Key",
    keyPrefix: generated.keyPrefix,
    keyHash: generated.keyHash,
    scopes: ["tracking:read"],
    rateLimitPerMin: 60,
    revokedAt: null as Date | null,
    expiresAt: null as Date | null,
    organization: { id: 2, name: "Demo Freight", slug: "demo-freight", status: "active", logoUrl: null },
  };

  const mkDb = (record: typeof baseRecord | null) => ({
    apiKey: {
      findUnique: async () => record,
      update: async () => ({}),
    },
  });

  const activePlan = async () => ({
    code: "pro",
    name: "Pro",
    maxUsers: 10,
    maxShipmentsPerMonth: 1000,
    features: {},
    subscriptionStatus: "active",
    trialEndsAt: null,
  });

  const allowLimit = () => ({ allowed: true, remaining: 59, retryAfterSeconds: 0 });
  const denyLimit = () => ({ allowed: false, remaining: 0, retryAfterSeconds: 17 });

  it("authenticates a valid key and returns rate limit headers", async () => {
    const req = new Request("https://example.com/api/v1/tracking/123", {
      headers: { Authorization: `Bearer ${generated.rawKey}` },
    });
    const res = await authenticateApiKey(req, {
      requiredScope: "tracking:read",
      db: mkDb(baseRecord),
      checkPlan: activePlan,
      limiter: allowLimit,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.organization.id).toBe(2);
      expect(res.rateHeaders).toEqual({ "X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "59" });
    }
  });

  it("rejects missing and malformed keys with 401", async () => {
    const missing = await authenticateApiKey(new Request("https://example.com"), { db: mkDb(baseRecord) });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.response.status).toBe(401);

    const bad = await authenticateApiKey(
      new Request("https://example.com", { headers: { Authorization: "Bearer bad_key" } }),
      { db: mkDb(baseRecord) }
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.response.status).toBe(401);
  });

  it("rejects revoked and expired keys with 401", async () => {
    const req = new Request("https://example.com", { headers: { "X-API-Key": generated.rawKey } });
    const revoked = await authenticateApiKey(req, { db: mkDb({ ...baseRecord, revokedAt: new Date() }) });
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) expect(revoked.response.status).toBe(401);

    const expired = await authenticateApiKey(req, {
      db: mkDb({ ...baseRecord, expiresAt: new Date(Date.now() - 60_000) }),
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.response.status).toBe(401);
  });

  it("rejects suspended org, inactive subscription, and insufficient scope with 403", async () => {
    const req = new Request("https://example.com", { headers: { "X-API-Key": generated.rawKey } });
    const suspended = await authenticateApiKey(req, {
      db: mkDb({ ...baseRecord, organization: { ...baseRecord.organization, status: "suspended" } }),
      checkPlan: activePlan,
      limiter: allowLimit,
    });
    expect(suspended.ok).toBe(false);
    if (!suspended.ok) expect(suspended.response.status).toBe(403);

    const inactive = await authenticateApiKey(req, {
      db: mkDb(baseRecord),
      checkPlan: async () => ({ ...(await activePlan()), subscriptionStatus: "past_due" }),
      limiter: allowLimit,
    });
    expect(inactive.ok).toBe(false);
    if (!inactive.ok) expect(inactive.response.status).toBe(403);

    const wrongScope = await authenticateApiKey(req, {
      requiredScope: "tracking:write",
      db: mkDb(baseRecord),
      checkPlan: activePlan,
      limiter: allowLimit,
    });
    expect(wrongScope.ok).toBe(false);
    if (!wrongScope.ok) expect(wrongScope.response.status).toBe(403);
  });

  it("returns 429 with Retry-After when rate limit is exceeded", async () => {
    const req = new Request("https://example.com", { headers: { "X-API-Key": generated.rawKey } });
    const res = await authenticateApiKey(req, {
      db: mkDb(baseRecord),
      checkPlan: activePlan,
      limiter: denyLimit,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(429);
      expect(res.response.headers.get("Retry-After")).toBe("17");
    }
  });
});
