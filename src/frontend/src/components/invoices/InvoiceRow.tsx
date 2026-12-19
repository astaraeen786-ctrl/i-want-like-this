import type { InvoiceSummary } from "@/backend";
import { StatusBadge } from "@/components/StatusBadge";
import { formatInvoiceDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";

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
}: {
  invoice: InvoiceSummary;
  index: number;
}) {
  const href = {
    to: "/invoices/$id" as const,
    params: { id: invoice.id.toString() },
  };
  const delay = `${Math.min(index - 1, 8) * 45}ms`;

  return (
    <li
      data-ocid={`invoice.item.${index}`}
      className="animate-bubble-pop"
      style={{ animationDelay: delay }}
    >
      {/* Desktop row */}
      <Link
        {...href}
        data-ocid={`invoice.link.${index}`}
        className="lift hidden items-center gap-4 rounded-2xl px-4 py-3 transition-smooth hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:grid md:grid-cols-[minmax(0,1fr)_9rem_8rem_8rem_1.5rem]"
      >
        <span className="min-w-0 truncate font-medium text-foreground">
          {vendorLabel(invoice)}
        </span>
        <span className="amount text-sm text-muted-foreground">
          {dateLabel(invoice)}
        </span>
        <span className="amount text-right text-sm text-foreground">
          {formatCents(invoice.total)}
        </span>
        <span>
          <StatusBadge status={invoice.status} />
        </span>
        <ChevronRight
          className="size-4 text-muted-foreground"
          aria-hidden="true"
        />
      </Link>

      {/* Mobile card */}
      <Link
        {...href}
        data-ocid={`invoice.card.${index}`}
        className="lift flex flex-col gap-2 rounded-2xl px-4 py-3 transition-smooth hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:hidden"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="min-w-0 truncate font-medium text-foreground">
            {vendorLabel(invoice)}
          </span>
          <StatusBadge status={invoice.status} />
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="amount text-muted-foreground">
            {dateLabel(invoice)}
          </span>
          <span className="amount text-foreground">
            {formatCents(invoice.total)}
          </span>
        </div>
      </Link>
    </li>
  );
}
