import { formatCents } from "@/lib/money";
import type { Currency, InvoiceSummary } from "@/types";

export const LEDGER_CURRENCIES: readonly Currency[] = ["NPR", "INR", "USD"];

export type CurrencyAmounts = Record<Currency, bigint>;

export interface PartyLedger {
  name: string;
  invoiceCount: number;
  paid: CurrencyAmounts;
  unpaid: CurrencyAmounts;
}

export interface LedgerOverview {
  volume: CurrencyAmounts;
  collected: CurrencyAmounts;
  pending: CurrencyAmounts;
  needsReview: number;
}

export interface Ledger {
  overview: LedgerOverview;
  parties: PartyLedger[];
}

export interface MonthlyLedgerSummary {
  month: string;
  sales: CurrencyAmounts;
  taxCollected: CurrencyAmounts;
  receivables: CurrencyAmounts;
  payables: CurrencyAmounts;
  parties: PartyLedger[];
}

function emptyAmounts(): CurrencyAmounts {
  return { NPR: 0n, INR: 0n, USD: 0n };
}

export function buildLedger(invoices: InvoiceSummary[]): Ledger {
  const overview: LedgerOverview = {
    volume: emptyAmounts(),
    collected: emptyAmounts(),
    pending: emptyAmounts(),
    needsReview: 0,
  };
  const partiesByName = new Map<string, PartyLedger>();

  for (const invoice of invoices) {
    overview.volume[invoice.currency] += invoice.total;
    if (invoice.paymentStatus === "paid") {
      overview.collected[invoice.currency] += invoice.total;
    } else if (invoice.paymentStatus === "unpaid") {
      overview.pending[invoice.currency] += invoice.total;
    }
    if (invoice.status === "needsReview") overview.needsReview += 1;

    const name = invoice.vendor.trim() || "Unknown vendor";
    const key = name.toLocaleLowerCase();
    let party = partiesByName.get(key);
    if (!party) {
      party = {
        name,
        invoiceCount: 0,
        paid: emptyAmounts(),
        unpaid: emptyAmounts(),
      };
      partiesByName.set(key, party);
    }
    party.invoiceCount += 1;
    if (invoice.paymentStatus === "paid") {
      party.paid[invoice.currency] += invoice.total;
    } else if (invoice.paymentStatus === "unpaid") {
      party.unpaid[invoice.currency] += invoice.total;
    }
  }

  return {
    overview,
    parties: [...partiesByName.values()].sort((left, right) =>
      left.name.localeCompare(right.name),
    ),
  };
}

export function buildMonthlyLedgerSummary(
  invoices: InvoiceSummary[],
  month: string,
): MonthlyLedgerSummary {
  const sales = emptyAmounts();
  const taxCollected = emptyAmounts();
  const receivables = emptyAmounts();
  const payables = emptyAmounts();
  const monthly = invoices.filter(
    (invoice) => invoice.invoiceDate.slice(0, 7) === month,
  );
  for (const invoice of monthly) {
    sales[invoice.currency] += invoice.total;
    taxCollected[invoice.currency] += invoice.tax;
    if (invoice.paymentStatus === "unpaid") {
      receivables[invoice.currency] += invoice.total;
    } else if (invoice.paymentStatus === "draft") {
      payables[invoice.currency] += invoice.total;
    }
  }
  return {
    month,
    sales,
    taxCollected,
    receivables,
    payables,
    parties: buildLedger(monthly).parties,
  };
}

function csvEscape(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

export function buildAccountantCsv(
  invoices: InvoiceSummary[],
  month: string,
): string {
  const summary = buildMonthlyLedgerSummary(invoices, month);
  const rows: string[] = [
    ["Pearly monthly accountant summary", month].map(csvEscape).join(","),
    "",
  ];
  for (const currency of LEDGER_CURRENCIES) {
    rows.push(
      [
        "Currency",
        currency,
        "Sales",
        formatCents(summary.sales[currency], currency),
        "Tax collected",
        formatCents(summary.taxCollected[currency], currency),
        "Receivables",
        formatCents(summary.receivables[currency], currency),
        "Payables",
        formatCents(summary.payables[currency], currency),
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  rows.push("");
  rows.push(
    ["Party", "Currency", "Invoice count", "Paid", "Outstanding"]
      .map(csvEscape)
      .join(","),
  );
  for (const party of summary.parties) {
    for (const currency of LEDGER_CURRENCIES) {
      rows.push(
        [
          party.name,
          currency,
          party.invoiceCount.toString(),
          formatCents(party.paid[currency], currency),
          formatCents(party.unpaid[currency], currency),
        ]
          .map(csvEscape)
          .join(","),
      );
    }
  }
  return rows.join("\n");
}

export function printMonthlyLedgerSummary(
  invoices: InvoiceSummary[],
  month: string,
): void {
  const summary = buildMonthlyLedgerSummary(invoices, month);
  const escapeHtml = (value: string): string =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const rows = LEDGER_CURRENCIES.map(
    (currency) =>
      `<tr><td>${currency}</td><td>${escapeHtml(formatCents(summary.sales[currency], currency))}</td><td>${escapeHtml(formatCents(summary.taxCollected[currency], currency))}</td><td>${escapeHtml(formatCents(summary.receivables[currency], currency))}</td><td>${escapeHtml(formatCents(summary.payables[currency], currency))}</td></tr>`,
  ).join("");
  const partyRows = summary.parties
    .map(
      (party) =>
        `<tr><td>${escapeHtml(party.name)}</td><td>${party.invoiceCount}</td><td>${LEDGER_CURRENCIES.map((currency) => `${currency} ${escapeHtml(formatCents(party.paid[currency], currency))}`).join("<br>")}</td><td>${LEDGER_CURRENCIES.map((currency) => `${currency} ${escapeHtml(formatCents(party.unpaid[currency], currency))}`).join("<br>")}</td></tr>`,
    )
    .join("");
  const printWindow = window.open("", "_blank", "noopener,noreferrer");
  if (!printWindow)
    throw new Error("Allow pop-ups to print the ledger summary.");
  printWindow.document.write(
    `<!doctype html><html><head><title>Pearly ${escapeHtml(month)}</title><style>@media print{@page{size:auto;margin:12mm}body{font-family:Arial,sans-serif;color:#111}}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:8px;text-align:left}h1{font-size:22px}</style></head><body><h1>Pearly monthly accountant summary — ${escapeHtml(month)}</h1><table><thead><tr><th>Currency</th><th>Sales</th><th>VAT/GST collected</th><th>Receivables</th><th>Payables</th></tr></thead><tbody>${rows}</tbody></table><h2>Party-wise Khata</h2><table><thead><tr><th>Party</th><th>Invoices</th><th>Paid</th><th>Outstanding</th></tr></thead><tbody>${partyRows}</tbody></table></body></html>`,
  );
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
