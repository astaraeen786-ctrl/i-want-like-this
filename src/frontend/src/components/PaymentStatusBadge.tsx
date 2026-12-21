import { cn } from "@/lib/utils";
import type { PaymentStatus } from "@/types";

const LABELS: Record<PaymentStatus, string> = {
  draft: "Draft",
  unpaid: "Unpaid",
  paid: "Paid",
};

const STATUS_CLASSES: Record<PaymentStatus, string> = {
  draft: "bg-accent text-accent-foreground border-accent-foreground/15",
  unpaid: "bg-warning/15 text-warning-foreground border-warning/30",
  paid: "bg-success/15 text-success border-success/30",
};

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  return (
    <span
      data-ocid="invoice.payment_status_badge"
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium animate-status-flash",
        STATUS_CLASSES[status],
        className,
      )}
    >
      {LABELS[status]}
    </span>
  );
}
