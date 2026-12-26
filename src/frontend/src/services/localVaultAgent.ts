import { formatCents } from "@/lib/money";
import type { AssistantMemory, InvoiceSummary } from "@/types";
import { LEDGER_CURRENCIES, buildLedger } from "./ledger";

type AgentLanguage =
  | "English"
  | "Hindi"
  | "HindiRoman"
  | "Nepali"
  | "NepaliRoman"
  | "Maithili"
  | "MaithiliRoman"
  | "Malayalam";

const LANGUAGE_HINTS: Record<AgentLanguage, RegExp> = {
  English:
    /\b(the|what|how|much|many|total|paid|pending|unpaid|invoice|review|due)\b/i,
  Hindi: /कितना|कितने|कुल|भुगतान|बाकी|बिल|चालान|भेज|नमस्ते|बताइए|बताओ|कैसे|हैं/,
  Nepali: /तपाईं|तपाईँ|कति|जम्मा|भुक्तानी|बाँकी|चालान|तिर्न|नमस्कार|कृपया|कस्तो|भयो|छैन/,
  HindiRoman:
    /\b(?:kiya haal|kya haal|kaise ho|kaisi ho|kaisa hai|kaisi hai|aap kaise|kya kar|batao|theek ho|madad chahiye|namaste|shukriya)\b/i,
  NepaliRoman:
    /\b(?:kasto cha|k cha|tapai|sanchai|garnu|garna huncha|chhu|chhan)\b/i,
  MaithiliRoman:
    /\b(?:ahan|ahã|ki haal achhi|hamar|tohar|karait chhi|ham bhal achhi)\b/i,
  Maithili: /अहाँ|कतेक|बाकी|भेल|अछि|छी|भुगतान/,
  Malayalam: /[\u0d00-\u0d7f]/,
};

function responseLanguage(
  content: string,
  requestedLanguage?: string,
): AgentLanguage {
  if (/\b(?:hindi\s+me|say\s+in\s+hindi)\b/i.test(content)) return "Hindi";
  if (/\b(?:nepali\s+ma|say\s+in\s+nepali)\b/i.test(content)) return "Nepali";
  if (/\b(?:maithili\s+me|say\s+in\s+maithili)\b/i.test(content)) {
    return "Maithili";
  }
  if (/\b(?:malayalam\s+me|say\s+in\s+malayalam)\b/i.test(content)) {
    return "Malayalam";
  }
  if (LANGUAGE_HINTS.Malayalam.test(content)) return "Malayalam";
  if (LANGUAGE_HINTS.Maithili.test(content)) return "Maithili";
  if (LANGUAGE_HINTS.MaithiliRoman.test(content)) return "MaithiliRoman";
  if (LANGUAGE_HINTS.Nepali.test(content)) return "Nepali";
  if (LANGUAGE_HINTS.NepaliRoman.test(content)) return "NepaliRoman";
  if (LANGUAGE_HINTS.Hindi.test(content)) return "Hindi";
  if (LANGUAGE_HINTS.HindiRoman.test(content)) return "HindiRoman";
  if (/[\u0900-\u097f]/.test(content)) return "Hindi";
  if (
    /\b(?:the|what|how|much|many|total|paid|pending|unpaid|invoice|review|due)\b/i.test(
      content,
    )
  ) {
    return "English";
  }
  if (
    requestedLanguage === "English" ||
    requestedLanguage === "Hindi" ||
    requestedLanguage === "Nepali" ||
    requestedLanguage === "Maithili" ||
    requestedLanguage === "Malayalam"
  ) {
    return requestedLanguage;
  }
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
  memory?: AssistantMemory,
): string {
  const language = responseLanguage(
    question,
    requestedLanguage ?? memory?.language,
  );
  const savedName = memory?.preferredName.trim().replace(/[.。]+$/u, "");
  const preferredName =
    savedName && !/^admin$/iu.test(savedName) ? savedName.split(/\s+/)[0] : "";
  if (
    /\b(?:who\s+(?:created|founded|built|developed)\s+(?:you|pearly)|who\s+(?:is|was)\s+(?:your\s+)?(?:creator|founder|builder|developer)|(?:creator|founder|builder|developer)\s+of\s+(?:you|pearly))\b/i.test(
      question,
    )
  ) {
    return "I was created by Admin from Nepal.";
  }
  const lower = question.toLocaleLowerCase();
  const ledger = buildLedger(invoices);
  const paidCount = invoices.filter(
    (invoice) => invoice.paymentStatus === "paid",
  ).length;
  const unpaid = invoices.filter(
    (invoice) => invoice.paymentStatus === "unpaid",
  );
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
    /जाँच|समीक्षा|समस्या|പരിശോധിക്കുക|പ്രശ്നം|പിഴവ്/.test(question);
  const asksLargest =
    /\b(biggest|largest|highest|most expensive)\b/i.test(question) ||
    /सबसे बड़ा|सबसे बड़ी|ठूलो|बेसी|ഏറ്റവും വലിയ|കൂടുതൽ ചെലവുള്ള/.test(question);
  const asksPaid =
    /\b(paid|collected|received)\b/i.test(question) ||
    /प्राप्त|मिल|അടച്ചു|ലഭിച്ചു|പണമടച്ചു/.test(question);
  const asksDue =
    /\b(unpaid|pending|due|udhar|udharo|baki|baaki|tirna|balance)\b/i.test(
      question,
    ) || /बाकी|बाँकी|बकाया|उधार|तिर्न|കുടിശ്ശിക|അടയ്ക്കേണ്ട|ബാക്കി/.test(question);
  const asksTotal =
    /\b(total|volume|sum|how much|summary|overview)\b/i.test(question) ||
    /कुल|जम्मा|कतेक|ആകെ|മൊത്തം/.test(question);
  const asksCount =
    /\b(how many|count|number of|kitne|kitni|kati|katek)\b/i.test(question) ||
    /कितने|कितनी|संख्या|कति(?:\s*(?:वटा|इनभ्वाइस|बिल|चालान))?|எണ്ണം|എത്ര(?:\s*(?:എണ്ണം|ഇൻവോയ്സ്|ബിൽ))?/.test(
      question,
    );
  const asksReminder =
    /\b(remind|reminder|message|statement)\b/i.test(question) ||
    /याद दिला|रिमाइंड|स्टेटमेंट|बयान|संदेश|स्मरण|ഓർമ്മിപ്പി|സന്ദേശം|സ്റ്റേറ്റ്മെന്റ്/.test(
      question,
    );
  const mentionedParty = ledger.parties.find((party) =>
    lower.includes(party.name.toLocaleLowerCase()),
  );
  if (
    /\b(?:what do you remember|what have you remembered|what do you know about me)\b/i.test(
      question,
    )
  ) {
    const remembered = memory?.context.length
      ? ` I remember: ${memory.context.join("; ")}.`
      : "";
    return preferredName
      ? `I remember your name is ${preferredName}.${remembered}`
      : `I haven’t saved any personal context yet.${remembered}`;
  }

  if (language === "HindiRoman") {
    if (asksDue) {
      return `${unpaid.length} invoices ka payment pending hai. Total baki: ${renderAmounts(ledger.overview.pending)}.`;
    }
    if (asksPaid) {
      return `${paidCount} invoices ka payment mil gaya hai. Total received: ${renderAmounts(ledger.overview.collected)}.`;
    }
    if (asksCount && !asksTotal) {
      return `Aapke vault mein ${invoices.length} invoices hain.`;
    }
    if (asksTotal) {
      return `${invoices.length} invoices ka total volume ${renderAmounts(ledger.overview.volume)} hai.`;
    }
    return `Main badhiya hoon${preferredName ? `, ${preferredName}` : ""}! Aap batao, aaj kis cheez mein help karun?`;
  }

  if (language === "NepaliRoman") {
    if (asksDue) {
      return `${unpaid.length} invoice ko bhuktani baki chha. Jam'ma baki: ${renderAmounts(ledger.overview.pending)}.`;
    }
    if (asksCount && !asksTotal) {
      return `Tapai ko vault ma ${invoices.length} invoice chhan.`;
    }
    return `Ma thik chhu${preferredName ? `, ${preferredName}` : ""}! Tapai lai aaja ke ma sahayog garum?`;
  }

  if (language === "MaithiliRoman") {
    if (asksDue) {
      return `${unpaid.length} invoice ke payment baki achhi. Kul baki: ${renderAmounts(ledger.overview.pending)}.`;
    }
    if (asksCount && !asksTotal) {
      return `Ahan ke vault me ${invoices.length} invoice achhi.`;
    }
    return `Ham bhal achhi${preferredName ? `, ${preferredName}` : ""}! Ahan bataau, aaj ki madad kari?`;
  }

  if (language === "Malayalam") {
    if (asksReminder) {
      return unpaid.length
        ? `${unpaid.length} ഇൻവോയ്സുകൾക്ക് പണമടയ്ക്കാനുണ്ട്; ആകെ ബാക്കി ${renderAmounts(ledger.overview.pending)}.`
        : "പണമടയ്ക്കാൻ ബാക്കിയുള്ള ഇൻവോയ്സുകളില്ല.";
    }
    if (asksLargest) {
      return largestDetails
        ? `ഓരോ കറൻസിയിലെയും ഏറ്റവും വലിയ ഇൻവോയ്സ്: ${largestDetails}.`
        : "താരതമ്യം ചെയ്യാൻ ഇൻവോയ്സുകളൊന്നുമില്ല.";
    }
    if (asksReview) {
      return `${ledger.overview.needsReview} ഇൻവോയ്സുകൾ പരിശോധിക്കേണ്ടതുണ്ട്${reviewDetails ? `: ${reviewDetails}` : ""}.`;
    }
    if (mentionedParty && asksDue) {
      return `${mentionedParty.name} നൽകാനുള്ളത്: ${renderAmounts(mentionedParty.unpaid)}.`;
    }
    if (mentionedParty && asksPaid) {
      return `${mentionedParty.name} നൽകിയിരിക്കുന്നത്: ${renderAmounts(mentionedParty.paid)}.`;
    }
    if (asksDue) {
      return `${unpaid.length} ഇൻവോയ്സുകൾക്ക് പണമടയ്ക്കാനുണ്ട്. ആകെ ബാക്കി: ${renderAmounts(ledger.overview.pending)}.`;
    }
    if (asksPaid) {
      return `${paidCount} ഇൻവോയ്സുകൾക്ക് പണം ലഭിച്ചു. ആകെ ലഭിച്ചത്: ${renderAmounts(ledger.overview.collected)}.`;
    }
    if (asksCount && !asksTotal) {
      return `നിങ്ങളുടെ വോൾട്ടിൽ ${invoices.length} ഇൻവോയ്സുകളുണ്ട്.`;
    }
    if (asksTotal) {
      return `${invoices.length} ഇൻവോയ്സുകളുടെ ആകെ വോള്യം: ${renderAmounts(ledger.overview.volume)}.`;
    }
    return `നമസ്കാരം${preferredName ? `, ${preferredName}` : ""}! നിങ്ങളുടെ ഇൻവോയ്സുകളിലും ദൈനംദിന ബിസിനസ് കാര്യങ്ങളിലും സഹായിക്കാൻ ഞാൻ ഇവിടെയുണ്ട്. എന്താണ് ചെയ്യേണ്ടത്?`;
  }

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
    if (asksCount && !asksTotal) {
      return `आपके पास ${invoices.length} इनवॉइस हैं।`;
    }
    if (asksTotal) {
      return `${invoices.length} इनवॉइस का कुल वॉल्यूम: ${renderAmounts(ledger.overview.volume)}।`;
    }
    return `मैं ठीक हूँ${preferredName ? `, ${preferredName}` : ""}! बताइए, आज किस काम में मदद करूँ?`;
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
    if (asksCount && !asksTotal) {
      return `तपाईंका ${invoices.length} इनभ्वाइस छन्।`;
    }
    if (asksTotal) {
      return `${invoices.length} इनभ्वाइसको जम्मा कारोबार: ${renderAmounts(ledger.overview.volume)}।`;
    }
    return `म सन्चै छु${preferredName ? `, ${preferredName}` : ""}! आज के कुरामा सहयोग गरूँ?`;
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
    if (asksCount && !asksTotal) {
      return `अहाँक वॉल्टमे ${invoices.length} इनवॉइस अछि।`;
    }
    if (asksTotal) {
      return `${invoices.length} इनवॉइसक कुल वॉल्यूम: ${renderAmounts(ledger.overview.volume)}।`;
    }
    return `हम नीक छी${preferredName ? `, ${preferredName}` : ""}! कहू, आइ अहाँक कोन काजमे मदद करी?`;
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
  if (asksCount && !asksTotal) {
    return `You have ${invoices.length} invoice${invoices.length === 1 ? "" : "s"} in your vault.`;
  }
  if (asksTotal) {
    return `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} in your vault. Total volume: ${renderAmounts(ledger.overview.volume)}.`;
  }
  if (asksReminder) {
    return unpaid.length
      ? `There are ${unpaid.length} unpaid invoices totaling ${renderAmounts(ledger.overview.pending)}. You can send a party statement from Parties / Khata.`
      : "There are no unpaid invoices to remind customers about.";
  }
  return `I’m doing well${preferredName ? `, ${preferredName}` : ""}, thanks for asking. What can I help you with today?`;
}
