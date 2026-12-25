"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportBackButton } from "@/components/ReportBackButton";
import { usePermissions } from "@/components/PermissionContext";
import { cn } from "@/lib/core/format";

export interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  backHref?: string;
  backLabel?: string;
  showBackButton?: boolean;
  actions?: ReactNode;
  actionPermission?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  className?: string;
}

/**
 * Standard dashboard page header with optional back navigation, icon/badge,
 * refresh action, and permission-gated action buttons.
 */
export function PageHeader({
  title,
  description,
  icon,
  badge,
  backHref,
  backLabel,
  showBackButton = false,
  actions,
  actionPermission,
  onRefresh,
  refreshing = false,
  className,
}: PageHeaderProps) {
  const { hasPermission } = usePermissions();
  const canRenderActions =
    !actionPermission || hasPermission(actionPermission);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6",
        className
      )}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {showBackButton && (
          <ReportBackButton fallbackHref={backHref || "/dashboard"} />
        )}
        {!showBackButton && backHref && (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors shrink-0 mt-1 sm:mt-0"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel && <span>{backLabel}</span>}
          </Link>
        )}
        {icon && (
          <div className="shrink-0 flex items-center justify-center">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              {description}
            </p>
          )}
        </div>
      </div>

      {(onRefresh || (actions && canRenderActions)) && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onRefresh && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={refreshing}
              title="Refresh"
              className="h-9"
            >
              <RefreshCw
                className={cn("h-4 w-4", refreshing && "animate-spin")}
              />
            </Button>
          )}
          {canRenderActions && actions}
        </div>
      )}
    </div>
  );
}
