import Link from "next/link";
import type { ReactNode } from "react";
import { JsonLd } from "@/components/seo/JsonLd";
import { SITE_CONFIG, getBreadcrumbSchema } from "@/lib/seo";

export const LEGAL_LINK_CLASS = "text-blue-600 dark:text-blue-400 hover:underline font-medium";

export function LegalPage({
  title, path, effectiveDate, sections, footerLinks,
}: {
  title: string; path: string; effectiveDate: string;
  sections: { heading: string; content: ReactNode }[];
  footerLinks: { href: string; label: string }[];
}) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 py-14 px-4 sm:px-6 lg:px-8">
      <JsonLd data={getBreadcrumbSchema([{ name: "Home", path: "/" }, { name: title, path }])} />
      <article className="mx-auto max-w-3xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 sm:p-10 shadow-sm space-y-6">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400">
          <Link href="/" className="hover:text-blue-600 dark:hover:text-blue-400">Home</Link>
          <span className="mx-2">/</span>
          <span>{title}</span>
        </nav>
        <header className="space-y-2 border-b border-slate-100 dark:border-zinc-800 pb-6">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Effective Date: {effectiveDate} · {SITE_CONFIG.fullBrand}</p>
        </header>
        {sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{section.heading}</h2>
            <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">{section.content}</div>
          </section>
        ))}
        <footer className="pt-6 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap gap-4 text-sm font-medium">
          {footerLinks.map((link) => (
            <Link key={link.href} href={link.href} className="text-blue-600 dark:text-blue-400 hover:underline">{link.label}</Link>
          ))}
        </footer>
      </article>
    </div>
  );
}
