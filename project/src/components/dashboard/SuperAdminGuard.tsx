"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  getClientSession,
  type ClientSessionUser,
} from "@/lib/clientSession";
import { cn } from "@/lib/core/format";

export interface SuperAdminGuardProps {
  children: ReactNode | ((user: ClientSessionUser) => ReactNode);
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  showBackLink?: boolean;
  actions?: ReactNode;
  forbidden?: boolean;
  className?: string;
}

/**
 * Shared SUPER_ADMIN session guard + SaaS admin sub-page header replacing
 * repeated auth checks and `ShieldAlert` cards across `dashboard/saas/*`.
 */
export function SuperAdminGuard({
  children,
  title,
  description,
  backHref = "/dashboard/saas/organizations",
  backLabel = "Back to SaaS Overview",
  showBackLink = false,
  actions,
  forbidden: externalForbidden = false,
  className,
}: SuperAdminGuardProps) {
  const [checked, setChecked] = useState(false);
  const [user, setUser] = useState<ClientSessionUser | null>(null);

  useEffect(() => {
    let active = true;
    getClientSession().then((sessionUser) => {
      if (!active) return;
      setUser(sessionUser);
      setChecked(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!checked) {
    return (
      <div className="flex items-center justify-center min-h-[300px] text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Verifying super admin access...</span>
      </div>
    );
  }

  const isSuperAdmin =
    !externalForbidden && Boolean(user && user.platformRole === "SUPER_ADMIN");

  if (!isSuperAdmin || !user) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border-rose-200 dark:border-rose-900/50">
          <CardContent className="p-8 flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 flex items-center justify-center">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Super Admin Access Required
            </h2>
            <p className="text-sm text-muted-foreground max-w-md">
              You do not have platform super administrator permissions to view
              or manage this section.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-2">
              <Link href="/dashboard">Return to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className={cn("p-4 sm:p-6 lg:p-8 space-y-6", className)}>
      {(showBackLink || title || actions) && (
        <div className="space-y-2">
          {showBackLink && (
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backLabel}</span>
            </Link>
          )}
          {(title || actions) && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {title && (
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {title}
                  </h1>
                )}
                {description && (
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    {description}
                  </p>
                )}
              </div>
              {actions && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {actions}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {typeof children === "function" ? children(user) : children}
    </div>
  );
}
