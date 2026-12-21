import { parseCents } from "@/lib/money";
import type { AppSettings, Conversation, Message, MessageRole } from "@/types";
import type { ExtractedInvoice } from "./localInvoices";

const SYSTEM_PROMPT =
  "You are Pearly, a helpful small-business assistant. Reply clearly and briefly in the language the user used. Return only JSON with one string field named response.";

const EXTRACTION_PROMPT =
  "Understand invoice text and commands in English, Hindi, Nepali, or Maithili. Extract invoice details and return only JSON with vendor (string), invoiceDate (YYYY-MM-DD string), items (array of description, integer quantity, unitPrice, amount), tax (decimal currency amount), discount (decimal currency amount), and total (decimal currency amount). Use empty strings, zero values, or an empty array for missing fields. Set each item amount to quantity multiplied by unitPrice. Do not invent details.";

export const OLLAMA_UNAVAILABLE_MESSAGE =
  "Pearly’s local AI is unavailable. Start Ollama and make sure the selected model is installed; you can still review invoices manually.";

export class OllamaUnavailableError extends Error {
  constructor() {
    super(OLLAMA_UNAVAILABLE_MESSAGE);
    this.name = "OllamaUnavailableError";
  }
}

export class RemoteInvoiceConsentRequiredError extends Error {
  constructor() {
    super(
      "Invoice text was not sent. Enable remote invoice processing in Assistant settings to use a non-local AI endpoint.",
    );
    this.name = "RemoteInvoiceConsentRequiredError";
  }
}

interface OllamaMessage {
  role: "system" | MessageRole;
  content: string;
}

interface OllamaResponse {
  message?: { content?: string };
  error?: string;
}

export function isLocalEndpoint(endpoint: string): boolean {
  try {
    const hostname = new URL(endpoint).hostname.toLowerCase();
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "::1"
    );
  } catch {
    return false;
  }
}

async function requestJson(
  messages: OllamaMessage[],
  settings: AppSettings,
): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 90_000);
  try {
    let response: Response;
    try {
      response = await fetch(settings.ollamaEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: settings.ollamaModel,
          messages,
          stream: false,
          format: "json",
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error("Ollama took too long to respond. Please try again.");
      }
      if (isLocalEndpoint(settings.ollamaEndpoint)) {
        throw new OllamaUnavailableError();
      }
      throw new Error(
        error instanceof Error
          ? `Could not connect to the configured AI endpoint: ${error.message}`
          : "Could not connect to the configured AI endpoint.",
      );
    }

    let result: OllamaResponse;
    try {
      result = (await response.json()) as OllamaResponse;
    } catch {
      throw new Error("The AI endpoint returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(
        result.error || `The AI endpoint returned status ${response.status}.`,
      );
    }
    const content = result.message?.content;
    if (!content) throw new Error("The AI endpoint returned an empty reply.");
    return content;
  } finally {
    window.clearTimeout(timeout);
  }
}

function parseResponse(content: string): string {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error("The AI reply was not valid JSON. Please try again.");
  }
  if (
    value === null ||
    typeof value !== "object" ||
    !("response" in value) ||
    typeof value.response !== "string"
  ) {
    throw new Error("The AI reply did not include a response.");
  }
  return value.response.trim();
}

export async function askAssistant(
  content: string,
  history: Message[],
  settings: AppSettings,
): Promise<string> {
  const messages: OllamaMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-16).map(({ role, content: message }) => ({
      role,
      content: message,
    })),
    { role: "user", content },
  ];
  try {
    return parseResponse(await requestJson(messages, settings));
  } catch (error) {
    if (error instanceof OllamaUnavailableError) return error.message;
    throw error;
  }
}

function amountToCents(value: unknown, fieldName: string): bigint {
  if (typeof value !== "number" && typeof value !== "string") {
    throw new Error(`The AI returned an invalid ${fieldName} amount.`);
  }
  const cents = parseCents(String(value));
  if (cents === null) {
    throw new Error(`The AI returned an invalid ${fieldName} amount.`);
  }
  return cents;
}

function parseQuantity(value: unknown): bigint {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    !/^\d+$/.test(String(value))
  ) {
    return 0n;
  }
  return BigInt(value);
}

export async function extractInvoiceData(
  text: string,
  settings: AppSettings,
): Promise<ExtractedInvoice | null> {
  if (!text.trim()) return null;
  if (
    !isLocalEndpoint(settings.ollamaEndpoint) &&
    (!settings.allowRemoteInvoiceProcessing ||
      settings.remoteInvoiceConsentEndpoint !==
        settings.ollamaEndpoint.trim().replace(/\/+$/, ""))
  ) {
    throw new RemoteInvoiceConsentRequiredError();
  }
  const content = await requestJson(
    [
      { role: "system", content: EXTRACTION_PROMPT },
      { role: "user", content: text },
    ],
    settings,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("The AI could not read this invoice. Review it manually.");
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("The AI returned invalid invoice details.");
  }
  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.items)) {
    throw new Error("The AI returned invalid invoice line items.");
  }
  const items = data.items.map((entry) => {
    if (entry === null || typeof entry !== "object") {
      throw new Error("The AI returned an invalid invoice line item.");
    }
    const item = entry as Record<string, unknown>;
    const quantity = parseQuantity(item.quantity);
    const unitPrice = amountToCents(item.unitPrice ?? 0, "unit price");
    return {
      description: typeof item.description === "string" ? item.description : "",
      quantity,
      unitPrice,
      amount: quantity * unitPrice,
    };
  });
  return {
    vendor: typeof data.vendor === "string" ? data.vendor : "",
    invoiceDate: typeof data.invoiceDate === "string" ? data.invoiceDate : "",
    items,
    tax: amountToCents(data.tax ?? 0, "tax"),
    discount: amountToCents(data.discount ?? 0, "discount"),
    total: amountToCents(data.total ?? 0, "total"),
  };
}

export function titleForConversation(content: string): string {
  const normalized = content.trim().replace(/\s+/g, " ");
  return normalized.length > 48
    ? `${normalized.slice(0, 45).trimEnd()}…`
    : normalized || "New chat";
}

export function conversationSummary(
  conversation: Conversation,
  messages: Message[],
): Conversation {
  const lastMessage = messages.at(-1);
  return {
    ...conversation,
    title:
      conversation.title === "New chat" && lastMessage?.role === "user"
        ? titleForConversation(lastMessage.content)
        : conversation.title,
    updatedAt: lastMessage?.createdAt ?? conversation.updatedAt,
  };
}
