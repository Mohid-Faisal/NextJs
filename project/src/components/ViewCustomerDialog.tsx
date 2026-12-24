"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Customer360View from "@/components/customers/Customer360View";

interface Customer {
  id: number;
  CompanyName?: string;
}

interface ViewCustomerDialogProps {
  customer: Customer | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ViewCustomerDialog({
  customer,
  open,
  onOpenChange,
}: ViewCustomerDialogProps) {
  if (!customer?.id) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="full"
        className="w-[96vw] max-w-[1440px] max-h-[92vh] overflow-y-auto p-4 sm:p-6"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>
            {customer.CompanyName
              ? `${customer.CompanyName} — Customer 360° Profile`
              : "Customer 360° Profile"}
          </DialogTitle>
        </DialogHeader>
        <Customer360View
          customerId={customer.id}
          mode="modal"
          onCloseModal={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
