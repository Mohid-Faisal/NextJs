import type { Metadata } from "next";
import { LegalPage, LEGAL_LINK_CLASS } from "@/components/shared/LegalPage";
import { SITE_CONFIG, buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Refund & Cancellation Policy",
  description: `Refund, cancellation, and digital service delivery policy for subscriptions on ${SITE_CONFIG.fullBrand}.`,
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      path="/refund-policy"
      effectiveDate="December 2026"
      sections={[
        {
          heading: "1. Service Delivery (Digital SaaS)",
          content: <p>{SITE_CONFIG.fullBrand} provides cloud-based courier, cargo, and logistics management software (SaaS). No physical goods are shipped through this website, and no physical export restrictions apply to software subscriptions. Paid subscriptions paid online via card are activated automatically within minutes of payment confirmation. Manual bank or mobile wallet transfers are activated after receipt verification by our billing team, typically within one business day.</p>,
        },
        {
          heading: "2. Payments & Billing Currency",
          content: <p>Subscription plans are billed on a monthly or annual basis in Pakistani Rupees (PKR). Online credit and debit card payments (Visa, Mastercard, and PayPak) are processed securely through Safepay, a PCI-DSS compliant payment service provider licensed by the State Bank of Pakistan. Alternative manual payment methods (Bank Transfer, JazzCash, Easypaisa, and SadaPay) are also available.</p>,
        },
        {
          heading: "3. Cancellation Policy",
          content: <p>Organizations may cancel their subscription at any time without cancellation fees by contacting <a href={`mailto:${SITE_CONFIG.email}`} className={LEGAL_LINK_CLASS}>{SITE_CONFIG.email}</a> from the workspace owner&apos;s registered email address. Following cancellation, your workspace remains active until the end of the current paid billing period, after which it will not be renewed or charged again.</p>,
        },
        {
          heading: "4. Refund Policy",
          content: (
            <>
              <p>We offer a free trial so organizations can evaluate the platform before purchasing a paid plan. Because SaaS access is provisioned immediately upon activation, subscription fees for periods already used are generally non-refundable. However, you may request a full or partial refund within <strong>7 calendar days</strong> of payment if:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>You were charged twice or billed an incorrect amount.</li>
                <li>Your paid subscription could not be activated due to a verified technical error on our platform.</li>
                <li>A charge was made without authorization (subject to standard verification and banking dispute procedures).</li>
              </ul>
              <p>Approved refunds are issued back to the original payment method through Safepay (or original bank/wallet account for manual transfers) within <strong>7 to 14 business days</strong>, depending on your issuing bank&apos;s processing times.</p>
            </>
          ),
        },
        {
          heading: "5. Country of Domicile & Governing Law",
          content: <p>{SITE_CONFIG.fullBrand} operates out of and is domiciled in Pakistan. All subscription transactions, cancellations, refunds, and disputes are governed by the laws of the Islamic Republic of Pakistan.</p>,
        },
        {
          heading: "6. Billing Support & Dispute Resolution",
          content: (
            <>
              <p>To request a cancellation, refund, or resolve a billing inquiry, please contact our support team with your organization name, registered email, and payment reference ID:</p>
              <ul className="space-y-1">
                <li>Email: <a href={`mailto:${SITE_CONFIG.email}`} className={LEGAL_LINK_CLASS}>{SITE_CONFIG.email}</a></li>
                <li>Phone / WhatsApp: {SITE_CONFIG.phone}</li>
                <li>Address: {SITE_CONFIG.address.streetAddress}, {SITE_CONFIG.address.addressLocality} {SITE_CONFIG.address.postalCode}, Pakistan</li>
              </ul>
            </>
          ),
        },
      ]}
      footerLinks={[
        { href: "/", label: "Back to Home" },
        { href: "/terms", label: "Terms of Service" },
        { href: "/privacy", label: "Privacy Policy" },
        { href: "/auth/signup", label: "Start Free Trial" },
      ]}
    />
  );
}
