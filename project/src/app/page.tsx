import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  Clock,
  Cloud,
  Headphones,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  SITE_CONFIG,
  buildPageMetadata,
  getFaqSchema,
  getLandingFaqs,
  getSoftwareApplicationSchema,
} from "@/lib/seo";
import {
  FaqAccordion,
  HeroDemoButton,
  LandingContactForm,
  PricingSectionClient,
  type PublicPlan,
} from "@/components/landing/LandingInteractive";
import OperationsWorkbench from "@/components/landing/OperationsWorkbench";
import { ReviewsSection } from "@/components/landing/ReviewsSection";
import { getLandingReviews } from "@/lib/reviews";
import { syncPlanFeaturesList } from "@/lib/planFeatures";
import { getLocalPricingContext, resolveVisitorCountryAsync } from "@/lib/planPricing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: `${SITE_CONFIG.fullBrand} — All-In-One Courier & Cargo Management SaaS`,
  description: SITE_CONFIG.description,
  path: "/",
  keywords: [...SITE_CONFIG.keywords],
});

const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: 1,
    code: "starter",
    name: "Starter",
    priceMonthly: 7500,
    currency: "PKR",
    maxUsers: 1,
    maxShipmentsPerMonth: 100,
    description: "Built for solo couriers and emerging dispatch desks.",
    featuresList: [
      "100 shipments/month",
      "1 user limit",
      "1 branch limit",
      "Real-time shipment tracking",
      "Automated waybill & invoice PDFs",
    ],
    yearlyDiscountPercent: 20,
  },
  {
    id: 2,
    code: "growth",
    name: "Growth",
    priceMonthly: 18000,
    currency: "PKR",
    maxUsers: 5,
    maxShipmentsPerMonth: 300,
    description: "Ideal for multi-branch courier teams scaling daily volume.",
    featuresList: [
      "300 shipments/month",
      "5 users limit",
      "3 branches limit",
      "Remote Area Lookup included",
      "Role-based permissions & team portal",
    ],
    yearlyDiscountPercent: 20,
  },
  {
    id: 3,
    code: "pro",
    name: "Pro",
    priceMonthly: 35000,
    currency: "PKR",
    maxUsers: 10,
    maxShipmentsPerMonth: 500,
    description: "Full ERP + double-entry accounting for high-volume cargo hubs.",
    featuresList: [
      "500 shipments/month",
      "10 users limit",
      "5 branches limit",
      "Double-entry general ledger & AR/AP",
      "Remote Area Lookup & full reports",
    ],
    yearlyDiscountPercent: 20,
  },
];

const DISPATCH_PILLARS = [
  {
    title: "Multi-Branch",
    subtitle: "Manage all branches from one system",
    description:
      "Operate isolated courier workspaces with custom branding, branch invoice prefixes, multi-currency billing, and centralized oversight.",
    icon: Users,
  },
  {
    title: "Real-Time",
    subtitle: "Tracking & Updates",
    description:
      "Give shippers and recipients instant milestone visibility through branded public tracking pages with booking ID lookup and live delivery timelines.",
    icon: Clock,
  },
  {
    title: "Automated",
    subtitle: "Reduce manual work & save time",
    description:
      "Calculate accurate air, freight, and express quotes from carrier rate lists, country zones, volumetric divisors, and remote-area checks.",
    icon: Settings,
  },
  {
    title: "Secure",
    subtitle: "Your Data, Our Priority",
    description:
      "Role-based permissions, isolated tenant workspaces, and encrypted session controls safeguard every branch's shipments and accounts.",
    icon: ShieldCheck,
  },
  {
    title: "Cloud Based",
    subtitle: "Access Anywhere, Anytime",
    description:
      "Book consignments, generate print-ready PDF waybills, and review ledgers from any desktop or mobile browser with zero local setup.",
    icon: Cloud,
  },
  {
    title: "Dedicated Support",
    subtitle: "We're here for you, every step of the way",
    description:
      "Hands-on onboarding for rate sheet migration, branch setup, and responsive support whenever your dispatch team needs help.",
    icon: Headphones,
  },
];

const FINANCIAL_CAPABILITIES = [
  {
    title: "Double-entry accounting and invoicing",
    description:
      "Generate invoices, credit and debit notes, and payment allocations that post directly to your Chart of Accounts, AR/AP, and P&L.",
  },
  {
    title: "Role-based access and security",
    description:
      "Control Owner, Admin, Staff, and Accountant permissions with server-side session revocation and strict organization data isolation.",
  },
  {
    title: "Bulk imports and print-ready PDFs",
    description:
      "Batch upload shipments, payments, and rate sheets from spreadsheets while producing crisp PDF waybills, receipts, and tax invoices.",
  },
];

const STEPS = [
  {
    step: "Step 1",
    title: "Create your courier workspace",
    description:
      "Sign up in minutes, upload your company mark and invoice prefix, and invite branch staff with granular role permissions.",
    image: "/landing/step-1-workspace.jpg",
    alt: "Modern bright courier operations desk with cloud logistics workspace on laptop",
  },
  {
    step: "Step 2",
    title: "Configure rates and book shipments",
    description:
      "Import carrier rate sheets and remote area rules, quote clients accurately, and issue branded waybills and invoices in one click.",
    image: "/landing/step-2-rates.jpg",
    alt: "Sealed courier parcels on a digital scale with barcode scanner and shipping labels",
  },
  {
    step: "Step 3",
    title: "Track, collect, and reconcile live",
    description:
      "Share public tracking links with customers while payments, vendor carrier bills, and general ledger balances stay synced.",
    image: "/landing/step-3-tracking.jpg",
    alt: "White courier delivery van at dispatch bay with logistics coordinator checking live tracking on tablet",
  },
];

function getDefaultChecklist(plan: {
  code: string;
  maxUsers: number;
  maxShipmentsPerMonth: number;
  maxBranches?: number;
}): string[] {
  const userLabel = plan.maxUsers === 1 ? "User" : "Users";
  const branches =
    plan.maxBranches && plan.maxBranches > 0
      ? plan.maxBranches
      : plan.code === "starter"
        ? 1
        : plan.code === "growth"
          ? 3
          : 5;
  const branchLabel = branches === 1 ? "Branch" : "Branches";

  switch (plan.code) {
    case "starter":
      return [
        `${plan.maxShipmentsPerMonth} Shipments/month`,
        `${plan.maxUsers} ${userLabel}`,
        `${branches} ${branchLabel}`,
        "All core features",
        "Excludes Remote Area & Finances",
      ];
    case "growth":
      return [
        `${plan.maxShipmentsPerMonth} Shipments/month`,
        `${plan.maxUsers} ${userLabel}`,
        `${branches} ${branchLabel}`,
        "Remote Area Lookup included",
        "Excludes Finances",
      ];
    case "pro":
    case "pro-plus":
      return [
        `${plan.maxShipmentsPerMonth} Shipments/month`,
        `${plan.maxUsers} ${userLabel}`,
        `${branches} ${branchLabel}`,
        "Remote Area Lookup included",
        "Finances & Reports included",
      ];
    default:
      return [
        `${plan.maxShipmentsPerMonth} Shipments/month`,
        `${plan.maxUsers} ${userLabel}`,
        `${branches} ${branchLabel}`,
        "Real-time shipment tracking",
        "Automated invoicing",
      ];
  }
}

function parsePlanFeatures(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object"
    ? (raw as Record<string, unknown>)
    : {};
}

function getYearlyDiscountPercent(
  featuresObj: Record<string, unknown>,
  monthlyPrice: number
): number {
  const discountRaw = featuresObj.yearlyDiscountPercent;
  if (discountRaw !== undefined && !Number.isNaN(Number(discountRaw))) {
    return Number(discountRaw);
  }
  const annualRaw = featuresObj.annualPrice;
  if (
    annualRaw !== undefined &&
    !Number.isNaN(Number(annualRaw)) &&
    monthlyPrice > 0
  ) {
    return Math.round((1 - Number(annualRaw) / (monthlyPrice * 12)) * 100);
  }
  return 20;
}

async function getLandingPlans(): Promise<{
  plans: PublicPlan[];
  trialDays: number;
  trialDescription?: string;
  trialFeatures?: string[];
}> {
  let pricing = { currency: "PKR", pkrToLocalRate: 1.0 };
  try {
    const reqHeaders = await headers();
    const country = await resolveVisitorCountryAsync(reqHeaders);
    pricing = await getLocalPricingContext(country);
  } catch {
    // Fallback to PKR if headers/rates are unavailable
  }

  const convertFallback = () =>
    FALLBACK_PLANS.map((p) => ({
      ...p,
      priceMonthly: p.priceMonthly * pricing.pkrToLocalRate,
      currency: pricing.currency,
    }));

  try {
    const dbPlans = await prisma.plan.findMany({
      orderBy: { priceMonthlyUsd: "asc" },
    });

    if (!dbPlans.length) {
      return { plans: convertFallback(), trialDays: 7 };
    }

    const trialRow =
      dbPlans.find((p) => p.code === "trial") ??
      dbPlans.find((p) => p.code === "free");
    const trialFeaturesObj = trialRow ? parsePlanFeatures(trialRow.features) : {};
    const trialDaysRaw = Number(trialFeaturesObj.trialDays);
    const trialDays =
      Number.isFinite(trialDaysRaw) && trialDaysRaw > 0 ? trialDaysRaw : 7;
    const trialDescription =
      typeof trialFeaturesObj.description === "string" &&
      trialFeaturesObj.description.trim().length > 0
        ? trialFeaturesObj.description
        : undefined;
    const rawTrialFeatures =
      Array.isArray(trialFeaturesObj.featuresList) &&
      trialFeaturesObj.featuresList.length > 0
        ? syncPlanFeaturesList(trialFeaturesObj.featuresList, { trialDays })
        : undefined;
    const trialFeatures =
      rawTrialFeatures && rawTrialFeatures.length > 0
        ? rawTrialFeatures
        : undefined;

    const paidPlans = dbPlans
      .filter((plan) => {
        if (plan.code === "trial" || plan.code === "free") return false;
        const featuresObj = parsePlanFeatures(plan.features);
        return featuresObj.isActive !== false;
      })
      .map((plan) => {
        const featuresObj = parsePlanFeatures(plan.features);
        const rawPrice = Number(plan.priceMonthlyUsd);
        const baseMonthlyPrice = Number.isFinite(rawPrice) ? rawPrice : 0;
        const monthlyPrice = baseMonthlyPrice * pricing.pkrToLocalRate;
        const maxBranchesRaw = Number(featuresObj.maxBranches);
        const maxBranches =
          Number.isFinite(maxBranchesRaw) && maxBranchesRaw > 0
            ? maxBranchesRaw
            : undefined;
        const syncedList = syncPlanFeaturesList(featuresObj.featuresList, {
          maxShipmentsPerMonth: plan.maxShipmentsPerMonth,
          maxUsers: plan.maxUsers,
          maxBranches,
        });
        const featuresList =
          syncedList.length > 0
            ? syncedList
            : getDefaultChecklist({
                code: plan.code,
                maxUsers: plan.maxUsers,
                maxShipmentsPerMonth: plan.maxShipmentsPerMonth,
                maxBranches,
              });

        const yearlyDiscountPercent = getYearlyDiscountPercent(
          featuresObj,
          baseMonthlyPrice
        );
        const annualRaw = featuresObj.annualPrice;
        const annualPrice =
          annualRaw !== undefined && Number.isFinite(Number(annualRaw))
            ? Number(annualRaw) * pricing.pkrToLocalRate
            : undefined;
        const currency = pricing.currency;

        return {
          id: plan.id,
          code: plan.code,
          name: plan.name,
          priceMonthly: monthlyPrice,
          annualPrice,
          currency,
          maxUsers: plan.maxUsers,
          maxShipmentsPerMonth: plan.maxShipmentsPerMonth,
          description:
            typeof featuresObj.description === "string" &&
            featuresObj.description.trim().length > 0
              ? featuresObj.description
              : `Built for teams managing up to ${plan.maxShipmentsPerMonth} monthly shipments.`,
          featuresList,
          yearlyDiscountPercent,
        };
      });

    return {
      plans: paidPlans.length > 0 ? paidPlans : convertFallback(),
      trialDays,
      trialDescription,
      trialFeatures,
    };
  } catch {
    return { plans: convertFallback(), trialDays: 7 };
  }
}

export default async function HomePage() {
  const [{ plans, trialDays, trialDescription, trialFeatures }, { reviews, summary }] =
    await Promise.all([getLandingPlans(), getLandingReviews()]);
  const landingFaqs = getLandingFaqs(trialDays);

  const softwareOffers = [
    {
      name: `${trialDays}-Day Free Trial`,
      price: 0,
      priceCurrency: plans[0]?.currency || "PKR",
    },
    ...plans.map((p) => ({
      name: p.name,
      price: p.priceMonthly,
      priceCurrency: p.currency,
    })),
  ];

  return (
    <div className="min-h-screen bg-[#F5F9FF] text-[#0B1F3A] overflow-x-clip">
      <JsonLd
        data={[
          getSoftwareApplicationSchema(softwareOffers, summary, reviews),
          getFaqSchema(landingFaqs),
        ]}
      />

      {/* ──────────────── LIGHT DAYTIME HERO (y = 0) ──────────────── */}
      <section className="relative min-h-[82dvh] sm:min-h-[86dvh] bg-gradient-to-br from-[#FFFFFF] via-[#F0F6FF] to-[#DFECFF] text-[#0B1F3A] flex flex-col justify-center pt-28 sm:pt-32 pb-16 sm:pb-20 border-b border-blue-200/70">
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <Image
            src="/landing/hero-courier-logistics.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-right-bottom opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F7FAFF]/88 via-[#F4F8FF]/35 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/55 via-transparent to-[#EFF6FF]/35" />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-screen-2xl px-5 sm:px-8 lg:px-12 my-auto py-8 sm:py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/95 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#0057FF] shadow-xs mb-6">
            <span className="h-2 w-2 rounded-full bg-[#0057FF]" aria-hidden="true" />
            <span>Smart Logistics, Stronger Business</span>
          </div>

          <h1 className="font-display font-extrabold text-[#0B1F3A] text-[clamp(2.75rem,6vw,5.25rem)] leading-[0.98] tracking-[-0.04em] max-w-5xl">
            All-In-One
            <br />
            <span className="text-[#0057FF]">Courier &amp; Cargo</span>
            <br />
            Management SaaS.
          </h1>

          <p className="mt-6 text-base sm:text-lg text-[#334155] max-w-[56ch] leading-[1.6]">
            A complete cloud-based solution to simplify your courier, cargo,
            and logistics operations, empowering you to deliver an exceptional
            experience to your customers.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <HeroDemoButton />
            <Link
              href="/marketplace"
              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white/95 hover:bg-white hover:border-[#0057FF] hover:text-[#0057FF] px-5 py-3.5 text-base font-semibold text-[#0B1F3A] transition-colors duration-200"
            >
              Freight marketplace
            </Link>
            <Link
              href="/#workflow"
              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white/95 hover:bg-white hover:border-blue-300 px-5 py-3.5 text-base font-semibold text-[#0B1F3A] transition-colors duration-200"
            >
              Explore workflow
            </Link>
          </div>
        </div>
      </section>

      {/* ──────────────── CARRIER BOXES & PLATFORM SHOWCASE ──────────────── */}
      <section className="bg-white text-[#0B1F3A] border-b border-blue-100 py-14 sm:py-18">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-3">
                <span
                  className="h-[2px] w-7 bg-[#0057FF]"
                  aria-hidden="true"
                />
                <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF]">
                  Cloud Courier, Cargo &amp; Accounting Platform
                </span>
              </div>

              <h2 className="font-display font-extrabold text-[#0B1F3A] text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.04] tracking-[-0.03em]">
                Command every parcel, branch, and ledger.
              </h2>

              <p className="text-base sm:text-lg text-[#475569] leading-[1.65] max-w-[54ch]">
                Shipment booking, rate cards, country zones, live public
                tracking, and double-entry accounting—built for major global
                carriers and courier teams in one cloud workspace.
              </p>
            </div>

            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <Image
                src="/boxes.png"
                alt="FedEx, DPD, DHL, UPS, SkyNet, Parcelforce Worldwide, Aramex, and Pakistan Post courier boxes"
                width={680}
                height={340}
                className="w-full max-w-2xl h-auto object-contain"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── OPERATIONAL CAPABILITIES ──────────────── */}
      <section
        id="features"
        className="bg-gradient-to-b from-[#EAF2FF] via-[#E5EFFF] to-[#EFF6FF] text-[#0B1F3A] py-14 sm:py-18 border-y border-blue-200/70 scroll-mt-24"
      >
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[300px] sm:min-h-[380px] lg:min-h-[460px] w-full overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-[0_20px_50px_-15px_rgba(11,31,58,0.18)]">
                <Image
                  src="/landing/hub-operations.jpg"
                  alt="Modern international parcel sorting terminal and brushed aluminum cargo containers"
                  fill
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF]">
                  <span className="h-[2px] w-5 bg-[#0057FF]" aria-hidden="true" />
                  Operational Capabilities
                </span>
                <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(1.85rem,3.2vw,2.75rem)] leading-[1.08] tracking-[-0.03em]">
                  Built for daily dispatch speed and multi-branch scale.
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {DISPATCH_PILLARS.map((pillar) => {
                  const Icon = pillar.icon;
                  return (
                    <div
                      key={pillar.title}
                      className="group relative overflow-hidden rounded-xl border border-blue-200/80 bg-white/95 p-4 shadow-[0_4px_18px_-6px_rgba(11,31,58,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0057FF]/50 hover:bg-white hover:shadow-[0_14px_30px_-10px_rgba(0,87,255,0.16)]"
                    >
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-[#0057FF] to-[#3B82F6] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                        aria-hidden="true"
                      />
                      <div className="flex items-start gap-3.5">
                        <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-200/80 bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] text-[#0057FF] shadow-2xs transition-all duration-200 group-hover:border-[#0057FF] group-hover:from-[#0057FF] group-hover:to-[#0046D5] group-hover:text-white">
                          <Icon className="h-4 w-4 stroke-[2]" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold uppercase tracking-[0.07em] text-[#0B1F3A]">
                            {pillar.title}
                          </h3>
                          <p className="mt-1 text-xs text-[#475569] leading-[1.55]">
                            {pillar.description}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── CAPABILITIES BAND B (LIGHT SPLIT) ──────────────── */}
      <section className="bg-white text-[#0B1F3A] py-16 sm:py-20 border-b border-blue-100">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6 order-2 lg:order-1">
              <div className="space-y-3">
                <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF]">
                  Financial Governance
                </span>
                <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(2rem,3.6vw,3.125rem)] leading-[1.06] tracking-[-0.03em]">
                  Financial clarity from waybill to balance sheet.
                </h2>
              </div>

              <div className="space-y-3.5">
                {FINANCIAL_CAPABILITIES.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-blue-100 bg-[#F5F9FF]/75 px-5 py-4 transition-colors duration-200 hover:bg-[#F5F9FF] hover:border-blue-200"
                  >
                    <h3 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2.5">
                      <span
                        className="h-2 w-2 rounded-full bg-[#0057FF] shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item.title}</span>
                    </h3>
                    <p className="mt-1.5 pl-4.5 text-sm sm:text-base text-[#475569] leading-[1.6]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2">
              <div className="relative aspect-[3/2] w-full overflow-hidden rounded-2xl border border-blue-200/80 bg-[#F5F9FF] shadow-[0_16px_40px_-14px_rgba(11,31,58,0.12)]">
                <Image
                  src="/landing/freight-ledger.jpg"
                  alt="Architectural shipping waybill manifests and barcode scanner on light stone"
                  fill
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── INTERACTIVE OPERATIONS WORKBENCH ──────────────── */}
      <section
        id="workflow"
        className="bg-[#F5F9FF] text-[#0B1F3A] py-10 sm:py-12 lg:min-h-[calc(100dvh-5rem)] lg:flex lg:flex-col lg:justify-center lg:py-6 border-b border-blue-100 scroll-mt-20"
      >
        <div className="mx-auto w-full max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-5">
            <div>
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF] mb-1.5">
                <span className="h-[2px] w-5 bg-[#0057FF]" aria-hidden="true" />
                Live Operations Workflow
              </span>
              <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(1.65rem,2.7vw,2.45rem)] leading-[1.08] tracking-[-0.03em]">
                Quote, route, and reconcile in one workspace.
              </h2>
            </div>
            <p className="text-sm sm:text-base text-[#475569] max-w-[46ch] leading-[1.5]">
              Inspect how courier teams calculate carrier rates, share tracking
              links, and automate ledger postings across branches.
            </p>
          </div>

          <OperationsWorkbench />
        </div>
      </section>

      {/* ──────────────── THREE-STEP LAUNCH TIMELINE ──────────────── */}
      <section className="bg-gradient-to-b from-[#EAF2FF]/65 to-[#F5F9FF] text-[#0B1F3A] py-14 sm:py-16 border-b border-blue-100">
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="text-center mx-auto max-w-2xl mb-10 space-y-3">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.14em] text-[#0057FF]">
              Simple Onboarding
            </span>
            <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(2rem,3.6vw,3rem)] leading-[1.06] tracking-[-0.03em]">
              From signup to live dispatch in three steps.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {STEPS.map((item) => (
              <div
                key={item.step}
                className="group flex flex-col rounded-2xl overflow-hidden border border-blue-200/80 bg-white shadow-[0_8px_28px_-12px_rgba(11,31,58,0.1)] hover:shadow-[0_18px_40px_-14px_rgba(0,87,255,0.16)] hover:-translate-y-1 transition-all duration-300"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFF6FF] border-b border-blue-100">
                  <Image
                    src={item.image}
                    alt={item.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white/95 backdrop-blur-sm px-3 py-1 text-xs font-bold text-[#0057FF] shadow-xs tabular-nums">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#0057FF]"
                      aria-hidden="true"
                    />
                    {item.step}
                  </span>
                </div>
                <div className="p-5 sm:p-6 space-y-2 flex-1">
                  <h3 className="text-base font-bold text-[#0B1F3A]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#475569] leading-[1.6]">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────── PRICING ───────────────────────── */}
      <section
        id="pricing"
        className="bg-white text-[#0B1F3A] py-10 sm:py-12 lg:min-h-[calc(100dvh-5rem)] lg:flex lg:flex-col lg:justify-center lg:py-6 border-b border-blue-100 scroll-mt-20"
      >
        <div className="mx-auto w-full max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <PricingSectionClient
            plans={plans}
            trialDays={trialDays}
            trialDescription={trialDescription}
            trialFeatures={trialFeatures}
          />
        </div>
      </section>

      {/* ──────────────────────── REVIEWS & RATINGS ──────────────────────── */}
      <section
        id="reviews"
        className="bg-gradient-to-b from-[#EAF2FF]/80 via-[#EFF6FF] to-[#E8F1FF] text-[#0B1F3A] py-16 sm:py-20 border-b border-blue-200/70 scroll-mt-20"
      >
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <ReviewsSection initialReviews={reviews} initialSummary={summary} />
        </div>
      </section>

      {/* ─────────────────────────── FAQ ─────────────────────────── */}
      <section
        id="faq"
        className="bg-[#F5F9FF] text-[#0B1F3A] py-20 sm:py-24 border-b border-blue-100 scroll-mt-24"
      >
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
            <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-4">
              <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(2rem,3.6vw,3.125rem)] leading-[1.06] tracking-[-0.03em]">
                Answers about Proxima Smart Solutions
              </h2>
              <p className="text-base text-[#475569] leading-[1.6] max-w-[46ch]">
                Everything courier owners, operations managers, and accountants
                ask before migrating from spreadsheets.
              </p>
            </div>

            <div className="lg:col-span-7">
              <FaqAccordion faqs={landingFaqs} />
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────────────── CONTACT ───────────────────────── */}
      <section
        id="contact"
        className="bg-white text-[#0B1F3A] py-16 sm:py-20 scroll-mt-24"
      >
        <div className="mx-auto max-w-screen-2xl px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="space-y-3 @container">
                <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(1.125rem,6.5cqi,2.25rem)] leading-[1.08] tracking-[-0.03em]">
                  Book a walkthrough
                  <br />
                  with our onboarding team
                </h2>
                <p className="text-base text-[#475569] leading-[1.6] max-w-[48ch]">
                  Need help migrating rate sheets, setting up multi-branch
                  workspaces, or activating your team? Reach out directly.
                </p>
              </div>

              <div className="flex-1 min-h-[280px] sm:min-h-[320px] rounded-2xl overflow-hidden border border-blue-200/80 bg-[#F5F9FF] shadow-sm shadow-blue-950/5">
                <iframe
                  title="Proxima Smart Solutions Office Location — Al Hafeez Heights, Galib Road, Lahore"
                  src="https://maps.google.com/maps?q=Al+Hafeez+Heights,+Galib+Road,+Lahore,+Pakistan&t=&z=16&ie=UTF8&iwloc=&output=embed"
                  className="h-full w-full min-h-[280px] sm:min-h-[320px] border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-blue-200/80 bg-[#F5F9FF] p-6 sm:p-10 shadow-sm shadow-blue-950/5">
              <LandingContactForm />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
