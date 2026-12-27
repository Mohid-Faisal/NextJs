"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

export function PublicToolShell({
  breadcrumbLabel,
  showToolsCrumb = true,
  layout = "standard",
  toolFlag,
  wrapperClassName = "min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8",
  containerClassName = "w-full max-w-7xl mx-auto",
  contentMaxWidth = "max-w-4xl",
  breadcrumbClassName = "mb-4 text-sm text-slate-500",
  children,
}: {
  breadcrumbLabel: string;
  showToolsCrumb?: boolean;
  layout?: "standard" | "split";
  toolFlag?: "remoteArea" | "hsCode" | "volumetric";
  wrapperClassName?: string;
  containerClassName?: string;
  contentMaxWidth?: string;
  breadcrumbClassName?: string;
  children: ReactNode;
}) {
  const [disabled, setDisabled] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/public-tools", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const toolBlocked =
          (toolFlag === "remoteArea" && data.remoteAreaEnabled === false) ||
          (toolFlag === "hsCode" && data.hsCodeEnabled === false) ||
          (toolFlag === "volumetric" && data.volumetricEnabled === false);
        setDisabled(toolBlocked);
      })
      .catch((e) => console.error("Failed to load public tools flag", e));
    return () => { active = false; };
  }, [toolFlag]);

  if (disabled) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">404 Page not found</h1>
      </div>
    );
  }

  const breadcrumb = (
    <nav className={breadcrumbClassName}>
      <Link href="/" className="hover:text-sky-500">Home</Link>
      {showToolsCrumb && <><span className="mx-2">›</span><Link href="/tools" className="hover:text-sky-500">Tools</Link></>}
      <span className="mx-2">›</span>
      <span className="text-sky-500 font-medium">{breadcrumbLabel}</span>
    </nav>
  );

  if (layout === "split") {
    return (
      <div className={wrapperClassName}>
        <div className={`${containerClassName} flex gap-6`}>
          <div className="flex-1 min-w-0 flex justify-end">{breadcrumb}</div>
          <div className={`w-full ${contentMaxWidth} shrink-0`}>{children}</div>
          <div className="flex-1 min-w-0 hidden lg:block" aria-hidden />
        </div>
      </div>
    );
  }

  return (
    <div className={wrapperClassName}>
      <div className={containerClassName}>{breadcrumb}{children}</div>
    </div>
  );
}
