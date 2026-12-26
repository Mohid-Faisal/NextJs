import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import {
  deleteCustomPlatformCarrier,
  getPlatformCarriersCached,
  listPublicPlatformCarriers,
  savePlatformCarrierConfig,
  testCarrierConnection,
  type PlatformCarrierConfig,
} from "@/lib/carriers/carrierRegistry";

const saveSchema = z.object({
  id: z.string().trim().max(80).optional(),
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  enabled: z.boolean().optional(),
  sandbox: z.boolean().optional(),
  apiKey: z.string().max(400).optional(),
  apiSecret: z.string().max(400).optional(),
  clearCredentials: z.boolean().optional(),
  accountNumber: z.string().max(120).optional(),
  matchKeywords: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  trackingUrlTemplate: z.string().max(500).optional(),
  sandboxUrlTemplate: z.string().max(500).optional(),
  authHeaderName: z.string().max(80).optional(),
  authPrefix: z.string().max(40).optional(),
});

const testSchema = z.object({
  carrierId: z.string().trim().min(1).max(80),
  trackingNumber: z.string().trim().max(80).optional(),
  apiKey: z.string().max(400).optional(),
  apiSecret: z.string().max(400).optional(),
  accountNumber: z.string().max(120).optional(),
  sandbox: z.boolean().optional(),
  trackingUrlTemplate: z.string().max(500).optional(),
  sandboxUrlTemplate: z.string().max(500).optional(),
  authHeaderName: z.string().max(80).optional(),
  authPrefix: z.string().max(40).optional(),
});

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to load carrier integrations" },
  async () => {
    const carriers = await listPublicPlatformCarriers(prisma);
    return ok({ success: true, carriers });
  }
);

export const POST = createHandler(
  { auth: "superAdmin", bodySchema: saveSchema, errorMessage: "Failed to save carrier integration" },
  async ({ req, session, body }) => {
    if (!body.id && !body.name) {
      throw new HttpError(400, "Carrier name is required when adding a custom carrier.");
    }
    const carrier = await savePlatformCarrierConfig(prisma, body);
    await audit(
      session,
      req,
      body.clearCredentials ? "api_key.revoked" : "api_key.created",
      "AppSetting",
      `platform:carrier:${carrier.id}`,
      { carrier: carrier.id, name: carrier.name, enabled: carrier.enabled, sandbox: carrier.sandbox, maskedKey: carrier.maskedKey }
    );
    return ok({ success: true, carrier });
  }
);

export const PUT = createHandler(
  { auth: "superAdmin", bodySchema: testSchema, errorMessage: "Failed to test carrier connection" },
  async ({ body }) => {
    const all = await getPlatformCarriersCached(prisma);
    const existing = all.find((c) => c.id === body.carrierId);
    if (!existing) {
      throw new HttpError(404, "Carrier not found.");
    }
    const merged: PlatformCarrierConfig = {
      ...existing,
      apiKey: body.apiKey?.trim() || existing.apiKey,
      apiSecret: body.apiSecret?.trim() || existing.apiSecret,
      accountNumber: body.accountNumber !== undefined ? body.accountNumber.trim() : existing.accountNumber,
      sandbox: body.sandbox !== undefined ? body.sandbox : existing.sandbox,
      trackingUrlTemplate: body.trackingUrlTemplate?.trim() || existing.trackingUrlTemplate,
      sandboxUrlTemplate: body.sandboxUrlTemplate?.trim() || existing.sandboxUrlTemplate,
      authHeaderName: body.authHeaderName?.trim() || existing.authHeaderName,
      authPrefix: body.authPrefix !== undefined ? body.authPrefix : existing.authPrefix,
    };
    const outcome = await testCarrierConnection(merged, body.trackingNumber);
    return ok({ success: outcome.ok, ...outcome });
  }
);

export const DELETE = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to delete custom carrier" },
  async ({ req, session, searchParams }) => {
    const id = searchParams.get("id")?.trim() || "";
    if (!id.startsWith("custom:")) {
      throw new HttpError(400, "Only custom carriers can be deleted.");
    }
    await deleteCustomPlatformCarrier(prisma, id);
    await audit(session, req, "api_key.revoked", "AppSetting", `platform:carrier:${id}`, { deleted: true });
    return ok({ success: true });
  }
);
