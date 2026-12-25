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
