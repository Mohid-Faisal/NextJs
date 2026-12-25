import { Resend } from "resend";
import { escapeHtml } from "@/lib/core/format";

const resend = new Resend(process.env.RESEND_API_KEY || "re_mock_key_for_build");
const FROM_EMAIL = "PSS_Support@psswwe.com";

export interface EmailData { to: string; subject: string; html: string; text?: string; }
export interface UserApprovalEmailData { userName: string; userEmail: string; approvalUrl: string; }
export interface EmployeeInvitationEmailData { employeeName: string; employeeEmail: string; initialPassword: string; loginUrl: string; organizationName: string; }

export function renderEmailLayout(opts: { title: string; titleColor?: string; body: string; footer?: string; textColor?: string }): string {
  const colorStyle = opts.textColor ? ` color: ${opts.textColor};` : "";
  return `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;${colorStyle}"><h2 style="color: ${opts.titleColor ?? "#333"};">${opts.title}</h2>${opts.body}${opts.footer ?? "<p>Best regards,<br>Your Platform Team</p>"}</div>`;
}

export function renderBrandedEmail(opts: {
  bannerTitle: string; bannerSubtitle?: string; headerBg?: string; borderColor?: string;
  body: string; ctaLabel?: string; ctaHref?: string; ctaBg?: string; footerNote?: string;
}): string {
  const cta = opts.ctaLabel && opts.ctaHref
    ? `<div style="margin:26px 0 8px;"><a href="${escapeHtml(opts.ctaHref)}" style="display:inline-block;background:${opts.ctaBg ?? "#4f46e5"};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">${escapeHtml(opts.ctaLabel)}</a></div>`
    : "";
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;background:#ffffff;border:1px solid ${opts.borderColor ?? "#e2e8f0"};border-radius:12px;overflow:hidden;"><div style="background:${opts.headerBg ?? "linear-gradient(135deg,#0f172a,#1e3a8a)"};padding:26px 30px;color:#ffffff;"><div style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;opacity:0.85;margin-bottom:6px;">Proxima Smart Software</div><h1 style="margin:0;font-size:22px;font-weight:700;">${opts.bannerTitle}</h1>${opts.bannerSubtitle ? `<p style="margin:6px 0 0;font-size:14px;opacity:0.9;">${opts.bannerSubtitle}</p>` : ""}</div><div style="padding:26px 30px;color:#334155;font-size:15px;line-height:1.6;">${opts.body}${cta}</div><div style="background:#f8fafc;padding:14px 30px;color:#64748b;font-size:12px;border-top:1px solid #e2e8f0;">${opts.footerNote ?? "Proxima Smart Software"}</div></div>`;
}

async function deliver(to: string, subject: string, html: string, errorMsg: string, text?: string) {
  const { data, error } = await resend.emails.send({ from: FROM_EMAIL, to, subject, html, ...(text !== undefined ? { text } : {}) });
  if (error) {
    console.error(`${errorMsg}:`, error);
    throw new Error(error.message || errorMsg);
  }
  return data;
}

export const sendEmail = (data: EmailData) =>
  deliver(data.to, data.subject, data.html, "Failed to send email", data.text || data.html.replace(/<[^>]*>/g, ""));

export const sendUserApprovalEmail = (data: UserApprovalEmailData) =>
  deliver(
    "psswwe@gmail.com",
    "New User Registration Requires Approval",
    renderEmailLayout({
      title: "New User Registration",
      body: `<p>A new user has registered and requires your approval:</p><div style="background-color:#f5f5f5;padding:20px;border-radius:8px;margin:20px 0;"><h3 style="margin-top:0;">User Details:</h3><p><strong>Name:</strong> ${escapeHtml(data.userName)}</p><p><strong>Email:</strong> ${escapeHtml(data.userEmail)}</p><p><strong>Registration Date:</strong> ${new Date().toLocaleDateString()}</p></div><div style="text-align:center;margin:30px 0;"><a href="${escapeHtml(data.approvalUrl)}" style="background-color:#007bff;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block;">Review &amp; Approve User</a></div>`,
      footer: `<p style="color:#666;font-size:14px;">Click the button above to review and approve this user registration.</p>`,
    }),
    "Failed to send approval email"
  );

export const sendUserApprovedEmail = (userEmail: string, userName: string) =>
  deliver(
    userEmail,
    "Your Account Has Been Approved!",
    renderEmailLayout({
      title: "Account Approved!",
      titleColor: "#28a745",
      body: `<p>Hello ${escapeHtml(userName)},</p><p>Great news! Your account has been approved by an administrator.</p><div style="background-color:#d4edda;border:1px solid #c3e6cb;color:#155724;padding:20px;border-radius:8px;margin:20px 0;"><p style="margin:0;"><strong>Your account is now active and you can log in!</strong></p></div><p>You can now access all the features of our platform.</p>`,
      footer: `<p style="color:#666;font-size:14px;">If you have any questions, please don't hesitate to contact support.</p>`,
    }),
    "Failed to send approval confirmation email"
  );

function sendCodeEmail(
  to: string, userName: string, code: string, subject: string, title: string,
  titleColor: string, intro: string, boxStyle: string, codeColor: string, noteHtml: string, errorMsg: string
) {
  const html = renderEmailLayout({
    title, titleColor, textColor: "#333",
    body: `<p>Hi ${escapeHtml(userName)},</p><p>${intro}</p><div style="${boxStyle} padding:20px;text-align:center;margin:20px 0;border-radius:8px;"><h1 style="color:${codeColor};font-size:32px;letter-spacing:5px;margin:0;">${escapeHtml(code)}</h1></div><p><strong>This code will expire in 10 minutes.</strong></p>${noteHtml}`,
  });
  return deliver(to, subject, html, errorMsg);
}

export const sendVerificationEmail = (to: string, name: string, code: string) =>
  sendCodeEmail(to, name, code, "Verify Your Email - Signup", "Welcome to Our Platform!", "#333", "Thank you for signing up! To complete your registration, please use the verification code below:", "background:#f4f4f4;", "#007bff", "<p>If you didn't request this verification code, please ignore this email.</p>", "Failed to send verification email");

export const send2FACodeEmail = (to: string, name: string, code: string) =>
  sendCodeEmail(to, name, code, "2FA Verification Code - Shipment Deletion", "Shipment Deletion Verification", "#dc3545", "You have requested to delete a shipment. To complete this action, please use the verification code below:", "background:#f8d7da;border:1px solid #f5c6cb;", "#721c24", `<p style="color:#721c24;font-weight:bold;">Warning: This action will permanently delete the shipment and all related data. This cannot be undone.</p><p>If you didn't request this verification code, please ignore this email and contact support immediately.</p>`, "Failed to send 2FA code email");

export const sendPassword2FACodeEmail = (to: string, name: string, code: string) =>
  sendCodeEmail(to, name, code, "Security Verification Code - Password Change", "Security Verification Code", "#4F46E5", "You have requested to change your account password. To complete this secure action, please use the verification code below:", "background:#F3F4F6;border:1px solid #E5E7EB;", "#1F2937", `<p style="color:#4F46E5;font-weight:bold;">Please do not share this code with anyone.</p><p>If you didn't request this verification code, please ignore this email and secure your account immediately.</p>`, "Failed to send 2FA code email");

export const sendPasswordResetCodeEmail = (to: string, name: string, code: string) =>
  sendCodeEmail(to, name, code, "Password Reset Code", "Password Reset Request", "#4F46E5", "We received a request to reset your account password. Use the verification code below to continue:", "background:#F3F4F6;border:1px solid #E5E7EB;", "#1F2937", `<p style="color:#dc2626;font-weight:bold;">If you did not request a password reset, ignore this email &mdash; your password will remain unchanged.</p>`, "Failed to send password reset email");

export async function sendNewDeviceLoginAlertEmail(
  userEmail: string, userName: string, ip: string | null, userAgent: string | null, loginTime: Date
): Promise<boolean> {
  try {
    const html = renderEmailLayout({
      title: "New device sign-in detected", titleColor: "#4F46E5", textColor: "#333",
      body: `<p>Hi ${escapeHtml(userName)},</p><p>Your account was just accessed from an IP address we haven't seen before:</p><div style="background:#F3F4F6;border:1px solid #E5E7EB;padding:16px;border-radius:8px;margin:16px 0;"><p style="margin:4px 0;"><strong>Time:</strong> ${loginTime.toISOString()}</p><p style="margin:4px 0;"><strong>IP address:</strong> ${ip ? escapeHtml(ip) : "unknown"}</p><p style="margin:4px 0;"><strong>Device:</strong> ${escapeHtml((userAgent ?? "unknown").slice(0, 200))}</p></div><p style="color:#dc2626;font-weight:bold;">If this wasn't you, reset your password immediately and contact support.</p>`,
    });
    return Boolean(await deliver(userEmail, "New device sign-in detected", html, "Error sending new-device login alert"));
  } catch {
    return false;
  }
}

export const sendEmployeeInvitationEmail = (data: EmployeeInvitationEmailData) => {
  const orgName = escapeHtml(data.organizationName);
  return deliver(
    data.employeeEmail,
    `You have been added to ${data.organizationName}`,
    renderEmailLayout({
      title: `Welcome to ${orgName}!`, titleColor: "#4F46E5", textColor: "#333",
      body: `<p>Hello ${escapeHtml(data.employeeName)},</p><p>You have been added as an employee to the <strong>${orgName}</strong> workspace by an administrator.</p><div style="background-color:#f9fafb;border:1px solid #e5e7eb;padding:20px;border-radius:8px;margin:20px 0;"><h3 style="margin-top:0;color:#111827;">Your Account Credentials:</h3><p style="margin:5px 0;"><strong>Email:</strong> ${escapeHtml(data.employeeEmail)}</p><p style="margin:5px 0;"><strong>Initial Password:</strong> <code style="background:#e5e7eb;padding:2px 6px;border-radius:4px;font-size:14px;">${escapeHtml(data.initialPassword)}</code></p></div><div style="text-align:center;margin:30px 0;"><a href="${escapeHtml(data.loginUrl)}" style="background-color:#4F46E5;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold;">Log In to Your Account</a></div><p style="color:#ef4444;font-size:13px;font-weight:500;">For security reasons, we strongly recommend that you change your password immediately after logging in.</p><hr style="border:0;border-top:1px solid #e5e7eb;margin:20px 0;" />`,
      footer: `<p style="color:#666;font-size:13px;margin:0;">If you have any questions, please contact your workspace administrator.</p>`,
    }),
    "Failed to send employee invitation email"
  );
};
