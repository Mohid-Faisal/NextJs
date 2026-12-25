import type { Metadata } from "next";
import { LegalPage, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";
import { SITE_CONFIG, buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Privacy Policy",
  description: `Privacy Policy for ${SITE_CONFIG.fullBrand}. Learn how we collect, isolate, protect, and process courier workspace and shipment tracking data.`,
  path: "/privacy",
});

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      path="/privacy"
      effectiveDate="November 2026"
      sections={[
        {
          heading: "1. Information We Collect",
          content: <p>When you create a courier workspace, track a consignment, or submit a contact inquiry on {SITE_CONFIG.fullBrand}, we collect account registration details (company name, user name, email address, phone number), shipment metadata, billing records, and technical security logs required to operate the platform.</p>,
        },
        {
          heading: "2. Multi-Tenant Data Isolation & Security",
          content: <p>Each organization workspace is logically isolated by organization ID across shipments, customers, invoices, and accounting ledgers. Authentication relies on encrypted httpOnly cookies and server-side revocable session tokens.</p>,
        },
        {
          heading: "3. How We Use Your Data",
          content: <p>We process operational data solely to deliver shipment tracking, rate calculation, invoicing, financial reporting, customer support, and security monitoring. Online card payments are processed through Safepay (a PCI-DSS compliant payment service provider); we do not store full credit or debit card numbers or CVV codes on our servers. We do not sell tenant or recipient data to third parties.</p>,
        },
        {
          heading: "4. Contact & Data Requests",
          content: <p>For data access, correction, or deletion requests, email <a href={`mailto:${SITE_CONFIG.email}`} className={LEGAL_LINK_CLASS}>{SITE_CONFIG.email}</a> or call {SITE_CONFIG.phone}.</p>,
        },
      ]}
      footerLinks={[
        { href: "/", label: "Back to Home" },
        { href: "/terms", label: "Terms of Service" },
        { href: "/refund-policy", label: "Refund & Cancellation Policy" },
        { href: "/tracking", label: "Track Shipment" },
        { href: "/auth/signup", label: "Start Free Trial" },
      ]}
    />
  );
}
