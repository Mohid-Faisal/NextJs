"use client";

import type { FormEvent, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/format";

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void | Promise<void>;
  submitLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  submitDisabled?: boolean;
  submitVariant?: "default" | "destructive";
  hideFooter?: boolean;
  footerExtra?: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
}

/**
 * Reusable modal form wrapper with header, scrollable body, and standard
 * Cancel/Submit loading footer.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  onSubmit,
  submitLabel = "Save",
  cancelLabel = "Cancel",
  submitting = false,
  submitDisabled = false,
  submitVariant = "default",
  hideFooter = false,
  footerExtra,
  maxWidthClass = "sm:max-w-lg",
  children,
}: FormDialogProps) {
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void onSubmit?.(e);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto",
          maxWidthClass
        )}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        {onSubmit ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {children}
            {!hideFooter && (
              <DialogFooter className="gap-2 pt-2">
                {footerExtra}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={submitting}
                >
                  {cancelLabel}
                </Button>
                <Button
                  type="submit"
                  variant={submitVariant}
                  disabled={submitting || submitDisabled}
                >
                  {submitting && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  {submitLabel}
                </Button>
              </DialogFooter>
            )}
          </form>
        ) : (
          <div className="space-y-4">
            {children}
            {!hideFooter && (
              <DialogFooter className="gap-2 pt-2">
                {footerExtra}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  {cancelLabel}
                </Button>
              </DialogFooter>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
