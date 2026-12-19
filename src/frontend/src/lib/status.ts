import type { InvoiceStatus } from "@/backend";

/** Exact badge copy for each invoice status. */
export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  needsReview: "Needs review",
  ready: "Ready",
  approved: "Approved",
};
