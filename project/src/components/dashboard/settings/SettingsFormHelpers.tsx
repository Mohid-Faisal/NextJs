"use client";

import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/core/format";

export interface SelectOption {
  value: string;
  label: string;
}

export function Field({
  label,
  htmlFor,
  hint,
  className,
  labelClassName,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  className?: string;
  labelClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className={cn("text-xs font-semibold", labelClassName)}>
        {label}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function SelectField({
  label,
  id,
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  triggerClassName,
  contentClassName,
  hint,
}: {
  label?: string;
  id?: string;
  value: string;
  onValueChange: (val: string) => void;
  options: ReadonlyArray<string | SelectOption>;
  placeholder?: string;
  disabled?: boolean;
  triggerClassName?: string;
  contentClassName?: string;
  hint?: string;
}) {
  const select = (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger id={id} className={triggerClassName}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {options.map((opt) => {
          const item = typeof opt === "string" ? { value: opt, label: opt } : opt;
          return (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
  return label ? (
    <Field label={label} htmlFor={id} hint={hint}>
      {select}
    </Field>
  ) : (
    select
  );
}

export function SegmentedToggle<T extends string>({
  value,
  onChange,
  options,
  className,
  activeClassName = "bg-blue-600 text-white shadow-xs",
}: {
  value: T;
  onChange: (val: T) => void;
  options: Array<{ id: T; label: ReactNode }>;
  className?: string;
  activeClassName?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-0.5", className)}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={cn(
            "px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors",
            value === opt.id
              ? activeClassName
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
