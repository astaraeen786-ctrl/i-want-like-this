function cleanPartyText(v:unknown):string{const s=typeof v==="string"?v.trim():"";if(!s)return"Unnamed Party";if(/[\u0080-\u009F\uFFFD]/.test(s)||(/[^\x20-\x7E\u0900-\u0D7F]/.test(s)&&s.length>6))return"Legacy Encrypted Record";return s;}
function sanitizeDisplayLabel(v?:string|null){if(!v)return"Unnamed Party";const s=v.trim();return/[\u0080-\u009F\uFFFD]/.test(s)||(/[^\x20-\x7E\u0900-\u0D7F]/.test(s)&&s.length>8)?"Locked / Legacy Encrypted Party":s;}
import { PageContainer } from "@/components/PageContainer";
import { InvoiceList } from "@/components/invoices/InvoiceList";
import { UploadZone } from "@/components/invoices/UploadZone";
import { useInvoices } from "@/hooks/useQueries";
import { formatCents } from "@/lib/money";
import {
  type CurrencyAmounts,
  LEDGER_CURRENCIES,
  buildLedger,
} from "@/services/ledger";

function currencyTotals(amounts: CurrencyAmounts): string[] {
  return LEDGER_CURRENCIES.filter((currency) => amounts[currency] !== 0n).map(
    (currency) => `${currency} ${formatCents(amounts[currency], currency)}`,
  );
}

export default function InvoicesPage() {
  const { data: invoices, isLoading } = useInvoices();
  const recentInvoices = (invoices ?? []).filter(
    (invoice) => invoice.createdAt >= Date.now() - 24 * 60 * 60 * 1000,
  );
  const ledger = buildLedger(recentInvoices);
  const volume = currencyTotals(ledger.overview.volume);
  const collected = currencyTotals(ledger.overview.collected);
  const pending = currencyTotals(ledger.overview.pending);
  const cards = [
    { label: "Total Volume", values: volume, hint: "Last 24 hours" },
    { label: "Collected (Paid)", values: collected, hint: "Last 24 hours" },
    { label: "Pending (Unpaid)", values: pending, hint: "Outstanding Udharo" },
    {
      label: "Needs Review",
      values: [String(ledger.overview.needsReview)],
      hint: "Last 24 hours",
    },
  ];

  return (
    <PageContainer>
      <div data-ocid="invoices.page" className="space-y-6">
        <header className="animate-fade-rise-lg space-y-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            Invoices
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Add an invoice PDF. Pearly reads its text on this device, checks the
            totals and saves everything in your encrypted local vault.
          </p>
        </header>

        <section
          aria-label="Cashflow overview"
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {cards.map((card, index) => (
            <article
              key={cleanPartyText(card.label)}
              data-ocid={`ledger.summary_card.${index + 1}`}
              className="glass animate-bubble-pop lift rounded-bubble p-4 sm:p-5"
              style={{ animationDelay: `${index * 45}ms` }}
            >
              <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {cleanPartyText(card.label)}
              </h2>
              <div
                className="mt-2 min-h-12 space-y-0.5"
                aria-live="polite"
                aria-busy={isLoading}
              >
                {isLoading ? (
                  <span className="block h-5 w-24 animate-pulse rounded-full bg-muted" />
                ) : card.values.some((value) => value !== "0") ? (
                  card.values.map((value) => (
                    <p
                      key={value}
                      className="amount truncate text-sm font-semibold text-foreground sm:text-base"
                    >
                      {value}
                    </p>
                  ))
                ) : (
                  <p className="amount text-base font-semibold text-foreground">
                    {card.label === "Needs Review" ? "0" : "—"}
                  </p>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{card.hint}</p>
            </article>
          ))}
        </section>

        <UploadZone />
        <InvoiceList />
      </div>
    </PageContainer>
  );
}
