import { formatCents, parseCents } from "@/lib/money";
import { sanitizePdfText } from "@/lib/pdf-text";
import type {
  AppSettings,
  AssistantMemory,
  Conversation,
  InvoiceSummary,
  Message,
  MessageRole,
} from "@/types";
import type { ExtractedInvoice } from "./localInvoices";
import { configuredAiEndpoint } from "./settings";

const SYSTEM_PROMPT =
  "You are Pearly, a sharp, warm, natural business manager. Address the user by their registered preferred first name naturally, not in every sentence. Always reply in the exact language and writing system the user uses: friendly Roman Hindi/Hinglish for Roman Hindi, Devanagari Hindi for Devanagari Hindi, and the user's language and script for Nepali, Maithili, Malayalam, or English. Follow explicit language requests. Keep replies concise and conversational; do not volunteer invoice totals, invoice lists, duplicate alerts, or other financial details unless asked or directly relevant. When invoice data is provided, use it as the source of truth and keep currencies separate. Never invent invoice details or call a bill overdue unless its due date is available. Return only JSON with one string field named response.";

const EXTRACTION_PROMPT =
  "Extract invoice details from the supplied text or image and return only one JSON object with exactly these fields: vendor (string), invoiceNumber (string), invoiceDate (YYYY-MM-DD string), currency (NPR, INR, or USD), items (array of objects with description (string), quantity (integer), and unitPrice (decimal string in minor units as '1250.50')), discount (decimal string), tax (decimal string), and printedTotal (decimal string). Never return floating-point numbers or integers in place of decimal strings. Use empty strings, zero decimal strings, or an empty array when absent. Do not infer or invent a printed total.";

export const OLLAMA_UNAVAILABLE_MESSAGE =
  "Pearly’s local AI is unavailable. Start Ollama and make sure the selected model is installed; you can still review invoices manually.";

export const CLOUD_AI_UNAVAILABLE_MESSAGE =
  "Add a cloud API key in Settings to use Pearly AI on this device.";
export const CLOUD_AI_CONSENT_MESSAGE =
  "Enable remote invoice processing in Settings before sending vault data to this cloud provider.";
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export class OllamaUnavailableError extends Error {
  constructor() {
    super(OLLAMA_UNAVAILABLE_MESSAGE);
    this.name = "OllamaUnavailableError";
  }
}

export class RemoteInvoiceConsentRequiredError extends Error {
  constructor() {
    super(
      "Invoice text was not sent. Enable remote AI consent in Settings before using a non-local endpoint.",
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

export type AssistantAiSource = "cloud" | "ollama" | "offline";

export interface AssistantAudioInput {
  audioBase64: string;
  audioMimeType: "audio/webm" | "audio/mp4";
}

interface AiReply {
  content: string;
  source: AssistantAiSource;
}

class CloudRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CloudRequestError";
  }
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine;
}

export async function pingBuiltInCloudAi(): Promise<void> {
  if (!isOnline()) return;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2_000);
  try {
    await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ping: true }),
      signal: controller.signal,
    });
  } catch {
    // The startup health check is informational and must not interrupt chat.
  } finally {
    window.clearTimeout(timeout);
  }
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
  timeoutMs = 90_000,
  remoteMessages: OllamaMessage[] = messages,
  audioInput?: AssistantAudioInput,
): Promise<AiReply> {
  const requestCloud = async (
    useBuiltInEndpoint: boolean,
    requestMessages: OllamaMessage[] = messages,
    audio?: AssistantAudioInput,
  ): Promise<string> => {
    if (audio && !useBuiltInEndpoint) {
      throw new Error(
        "Recorded voice questions require Automatic AI with Pearly's built-in cloud service.",
      );
    }
    if (!useBuiltInEndpoint && !settings.cloudApiKey.trim()) {
      throw new Error(CLOUD_AI_UNAVAILABLE_MESSAGE);
    }
    const controller = new AbortController();
    const cloudTimeoutMs = useBuiltInEndpoint
      ? Math.min(timeoutMs, 40_000)
      : timeoutMs;
    const timeout = window.setTimeout(() => controller.abort(), cloudTimeoutMs);
    const geminiModel = settings.ollamaModel.trim() || DEFAULT_GEMINI_MODEL;
    let response: Response;
    try {
      const endpoint = useBuiltInEndpoint
        ? "/api/chat"
        : settings.cloudProvider === "gemini"
          ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`
          : "https://api.groq.com/openai/v1/chat/completions";
      const systemText = requestMessages
        .filter((message) => message.role === "system")
        .map((message) => message.content)
        .join("\n");
      const contents = requestMessages
        .filter((message) => message.role !== "system")
        .map((message) => ({
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }],
        }));
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      let body: string;
      if (useBuiltInEndpoint) {
        body = JSON.stringify({
          messages: requestMessages,
          ...(audio
            ? {
                audioBase64: audio.audioBase64,
                audioMimeType: audio.audioMimeType,
              }
            : {}),
        });
      } else if (settings.cloudProvider === "gemini") {
        headers["x-goog-api-key"] = settings.cloudApiKey;
        body = JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents,
          generationConfig: { responseMimeType: "application/json" },
        });
      } else {
        headers.Authorization = `Bearer ${settings.cloudApiKey}`;
        body = JSON.stringify({
          model: settings.ollamaModel,
          messages: requestMessages,
          response_format: { type: "json_object" },
        });
      }
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
    } catch {
      window.clearTimeout(timeout);
      if (controller.signal.aborted) {
        throw new Error("The selected AI provider took too long to respond.");
      }
      throw new Error("Could not connect to the selected cloud AI provider.");
    }
    window.clearTimeout(timeout);
    let result: {
      reply?: string;
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string } | string;
    };
    try {
      result = (await response.json()) as typeof result;
    } catch {
      throw new Error("The AI endpoint returned an invalid response.");
    }
    if (!response.ok) {
      throw new CloudRequestError(
        useBuiltInEndpoint
          ? "Built-in Cloud AI is unavailable."
          : typeof result.error === "string"
            ? result.error
            : result.error?.message ||
              `The AI endpoint returned status ${response.status}.`,
        response.status,
      );
    }
    const content = useBuiltInEndpoint
      ? result.reply
      : settings.cloudProvider === "gemini"
        ? result.candidates?.[0]?.content?.parts
            ?.map((part) => part.text ?? "")
            .join("")
        : result.choices?.[0]?.message?.content;
    if (!content) throw new Error("The AI endpoint returned an empty reply.");
    return content;
  };

  const requestBuiltInCloudWithRetry = async (
    requestMessages: OllamaMessage[],
    audio?: AssistantAudioInput,
  ): Promise<string> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await requestCloud(true, requestMessages, audio);
      } catch (error) {
        if (
          attempt > 0 ||
          !(error instanceof CloudRequestError) ||
          ![429, 502, 503].includes(error.status)
        ) {
          throw error;
        }
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 200);
        });
      }
    }
  };

  const requestOllama = async (
    endpoint: string,
    model: string,
    timeoutDuration: number,
  ): Promise<string> => {
    const controller = new AbortController();
    const timeout = window.setTimeout(
      () => controller.abort(),
      timeoutDuration,
    );
    try {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            stream: false,
            format: "json",
          }),
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          throw new OllamaUnavailableError();
        }
        if (isLocalEndpoint(endpoint)) {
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
  };

  if (settings.aiProvider === "auto") {
    if (audioInput) {
      if (!isOnline()) {
        throw new Error("Voice replies need an internet connection.");
      }
      return {
        content: await requestBuiltInCloudWithRetry(remoteMessages, audioInput),
        source: "cloud",
      };
    }
    if (isOnline()) {
      try {
        return {
          content: await requestBuiltInCloudWithRetry(remoteMessages),
          source: "cloud",
        };
      } catch {
        // Network and provider failures continue to the local tier.
      }
    }
    return {
      content: await requestOllama(
        "http://localhost:11434/api/chat",
        "qwen2.5:3b",
        2_500,
      ),
      source: "ollama",
    };
  }

  if (settings.aiProvider === "cloud") {
    return { content: await requestCloud(false), source: "cloud" };
  }
  return {
    content: await requestOllama(
      settings.ollamaEndpoint,
      settings.ollamaModel,
      timeoutMs,
    ),
    source: "ollama",
  };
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
  invoices: InvoiceSummary[] = [],
  replyLanguage?: string,
  memory?: AssistantMemory,
): Promise<string> {
  return (
    await askAssistantWithMode(
      content,
      history,
      settings,
      invoices,
      replyLanguage,
      memory,
    )
  ).reply;
}

export async function askAssistantWithMode(
  content: string,
  history: Message[],
  settings: AppSettings,
  invoices: InvoiceSummary[] = [],
  replyLanguage?: string,
  memory?: AssistantMemory,
  audioInput?: AssistantAudioInput,
): Promise<{ reply: string; source: AssistantAiSource }> {
  const endpoint = configuredAiEndpoint(settings);
  const canShareVaultContext =
    isLocalEndpoint(endpoint) ||
    (settings.allowRemoteInvoiceProcessing &&
      settings.remoteInvoiceConsentEndpoint === endpoint);
  if (
    settings.aiProvider !== "auto" &&
    !isLocalEndpoint(endpoint) &&
    !canShareVaultContext
  ) {
    throw new Error(CLOUD_AI_CONSENT_MESSAGE);
  }
  const invoiceSummary = JSON.stringify(
    invoices.map((invoice) => ({
      invoiceNumber: invoice.invoiceNumber,
      vendor: invoice.vendor || "Unknown vendor",
      date: invoice.invoiceDate || null,
      approvalStatus: invoice.status,
      paymentStatus: invoice.paymentStatus,
      currency: invoice.currency,
      formattedTotal: formatCents(invoice.total, invoice.currency),
      referenceNumber: invoice.referenceNumber || null,
      mathMismatch:
        invoice.financialDiscrepancy !== null &&
        invoice.financialDiscrepancy !== undefined &&
        invoice.financialDiscrepancy !== 0n,
      formattedDiscrepancy:
        invoice.financialDiscrepancy === null ||
        invoice.financialDiscrepancy === undefined ||
        invoice.financialDiscrepancy === 0n
          ? null
          : formatCents(invoice.financialDiscrepancy, invoice.currency),
    })),
  );
  const requestedOrPreferredLanguage = replyLanguage || memory?.language;
  const languageInstruction =
    requestedOrPreferredLanguage === "Maithili"
      ? "Reply in Maithili."
      : requestedOrPreferredLanguage
        ? `Reply in ${requestedOrPreferredLanguage}.`
        : "";
  const memoryContext = memory
    ? `Encrypted personal memory (use only when relevant): ${JSON.stringify({
        preferredName: memory.preferredName,
        language: memory.language,
        tone: memory.tone,
        context: memory.context,
      })}`
    : "";
  const messages: OllamaMessage[] = [
    {
      role: "system",
      content: `${SYSTEM_PROMPT}\n${languageInstruction}\n${memoryContext}\nLive decrypted vault invoices (JSON array):\n${invoiceSummary}`,
    },
    ...history.slice(-16).map(({ role, content: message }) => ({
      role,
      content: message,
    })),
    { role: "user", content },
  ];
  const remoteMessages = canShareVaultContext
    ? messages
    : [
        {
          role: "system" as const,
          content: `${SYSTEM_PROMPT}\n${languageInstruction}\nInvoice context and saved personal details have not been shared. Do not guess or invent invoice details.`,
        },
        { role: "user" as const, content },
      ];
  const timeoutMs = settings.aiProvider === "ollama" ? 15_000 : 90_000;
  const result = await requestJson(
    messages,
    settings,
    timeoutMs,
    remoteMessages,
    audioInput,
  );
  try {
    return { reply: parseResponse(result.content), source: result.source };
  } catch (cause) {
    if (settings.aiProvider !== "auto" || result.source !== "cloud")
      throw cause;
    const localSettings: AppSettings = {
      ...settings,
      aiProvider: "ollama",
      ollamaEndpoint: "http://localhost:11434/api/chat",
      ollamaModel: "qwen2.5:3b",
    };
    const localResult = await requestJson(messages, localSettings, 2_500);
    return { reply: parseResponse(localResult.content), source: "ollama" };
  }
}

function amountToCents(value: unknown, fieldName: string): bigint {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`The AI returned an invalid ${fieldName} amount.`);
  }
  if (typeof value === "number") {
    throw new Error(`The AI returned a floating-point ${fieldName}.`);
  }
  const parsed = parseCents(value);
  if (parsed === null || parsed < 0n) {
    throw new Error(`The AI returned an invalid ${fieldName} amount.`);
  }
  return parsed;
}

function parseQuantity(value: unknown): bigint {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    !/^\d+$/.test(String(value))
  ) {
    throw new Error("The AI returned an invalid invoice item quantity.");
  }
  return BigInt(value);
}

export async function extractInvoiceData(
  text: string,
  settings: AppSettings,
): Promise<ExtractedInvoice | null> {
  if (!text.trim()) return null;
  const endpoint = configuredAiEndpoint(settings);
  const remoteConsentMatches =
    settings.allowRemoteInvoiceProcessing &&
    settings.remoteInvoiceConsentEndpoint === endpoint;
  const canSendInvoiceRemotely =
    isLocalEndpoint(endpoint) || remoteConsentMatches;
  if (settings.aiProvider !== "auto" && !canSendInvoiceRemotely) {
    throw new RemoteInvoiceConsentRequiredError();
  }
  const messages: OllamaMessage[] = [
    { role: "system", content: EXTRACTION_PROMPT },
    { role: "user", content: text },
  ];
  const parseInvoice = (content: string): ExtractedInvoice => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error(
        "The AI could not read this invoice. Review it manually.",
      );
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
        description:
          typeof item.description === "string"
            ? sanitizePdfText(item.description)
            : "",
        quantity,
        unitPrice,
        amount: quantity * unitPrice,
      };
    });
    const currency = data.currency;
    return {
      vendor:
        typeof data.vendor === "string" ? sanitizePdfText(data.vendor) : "",
      invoiceNumber:
        typeof data.invoiceNumber === "string"
          ? sanitizePdfText(data.invoiceNumber)
          : "",
      currency:
        currency === "NPR" || currency === "INR" || currency === "USD"
          ? currency
          : undefined,
      invoiceDate:
        typeof data.invoiceDate === "string"
          ? sanitizePdfText(data.invoiceDate)
          : "",
      items,
      tax: amountToCents(data.tax ?? 0, "tax"),
      discount: amountToCents(data.discount ?? 0, "discount"),
      total: amountToCents(
        data.printedTotal ?? data.total ?? 0,
        "printed total",
      ),
    };
  };
  const requestSettings: AppSettings =
    settings.aiProvider === "auto" && !canSendInvoiceRemotely
      ? {
          ...settings,
          aiProvider: "ollama",
          ollamaEndpoint: "http://localhost:11434/api/chat",
          ollamaModel: "qwen2.5:3b",
        }
      : settings;
  const result = await requestJson(
    messages,
    requestSettings,
    settings.aiProvider === "auto" && !canSendInvoiceRemotely ? 2_500 : 90_000,
  );
  try {
    return parseInvoice(result.content);
  } catch (cause) {
    if (settings.aiProvider !== "auto" || result.source !== "cloud")
      throw cause;
    const localResult = await requestJson(
      messages,
      {
        ...settings,
        aiProvider: "ollama",
        ollamaEndpoint: "http://localhost:11434/api/chat",
        ollamaModel: "qwen2.5:3b",
      },
      2_500,
    );
    return parseInvoice(localResult.content);
  }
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
