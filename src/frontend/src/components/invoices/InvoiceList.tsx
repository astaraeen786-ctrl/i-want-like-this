import { SurfaceCard } from "@/components/PageContainer";
import { InvoiceRow } from "@/components/invoices/InvoiceRow";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useApprovedInvoicesForExport,
  useInvoices,
  useMarkInvoicePaid,
} from "@/hooks/useQueries";
import { buildApprovedInvoicesCsv, downloadCsv } from "@/lib/csv-export";
import { formatCents } from "@/lib/money";
import {
  LEDGER_CURRENCIES,
  type PartyLedger,
  buildAccountantCsv,
  buildLedger,
  printMonthlyLedgerSummary,
} from "@/services/ledger";
import { setActiveInvoiceHistoryDate } from "@/services/localInvoices";
import { type ShareResult, shareFile, shareText } from "@/services/nativeShare";
import type { InvoiceSummary, PaymentStatus } from "@/types";
import { useRouterState } from "@tanstack/react-router";
import { AlertCircle, Download, FileText, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

const SKELETON_IDS = Array.from(
  { length: 4 },
  (_, i) => `invoice-skeleton-${i}`,
);

const COLUMNS = ["Invoice", "Date", "Total", "Review", "Payment"];

const EXPORT_FILENAME = "pearly-approved-invoices.csv";

type InvoiceView = "invoices" | "khata";

function parsePaymentFilter(value: string): PaymentStatus | "all" {
  if (value === "draft" || value === "unpaid" || value === "paid") {
    return value;
  }
  return "all";
}

/** The signed-in user's invoice list with loading, error and empty states. */
export function InvoiceList() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const { data, isLoading, isError, refetch, isFetching } = useInvoices();
  const invoices: InvoiceSummary[] = data ?? [];
  const exportQuery = useApprovedInvoicesForExport();
  const markPaid = useMarkInvoicePaid();
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | "all">(
    "all",
  );
  const [view, setView] = useState<InvoiceView>(
    pathname === "/khata" ? "khata" : "invoices",
  );
  const [activeDate, setActiveDate] = useState("recent");
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportPending, setExportPending] = useState(false);
  const [accountingMonth, setAccountingMonth] = useState(
    new Date().toISOString().slice(0, 7),
  );
  useEffect(() => {
    setActiveInvoiceHistoryDate(null);
  }, []);
  useEffect(() => {
    setView(pathname === "/khata" ? "khata" : "invoices");
  }, [pathname]);
  const selectHistoryDate = (date: string) => {
    setActiveDate(date);
    setActiveInvoiceHistoryDate(date === "recent" ? null : date);
  };
  const approved = exportQuery.data ?? [];
  const availableDates = [
    ...new Set(invoices.map((invoice) => invoice.invoiceDate)),
  ]
    .filter(Boolean)
    .sort((left, right) => right.localeCompare(left))
    .slice(0, 6);
  const dateInvoices =
    activeDate === "recent"
      ? invoices.filter(
          (invoice) => invoice.createdAt >= Date.now() - 24 * 60 * 60 * 1000,
        )
      : invoices.filter((invoice) => invoice.invoiceDate === activeDate);
  const filteredInvoices =
    paymentFilter === "all"
      ? dateInvoices
      : dateInvoices.filter(
          (invoice) => invoice.paymentStatus === paymentFilter,
        );
  const exportDisabled =
    exportPending ||
    exportQuery.isLoading ||
    exportQuery.isFetching ||
    approved.length === 0;

  const handleExport = async () => {
    if (approved.length === 0) return;
    setExportPending(true);
    setExportError(null);
    setExportNotice(null);
    try {
      const csv = buildApprovedInvoicesCsv(approved);
      const file = new File([csv], EXPORT_FILENAME, {
        type: "text/csv;charset=utf-8;",
      });
      const result = await shareFile(file);
      if (result === null) {
        downloadCsv(csv, EXPORT_FILENAME);
        setExportNotice("Your approved invoices CSV was downloaded.");
      } else if (result === "shared") {
        setExportNotice("Your approved invoices CSV is ready to share.");
      }
    } catch (cause) {
      setExportError(
        cause instanceof Error ? cause.message : "Could not export invoices.",
      );
    } finally {
      setExportPending(false);
    }
  };

  return (
    <div data-ocid="invoice.list_section">
      <SurfaceCard>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Your invoices
            </h2>
            <span
              data-ocid="invoice.count"
              className="amount rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"
            >
              {dateInvoices.length}{" "}
              {dateInvoices.length === 1 ? "invoice" : "invoices"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="invoice-payment-filter" className="sr-only">
              Filter invoices by payment status
            </label>
            <select
              id="invoice-payment-filter"
              data-ocid="invoice.payment_filter"
              value={paymentFilter}
              onChange={(event) =>
                setPaymentFilter(parsePaymentFilter(event.target.value))
              }
              className="h-9 rounded-full border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
            </select>
            {approved.length === 0 && !exportQuery.isLoading && (
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Approve an invoice to export
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid="invoice.export_button"
              className="rounded-full border bg-card text-foreground hover:bg-muted press"
              disabled={exportDisabled}
              onClick={() => void handleExport()}
            >
              {exportQuery.isFetching || exportPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Export CSV
            </Button>
          </div>
        </header>
        {(exportNotice || exportError) && (
          <div className="px-5 pt-3">
            {exportNotice && (
              <output className="block text-sm text-success">
                {exportNotice}
              </output>
            )}
            {exportError && (
              <p role="alert" className="text-sm text-destructive">
                {exportError}
              </p>
            )}
          </div>
        )}

        <fieldset className="flex gap-2 border-b border-border px-5 py-3">
          <legend className="sr-only">Invoice views</legend>
          <button
            type="button"
            aria-pressed={view === "invoices"}
            data-ocid="invoice.invoices_tab"
            onClick={() => setView("invoices")}
            className={`press rounded-full px-4 py-2 text-sm font-medium transition-smooth ${
              view === "invoices"
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            Invoices
          </button>
          <button
            type="button"
            aria-pressed={view === "khata"}
            data-ocid="invoice.khata_tab"
            onClick={() => setView("khata")}
            className={`press rounded-full px-4 py-2 text-sm font-medium transition-smooth ${
              view === "khata"
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            Parties / Khata
          </button>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          <label
            htmlFor="accounting-month"
            className="text-xs text-muted-foreground"
          >
            Accountant month
          </label>
          <input
            id="accounting-month"
            type="month"
            value={accountingMonth}
            onChange={(event) => setAccountingMonth(event.target.value)}
            className="h-9 rounded-full border border-border bg-card px-3 text-sm"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() =>
              downloadCsv(
                buildAccountantCsv(invoices, accountingMonth),
                `pearly-accountant-${accountingMonth}.csv`,
              )
            }
          >
            Export tax & Khata CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => printMonthlyLedgerSummary(invoices, accountingMonth)}
          >
            Print monthly PDF
          </Button>
        </div>

        <div
          data-ocid="invoice.history_filter"
          className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3"
        >
          <button
            type="button"
            aria-pressed={activeDate === "recent"}
            onClick={() => selectHistoryDate("recent")}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-smooth ${
              activeDate === "recent"
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted"
            }`}
          >
            Last 24 hours
          </button>
          {availableDates.map((date) => (
            <button
              key={date}
              type="button"
              aria-pressed={activeDate === date}
              onClick={() => selectHistoryDate(date)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-smooth ${
                activeDate === date
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {date}
            </button>
          ))}
          <label htmlFor="invoice-history-date" className="sr-only">
            Choose an invoice date
          </label>
          <input
            id="invoice-history-date"
            type="date"
            data-ocid="invoice.history_date"
            value={activeDate === "recent" ? "" : activeDate}
            onChange={(event) =>
              selectHistoryDate(event.target.value || "recent")
            }
            className="h-8 rounded-full border border-border bg-card px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
          {activeDate !== "recent" && (
            <span className="text-xs text-muted-foreground">
              Showing invoices and Khata for {activeDate}
            </span>
          )}
        </div>

        {view === "khata" ? (
          isLoading ? (
            <div className="space-y-3 p-5" aria-label="Loading party ledger">
              {SKELETON_IDS.map((id) => (
                <Skeleton key={id} className="h-20 w-full rounded-2xl" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
              <p role="alert" className="text-sm text-destructive">
                Couldn’t load the party ledger.
              </p>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            </div>
          ) : (
            <PartyLedgerView invoices={dateInvoices} />
          )
        ) : isLoading ? (
          <div data-ocid="invoice.loading_state" className="space-y-3 p-5">
            {SKELETON_IDS.map((id) => (
              <Skeleton key={id} className="h-12 w-full rounded-2xl" />
            ))}
          </div>
        ) : isError ? (
          <div
            data-ocid="invoice.error_state"
            role="alert"
            className="flex flex-col items-center gap-3 px-6 py-12 text-center"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertCircle className="size-6" aria-hidden="true" />
            </span>
            <p className="font-medium text-foreground">
              Couldn’t load your invoices
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Something went wrong while fetching the list. Please try again.
            </p>
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              data-ocid="invoice.retry_button"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </div>
        ) : invoices.length === 0 ? (
          <div
            data-ocid="invoice.empty_state"
            className="flex flex-col items-center gap-3 px-6 py-14 text-center"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <FileText className="size-6" aria-hidden="true" />
            </span>
            <p className="font-display text-lg font-medium text-foreground">
              No invoices yet
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Upload your first PDF above and we’ll read the vendor, date, line
              items, tax and total for you.
            </p>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <p
            data-ocid="invoice.filtered_empty_state"
            className="px-6 py-10 text-center text-sm text-muted-foreground"
          >
            No invoices match this date and payment filter.
          </p>
        ) : (
          <div className="p-2 sm:p-3">
            <div
              className="hidden grid-cols-[minmax(0,1fr)_8rem_8rem_7rem_7rem_1.5rem] gap-4 px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground md:grid"
              aria-hidden="true"
            >
              {COLUMNS.map((column) => (
                <span
                  key={column}
                  className={column === "Total" ? "text-right" : undefined}
                >
                  {column}
                </span>
              ))}
              <span />
            </div>
            <ul data-ocid="invoice.list" className="space-y-1">
              {filteredInvoices.map((invoice, index) => (
                <InvoiceRow
                  key={invoice.id.toString()}
                  invoice={invoice}
                  index={index + 1}
                  onMarkPaid={() => markPaid.mutate(invoice.id)}
                  markPaidPending={
                    markPaid.isPending && markPaid.variables === invoice.id
                  }
                />
              ))}
            </ul>
          </div>
        )}
        {markPaid.isError && (
          <p
            data-ocid="invoice.mark_paid_error"
            role="alert"
            className="border-t border-border px-5 py-3 text-sm text-destructive"
          >
            {markPaid.error.message}
          </p>
        )}
      </SurfaceCard>
    </div>
  );
}

function amountLines(amounts: PartyLedger["paid"]): string[] {
  return LEDGER_CURRENCIES.filter((currency) => amounts[currency] !== 0n).map(
    (currency) => `${currency} ${formatCents(amounts[currency], currency)}`,
  );
}

function PartyLedgerView({ invoices }: { invoices: InvoiceSummary[] }) {
  const ledger = buildLedger(invoices);
  const [sharingParty, setSharingParty] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sendStatement = async (party: PartyLedger) => {
    setSharingParty(party.name);
    setNotice(null);
    setError(null);
    const partyInvoices = invoices.filter(
      (invoice) =>
        (invoice.vendor.trim() || "Unknown vendor").toLocaleLowerCase() ===
        party.name.toLocaleLowerCase(),
    );
    const details = partyInvoices
      .map(
        (invoice) =>
          `${invoice.invoiceNumber} | ${invoice.invoiceDate || "No date"} | ${invoice.paymentStatus} | ${formatCents(invoice.total, invoice.currency)}`,
      )
      .join("\n");
    const paid = amountLines(party.paid).join(", ") || "—";
    const unpaid = amountLines(party.unpaid).join(", ") || "—";
    const statement = [
      `Pearly account statement — ${party.name}`,
      `${party.invoiceCount} invoice${party.invoiceCount === 1 ? "" : "s"}`,
      `Paid: ${paid}`,
      `Outstanding (Udharo): ${unpaid}`,
      "",
      details,
    ].join("\n");

    try {
      const result: ShareResult = await shareText(
        `Statement for ${party.name}`,
        statement,
      );
      if (result === "shared") setNotice(`Statement shared for ${party.name}.`);
      if (result === "copied") setNotice("Statement copied to the clipboard.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not prepare this statement.",
      );
    } finally {
      setSharingParty(null);
    }
  };

  if (ledger.parties.length === 0) {
    return (
      <p className="px-6 py-12 text-center text-sm text-muted-foreground">
        Parties appear here when you add invoices to your vault.
      </p>
    );
  }

  return (
    <div className="space-y-3 p-4 sm:p-5">
      <p className="px-1 text-sm text-muted-foreground">
        Customer and supplier balances, grouped by the vendor name on each
        invoice. Amounts in different currencies are kept separate.
      </p>
      {notice && (
        <output className="block rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
          {notice}
        </output>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {ledger.parties.map((party, index) => {
          const paid = amountLines(party.paid);
          const unpaid = amountLines(party.unpaid);
          return (
            <li
              key={party.name.toLocaleLowerCase()}
              data-ocid={`ledger.party.${index + 1}`}
              className="glass animate-bubble-pop lift rounded-2xl p-4 sm:p-5"
              style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-medium text-foreground">
                    {party.name}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {party.invoiceCount} invoice
                    {party.invoiceCount === 1 ? "" : "s"}
                  </p>
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">Paid</dt>
                      <dd className="amount mt-0.5 text-foreground">
                        {paid.length ? paid.join(" · ") : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Remaining unpaid · Udharo
                      </dt>
                      <dd className="amount mt-0.5 font-medium text-foreground">
                        {unpaid.length ? unpaid.join(" · ") : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-ocid={`ledger.statement_button.${index + 1}`}
                  disabled={sharingParty === party.name}
                  onClick={() => void sendStatement(party)}
                  className="press shrink-0 rounded-full border bg-card text-foreground hover:bg-muted"
                >
                  {sharingParty === party.name ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : null}
                  Send Statement
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
