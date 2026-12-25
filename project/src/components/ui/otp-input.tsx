"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface OtpInputProps {
  /** Current code string (digits only, up to `length`). */
  value: string;
  /** Called whenever the OTP value changes. */
  onChange: (value: string) => void;
  /** Number of digit slots. Default: 6. */
  length?: number;
  /** Optional HTML id prefix for each slot (`${idPrefix}-${index}`). Default: "otp". */
  idPrefix?: string;
  /** Disables all digit inputs. */
  disabled?: boolean;
  /** Placeholder shown inside empty slots. */
  placeholder?: string;
  /** Container classes. */
  className?: string;
  /** Per-slot Input classes. */
  inputClassName?: string;
  /** Accessible label prefix (announces `${ariaLabelPrefix} ${index + 1}`). */
  ariaLabelPrefix?: string;
  /** Fired once all `length` digits are filled. */
  onComplete?: (code: string) => void;
}

export function OtpInput({
  value,
  onChange,
  length = 6,
  idPrefix = "otp",
  disabled = false,
  placeholder,
  className,
  inputClassName,
  ariaLabelPrefix = "Verification code digit",
  onComplete,
}: OtpInputProps) {
  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([]);

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(length - 1, index));
    inputRefs.current[clamped]?.focus();
  };

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) {
      onComplete?.(clean);
    }
  };

  const handleChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      const chars = Array.from({ length }, (_, i) => value[i] ?? "");
      chars[index] = "";
      onChange(chars.join("").replace(/\s+$/g, ""));
      return;
    }

    // Support browser OTP autofill or multi-character input into a single slot
    if (digits.length > 1) {
      const chars = Array.from({ length }, (_, i) => value[i] ?? "");
      for (let offset = 0; offset < digits.length && index + offset < length; offset++) {
        chars[index + offset] = digits[offset];
      }
      const joined = chars.join("");
      commit(joined);
      focusSlot(Math.min(index + digits.length, length - 1));
      return;
    }

    const chars = Array.from({ length }, (_, i) => value[i] ?? "");
    chars[index] = digits;
    commit(chars.join(""));
    if (index < length - 1) {
      focusSlot(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !value[index] && index > 0) {
      e.preventDefault();
      const chars = Array.from({ length }, (_, i) => value[i] ?? "");
      chars[index - 1] = "";
      onChange(chars.join(""));
      focusSlot(index - 1);
      return;
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      focusSlot(index - 1);
    } else if (e.key === "ArrowRight" && index < length - 1) {
      e.preventDefault();
      focusSlot(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    commit(pasted);
    focusSlot(Math.min(pasted.length - 1, length - 1));
  };

  return (
    <div
      className={cn("flex items-center justify-center gap-2", className)}
      onPaste={handlePaste}
    >
      {Array.from({ length }).map((_, index) => (
        <Input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          id={`${idPrefix}-${index}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={`${ariaLabelPrefix} ${index + 1}`}
          value={value[index] ?? ""}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          className={cn(
            "w-12 h-12 text-center text-lg font-semibold tabular-nums",
            inputClassName
          )}
        />
      ))}
    </div>
  );
}
