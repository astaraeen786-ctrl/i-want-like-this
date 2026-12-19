import type { ExportInvoice } from "@/backend";

const HEADER = ["Vendor", "Date", "Tax", "Total", "Status"] as const;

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
 * Build RFC 4180 CSV text from the caller's approved invoices. One header row
 * plus one row per invoice; money is plain decimal, status is "Approved".
 */
export function buildApprovedInvoicesCsv(rows: ExportInvoice[]): string {
  const lines = [toRow(HEADER)];
  for (const invoice of rows) {
    lines.push(
      toRow([
        invoice.vendor,
        invoice.invoiceDate,
        centsToDecimal(invoice.tax),
        centsToDecimal(invoice.total),
        "Approved",
      ]),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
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
