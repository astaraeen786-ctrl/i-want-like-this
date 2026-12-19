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
            Upload a PDF and we’ll read the vendor, date, line items, tax and
            total — then check the arithmetic for you.
          </p>
        </header>

        <UploadZone />
        <InvoiceList />
      </div>
    </PageContainer>
  );
}
