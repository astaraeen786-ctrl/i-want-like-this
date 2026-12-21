import { PageContainer } from "@/components/PageContainer";
import { InvoiceList } from "@/components/invoices/InvoiceList";
import { UploadZone } from "@/components/invoices/UploadZone";

export default function InvoicesPage() {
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

        <UploadZone />
        <InvoiceList />
      </div>
    </PageContainer>
  );
}
