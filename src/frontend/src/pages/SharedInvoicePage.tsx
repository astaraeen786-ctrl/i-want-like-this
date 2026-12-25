import { PageContainer, SurfaceCard } from "@/components/PageContainer";
import { Button } from "@/components/ui/button";
import { formatInvoiceDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { readSharedInvoice } from "@/services/sharing";
import type { InvoiceSharePayload } from "@/types";
import { AlertCircle, Download, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";

export default function SharedInvoicePage() {
  const [invoice, setInvoice] = useState<InvoiceSharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    readSharedInvoice(window.location.search, window.location.hash)
      .then((shared) => {
        if (active) setInvoice(shared);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "This invoice link could not be opened.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <PageContainer>
        <SurfaceCard className="mx-auto flex max-w-xl items-start gap-3 p-6">
          <AlertCircle
            className="mt-0.5 size-5 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div>
            <h1 className="font-display text-xl font-semibold">
              Invoice link unavailable
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          </div>
        </SurfaceCard>
      </PageContainer>
    );
  }

  if (!invoice) {
    return (
      <PageContainer>
        <p
          data-ocid="share.loading_state"
          className="py-16 text-center text-sm text-muted-foreground"
        >
          Opening shared invoice…
        </p>
      </PageContainer>
    );
  }

  const subtotal = invoice.items.reduce((sum, item) => sum + item.amount, 0n);
  const whatsappNumber = invoice.ownerWhatsApp?.replace(/\D/g, "") ?? "";
  const whatsappMessage = `I have paid invoice ${invoice.invoiceNumber} for ${formatCents(invoice.total, invoice.currency)}.`;
  const whatsappUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`
    : null;

  return (
    <PageContainer>
      <div data-ocid="share.page" className="mx-auto w-full max-w-3xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-primary"
            />
            <span className="font-display text-xl font-semibold tracking-tight">
              Pearly
            </span>
          </div>
          <Button
            type="button"
            data-ocid="share.print_button"
            onClick={() => window.print()}
            className="rounded-full bg-primary-gradient text-primary-foreground shadow-subtle press print:hidden"
          >
            <Download className="size-4" aria-hidden="true" />
            Download PDF / Print
          </Button>
        </header>

        <SurfaceCard className="overflow-hidden">
          <div className="bg-pearl px-6 py-8 sm:px-10">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Invoice <span className="amount">{invoice.invoiceNumber}</span>
            </p>
            <h1 className="mt-2 break-words font-display text-3xl font-semibold tracking-tight text-foreground">
              {invoice.vendor || "Invoice"}
            </h1>
            {invoice.invoiceDate && (
              <p className="amount mt-2 text-sm text-muted-foreground">
                {formatInvoiceDate(invoice.invoiceDate)}
              </p>
            )}
          </div>

          <div className="p-4 sm:p-8">
            <div className="hidden grid-cols-[minmax(0,1fr)_6rem_8rem_8rem] gap-4 border-b border-border px-3 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground sm:grid">
              <span>Description</span>
              <span className="text-right">Quantity</span>
              <span className="text-right">Unit price</span>
              <span className="text-right">Amount</span>
            </div>
            <ul className="divide-y divide-border">
              {invoice.items.map((item, index) => (
                <li
                  key={`${item.description}-${index}`}
                  className="grid gap-2 px-3 py-4 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_8rem] sm:items-center sm:gap-4"
                >
                  <span className="break-words text-sm text-foreground">
                    {item.description || "—"}
                  </span>
                  <span className="amount text-sm text-muted-foreground sm:text-right">
                    <span className="sm:hidden">Qty: </span>
                    {item.quantity.toString()}
                  </span>
                  <span className="amount text-sm text-muted-foreground sm:text-right">
                    <span className="sm:hidden">Unit: </span>
                    {formatCents(item.unitPrice, invoice.currency)}
                  </span>
                  <span className="amount text-sm font-medium text-foreground sm:text-right">
                    {formatCents(item.amount, invoice.currency)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="ml-auto mt-6 w-full max-w-xs space-y-3 border-t border-border pt-5">
              <div className="flex justify-between gap-4 text-sm">
                <dt className="text-muted-foreground">Items subtotal</dt>
                <dd className="amount text-foreground">
                  {formatCents(subtotal, invoice.currency)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="amount text-foreground">
                  {formatCents(invoice.tax, invoice.currency)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 text-sm">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="amount text-foreground">
                  {formatCents(invoice.discount, invoice.currency)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border pt-3 text-base font-semibold">
                <dt>Total</dt>
                <dd className="amount">
                  {formatCents(invoice.total, invoice.currency)}
                </dd>
              </div>
            </dl>
          </div>
        </SurfaceCard>
        {(invoice.paymentQrDataUrl || whatsappUrl) && (
          <SurfaceCard className="mt-5 flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:justify-between sm:text-left">
            {invoice.paymentQrDataUrl && (
              <div className="flex items-center gap-4">
                <img
                  src={invoice.paymentQrDataUrl}
                  alt="Invoice owner’s payment QR code"
                  className="size-28 rounded-xl border border-border bg-white object-contain p-2"
                />
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Scan to pay
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Use your payment app to scan this code.
                  </p>
                </div>
              </div>
            )}
            {whatsappUrl && (
              <Button
                asChild
                data-ocid="share.whatsapp_paid_button"
                className="rounded-full bg-primary-gradient text-primary-foreground shadow-subtle press print:hidden"
              >
                <a href={whatsappUrl} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" aria-hidden="true" />I Have
                  Paid — Notify on WhatsApp
                </a>
              </Button>
            )}
          </SurfaceCard>
        )}
        <p className="mt-4 text-center text-xs text-muted-foreground print:hidden">
          This read-only invoice is encrypted in the link. Only people with the
          complete link can view it.
        </p>
      </div>
    </PageContainer>
  );
}
