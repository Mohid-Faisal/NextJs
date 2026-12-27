import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok, verifyCallerPassword } from "@/lib/api/handler";
import { assertTransition, isValidState, ORGANIZATION_STATUS_MACHINE } from "@/lib/stateMachines";

const ALLOWED_STATUSES = ["active", "trial", "suspended"] as const;

export const PATCH = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to update organization" },
  async ({ req, orgId: callerOrgId, id }) => {
    const body = await req.json();
    const status = typeof body?.status === "string" ? body.status : "";
    if (!(ALLOWED_STATUSES as readonly string[]).includes(status)) {
      return fail(`status must be one of: ${ALLOWED_STATUSES.join(", ")}`, 400);
    }
    if (status === "suspended" && id === callerOrgId) {
      return fail("You cannot suspend your own organization.", 400);
    }
    const existing = await prisma.organization.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!existing) {
      return fail("Organization not found", 404);
    }
    if (isValidState(ORGANIZATION_STATUS_MACHINE, existing.status)) {
      assertTransition(ORGANIZATION_STATUS_MACHINE, existing.status, status, { allowSelf: true });
    }
    const updated = await prisma.organization.update({
      where: { id },
      data: { status },
      select: { id: true, name: true, slug: true, status: true },
    });
    return ok({ success: true, organization: updated });
  }
);

export const DELETE = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to delete organization" },
  async ({ req, session, orgId: callerOrgId, id }) => {
    if (id === callerOrgId) return fail("Forbidden: You cannot delete your current organization.", 400);

    const body: { password?: string; verificationCode?: string } = await req.json().catch(() => ({}));
    if (!body.password || !body.verificationCode) {
      return fail("Password and 2FA verification code are required", 400);
    }

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return fail("User not found", 404);
    if (!(await verifyCallerPassword(session.userId, body.password))) return fail("Incorrect password", 401);

    if (!user.status?.toUpperCase().startsWith("PENDING_2FA_")) {
      return fail("No pending 2FA code found. Please request a code first.", 400);
    }
    const [, , storedCode, tsRaw] = user.status.split("_");
    if (Date.now() - parseInt(tsRaw, 10) > 10 * 60 * 1000) {
      await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
      return fail("Verification code has expired. Please request a new one.", 400);
    }
    if (body.verificationCode !== storedCode) return fail("Invalid verification code", 401);

    const org = await prisma.organization.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!org) return fail("Organization not found", 404);

    await prisma.$transaction(
      async (tx) => {
        const w = { where: { organizationId: id } };
        const userIds = (await tx.organizationMember.findMany({ ...w, select: { userId: true } })).map((m) => m.userId);
        const invoiceIds = (await tx.invoice.findMany({ ...w, select: { id: true } })).map((i) => i.id);
        if (invoiceIds.length > 0) {
          await tx.debitNote.deleteMany({ where: { billId: { in: invoiceIds } } });
          await tx.creditNote.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
        }

        const steps = [
          () => tx.invoice.deleteMany(w), () => tx.payment.deleteMany(w),
          () => tx.customerTransaction.deleteMany(w), () => tx.vendorTransaction.deleteMany(w),
          () => tx.vendorservice.deleteMany(w), () => tx.filename.deleteMany(w),
          () => tx.rate.deleteMany(w), () => tx.remoteArea.deleteMany(w),
          () => tx.zoneUpload.deleteMany(w), () => tx.zone.deleteMany(w),
          () => tx.hsCode.deleteMany(w), () => tx.serviceMode.deleteMany(w),
          () => tx.packagingType.deleteMany(w), () => tx.shippingMode.deleteMany(w),
          () => tx.deliveryStatus.deleteMany(w), () => tx.office.deleteMany(w),
          () => tx.agency.deleteMany(w), () => tx.deliveryTime.deleteMany(w),
          () => tx.shipment.deleteMany(w), () => tx.customers.deleteMany(w),
          () => tx.vendors.deleteMany(w), () => tx.recipients.deleteMany(w),
          () => tx.fixedCharge.deleteMany(w), () => tx.chartOfAccount.deleteMany(w),
          () => tx.journalEntry.deleteMany(w), () => tx.paymentProof.deleteMany(w),
          () => tx.organizationMember.deleteMany(w),
        ];
        for (const run of steps) await run();
        await tx.organization.delete({ where: { id } });

        for (const userId of userIds) {
          if ((await tx.organizationMember.count({ where: { userId } })) === 0) {
            await tx.user.delete({ where: { id: userId } });
          }
        }
      },
      { timeout: 30000 }
    );

    await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
    return ok({ success: true, message: `Organization ${org.name} and all associated data deleted successfully.` });
  }
);
