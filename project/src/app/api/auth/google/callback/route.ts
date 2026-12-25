import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  attachPlanSelectionCookie, attachSessionCookie, createOrganizationForSignup,
  createSession, resolveMembership, signPlanSelectionToken,
} from "@/lib/core/auth";

export async function GET(req: Request) {
  const redir = (path: string) => NextResponse.redirect(new URL(path, req.url));
  const loginErr = (msg: string) => redir(`/auth/login?error=${encodeURIComponent(msg)}`);

  try {
    const code = new URL(req.url).searchParams.get("code");
    if (!code) return loginErr("Google authentication failed: no code provided");

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    if (!clientId || !clientSecret) return loginErr("Google authentication is not configured on the server");

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: `${appUrl}/api/auth/google/callback`, grant_type: "authorization_code" }),
    });
    if (!tokenRes.ok) return loginErr("Failed to authenticate with Google");
    const tokens = await tokenRes.json();

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    if (!profileRes.ok) return loginErr("Failed to retrieve profile from Google");
    const profile = await profileRes.json();
    const email = profile.email?.toLowerCase().trim();
    if (!email) return loginErr("No email address associated with your Google account");

    const rawSignupCookie = (req.headers.get("cookie") || "").split("; ").find((r) => r.startsWith("google_signup_data="))?.slice("google_signup_data=".length);
    let signupData: { companyName: string; phone: string; address: string; name?: string } | null = null;
    if (rawSignupCookie) { try { signupData = JSON.parse(decodeURIComponent(rawSignupCookie)); } catch { /* ignore */ } }

    let user = await prisma.user.findUnique({ where: { email } });
    let isNewUser = false;
    if (!user) {
      if (!signupData) return redir("/auth/signup?error=Please fill in your company details first to register with Google.");
      user = await prisma.user.create({
        data: { name: signupData.name || profile.name || "Google User", email, password: "", status: "PENDING_APPROVAL", isApproved: false, phone: signupData.phone || null, address: signupData.address || null },
      });
      isNewUser = true;
    }
    if (!user.isApproved && !isNewUser) {
      return loginErr("Your account is pending approval. Please wait for an administrator to approve your account.");
    }
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    let membership = await resolveMembership(user.id);
    if (!membership) {
      const companyName = signupData?.companyName || `${profile.name || "Google User"}'s Workspace`;
      try {
        const org = await createOrganizationForSignup(companyName, user.id, "trial");
        membership = { organizationId: org.id, orgRole: "OWNER", orgStatus: "trial", orgName: companyName, orgSlug: org.slug };
      } catch (err) {
        console.error("Failed to auto-create organization for Google user:", err);
        if (isNewUser) await prisma.user.delete({ where: { id: user.id } });
        return loginErr("Could not initialize your workspace. Please try standard sign up.");
      }
    }
    if (membership.orgStatus === "suspended") return loginErr("Your organization has been suspended. Contact support.");

    if (isNewUser && signupData) {
      const res = redir(`/auth/signup?step=plan&userId=${user.id}&orgId=${membership.organizationId}`);
      attachPlanSelectionCookie(res, await signPlanSelectionToken(user.id));
      res.cookies.delete("google_signup_data");
      return res;
    }

    const { token } = await createSession(
      { userId: user.id, email: user.email, name: user.name, organizationId: membership.organizationId, orgRole: membership.orgRole, orgStatus: membership.orgStatus, platformRole: user.platformRole },
      { ip: req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null, userAgent: req.headers.get("user-agent") }
    );
    return attachSessionCookie(redir("/dashboard"), token);
  } catch (error) {
    console.error("Error in Google Auth callback:", error);
    return loginErr("An unexpected error occurred during authentication");
  }
}
