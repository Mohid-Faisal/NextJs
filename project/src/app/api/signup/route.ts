import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { attachPlanSelectionCookie, createOrganizationForSignup, signPlanSelectionToken } from "@/lib/core/auth";
import { sendVerificationEmail } from "@/lib/email";
import { getCurrencyForCountry } from "@/lib/currency";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { createSignupPaymentProof, validatePasswordStrength } from "@/lib/billing/safepay";

const msgFail = (message: string, status = 400) => fail(message, status, { message });

export const POST = createHandler(
  { auth: "none", errorMessage: "Internal server error" },
  async ({ req }) => {
    const limit = rateLimit(`signup:${getClientIp(req)}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) return rateLimitResponse(limit);

    const body = await req.json();
    const { name, email, password, companyName, planCode, phone, address, paymentMethod, referenceId, receiptUrl, billingCycle } = body;
    if (!email?.trim() || !password) return msgFail("Email and password are required.");

    const pwErr = validatePasswordStrength(String(password));
    if (pwErr) return msgFail(pwErr);

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser && !existingUser.status.startsWith("INVITED")) {
      return msgFail("User with this email already exists");
    }

    const verificationCode = randomInt(100000, 1000000).toString();
    const hashedPassword = await bcrypt.hash(String(password), 12);
    const verificationStatus = `PENDING_VERIFICATION_${verificationCode}_${Date.now() + 10 * 60 * 1000}`;
    const resolvedName = name?.trim() || normalizedEmail.split("@")[0];

    const user = existingUser
      ? await prisma.user.update({
          where: { id: existingUser.id },
          data: { name: resolvedName, password: hashedPassword, status: verificationStatus, phone: phone?.trim() || undefined, address: address?.trim() || undefined },
        })
      : await prisma.user.create({
          data: {
            name: resolvedName, email: normalizedEmail, password: hashedPassword,
            status: verificationStatus, isApproved: false,
            phone: phone?.trim() || null, address: address?.trim() || null,
          },
        });

    let organization: { id: number; slug: string } | null = null;
    if (companyName?.trim()) {
      try {
        const currency = getCurrencyForCountry(req.headers.get("x-vercel-ip-country") || "PK");
        organization = await createOrganizationForSignup(
          companyName.trim(), user.id,
          typeof planCode === "string" && planCode.trim() ? planCode.trim() : "trial",
          currency
        );
      } catch (orgError) {
        await prisma.user.delete({ where: { id: user.id } });
        console.error("Org creation failed during signup:", orgError);
        return msgFail("Could not create organization. Try a different company name.");
      }

      if (organization && paymentMethod && referenceId) {
        try {
          const plan = await prisma.plan.findUnique({ where: { code: planCode?.trim() || "trial" } });
          if (plan) {
            await createSignupPaymentProof({ organizationId: organization.id, plan, billingCycle, paymentMethod, referenceId, receiptUrl });
          }
        } catch (paymentError) {
          console.error("Payment proof creation failed during signup:", paymentError);
        }
      }
    }

    const emailSent = await sendVerificationEmail(normalizedEmail, resolvedName, verificationCode);
    if (!emailSent) {
      await prisma.organizationMember.deleteMany({ where: { userId: user.id } });
      if (organization) {
        await prisma.subscription.deleteMany({ where: { organizationId: organization.id } });
        await prisma.organization.delete({ where: { id: organization.id } });
      }
      await prisma.user.delete({ where: { id: user.id } });
      return msgFail("Failed to send verification email. Please try again.", 500);
    }

    const planSelectionToken = await signPlanSelectionToken(user.id);
    return attachPlanSelectionCookie(
      ok({
        success: true,
        message: "Verification code sent to your email. Please check your inbox and enter the 6-digit code.",
        userId: user.id,
        organization,
        planSelectionToken,
      }),
      planSelectionToken
    );
  }
);
