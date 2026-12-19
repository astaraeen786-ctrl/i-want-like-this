mixin () {
  /// Behavioral API documentation for AI assistants (Markdown).
  public query func getApiDoc() : async Text {
    "# Invoice Extraction API\n\n" #
    "This canister stores invoices uploaded by signed-in users and extracts their fields with an AI model. " #
    "Each user sees only their own invoices.\n\n" #
    "## Authentication\n\n" #
    "Sign-in uses Internet Identity. Every invoice method requires a signed (non-anonymous) caller. " #
    "Anonymous callers receive `#notSignedIn` from `uploadInvoice`, `getInvoice`, `updateInvoice` and " #
    "`approveInvoice`; `listInvoices` returns an empty list for anonymous callers. " #
    "The frontend pins an Internet Identity derivation origin; an agent holding the user's II authorization " #
    "derives the correct per-app principal against that origin (e.g. `icp identity link web <name> --app <host>`). " #
    "Such a delegation acts with the user's full authority in this app until it expires.\n\n" #
    "## Authorization\n\n" #
    "Invoices are scoped per owner (the caller's principal). A caller can read, update or approve only invoices " #
    "whose `owner` equals their principal. Requesting another user's invoice id returns `#notOwner`; a missing id " #
    "returns `#notFound`. No other user's data is ever returned.\n\n" #
    "## Units and encodings\n\n" #
    "- Money (`unitPrice`, `amount`, `tax`, `total`) is integer **cents** (minor units) so arithmetic is exact.\n" #
    "- `quantity` is a whole count (`Nat`).\n" #
    "- `invoiceDate` is `YYYY-MM-DD` text (empty when the AI could not read it).\n" #
    "- `createdAt` / `updatedAt` are signed Int nanoseconds from `Time.now()`.\n" #
    "- `fileHash` is the object-storage reference returned by the frontend upload; the PDF bytes live in object storage.\n\n" #
    "## Status derivation\n\n" #
    "`statusOf`: `#approved` when `approved` is true; else `#needsReview` when `needsReview` is true; else `#ready`. " #
    "`needsReview` is computed in code, never by the model: it is true when `sum(item.amount) + tax != total` (in cents).\n\n" #
    "## Methods\n\n" #
    "### uploadInvoice(fileName, fileHash, pdfText) -> Result<Invoice, InvoiceError>\n" #
    "Stores a new invoice for the caller. The frontend sends the PDF's plain text (`pdfText`); the canister cannot " #
    "parse PDF bytes. The backend calls the model (alias `router`) to extract vendor, date, line items, tax and total, " #
    "converts money to cents, and runs the arithmetic check. If the model call fails or its reply cannot be parsed, " #
    "the invoice is still created with empty fields and `needsReview = true` so the user can correct it. " #
    "Not idempotent: each call creates a new invoice.\n\n" #
    "### listInvoices() -> [InvoiceSummary]\n" #
    "Query. Returns the caller's own invoices, newest first. Empty for anonymous callers.\n\n" #
    "### getInvoice(id) -> Result<Invoice, InvoiceError>\n" #
    "Query. Returns one caller-owned invoice, or `#notFound` / `#notOwner`.\n\n" #
    "### updateInvoice(id, vendor, invoiceDate, items, tax, total) -> Result<Invoice, InvoiceError>\n" #
    "Saves corrections to a caller-owned invoice, recomputes `needsReview` with the same code check, and bumps " #
    "`updatedAt`. Idempotent for the same inputs (last write wins).\n\n" #
    "### approveInvoice(id) -> Result<Invoice, InvoiceError>\n" #
    "Sets `approved = true` and bumps `updatedAt`. Approving an already-approved invoice is idempotent.\n\n" #
    "### listApprovedInvoicesForExport() -> [ExportInvoice]\n" #
    "Query. Returns the caller's own **approved** invoices only, for CSV export. Requires a signed-in caller; " #
    "anonymous callers receive an empty array. Scoped per user: only invoices whose `owner` equals the caller's " #
    "principal are returned. Each row carries `id`, `vendor`, `invoiceDate` (`YYYY-MM-DD`, empty when unread), " #
    "`tax` and `total` (integer cents), and `status` (always `#approved`). Rows are ordered deterministically by " #
    "`invoiceDate` ascending (lexicographic, empty first) then `id` ascending. The CSV file itself is built " #
    "client-side from these rows; the canister returns structured data, not a file.\n\n" #
    "## Errors\n\n" #
    "`InvoiceError` variants: `#notSignedIn`, `#notFound`, `#notOwner`, `#extractionFailed : Text`.\n\n" #
    "## Personal business assistant\n\n" #
    "The assistant is a chat that answers everyday business questions in simple language. It reuses the same " #
    "per-user conversation store as the chat endpoints: an assistant thread is a `Conversation` and its turns are " #
    "`Message` records with `role` `#user` / `#assistant`. Create a conversation first with `createConversation`, " #
    "then call `sendAssistantMessage`.\n\n" #
    "### sendAssistantMessage(conversationId, content) -> Result<AssistantTurn, AssistantError>\n" #
    "Update call. Requires a signed (non-anonymous) caller; anonymous callers trap with \"Sign in to use the assistant\". " #
    "The caller must own the conversation (`#notOwner` otherwise; `#notFound` for a missing id). Empty or " #
    "whitespace-only `content` returns `#emptyMessage`. The canister appends the user message, calls the platform " #
    "inference extension on the backend path (model alias `router`, no external LLM HTTP call, no user API key), " #
    "then appends and returns the assistant reply. `AssistantTurn` carries both stored messages " #
    "(`userMessage`, `assistantMessage`), each with `id`, `conversationId`, `role`, `content` and `createdAt` " #
    "(Int nanoseconds). On inference failure the user message stays stored and `#replyFailed` is returned with no " #
    "assistant message. Not idempotent: each call appends a new user turn and a new reply, so retrying after a " #
    "timeout can duplicate the exchange. `AssistantError` variants: `#notSignedIn`, `#notFound`, `#notOwner`, " #
    "`#emptyMessage`, `#replyFailed`.\n\n" #
    "## Owner contact linking\n\n" #
    "Each signed-in principal owns at most one contact record (phone and email). All four methods require a signed " #
    "(non-anonymous) caller; anonymous callers trap with a sign-in message (or `getOwnerContact` returns null). " #
    "A caller only ever reads and edits their own record, keyed by their principal. The email is NOT typed in: it is " #
    "the signed-in user's Internet Identity verified `email` attribute. Update calls read it live from the caller " #
    "attributes the identity presents; the query `getOwnerContact` reads the email persisted by the last update call " #
    "or the sign-in callback. When the identity carries no verified email, the backend uses a deterministic " #
    "principal-derived placeholder address so the code flow still works without a typed input. Only the email is " #
    "verified with a code; the phone is saved and marked as provided.\n\n" #
    "### getOwnerContact() -> ?OwnerContactView\n" #
    "Query. Returns the caller's own saved contact, or null when none is saved. `OwnerContactView` has `phone`, " #
    "`email` (the sign-in verified email, or the principal-derived placeholder when the identity has none), " #
    "`hasSignInEmail` (Bool), `emailVerified` (Bool), `phoneProvided` (Bool), `updatedAt` (Int nanoseconds) and " #
    "`pendingEmail` (the address a code was last issued for, or null).\n\n" #
    "### saveOwnerContact(phone) -> Result<OwnerContactView, OwnerError>\n" #
    "Saves the caller's phone. The email is taken from the sign-in verified email, not passed in. `phone` is " #
    "normalized (spaces/dashes removed) and must be 7–15 digits with an optional leading `+` (`#invalidPhone` " #
    "otherwise); on success `phoneProvided` becomes true. If the sign-in email changed since the last save, " #
    "`emailVerified` resets to false and any pending code is cleared. Idempotent for the same inputs (last write " #
    "wins).\n\n" #
    "### requestEmailVerification() -> Result<VerificationRequest, OwnerError>\n" #
    "Issues a fresh 6-digit code for the caller's sign-in email (expires in 10 minutes). On success returns " #
    "`VerificationRequest { contact : OwnerContactView; code : Text }` — the code is returned so the app can show it " #
    "to the owner to enter. Email delivery is best-effort and never fails the request. Calling again issues a new " #
    "code and replaces the previous one.\n\n" #
    "### verifyOwnerEmail(code) -> Result<OwnerContactView, OwnerError>\n" #
    "Confirms the caller's email with the submitted code. Returns `#noPendingCode` when no code is pending, " #
    "`#codeExpired` when the 10-minute window has passed (the code is discarded), and `#wrongCode` on a mismatch. " #
    "After 5 failed attempts the pending code is discarded. On success `emailVerified` becomes true and the code is " #
    "consumed. `OwnerError` variants: `#notSignedIn`, `#invalidPhone`, `#noEmail`, `#noPendingCode`, `#wrongCode`, " #
    "`#codeExpired`.\n\n" #
    "## Other endpoints\n\n" #
    "`getInferenceCredentials()` mints a short-lived inference key for the signed-in caller (frontend-direct path). " #
    "Conversation endpoints (`createConversation`, `listConversations`, `getConversation`, `appendMessage`, " #
    "`deleteConversation`) manage per-user chat threads. `getApiDoc()` returns this document.\n";
  };
};
