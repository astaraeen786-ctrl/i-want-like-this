import type { InvoiceSummary } from "@/backend";
import { SurfaceCard } from "@/components/PageContainer";
import { InvoiceRow } from "@/components/invoices/InvoiceRow";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useApprovedInvoicesForExport, useInvoices } from "@/hooks/useQueries";
import { buildApprovedInvoicesCsv, downloadCsv } from "@/lib/csv-export";
import { AlertCircle, Download, FileText, Loader2 } from "lucide-react";

const SKELETON_IDS = Array.from(
  { length: 4 },
  (_, i) => `invoice-skeleton-${i}`,
);

const COLUMNS = ["Vendor", "Date", "Total", "Status"];

const EXPORT_FILENAME = "pearly-approved-invoices.csv";

/** The signed-in user's invoice list with loading, error and empty states. */
export function InvoiceList() {
  const { data, isLoading, isError, refetch, isFetching } = useInvoices();
  const invoices: InvoiceSummary[] = data ?? [];
  const exportQuery = useApprovedInvoicesForExport();
  const approved = exportQuery.data ?? [];
  const exportDisabled =
    exportQuery.isLoading || exportQuery.isFetching || approved.length === 0;

  const handleExport = () => {
    if (approved.length === 0) return;
    downloadCsv(buildApprovedInvoicesCsv(approved), EXPORT_FILENAME);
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
              {invoices.length} {invoices.length === 1 ? "invoice" : "invoices"}
            </span>
          </div>
          <div className="flex items-center gap-2">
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
              onClick={handleExport}
            >
              {exportQuery.isFetching ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Export CSV
            </Button>
          </div>
        </header>

        {isLoading ? (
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
        ) : (
          <div className="p-2 sm:p-3">
            <div
              className="hidden grid-cols-[minmax(0,1fr)_9rem_8rem_8rem_1.5rem] gap-4 px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground md:grid"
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
              {invoices.map((invoice, index) => (
                <InvoiceRow
                  key={invoice.id.toString()}
                  invoice={invoice}
                  index={index + 1}
                />
              ))}
            </ul>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
