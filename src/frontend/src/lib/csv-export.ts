import type { ExportInvoice } from "@/types";

const HEADER = [
  "Invoice number",
  "Vendor",
  "Date",
  "Currency",
  "Tax",
  "Discount",
  "Total",
  "Payment status",
  "Approval status",
] as const;

/** Format integer cents as a plain decimal string (1234 -> "12.34"). */
function centsToDecimal(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** RFC 4180 field escaping: quote when it contains comma, quote or newline. */
function escapeField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function toRow(fields: readonly string[]): string {
  return fields.map(escapeField).join(",");
}

/**
 * Build RFC 4180 CSV text from vault invoices, including currency, approval,
 * and payment status. Money values are plain decimals paired with a currency code.
 */
export function buildInvoicesCsv(rows: ExportInvoice[]): string {
  const lines = [toRow(HEADER)];
  for (const invoice of rows) {
    lines.push(
      toRow([
        invoice.invoiceNumber,
        invoice.vendor,
        invoice.invoiceDate,
        invoice.currency,
        centsToDecimal(invoice.tax),
        centsToDecimal(invoice.discount),
        centsToDecimal(invoice.total),
        invoice.paymentStatus === "paid" ? "Paid" : "Unpaid",
        invoice.approved
          ? "Approved"
          : invoice.status === "needsReview"
            ? "Needs review"
            : "Ready",
      ]),
    );
  }

  return `${lines.join("\r\n")}\r\n`;
}

export function buildApprovedInvoicesCsv(rows: ExportInvoice[]): string {
  return buildInvoicesCsv(rows);
}

/** Trigger a browser download of `text` as a `.csv` file. */
export function downloadCsv(text: string, filename: string): void {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
