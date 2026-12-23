"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import PublicNavbar from "./PublicNavbar";
import { FaWhatsapp } from "react-icons/fa";
import { Mail, MapPin, Phone } from "lucide-react";

const WHATSAPP_NUMBER = "923398984321";
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const showPublicChrome =
    !pathname.startsWith("/dashboard") &&
    !pathname.startsWith("/auth") &&
    pathname !== "/tracking" &&
    pathname !== "/marketplace";

  return (
    <div className="flex min-h-screen flex-col">
      {showPublicChrome && <PublicNavbar />}
      <main className="flex-1">{children}</main>
      {showPublicChrome && (
        <footer className="border-t border-blue-200/70 bg-gradient-to-b from-[#F4F8FF] to-[#EBF3FF] text-[#475569]">
          <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12 py-14">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-4 space-y-4">
                <Link href="/" className="inline-flex items-center gap-2">
                  <Image
                    src="/SaaS-Logo.png"
                    alt="Proxima Smart Solutions (PSS)"
                    width={190}
                    height={52}
                    className="h-11 sm:h-12 w-auto object-contain"
                  />
                </Link>
                <p className="text-base text-[#475569] leading-relaxed max-w-xs">
                  Proxima Smart Solutions (PSS) is a cloud courier, cargo, and
                  logistics management platform for modern delivery teams.
                </p>
              </div>

              <div className="lg:col-span-2">
                <h2 className="text-sm font-semibold text-[#0B1F3A] mb-4">
                  Product
                </h2>
                <ul className="space-y-2.5 text-sm text-[#475569]">
                  <li>
                    <Link
                      href="/#features"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Capabilities
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/#workflow"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Operations workbench
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/#pricing"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Pricing plans
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/tracking"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Track Shipment
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/marketplace"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Global marketplace
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/#faq"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Questions
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-3">
                <h2 className="text-sm font-semibold text-[#0B1F3A] mb-4">
                  Account &amp; legal
                </h2>
                <ul className="space-y-2.5 text-sm text-[#475569]">
                  <li>
                    <Link
                      href="/auth/signup"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Start free trial
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/auth/login"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Sign in to portal
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/privacy"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Privacy policy
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/terms"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Terms of service
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/refund-policy"
                      className="hover:text-[#0057FF] transition-colors duration-200"
                    >
                      Refund &amp; cancellation
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-3">
                <h2 className="text-sm font-semibold text-[#0B1F3A] mb-4">
                  Contact
                </h2>
                <ul className="space-y-3 text-sm text-[#475569]">
                  <li className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[#0057FF]" />
                    <span>
                      Office 1208, 12th Floor, Al Hafeez Heights,
                      <br />
                      Galib Road, Lahore 54660, PK
                    </span>
                  </li>
                  <li>
                    <a
                      href="tel:+923398984321"
                      className="flex items-center gap-2.5 hover:text-[#0057FF] transition-colors duration-200 tabular-nums"
                    >
                      <Phone className="w-4 h-4 shrink-0 text-[#0057FF]" />
                      <span>+92 33 9898 4321</span>
                    </a>
                  </li>
                  <li>
                    <a
                      href="mailto:support@psswwe.com"
                      className="flex items-center gap-2.5 hover:text-[#0057FF] transition-colors duration-200"
                    >
                      <Mail className="w-4 h-4 shrink-0 text-[#0057FF]" />
                      <span>support@psswwe.com</span>
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-12 pt-6 pb-16 sm:pb-0 sm:pr-16 border-t border-blue-200/70 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#475569]">
              <p>
                © {new Date().getFullYear()} Proxima Smart Solutions (PSS). All
                rights reserved.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                <Link
                  href="/privacy"
                  className="hover:text-[#0057FF] transition-colors duration-200"
                >
                  Privacy policy
                </Link>
                <Link
                  href="/terms"
                  className="hover:text-[#0057FF] transition-colors duration-200"
                >
                  Terms of service
                </Link>
                <Link
                  href="/refund-policy"
                  className="hover:text-[#0057FF] transition-colors duration-200"
                >
                  Refund policy
                </Link>
              </div>
            </div>
          </div>
        </footer>
      )}

      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        className="print:hidden fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#07131E] border border-white/20 text-[#25D366] shadow-xl transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[#25D366] focus:ring-offset-2"
      >
        <FaWhatsapp className="h-6 w-6" />
      </a>
    </div>
  );
}
