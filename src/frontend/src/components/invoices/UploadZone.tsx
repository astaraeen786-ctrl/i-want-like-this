import { Button } from "@/components/ui/button";
import { useUploadInvoicePdf } from "@/hooks/useUploadInvoicePdf";
import { cn } from "@/lib/utils";
import type { Invoice } from "@/types";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Loader2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const PHASE_LABEL: Record<string, string> = {
  reading: "Reading PDF on this device…",
  uploading: "Checking with AI…",
  saving: "Encrypting and saving locally…",
};

function isSupportedInvoiceFile(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf") ||
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp"
  );
}

/** Dashed drop zone that uploads a PDF, extracts it and links to its review. */
export function UploadZone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const startingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [created, setCreated] = useState<Invoice[]>([]);
  const { uploadPdf, state, isPending, error, warning, reset } =
    useUploadInvoicePdf();
  useEffect(() => {
    const consume = (event: Event) => {
      const file = (event as CustomEvent<File>).detail;
      if (file) void start([file]);
    };
    window.addEventListener("pearly-share-target", consume);
    return () => window.removeEventListener("pearly-share-target", consume);
  }, []);

  const start = async (files: File[]) => {
    if (startingRef.current || isPending || files.length === 0) return;
    setLocalError(null);
    setCreated([]);
    reset();
    if (files.some((file) => !isSupportedInvoiceFile(file))) {
      setLocalError("Only PDF or receipt image files are accepted.");
      return;
    }
    startingRef.current = true;
    const saved: Invoice[] = [];
    try {
      for (const file of files) {
        saved.push(await uploadPdf(file));
      }
    } catch {
      // The hook exposes the save error; preserve any invoices already saved.
    } finally {
      setCreated(saved);
      startingRef.current = false;
    }
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (isPending) return;
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) void start(files);
  };

  const errorMessage = localError ?? (error ? error.message : null);

  return (
    <div
      data-ocid="upload.dropzone"
      data-dragging={dragging}
      onDragOver={(event) => {
        event.preventDefault();
        if (!isPending) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "dropzone flex flex-col items-center gap-4 rounded-bubble bg-card px-6 py-12 text-center shadow-bubble",
        isPending && "pointer-events-none opacity-90",
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        data-ocid="upload.input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void start(files);
        }}
      />

      {isPending ? (
        <div
          data-ocid="upload.loading_state"
          className="flex w-full max-w-sm flex-col items-center gap-3"
          aria-live="polite"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          </span>
          <p className="font-display text-base font-medium text-foreground">
            {PHASE_LABEL[state.phase] ?? "Reading invoice…"}
          </p>
          {state.fileName && (
            <p className="max-w-full truncate text-sm text-muted-foreground">
              {state.fileName}
            </p>
          )}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary-gradient transition-smooth"
              style={{ width: `${Math.max(8, state.progress)}%` }}
            />
          </div>
        </div>
      ) : created.length > 0 ? (
        <div
          data-ocid="upload.success_state"
          className="flex w-full flex-col items-center gap-3"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <p className="font-display text-base font-medium text-foreground">
            Ready to review
          </p>
          <p className="max-w-full truncate text-sm text-muted-foreground">
            {created.length === 1
              ? "Invoice added"
              : `${created.length} invoices added`}
          </p>
          {warning && (
            <output
              data-ocid="upload.warning_state"
              className="max-w-md rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning-foreground"
            >
              {warning}
            </output>
          )}
          <ul className="w-full max-w-lg space-y-2 text-left">
            {created.map((invoice, index) => (
              <li
                key={invoice.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/70 px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {invoice.vendor || invoice.fileName}
                  </span>
                  <span className="amount text-xs text-muted-foreground">
                    {invoice.invoiceNumber}
                  </span>
                </span>
                <Button asChild size="sm">
                  <Link
                    to="/invoices/$id"
                    params={{ id: invoice.id.toString() }}
                    data-ocid={
                      index === 0
                        ? "upload.review_link"
                        : `upload.review_link.${index + 1}`
                    }
                  >
                    Review
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-ocid="upload.upload_another_button"
              onClick={() => setCreated([])}
            >
              Upload another
            </Button>
          </div>
        </div>
      ) : (
        <>
          <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <FileUp className="size-6" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <p className="font-display text-lg font-medium text-foreground">
              Upload invoice PDF
            </p>
            <p className="text-sm text-muted-foreground">
              Drop one or more PDFs here, or choose files. Only PDF invoices are
              accepted.
            </p>
          </div>
          <Button
            type="button"
            data-ocid="upload.upload_button"
            className="rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-4" aria-hidden="true" />
            Choose PDF
          </Button>
        </>
      )}

      {errorMessage && (
        <div
          data-ocid="upload.error_state"
          role="alert"
          className="flex w-full max-w-md flex-col items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <span className="flex items-center gap-2 text-center">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            {errorMessage}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-ocid="upload.retry_button"
            onClick={() => {
              setLocalError(null);
              reset();
              inputRef.current?.click();
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
