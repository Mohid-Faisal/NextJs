import Link from "next/link";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  SITE_CONFIG,
  buildPageMetadata,
  getBreadcrumbSchema,
} from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Refund & Cancellation Policy",
  description: `Refund, cancellation, and digital service delivery policy for subscriptions on ${SITE_CONFIG.fullBrand}.`,
  path: "/refund-policy",
});

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 py-14 px-4 sm:px-6 lg:px-8">
      <JsonLd
        data={getBreadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Refund & Cancellation Policy", path: "/refund-policy" },
        ])}
      />

      <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 sm:p-10 shadow-sm space-y-6">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
          <Link href="/" className="hover:text-blue-600 dark:hover:text-blue-400">
            Home
          </Link>
          <span className="mx-2">/</span>
          <span>Refund &amp; Cancellation Policy</span>
        </nav>

        <header className="space-y-2 border-b border-slate-100 dark:border-zinc-800 pb-6">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Refund &amp; Cancellation Policy
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Effective Date: December 2026 · {SITE_CONFIG.fullBrand}
          </p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            1. Service Delivery (Digital SaaS)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {SITE_CONFIG.fullBrand} provides cloud-based courier, cargo, and
            logistics management software (SaaS). No physical goods are shipped
            through this website, and no physical export restrictions apply to
            software subscriptions. Paid subscriptions paid online via card are
            activated automatically within minutes of payment confirmation.
            Manual bank or mobile wallet transfers are activated after receipt
            verification by our billing team, typically within one business day.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            2. Payments &amp; Billing Currency
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Subscription plans are billed on a monthly or annual basis in
            Pakistani Rupees (PKR). Online credit and debit card payments (Visa,
            Mastercard, and PayPak) are processed securely through Safepay, a
            PCI-DSS compliant payment service provider licensed by the State
            Bank of Pakistan. Alternative manual payment methods (Bank Transfer,
            JazzCash, Easypaisa, and SadaPay) are also available.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            3. Cancellation Policy
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Organizations may cancel their subscription at any time without
            cancellation fees by contacting{" "}
            <a
              href={`mailto:${SITE_CONFIG.email}`}
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              {SITE_CONFIG.email}
            </a>{" "}
            from the workspace owner&apos;s registered email address. Following
            cancellation, your workspace remains active until the end of the
            current paid billing period, after which it will not be renewed or
            charged again.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            4. Refund Policy
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            We offer a free trial so organizations can evaluate the platform
            before purchasing a paid plan. Because SaaS access is provisioned
            immediately upon activation, subscription fees for periods already
            used are generally non-refundable. However, you may request a full
            or partial refund within <strong>7 calendar days</strong> of payment
            if:
          </p>
          <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
            <li>You were charged twice or billed an incorrect amount.</li>
            <li>
              Your paid subscription could not be activated due to a verified
              technical error on our platform.
            </li>
            <li>
              A charge was made without authorization (subject to standard
              verification and banking dispute procedures).
            </li>
          </ul>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Approved refunds are issued back to the original payment method
            through Safepay (or original bank/wallet account for manual
            transfers) within <strong>7 to 14 business days</strong>, depending
            on your issuing bank&apos;s processing times.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            5. Country of Domicile &amp; Governing Law
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {SITE_CONFIG.fullBrand} operates out of and is domiciled in
            Pakistan. All subscription transactions, cancellations, refunds, and
            disputes are governed by the laws of the Islamic Republic of
            Pakistan.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            6. Billing Support &amp; Dispute Resolution
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            To request a cancellation, refund, or resolve a billing inquiry,
            please contact our support team with your organization name,
            registered email, and payment reference ID:
          </p>
          <ul className="text-sm text-slate-600 dark:text-slate-300 space-y-1 leading-relaxed">
            <li>
              Email:{" "}
              <a
                href={`mailto:${SITE_CONFIG.email}`}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                {SITE_CONFIG.email}
              </a>
            </li>
            <li>Phone / WhatsApp: {SITE_CONFIG.phone}</li>
            <li>
              Address: {SITE_CONFIG.address.streetAddress},{" "}
              {SITE_CONFIG.address.addressLocality}{" "}
              {SITE_CONFIG.address.postalCode}, Pakistan
            </li>
          </ul>
        </section>

        <footer className="pt-6 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap gap-4 text-sm font-medium">
          <Link href="/" className="text-blue-600 dark:text-blue-400 hover:underline">
            Back to Home
          </Link>
          <Link href="/terms" className="text-blue-600 dark:text-blue-400 hover:underline">
            Terms of Service
          </Link>
          <Link href="/privacy" className="text-blue-600 dark:text-blue-400 hover:underline">
            Privacy Policy
          </Link>
          <Link href="/auth/signup" className="text-blue-600 dark:text-blue-400 hover:underline">
            Start Free Trial
          </Link>
        </footer>
      </article>
    </div>
  );
}
