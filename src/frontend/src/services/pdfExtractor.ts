import { parseCents } from "@/lib/money";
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
  return {
    vendor: vendorFromText(text),
    invoiceNumber: invoiceNumberFromText(text),
    currency: currencyFromText(text),
    invoiceDate: invoiceDateFromText(text),
    items: [],
    tax: 0n,
    discount: 0n,
    total: totalFromText(text),
  };
}
