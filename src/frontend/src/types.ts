export type Id = string;
export type Timestamp = number;

export const InvoiceStatus = {
  approved: "approved",
  needsReview: "needsReview",
  ready: "ready",
} as const;

export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

export const PaymentStatus = {
  draft: "draft",
  unpaid: "unpaid",
  paid: "paid",
} as const;

export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const CURRENCY_CODES = ["NPR", "INR", "USD"] as const;
export type Currency = (typeof CURRENCY_CODES)[number];

export interface LineItem {
  description: string;
  quantity: bigint;
  unitPrice: bigint;
  amount: bigint;
}

export interface Invoice {
  id: Id;
  invoiceNumber: string;
  referenceNumber: string;
  currency: Currency;
  paymentStatus: PaymentStatus;
  vendor: string;
  invoiceDate: string;
  items: LineItem[];
  tax: bigint;
  discount: bigint;
  total: bigint;
  reportedTotal: bigint;
  hasReportedTotal: boolean;
  needsReview: boolean;
  approved: boolean;
  fileName: string;
  fileType: string;
  pdfText: string;
  pdfBlob?: Blob;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type InvoiceSummary = Pick<
  Invoice,
  | "id"
  | "invoiceNumber"
  | "referenceNumber"
  | "currency"
  | "paymentStatus"
  | "vendor"
  | "invoiceDate"
  | "total"
  | "tax"
  | "discount"
  | "fileName"
  | "createdAt"
  | "updatedAt"
> & {
  status: InvoiceStatus;
  financialDiscrepancy?: bigint | null;
};

export type ExportInvoice = Pick<
  Invoice,
  | "id"
  | "invoiceNumber"
  | "currency"
  | "paymentStatus"
  | "vendor"
  | "invoiceDate"
  | "tax"
  | "discount"
  | "total"
  | "approved"
> & {
  status: InvoiceStatus;
};

export const MessageRole = {
  user: "user",
  assistant: "assistant",
} as const;

export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];

export interface Message {
  id: Id;
  conversationId: Id;
  content: string;
  createdAt: Timestamp;
  role: MessageRole;
}

export interface Conversation {
  id: Id;
  title: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ConversationSummary extends Conversation {
  userMessageCount: number;
}

export interface ConversationWithMessages {
  conversation: Conversation;
  messages: Message[];
}

export interface AssistantTurn {
  userMessage: Message;
  assistantMessage: Message;
  assistantSource?: "cloud" | "ollama" | "offline";
}

export interface ContactProfile {
  name: string;
  phone: string;
  email: string;
  paymentQrDataUrl: string;
  updatedAt: Timestamp;
}

export interface AssistantMemory {
  preferredName: string;
  language: string;
  tone: string;
  context: string[];
  updatedAt: Timestamp;
}

export type AiProvider = "auto" | "ollama" | "cloud";
export type CloudProvider = "gemini" | "groq";

export interface AppSettings {
  aiProvider: AiProvider;
  cloudProvider: CloudProvider;
  cloudApiKey: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  allowRemoteInvoiceProcessing: boolean;
  remoteInvoiceConsentEndpoint: string | null;
  invoicesSinceLastBackup: number;
  lastBackupAt: number | null;
  backupNudgeDismissedAt: number | null;
}

export interface InvoiceDraftUpdate {
  id: Id;
  currency: Currency;
  vendor: string;
  invoiceDate: string;
  items: LineItem[];
  tax: bigint;
  discount: bigint;
  total: bigint;
  reportedTotal?: bigint;
}

export interface InvoiceSharePayload {
  format: "pearly-invoice-share";
  version: 1;
  invoiceNumber: string;
  referenceNumber?: string;
  paymentQrDataUrl?: string;
  ownerWhatsApp?: string;
  currency: Currency;
  vendor: string;
  invoiceDate: string;
  items: LineItem[];
  tax: bigint;
  discount: bigint;
  total: bigint;
}
