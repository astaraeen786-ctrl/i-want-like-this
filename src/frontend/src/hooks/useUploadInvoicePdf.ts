import { isValidIsoDate } from "@/lib/dates";
import { extractPdfScanImages, extractPdfText } from "@/lib/pdf-text";
import { extractInvoiceData } from "@/services/aiAssistant";
import { extractInvoiceFallback } from "@/services/pdfExtractor";
import { getAppSettings } from "@/services/settings";
import type { Invoice } from "@/types";
import { useCallback, useState } from "react";
import { useUploadInvoice } from "./useQueries";

export type UploadPhase = "idle" | "reading" | "uploading" | "saving";

export interface UploadState {
  phase: UploadPhase;
  progress: number;
  fileName: string | null;
}

const IDLE: UploadState = { phase: "idle", progress: 0, fileName: null };
const EXTRACT_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error("Reading this PDF took too long.")),
      ms,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Extract PDF text and store the invoice and original file in encrypted IndexedDB. */
export function useUploadInvoicePdf() {
  const upload = useUploadInvoice();
  const [state, setState] = useState<UploadState>(IDLE);
  const [localError, setLocalError] = useState<Error | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const uploadPdf = useCallback(
    async (file: File): Promise<Invoice> => {
      setLocalError(null);
      setWarning(null);
      setState({ phase: "reading", progress: 0, fileName: file.name });

      let pdfText = "";
      try {
        pdfText = await withTimeout(extractPdfText(file), EXTRACT_TIMEOUT_MS);
      } catch {
        setWarning(
          "Text could not be read from this PDF. It will be saved for manual review.",
        );
      }

      let extracted: Parameters<typeof upload.mutateAsync>[0]["extracted"];
      if (pdfText) {
        const fallback = extractInvoiceFallback(pdfText);
        setState({ phase: "uploading", progress: 0, fileName: file.name });
        try {
          const ai =
            (await extractInvoiceData(pdfText, await getAppSettings())) ??
            fallback;
          extracted = {
            ...fallback,
            ...ai,
            vendor: ai.vendor || fallback.vendor,
            invoiceNumber: ai.invoiceNumber || fallback.invoiceNumber,
            currency: ai.currency ?? fallback.currency,
            invoiceDate: isValidIsoDate(ai.invoiceDate)
              ? ai.invoiceDate
              : fallback.invoiceDate,
            items: ai.items.length ? ai.items : fallback.items,
            tax: ai.tax || fallback.tax,
            discount: ai.discount || fallback.discount,
            total: ai.total || fallback.total,
          };
        } catch (cause) {
          setWarning(
            cause instanceof Error
              ? cause.message
              : "Pearly could not read the invoice. Review it manually.",
          );
          extracted = fallback;
        }
      } else {
        const scanImages = await extractPdfScanImages(file);
        if (scanImages.length) {
          setWarning(
            "This appears to be a scan. Preprocessing is complete; configure Vision AI or review manually.",
          );
        }
        extracted = null;
      }

      setState({ phase: "saving", progress: 90, fileName: file.name });
      try {
        const invoice = await upload.mutateAsync({ file, pdfText, extracted });
        setState({ phase: "saving", progress: 100, fileName: file.name });
        return invoice;
      } catch (cause) {
        const normalized =
          cause instanceof Error
            ? cause
            : new Error("Could not save this invoice in your browser.");
        setLocalError(normalized);
        throw normalized;
      } finally {
        setState(IDLE);
      }
    },
    [upload],
  );

  return {
    uploadPdf,
    state,
    isPending: state.phase !== "idle",
    error: localError ?? upload.error,
    warning,
    reset: () => {
      setLocalError(null);
      setWarning(null);
      upload.reset();
    },
  };
}
