import { parseCents } from "@/lib/money";
import { sanitizePdfText } from "@/lib/pdf-text";
import type { Currency } from "@/types";
import type { ExtractedInvoice } from "./localInvoices";

function invoiceDateFromText(text: string): string {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) {
    const [, year, month, day] = iso;
    return validIsoDate(year, month, day);
  }

  const regional = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (!regional) return "";
  const [, day, month, year] = regional;
  return validIsoDate(year, month, day);
}

function validIsoDate(year: string, month: string, day: string): string {
  const normalized = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const date = new Date(`${normalized}T00:00:00Z`);
  return Number.isNaN(date.valueOf()) ||
    date.toISOString().slice(0, 10) !== normalized
    ? ""
    : normalized;
}

function currencyFromText(text: string): Currency {
  if (/\bNPR\b|\bNRS?\.?\b/i.test(text)) return "NPR";
  if (/\bINR\b|₹/i.test(text)) return "INR";
  if (/\bRs\.?\s*\d/i.test(text)) return "NPR";
  return "USD";
}

function amountFromLine(line: string): bigint | null {
  const matches = line.match(/-?\d[\d,]*(?:\.\d{1,2})?/g);
  const value = matches?.at(-1);
  return value ? parseCents(value) : null;
}

function totalFromText(text: string): bigint {
  const candidates = text
    .split(/\r?\n/)
    .filter((line) =>
      /\b(grand\s+total|amount\s+due|balance\s+due|total\s+due|invoice\s+total|total)\b/i.test(
        line,
      ),
    )
    .filter((line) => !/\b(subtotal|tax|vat|discount)\b/i.test(line))
    .map(amountFromLine)
    .filter((value): value is bigint => value !== null);
  return candidates.at(-1) ?? 0n;
}

function amountForLabel(text: string, label: RegExp): bigint {
  const amounts = text
    .split(/\r?\n/)
    .filter((line) => label.test(line))
    .map(amountFromLine)
    .filter((value): value is bigint => value !== null);
  return amounts.at(-1) ?? 0n;
}

function lineItemsFromText(text: string): ExtractedInvoice["items"] {
  const ignored =
    /\b(subtotal|grand\s+total|amount\s+due|balance\s+due|total\s+due|invoice\s+total|total|tax|vat|discount)\b/i;
  const rows: ExtractedInvoice["items"] = [];
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  for (const line of lines) {
    if (ignored.test(line)) continue;
    const cells = line
      .split(/\t+|\s{2,}|\|/)
      .map((cell) => cell.trim())
      .filter(Boolean);
    if (cells.length < 3) continue;

    const hasLineAmount = cells.length >= 4;
    const quantityText = cells.at(hasLineAmount ? -3 : -2);
    const quantityMatch = quantityText?.match(/^(\d+)$/);
    const priceCell = cells.at(hasLineAmount ? -2 : -1);
    const unitPrice = priceCell ? parseCents(priceCell) : null;
    const description = cells
      .slice(0, hasLineAmount ? -3 : -2)
      .join(" ")
      .trim();
    if (!quantityMatch || unitPrice === null || !description) continue;

    const quantity = BigInt(quantityMatch[1]);
    rows.push({
      description,
      quantity,
      unitPrice,
      amount: quantity * unitPrice,
    });
  }
  if (rows.length) return rows;

  const headerIndex = lines.findIndex((line) =>
    /\b(description|item|product|qty|quantity|unit\s*price|rate)\b/i.test(line),
  );
  if (headerIndex === -1) return rows;

  for (let index = headerIndex + 1; index < lines.length - 2; index += 1) {
    const description = lines[index];
    if (!description || ignored.test(description)) continue;
    const quantity = lines[index + 1]?.match(/^\d+$/)?.[0];
    const unitPrice = parseCents(lines[index + 2] ?? "");
    if (!quantity || unitPrice === null) continue;

    const parsedQuantity = BigInt(quantity);
    rows.push({
      description,
      quantity: parsedQuantity,
      unitPrice,
      amount: parsedQuantity * unitPrice,
    });
    index += /^\d[\d,]*(?:\.\d{1,2})?$/.test(lines[index + 3] ?? "") ? 3 : 2;
  }
  return rows;
}

function invoiceNumberFromText(text: string): string {
  const match = text.match(
    /^\s*(?:invoice\s*(?:no\.?|number)|bill\s*(?:no\.?|number)|inv)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9/-]{1,})/im,
  );
  return match?.[1] ?? "";
}

function vendorFromText(text: string): string {
  const skipped =
    /^(?:invoice|tax invoice|bill|receipt|date|invoice no\.?|invoice number)\b/i;
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(
        (line) => line.length > 1 && line.length < 100 && !skipped.test(line),
      ) ?? ""
  );
}

/** Extract high-confidence invoice fields without sending text to a service. */
export function extractInvoiceFallback(text: string): ExtractedInvoice {
  const safeText = sanitizePdfText(text);
  return {
    vendor: vendorFromText(safeText),
    invoiceNumber: invoiceNumberFromText(safeText),
    currency: currencyFromText(safeText),
    invoiceDate: invoiceDateFromText(safeText),
    items: lineItemsFromText(safeText),
    tax: amountForLabel(safeText, /\b(?:tax|vat|gst)\b/i),
    discount: amountForLabel(safeText, /\bdiscount\b/i),
    total: totalFromText(safeText),
  };
}
