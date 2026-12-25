import Link from "next/link";
import type { Metadata } from "next";
import { LegalPage, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";
import { SITE_CONFIG, buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Terms of Service",
  description: `Terms of Service governing subscriptions, workspace usage, shipment tracking, and acceptable use of ${SITE_CONFIG.fullBrand}.`,
  path: "/terms",
});

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Terms of Service"
      path="/terms"
      effectiveDate="November 2026"
      sections={[
        {
          heading: "1. Platform Access & Workspaces",
          content: <p>{SITE_CONFIG.fullBrand} grants subscribing organizations a non-exclusive, revocable license to access the cloud courier, cargo, tracking, and accounting software according to the user and monthly shipment limits of their selected plan.</p>,
        },
        {
          heading: "2. Trials, Billing, Online Payments & Refunds",
          content: <p>New organizations may begin on a free trial before selecting a monthly or annual subscription tier billed in Pakistani Rupees (PKR). Online credit and debit card payments (Visa, Mastercard, and PayPak) are processed securely via Safepay, a State Bank of Pakistan licensed payment service provider. Subscriptions are delivered digitally as cloud software access. Cancellations and refund requests are governed by our <Link href="/refund-policy" className={LEGAL_LINK_CLASS}>Refund &amp; Cancellation Policy</Link>. Organizations remain responsible for safeguarding credentials and maintaining accurate tax, customs, and billing records entered into their workspace.</p>,
        },
        {
          heading: "3. Acceptable Use",
          content: <p>You agree not to attempt unauthorized access to other tenant workspaces, probe internal APIs, or use the platform to transmit unlawful or fraudulent shipment records.</p>,
        },
        {
          heading: "4. Country of Domicile & Governing Law",
          content: <p>{SITE_CONFIG.fullBrand} is domiciled in and operates from Pakistan. These Terms of Service and any disputes arising out of platform use or subscription billing are governed by the laws of Pakistan.</p>,
        },
        {
          heading: "5. Contact",
          content: <p>Questions about these terms may be directed to <a href={`mailto:${SITE_CONFIG.email}`} className={LEGAL_LINK_CLASS}>{SITE_CONFIG.email}</a> or {SITE_CONFIG.phone} at {SITE_CONFIG.address.streetAddress}, {SITE_CONFIG.address.addressLocality} {SITE_CONFIG.address.postalCode}, Pakistan.</p>,
        },
      ]}
      footerLinks={[
        { href: "/", label: "Back to Home" },
        { href: "/privacy", label: "Privacy Policy" },
        { href: "/refund-policy", label: "Refund & Cancellation Policy" },
        { href: "/auth/signup", label: "Start Free Trial" },
      ]}
    />
  );
}
