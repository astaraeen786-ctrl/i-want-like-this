import type { InvoiceStatus } from "@/backend";
import { STATUS_LABEL } from "@/lib/status";
import { cn } from "@/lib/utils";

const STATUS_CLASSES: Record<InvoiceStatus, string> = {
  needsReview: "bg-warning/15 text-warning-foreground border-warning/30",
  ready: "bg-accent text-accent-foreground border-accent-foreground/15",
  approved: "bg-success/15 text-success border-success/30",
};

/** Soft pill badge rendering exactly "Needs review", "Ready" or "Approved". */
export function StatusBadge({
  status,
  className,
}: {
  status: InvoiceStatus;
  className?: string;
}) {
  return (
    <span
      data-ocid="invoice.status_badge"
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap animate-status-flash",
        STATUS_CLASSES[status],
        className,
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
