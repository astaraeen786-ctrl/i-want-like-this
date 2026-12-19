import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export interface AssistantTurn {
    assistantMessage: Message;
    userMessage: Message;
}
export interface Cell {
    value: Value;
    name: string;
}
export interface Conversation {
    id: Id;
    title: string;
    owner: Principal;
    createdAt: Timestamp;
    updatedAt: Timestamp;
}
export interface ConversationSummary {
    id: Id;
    title: string;
    createdAt: Timestamp;
    updatedAt: Timestamp;
}
export interface ConversationWithMessages {
    messages: Array<Message>;
    conversation: Conversation;
}
export type Error_ = {
    __kind__: "FrontendOriginsNotConfigured";
    FrontendOriginsNotConfigured: null;
} | {
    __kind__: "MixedSsoSources";
    MixedSsoSources: {
        otherKeys: Array<string>;
        ssoKeys: Array<string>;
    };
} | {
    __kind__: "Stale";
    Stale: {
        ageNs: bigint;
    };
} | {
    __kind__: "MalformedCandid";
    MalformedCandid: null;
} | {
    __kind__: "AmbiguousAttribute";
    AmbiguousAttribute: {
        field: string;
        sources: Array<string>;
    };
} | {
    __kind__: "NoAttributes";
    NoAttributes: null;
} | {
    __kind__: "UnknownNonce";
    UnknownNonce: null;
} | {
    __kind__: "UntrustedSsoSource";
    UntrustedSsoSource: {
        domain: string;
    };
} | {
    __kind__: "MissingField";
    MissingField: string;
} | {
    __kind__: "FrontendOriginMismatch";
    FrontendOriginMismatch: {
        got: string;
        expected: Array<string>;
    };
};
export interface ExportInvoice {
    id: Id;
    tax: bigint;
    status: InvoiceStatus;
    total: bigint;
    invoiceDate: string;
    vendor: string;
}
export type Id = bigint;
export interface Invoice {
    id: Id;
    tax: bigint;
    total: bigint;
    owner: Principal;
    createdAt: Timestamp;
    fileHash: string;
    fileName: string;
    invoiceDate: string;
    updatedAt: Timestamp;
    approved: boolean;
    vendor: string;
    needsReview: boolean;
    items: Array<LineItem>;
}
export type InvoiceError = {
    __kind__: "notFound";
    notFound: null;
} | {
    __kind__: "notSignedIn";
    notSignedIn: null;
} | {
    __kind__: "notOwner";
    notOwner: null;
} | {
    __kind__: "extractionFailed";
    extractionFailed: string;
};
export interface InvoiceSummary {
    id: Id;
    status: InvoiceStatus;
    total: bigint;
    createdAt: Timestamp;
    fileName: string;
    invoiceDate: string;
    updatedAt: Timestamp;
    vendor: string;
}
export interface LineItem {
    description: string;
    quantity: bigint;
    unitPrice: bigint;
    amount: bigint;
}
export interface Message {
    id: Id;
    content: string;
    createdAt: Timestamp;
    role: MessageRole;
    conversationId: Id;
}
export interface OwnerContactView {
    hasSignInEmail: boolean;
    emailVerified: boolean;
    pendingEmail?: string;
    email: string;
    updatedAt: Timestamp;
    phone: string;
    phoneProvided: boolean;
}
export type Result = {
    __kind__: "ok";
    ok: OwnerContactView;
} | {
    __kind__: "err";
    err: OwnerError;
};
export type Result_1 = {
    __kind__: "ok";
    ok: Invoice;
} | {
    __kind__: "err";
    err: InvoiceError;
};
export type Result_2 = {
    __kind__: "ok";
    ok: AssistantTurn;
} | {
    __kind__: "err";
    err: AssistantError;
};
export type Result_3 = {
    __kind__: "ok";
    ok: VerificationRequest;
} | {
    __kind__: "err";
    err: OwnerError;
};
export type Result_4 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: Error_;
};
export interface Result__1 {
    hasMore: boolean;
    rows: Array<Array<Cell>>;
}
export type Timestamp = bigint;
export type Value = {
    __kind__: "int";
    int: bigint;
} | {
    __kind__: "nat";
    nat: bigint;
} | {
    __kind__: "float";
    float: number;
} | {
    __kind__: "bool";
    bool: boolean;
} | {
    __kind__: "null";
    null: null;
} | {
    __kind__: "text";
    text: string;
};
export interface VerificationRequest {
    contact: OwnerContactView;
    code: string;
}
export enum AssistantError {
    replyFailed = "replyFailed",
    notFound = "notFound",
    notSignedIn = "notSignedIn",
    notOwner = "notOwner",
    emptyMessage = "emptyMessage"
}
export enum InvoiceStatus {
    approved = "approved",
    needsReview = "needsReview",
    ready = "ready"
}
export enum MessageRole {
    user = "user",
    assistant = "assistant"
}
export enum OwnerError {
    wrongCode = "wrongCode",
    noPendingCode = "noPendingCode",
    codeExpired = "codeExpired",
    noEmail = "noEmail",
    invalidPhone = "invalidPhone",
    notSignedIn = "notSignedIn"
}
export enum UserRole {
    admin = "admin",
    user = "user",
    guest = "guest"
}
export interface backendInterface {
    /**
     * / Append a message to a caller-owned conversation.
     */
    appendMessage(conversationId: Id, role: MessageRole, content: string): Promise<Message>;
    /**
     * / Approve a caller-owned invoice.
     */
    approveInvoice(id: Id): Promise<Result_1>;
    assignCallerUserRole(user: Principal, role: UserRole): Promise<void>;
    /**
     * / Create a new conversation for the signed-in caller.
     */
    createConversation(): Promise<Conversation>;
    /**
     * / Delete a caller-owned conversation and its messages.
     */
    deleteConversation(id: Id): Promise<boolean>;
    execute(qJson: string): Promise<Result__1>;
    /**
     * / Behavioral API documentation for AI assistants (Markdown).
     */
    getApiDoc(): Promise<string>;
    getCallerUserRole(): Promise<UserRole>;
    /**
     * / Full message history of a caller-owned conversation, or null.
     */
    getConversation(id: Id): Promise<ConversationWithMessages | null>;
    /**
     * / Mint a short-lived inference key for the signed-in caller (frontend-direct
     * / path). Anonymous callers are rejected. Never returns the app's own key.
     */
    getInferenceCredentials(): Promise<{
        expiresAt: string;
        baseUrl: string;
        apiKey: string;
    }>;
    /**
     * / Fetch one caller-owned invoice.
     */
    getInvoice(id: Id): Promise<Result_1>;
    /**
     * / The caller's own saved contact details, or null when none is saved.
     */
    getOwnerContact(): Promise<OwnerContactView | null>;
    isCallerAdmin(): Promise<boolean>;
    /**
     * / Query. The caller's own approved invoices for CSV export, ordered by
     * / `invoiceDate` then `id`. Empty for anonymous callers.
     */
    listApprovedInvoicesForExport(): Promise<Array<ExportInvoice>>;
    /**
     * / List the caller's conversations, newest first.
     */
    listConversations(): Promise<Array<ConversationSummary>>;
    /**
     * / List the caller's own invoices, newest first.
     */
    listInvoices(): Promise<Array<InvoiceSummary>>;
    /**
     * / Issue a verification code for the caller's sign-in email. The success
     * / result includes the generated code so the signed-in owner can confirm it.
     */
    requestEmailVerification(): Promise<Result_3>;
    /**
     * / Save the caller's phone. The email comes from the sign-in verified email.
     */
    saveOwnerContact(phone: string): Promise<Result>;
    schema(): Promise<string>;
    /**
     * / Send a message to the personal business assistant in a caller-owned
     * / conversation. Appends the user message, calls the platform inference
     * / extension, then appends and returns the assistant reply.
     */
    sendAssistantMessage(conversationId: Id, content: string): Promise<Result_2>;
    /**
     * / Save corrections to a caller-owned invoice and re-run the check.
     */
    updateInvoice(id: Id, vendor: string, invoiceDate: string, items: Array<LineItem>, tax: bigint, total: bigint): Promise<Result_1>;
    /**
     * / Upload an invoice: store the record, extract fields via backend inference,
     * / run the arithmetic check, and return the created invoice.
     */
    uploadInvoice(fileName: string, fileHash: string, pdfText: string): Promise<Result_1>;
    /**
     * / Confirm the caller's email with a submitted code.
     */
    verifyOwnerEmail(code: string): Promise<Result>;
}
