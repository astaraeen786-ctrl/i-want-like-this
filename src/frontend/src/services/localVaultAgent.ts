import { formatCents } from "@/lib/money";
import type { InvoiceSummary } from "@/types";
import { LEDGER_CURRENCIES, buildLedger } from "./ledger";

type AgentLanguage = "English" | "Hindi" | "Nepali" | "Maithili";

const LANGUAGE_HINTS: Record<AgentLanguage, RegExp> = {
  English:
    /\b(the|what|how|much|many|total|paid|pending|unpaid|invoice|review|due)\b/i,
  Hindi:
    /[\u0900-\u097f].*(कितना|कितने|कुल|भुगतान|बाकी|बिल|चालान|भेज)|^(नमस्ते|बताइए|बताओ)/,
  Nepali:
    /[\u0900-\u097f].*(कति|जम्मा|भुक्तानी|बाँकी|बिल|चालान|तिर्न)|^(नमस्कार|कृपया)/,
  Maithili: /[\u0900-\u097f].*(अहाँ|कतेक|कुल|बाकी|भेल|अछि|भुगतान)/,
};

function responseLanguage(
  content: string,
  requestedLanguage?: string,
): AgentLanguage {
  if (
    requestedLanguage === "English" ||
    requestedLanguage === "Hindi" ||
    requestedLanguage === "Nepali" ||
    requestedLanguage === "Maithili"
  ) {
    return requestedLanguage;
  }
  if (LANGUAGE_HINTS.Maithili.test(content)) return "Maithili";
  if (LANGUAGE_HINTS.Nepali.test(content)) return "Nepali";
  if (LANGUAGE_HINTS.Hindi.test(content)) return "Hindi";
  return "English";
}

function renderAmounts(amounts: Record<string, bigint>): string {
  const values = LEDGER_CURRENCIES.filter(
    (currency) => amounts[currency] !== 0n,
  ).map((currency) => formatCents(amounts[currency], currency));
  return values.length ? values.join(" · ") : "0";
}

export function askLocalVaultAgent(
  question: string,
  invoices: InvoiceSummary[],
  requestedLanguage?: string,
): string {
  const language = responseLanguage(question, requestedLanguage);
  const lower = question.toLocaleLowerCase();
  const ledger = buildLedger(invoices);
  const paidCount = invoices.filter(
    (invoice) => invoice.paymentStatus === "paid",
  ).length;
  const unpaid = invoices.filter(
    (invoice) => invoice.paymentStatus === "unpaid",
  );
  const draftCount = invoices.filter(
    (invoice) => invoice.paymentStatus === "draft",
  ).length;
  const reviewInvoices = invoices.filter(
    (invoice) => invoice.status === "needsReview",
  );
  const reviewDetails = reviewInvoices
    .slice(0, 4)
    .map(
      (invoice) =>
        `${invoice.invoiceNumber} (${invoice.vendor || "Unknown vendor"})`,
    )
    .join(", ");
  const largestByCurrency = LEDGER_CURRENCIES.flatMap((currency) => {
    const largest = invoices
      .filter((invoice) => invoice.currency === currency)
      .reduce<InvoiceSummary | null>(
        (current, invoice) =>
          current === null || invoice.total > current.total ? invoice : current,
        null,
      );
    return largest ? [largest] : [];
  });
  const largestDetails = largestByCurrency
    .map(
      (invoice) =>
        `${invoice.vendor || invoice.invoiceNumber}: ${formatCents(invoice.total, invoice.currency)}`,
    )
    .join("; ");
  const asksReview =
    /\b(review|check|problem|issue|needs review)\b/i.test(question) ||
    /जाँच|समीक्षा|समस्या/.test(question);
  const asksLargest =
    /\b(biggest|largest|highest|most expensive)\b/i.test(question) ||
    /सबसे बड़ा|सबसे बड़ी|ठूलो|बेसी/.test(question);
  const asksPaid =
    /\b(paid|collected|received)\b/i.test(question) ||
    /प्राप्त|मिल/.test(question);
  const asksDue =
    /\b(unpaid|pending|due|udhar|udharo|balance)\b/i.test(question) ||
    /बाकी|बाँकी|बकाया|उधार|तिर्न/.test(question);
  const asksTotal =
    /\b(total|volume|sum|how much|summary|overview)\b/i.test(question) ||
    /कुल|जम्मा|कतेक|कति/.test(question);
  const asksCount =
    /\b(how many|count|number of|invoices?)\b/i.test(question) ||
    /कितने|कति|बिल|चालान/.test(question);
  const asksReminder =
    /\b(remind|reminder|message|statement)\b/i.test(question) ||
    /याद दिला|रिमाइंड|स्टेटमेंट|बयान|संदेश|स्मरण/.test(question);
  const mentionedParty = ledger.parties.find((party) =>
    lower.includes(party.name.toLocaleLowerCase()),
  );

  if (language === "Hindi") {
    if (asksReminder) {
      return unpaid.length
        ? `${unpaid.length} इनवॉइस का कुल बकाया ${renderAmounts(ledger.overview.pending)} है। किसी पार्टी का स्टेटमेंट Parties / Khata से भेजें।`
        : "कोई बकाया इनवॉइस नहीं है।";
    }
    if (asksLargest) {
      return largestDetails
        ? `हर मुद्रा में सबसे बड़ा इनवॉइस: ${largestDetails}।`
        : "अभी तुलना करने के लिए कोई इनवॉइस नहीं है।";
    }
    if (asksReview) {
      return `जाँच की ज़रूरत वाले इनवॉइस: ${ledger.overview.needsReview}${reviewDetails ? ` (${reviewDetails})` : ""}। स्वीकृति से पहले इनकी समीक्षा करें।`;
    }
    if (mentionedParty && asksDue) {
      return `${mentionedParty.name} का बकाया: ${renderAmounts(mentionedParty.unpaid)}।`;
    }
    if (mentionedParty && asksPaid) {
      return `${mentionedParty.name} से प्राप्त भुगतान: ${renderAmounts(mentionedParty.paid)}।`;
    }
    if (asksDue) {
      return `बाकी भुगतान वाले ${unpaid.length} इनवॉइस हैं। कुल बकाया: ${renderAmounts(ledger.overview.pending)}।`;
    }
    if (asksPaid) {
      return `${paidCount} इनवॉइस का भुगतान मिला है। कुल प्राप्त राशि: ${renderAmounts(ledger.overview.collected)}।`;
    }
    if (asksTotal || asksCount) {
      return `आपके पास ${invoices.length} इनवॉइस हैं। कुल वॉल्यूम: ${renderAmounts(ledger.overview.volume)}। ${draftCount} ड्राफ्ट हैं।`;
    }
    return `मैं आपके ${invoices.length} सुरक्षित इनवॉइस के आधार पर मदद कर सकता हूँ। कुल वॉल्यूम ${renderAmounts(ledger.overview.volume)} है। भुगतान, बकाया या समीक्षा के बारे में पूछें।`;
  }

  if (language === "Nepali") {
    if (asksReminder) {
      return unpaid.length
        ? `${unpaid.length} इनभ्वाइसको जम्मा बाँकी ${renderAmounts(ledger.overview.pending)} छ। पार्टीको विवरण Parties / Khata बाट पठाउन सक्नुहुन्छ।`
        : "भुक्तानी बाँकी भएको इनभ्वाइस छैन।";
    }
    if (asksLargest) {
      return largestDetails
        ? `प्रत्येक मुद्रामा सबैभन्दा ठूलो इनभ्वाइस: ${largestDetails}।`
        : "तुलना गर्न कुनै इनभ्वाइस छैन।";
    }
    if (asksReview) {
      return `समीक्षा चाहिने इनभ्वाइस: ${ledger.overview.needsReview}${reviewDetails ? ` (${reviewDetails})` : ""}। स्वीकृत गर्नुअघि जाँच गर्नुहोस्।`;
    }
    if (mentionedParty && asksDue) {
      return `${mentionedParty.name} को बाँकी: ${renderAmounts(mentionedParty.unpaid)}।`;
    }
    if (mentionedParty && asksPaid) {
      return `${mentionedParty.name} बाट प्राप्त: ${renderAmounts(mentionedParty.paid)}।`;
    }
    if (asksDue) {
      return `${unpaid.length} इनभ्वाइसको भुक्तानी बाँकी छ। जम्मा बाँकी: ${renderAmounts(ledger.overview.pending)}।`;
    }
    if (asksPaid) {
      return `${paidCount} इनभ्वाइसको भुक्तानी प्राप्त भएको छ। जम्मा प्राप्त: ${renderAmounts(ledger.overview.collected)}।`;
    }
    if (asksTotal || asksCount) {
      return `तपाईंका ${invoices.length} इनभ्वाइस छन्। जम्मा कारोबार: ${renderAmounts(ledger.overview.volume)}। ${draftCount} ड्राफ्ट छन्।`;
    }
    return `म तपाईंका ${invoices.length} सुरक्षित इनभ्वाइसबाट मद्दत गर्न सक्छु। जम्मा कारोबार ${renderAmounts(ledger.overview.volume)} छ। भुक्तानी, बाँकी वा समीक्षा सोध्नुहोस्।`;
  }

  if (language === "Maithili") {
    if (asksReminder) {
      return unpaid.length
        ? `${unpaid.length} इनवॉइसक कुल बाकी ${renderAmounts(ledger.overview.pending)} अछि। पार्टी स्टेटमेंट Parties / Khata सँ पठाउ।`
        : "कोनो भुगतान बाकी नहि अछि।";
    }
    if (asksLargest) {
      return largestDetails
        ? `प्रत्येक मुद्रामे सभसँ पैघ इनवॉइस: ${largestDetails}।`
        : "तुलना करबाक लेल कोनो इनवॉइस नहि अछि।";
    }
    if (asksReview) {
      return `समीक्षा करबाक जरूरतबला इनवॉइस: ${ledger.overview.needsReview}${reviewDetails ? ` (${reviewDetails})` : ""}। स्वीकृति सँ पहिने जाँचू।`;
    }
    if (mentionedParty && asksDue) {
      return `${mentionedParty.name} केर बाकी: ${renderAmounts(mentionedParty.unpaid)}।`;
    }
    if (mentionedParty && asksPaid) {
      return `${mentionedParty.name} सँ प्राप्त भुगतान: ${renderAmounts(mentionedParty.paid)}।`;
    }
    if (asksDue) {
      return `${unpaid.length} इनवॉइसक भुगतान बाकी अछि। कुल बाकी: ${renderAmounts(ledger.overview.pending)}।`;
    }
    if (asksPaid) {
      return `${paidCount} इनवॉइसक भुगतान भेटल अछि। कुल प्राप्त राशि: ${renderAmounts(ledger.overview.collected)}।`;
    }
    if (asksTotal || asksCount) {
      return `अहाँक ${invoices.length} इनवॉइस अछि। कुल वॉल्यूम: ${renderAmounts(ledger.overview.volume)}। ${draftCount} ड्राफ्ट अछि।`;
    }
    return `हम अहाँक ${invoices.length} सुरक्षित इनवॉइसक आधार पर मदद क' सकैत छी। कुल राशि ${renderAmounts(ledger.overview.volume)} अछि। भुगतान, बाकी वा समीक्षा पूछि।`;
  }

  if (asksLargest) {
    return largestDetails
      ? `Largest invoice by currency: ${largestDetails}. I keep currencies separate rather than comparing unlike amounts.`
      : "There are no invoices to compare yet.";
  }
  if (asksReview) {
    return `${ledger.overview.needsReview} invoice${ledger.overview.needsReview === 1 ? "" : "s"} need review before approval.${reviewDetails ? ` Review: ${reviewDetails}.` : ""}`;
  }
  if (mentionedParty && asksDue) {
    return `${mentionedParty.name} has ${renderAmounts(mentionedParty.unpaid)} outstanding.`;
  }
  if (mentionedParty && asksPaid) {
    return `${mentionedParty.name} has paid ${renderAmounts(mentionedParty.paid)}.`;
  }
  if (asksDue) {
    const details = unpaid
      .slice(0, 5)
      .map(
        (invoice) =>
          `${invoice.vendor || invoice.invoiceNumber}: ${formatCents(invoice.total, invoice.currency)}`,
      )
      .join("; ");
    return `${unpaid.length} invoice${unpaid.length === 1 ? "" : "s"} are unpaid, totaling ${renderAmounts(ledger.overview.pending)}.${details ? ` Outstanding: ${details}.` : ""}`;
  }
  if (asksPaid) {
    return `${paidCount} invoice${paidCount === 1 ? "" : "s"} paid; collected ${renderAmounts(ledger.overview.collected)}.`;
  }
  if (asksTotal || asksCount) {
    return `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} in your vault. Total volume: ${renderAmounts(ledger.overview.volume)}. ${draftCount} draft${draftCount === 1 ? "" : "s"} need review.`;
  }
  if (asksReminder) {
    return unpaid.length
      ? `There are ${unpaid.length} unpaid invoices totaling ${renderAmounts(ledger.overview.pending)}. You can send a party statement from Parties / Khata.`
      : "There are no unpaid invoices to remind customers about.";
  }
  return `I can answer questions using the ${invoices.length} invoices decrypted in your vault. Total volume is ${renderAmounts(ledger.overview.volume)}. Ask about paid, unpaid, or invoices needing review.`;
}
