import { PaymentStatusBadge } from "@/components/PaymentStatusBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { formatInvoiceDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { InvoiceSummary } from "@/types";
import { Link } from "@tanstack/react-router";
import { Check, ChevronRight } from "lucide-react";

function vendorLabel(invoice: InvoiceSummary): string {
  return invoice.vendor.trim() || invoice.fileName;
}

function dateLabel(invoice: InvoiceSummary): string {
  return invoice.invoiceDate ? formatInvoiceDate(invoice.invoiceDate) : "—";
}

/** One invoice row: a table row on desktop, a stacked card on mobile. */
export function InvoiceRow({
  invoice,
  index,
  onMarkPaid,
  markPaidPending,
}: {
  invoice: InvoiceSummary;
  index: number;
  onMarkPaid: () => void;
  markPaidPending: boolean;
}) {
  const href = {
    to: "/invoices/$id" as const,
    params: { id: invoice.id.toString() },
  };
  const delay = `${Math.min(index - 1, 8) * 45}ms`;

  const markPaidButton =
    invoice.paymentStatus === "unpaid" ? (
      <Button
        type="button"
        size="sm"
        data-ocid={`invoice.mark_paid_button.${index}`}
        aria-label={`Mark ${invoice.invoiceNumber} as paid`}
        disabled={markPaidPending}
        onClick={onMarkPaid}
        className="shrink-0 rounded-full bg-primary-gradient text-primary-foreground shadow-subtle press"
      >
        <Check className="size-4" aria-hidden="true" />
        {markPaidPending ? "Saving…" : "Mark as Paid"}
      </Button>
    ) : null;

  return (
    <li
      data-ocid={`invoice.item.${index}`}
      className="animate-bubble-pop"
      style={{ animationDelay: delay }}
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Link
            {...href}
            data-ocid={`invoice.link.${index}`}
            className="lift hidden items-center gap-4 rounded-2xl px-4 py-3 transition-smooth hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:grid md:grid-cols-[minmax(0,1fr)_8rem_8rem_7rem_7rem_1.5rem]"
          >
            <span className="flex min-w-0 flex-col">
              <span className="amount text-xs text-muted-foreground">
                {invoice.invoiceNumber}
              </span>
              <span className="truncate font-medium text-foreground">
                {vendorLabel(invoice)}
              </span>
            </span>
            <span className="amount text-sm text-muted-foreground">
              {dateLabel(invoice)}
            </span>
            <span className="amount text-right text-sm text-foreground">
              {formatCents(invoice.total, invoice.currency)}
            </span>
            <span>
              <StatusBadge status={invoice.status} />
            </span>
            <span>
              <PaymentStatusBadge status={invoice.paymentStatus} />
            </span>
            <ChevronRight
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </Link>

          <Link
            {...href}
            data-ocid={`invoice.card.${index}`}
            className="lift flex flex-col gap-2 rounded-2xl px-4 py-3 transition-smooth hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:hidden"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex min-w-0 flex-col">
                <span className="amount text-xs text-muted-foreground">
                  {invoice.invoiceNumber}
                </span>
                <span className="truncate font-medium text-foreground">
                  {vendorLabel(invoice)}
                </span>
              </span>
              <span className="flex flex-wrap justify-end gap-1">
                <StatusBadge status={invoice.status} />
                <PaymentStatusBadge status={invoice.paymentStatus} />
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="amount text-muted-foreground">
                {dateLabel(invoice)}
              </span>
              <span className="amount text-foreground">
                {formatCents(invoice.total, invoice.currency)}
              </span>
            </div>
          </Link>
        </div>
        {markPaidButton}
      </div>
    </li>
  );
}
