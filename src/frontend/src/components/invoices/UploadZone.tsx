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
import { useRef, useState } from "react";

const PHASE_LABEL: Record<string, string> = {
  reading: "Reading PDF on this device…",
  uploading: "Checking with local AI…",
  saving: "Encrypting and saving locally…",
};

function isPdf(file: File): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

/** Dashed drop zone that uploads a PDF, extracts it and links to its review. */
export function UploadZone() {
  const inputRef = useRef<HTMLInputElement>(null);
  const startingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [created, setCreated] = useState<Invoice | null>(null);
  const { uploadPdf, state, isPending, error, warning, reset } =
    useUploadInvoicePdf();

  const start = async (file: File) => {
    if (startingRef.current || isPending) return;
    setLocalError(null);
    setCreated(null);
    reset();
    if (!isPdf(file)) {
      setLocalError("Only PDF invoices are accepted.");
      return;
    }
    startingRef.current = true;
    try {
      const invoice = await uploadPdf(file);
      setCreated(invoice);
    } catch {
      // The hook exposes the error; nothing else to do here.
    } finally {
      startingRef.current = false;
    }
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (isPending) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void start(file);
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
        accept=".pdf,application/pdf"
        className="sr-only"
        data-ocid="upload.input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void start(file);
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
      ) : created ? (
        <div
          data-ocid="upload.success_state"
          className="flex flex-col items-center gap-3"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </span>
          <p className="font-display text-base font-medium text-foreground">
            Invoice added
          </p>
          <p className="max-w-full truncate text-sm text-muted-foreground">
            {created.vendor || created.fileName}
          </p>
          {warning && (
            <output
              data-ocid="upload.warning_state"
              className="max-w-md rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm text-warning-foreground"
            >
              {warning}
            </output>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button asChild size="sm">
              <Link
                to="/invoices/$id"
                params={{ id: created.id.toString() }}
                data-ocid="upload.review_link"
              >
                Review invoice
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-ocid="upload.upload_another_button"
              onClick={() => setCreated(null)}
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
              Drag a PDF here, or choose a file. Only PDF invoices are accepted.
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
