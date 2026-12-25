import * as React from "react";
import { cn } from "@/lib/utils";

export function getScoreTone(score: number): {
  stroke: string;
  textClass: string;
} {
  const clamped = Math.max(0, Math.min(100, score));
  if (clamped >= 82) {
    return {
      stroke: "#10b981",
      textClass: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (clamped >= 65) {
    return {
      stroke: "#3b82f6",
      textClass: "text-blue-600 dark:text-blue-400",
    };
  }
  if (clamped >= 45) {
    return {
      stroke: "#f59e0b",
      textClass: "text-amber-600 dark:text-amber-400",
    };
  }
  return {
    stroke: "#ef4444",
    textClass: "text-rose-600 dark:text-rose-400",
  };
}

export interface RadialGaugeProps {
  /** Progress percentage from 0 to 100 (automatically clamped). */
  value: number;
  /** Outer width & height in pixels (and SVG viewBox dimension). Default: 72. */
  size?: number;
  /** Ring stroke thickness in viewBox units. Default: 6. */
  strokeWidth?: number;
  /** Explicit SVG stroke color (e.g. "#10b981"). Falls back to `getScoreTone(value)` when `strokeClassName` is unset. */
  strokeColor?: string;
  /** Tailwind stroke class for active arc (e.g. "stroke-pink-500"). */
  strokeClassName?: string;
  /** Tailwind class for the background track ring. */
  trackClassName?: string;
  /** Primary center label (defaults to rounded `value` when `children` is omitted). */
  label?: React.ReactNode;
  /** Secondary caption rendered underneath `label`. */
  subLabel?: React.ReactNode;
  /** Classes applied to the default `label` element. */
  labelClassName?: string;
  /** Classes applied to the default `subLabel` element. */
  subLabelClassName?: string;
  /** Custom center overlay replacing `label` and `subLabel`. */
  children?: React.ReactNode;
  /** Accessible label for the gauge container. */
  ariaLabel?: string;
  /** Wrapper classes. */
  className?: string;
}

export function RadialGauge({
  value,
  size = 72,
  strokeWidth = 6,
  strokeColor,
  strokeClassName,
  trackClassName = "text-slate-200/80 dark:text-zinc-700/80",
  label,
  subLabel,
  labelClassName,
  subLabelClassName,
  children,
  ariaLabel,
  className,
}: RadialGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const half = size / 2;
  const radius = Math.max(1, half - strokeWidth);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const autoTone = !strokeColor && !strokeClassName ? getScoreTone(clamped) : null;
  const resolvedStroke = strokeColor ?? autoTone?.stroke;

  return (
    <div
      role="img"
      aria-label={ariaLabel ?? `${Math.round(clamped)}%`}
      style={{ width: size, height: size }}
      className={cn(
        "relative shrink-0 inline-flex items-center justify-center",
        className
      )}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={half}
          cy={half}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={trackClassName}
        />
        <circle
          cx={half}
          cy={half}
          r={radius}
          fill="none"
          stroke={resolvedStroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={cn(
            "transition-[stroke-dashoffset] duration-500 ease-out",
            strokeClassName
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        {children ?? (
          <>
            <span
              className={cn(
                "text-sm font-extrabold tabular-nums leading-none",
                autoTone?.textClass ?? "text-slate-900 dark:text-white",
                labelClassName
              )}
            >
              {label ?? Math.round(clamped)}
            </span>
            {subLabel !== undefined && subLabel !== null && (
              <span
                className={cn(
                  "text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5",
                  subLabelClassName
                )}
              >
                {subLabel}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export interface HealthScoreGaugeProps {
  score: number;
  tier: string;
  size?: number;
  className?: string;
}

export function HealthScoreGauge({
  score,
  tier,
  size = 72,
  className,
}: HealthScoreGaugeProps) {
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <RadialGauge
      value={clamped}
      size={size}
      strokeWidth={6}
      label={clamped}
      subLabel={tier}
      labelClassName="text-xl font-black"
      ariaLabel={`Health score ${clamped} out of 100 (${tier})`}
      className={className}
    />
  );
}
