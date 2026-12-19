import Principal "mo:core/Principal";

module {
  /// Signed Int nanoseconds from `Time.now()`.
  public type Timestamp = Int;

  /// Monotonic per-canister identifier for conversations and messages.
  public type Id = Nat;

  /// Who authored a message in a conversation thread.
  public type MessageRole = {
    #user;
    #assistant;
  };

  /// A saved chat thread owned by exactly one principal.
  /// `title` is derived from the first user message (truncated) at creation.
  public type Conversation = {
    id : Id;
    owner : Principal;
    title : Text;
    createdAt : Timestamp;
    updatedAt : Timestamp;
  };

  /// Lightweight row for the conversation sidebar (newest first).
  public type ConversationSummary = {
    id : Id;
    title : Text;
    createdAt : Timestamp;
    updatedAt : Timestamp;
  };

  /// One turn in a conversation thread.
  public type Message = {
    id : Id;
    conversationId : Id;
    role : MessageRole;
    content : Text;
    createdAt : Timestamp;
  };

  /// A conversation plus its full message history, oldest message first.
  public type ConversationWithMessages = {
    conversation : Conversation;
    messages : [Message];
  };

  // ---------------------------------------------------------------------------
  // Invoices
  // ---------------------------------------------------------------------------

  /// One extracted invoice line. Monetary values are integer cents (minor
  /// units) so the arithmetic check is exact; `quantity` is a whole count.
  /// `amount` is the line total in cents (quantity * unitPrice, as printed).
  public type LineItem = {
    description : Text;
    quantity : Nat;
    unitPrice : Int; // cents
    amount : Int; // cents
  };

  /// Derived status for the frontend badges:
  /// - `#approved` when `approved` is true ("Approved")
  /// - `#needsReview` when `needsReview` is true ("Needs review")
  /// - `#ready` otherwise ("Ready")
  public type InvoiceStatus = {
    #needsReview;
    #ready;
    #approved;
  };

  /// A stored invoice owned by exactly one principal.
  /// `invoiceDate` is `YYYY-MM-DD` (or empty when the AI could not read it).
  /// `fileHash` is the object-storage reference returned by the upload.
  /// `tax` and `total` are integer cents.
  public type Invoice = {
    id : Id;
    owner : Principal;
    vendor : Text;
    invoiceDate : Text;
    items : [LineItem];
    tax : Int; // cents
    total : Int; // cents
    needsReview : Bool;
    approved : Bool;
    fileName : Text;
    fileHash : Text;
    createdAt : Timestamp;
    updatedAt : Timestamp;
  };

  /// Lightweight row for the invoice list (newest first).
  public type InvoiceSummary = {
    id : Id;
    vendor : Text;
    invoiceDate : Text;
    total : Int; // cents
    status : InvoiceStatus;
    fileName : Text;
    createdAt : Timestamp;
    updatedAt : Timestamp;
  };

  /// One row of the CSV export: a caller-owned approved invoice with every
  /// field the CSV needs. Money stays integer cents; the frontend formats it.
  /// `status` is always `#approved` for rows returned by the export query.
  public type ExportInvoice = {
    id : Id;
    vendor : Text;
    invoiceDate : Text; // YYYY-MM-DD (or empty)
    tax : Int; // cents
    total : Int; // cents
    status : InvoiceStatus;
  };

  /// Failure modes for invoice methods.
  public type InvoiceError = {
    #notSignedIn;
    #notFound;
    #notOwner;
    #extractionFailed : Text;
  };

  // ---------------------------------------------------------------------------
  // Assistant (feature cap-assistant)
  //
  // The assistant reuses the existing `Conversation` / `Message` types and the
  // existing `conversations` / `messages` stable state. There is NO parallel
  // chat store: an assistant thread is the same conversation record, and its
  // turns are the same `Message` records with `role` `#user` / `#assistant`.
  //
  // Backend path: `sendAssistantMessage` appends the user message, calls the
  // platform inference extension (model alias "router") from the canister, then
  // appends and returns the assistant reply. The canister never calls an
  // external LLM over HTTP.
  // ---------------------------------------------------------------------------

  /// Failure modes for assistant methods.
  /// - `#notSignedIn`  caller is anonymous.
  /// - `#notFound`     the conversation id does not exist.
  /// - `#notOwner`     the conversation belongs to another principal.
  /// - `#emptyMessage` the trimmed user content is empty.
  /// - `#replyFailed`  the inference call failed to produce a reply.
  public type AssistantError = {
    #notSignedIn;
    #notFound;
    #notOwner;
    #emptyMessage;
    #replyFailed;
  };

  /// Result of one assistant exchange: the stored user message and the stored
  /// assistant reply, both already persisted in the conversation history.
  public type AssistantTurn = {
    userMessage : Message;
    assistantMessage : Message;
  };

  // ---------------------------------------------------------------------------
  // Owner contact linking + email verification (feature cap-owner-contact-verify)
  //
  // The owner email is NOT typed in: it comes from the signed-in user's
  // Internet Identity verified `email` attribute, captured by the authorization
  // extension's `onAttributesVerified` callback and stored per principal in the
  // NEW stable field `verifiedEmails : Map<Principal, Text>`.
  //
  // Stable state (all NEW fields need a NEW migration file; the applied
  // `00000000_000000.mo` and `20261219_180000.mo` stay frozen):
  //   - `verifiedEmails : Map<Principal, Text>`  sign-in verified email per principal
  //   - `ownerContacts  : Map<Principal, OwnerContact>`  saved phone + verified state
  //   - `emailCodes     : Map<Principal, EmailCode>`     pending verification code
  //
  // Only the email is verified with a code. The phone is saved and marked as
  // provided; it is never code-verified.
  // ---------------------------------------------------------------------------

  /// A principal's saved contact details.
  /// `email` is the sign-in verified email (empty when the identity has none).
  /// `emailVerified` is true only after the shown code was confirmed.
  /// `phoneProvided` is true once a valid phone number has been saved.
  public type OwnerContact = {
    phone : Text;
    email : Text;
    emailVerified : Bool;
    phoneProvided : Bool;
    updatedAt : Timestamp;
  };

  /// The caller's own contact view, rendered by the frontend.
  /// - `email` is the sign-in verified email; `hasSignInEmail` is false when the
  ///   identity supplied no verified email (the UI shows a clear state and the
  ///   owner can still save the phone).
  /// - `phone` is shown exactly as saved; `phoneProvided` marks it as provided.
  /// - `emailVerified` drives the "Verified" / "Not verified" badge.
  /// - `pendingEmail` is the address a code was last issued for (null when no
  ///   code is pending), so the UI can show which address awaits confirmation.
  public type OwnerContactView = {
    phone : Text;
    email : Text;
    hasSignInEmail : Bool;
    emailVerified : Bool;
    phoneProvided : Bool;
    updatedAt : Timestamp;
    pendingEmail : ?Text;
  };

  /// Failure modes for owner contact methods. Only reachable variants remain:
  /// - `#notSignedIn`   caller is anonymous.
  /// - `#invalidPhone`  phone failed format validation.
  /// - `#noEmail`       the identity has no verified email to verify.
  /// - `#noPendingCode` no verification code is pending for the caller.
  /// - `#wrongCode`     the submitted code does not match.
  /// - `#codeExpired`   the pending code has expired.
  /// Removed: `#invalidEmail` (email is no longer typed) and `#sendFailed`
  /// (the send path always succeeds and returns the code).
  public type OwnerError = {
    #notSignedIn;
    #invalidPhone;
    #noEmail;
    #noPendingCode;
    #wrongCode;
    #codeExpired;
  };

  /// A pending email verification code for one caller.
  /// `email` is the target address, `code` the 6-digit code, `expiresAt` the
  /// expiry Timestamp (10 minutes after issue), `attempts` the number of failed
  /// verification attempts so far.
  public type EmailCode = {
    email : Text;
    code : Text;
    expiresAt : Timestamp;
    attempts : Nat;
  };

  /// Success result of `requestEmailVerification`: the caller's contact view
  /// plus the generated code. The code is returned here so the signed-in owner
  /// can read it in the UI and enter it to complete verification. Email delivery
  /// is best-effort and never fails this request.
  public type VerificationRequest = {
    contact : OwnerContactView;
    code : Text;
  };
};
