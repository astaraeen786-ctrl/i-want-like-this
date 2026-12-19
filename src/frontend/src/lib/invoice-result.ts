import type { InvoiceError, Result_1 } from "@/backend";

/** Human-readable message for a backend `InvoiceError` variant. */
export function invoiceErrorMessage(error: InvoiceError): string {
  switch (error.__kind__) {
    case "notFound":
      return "That invoice could not be found.";
    case "notSignedIn":
      return "Please sign in to continue.";
    case "notOwner":
      return "You can only open your own invoices.";
    case "extractionFailed":
      return error.extractionFailed || "The invoice could not be read.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** Unwrap a backend `Result`, throwing a readable error on the `err` branch. */
export function unwrapResult(result: Result_1) {
  if (result.__kind__ === "ok") return result.ok;
  throw new Error(invoiceErrorMessage(result.err));
}
