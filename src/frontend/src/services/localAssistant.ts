import type {
  AssistantMemory,
  AssistantTurn,
  Conversation,
  ConversationSummary,
  ConversationWithMessages,
  Id,
  Message,
} from "@/types";
import {
  type AssistantAudioInput,
  CLOUD_AI_CONSENT_MESSAGE,
  CLOUD_AI_UNAVAILABLE_MESSAGE,
  OllamaUnavailableError,
  askAssistantWithMode,
  conversationSummary,
} from "./aiAssistant";
import { getAssistantMemory, saveAssistantMemory } from "./assistantMemory";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import {
  deleteEncryptedRecord,
  listEncryptedRecords,
  putEncryptedRecord,
} from "./db";
import { getLocalContact, saveLocalContact } from "./localContacts";
import {
  filterInvoicesByActiveHistoryDate,
  listLocalInvoices,
} from "./localInvoices";
import { askLocalVaultAgent } from "./localVaultAgent";
import { getAppSettings } from "./settings";

function recordId(id: Id): string {
  return `conversation:${id}`;
}

function usablePreferredName(name: string | undefined): string {
  const cleaned = name?.trim().replace(/[.。]+$/u, "") ?? "";
  return /^admin$/iu.test(cleaned) ? "" : cleaned.slice(0, 80);
}

function nameCorrectionReply(name: string, language: string): string {
  if (language === "Hindi") {
    return `माफ़ कीजिए, ${name} — अब से मैं आपको ${name} कहकर बुलाऊँगा।`;
  }
  if (language === "Nepali") {
    return `माफ गर्नुहोस्, ${name} — अबदेखि म तपाईंलाई ${name} भनेर सम्बोधन गर्नेछु।`;
  }
  if (language === "Maithili") {
    return `क्षम करू, ${name} — आब सँ हम अहाँके ${name} कहब।`;
  }
  if (language === "Malayalam") {
    return `ക്ഷമിക്കണം, ${name} — ഇനി മുതൽ ഞാൻ നിങ്ങളെ ${name} എന്ന് വിളിക്കും.`;
  }
  return `I’m sorry about that, ${name} — I’ll use ${name} from now on.`;
}

function nameClarificationReply(language: string): string {
  if (language === "Hindi") return "माफ़ कीजिए। मैं आपको किस नाम से बुलाऊँ?";
  if (language === "Nepali") return "माफ गर्नुहोस्। म तपाईंलाई के नामले बोलाऊँ?";
  if (language === "Maithili") return "क्षम करू। हम अहाँके कोन नाम सँ बजाबी?";
  if (language === "Malayalam") {
    return "ക്ഷമിക്കണം. നിങ്ങളെ ഏത് പേരിലാണ് വിളിക്കേണ്ടത്?";
  }
  return "I’m sorry about that. What name would you like me to use?";
}

async function saveConversation(
  value: ConversationWithMessages,
): Promise<void> {
  await putEncryptedRecord({
    id: recordId(value.conversation.id),
    kind: "conversation",
    ciphertext: await encryptJson(value, getVaultKey()),
  });
}

async function loadConversation(
  id: Id,
): Promise<ConversationWithMessages | null> {
  const record = (await listEncryptedRecords("conversation")).find(
    (item) => item.id === recordId(id),
  );
  return record
    ? decryptJson<ConversationWithMessages>(record.ciphertext, getVaultKey())
    : null;
}

export async function listLocalConversations(): Promise<ConversationSummary[]> {
  const records = await listEncryptedRecords("conversation");
  const conversations = await Promise.all(
    records.map(async (record) => {
      const value = await decryptJson<ConversationWithMessages>(
        record.ciphertext,
        getVaultKey(),
      );
      return conversationSummary(value.conversation, value.messages);
    }),
  );
  return conversations.sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function createLocalConversation(): Promise<Conversation> {
  const now = Date.now();
  const conversation: Conversation = {
    id: crypto.randomUUID(),
    title: "New chat",
    createdAt: now,
    updatedAt: now,
  };
  await saveConversation({ conversation, messages: [] });
  return conversation;
}

export async function getLocalConversation(
  id: Id,
): Promise<ConversationWithMessages | null> {
  return loadConversation(id);
}

export async function deleteLocalConversation(id: Id): Promise<boolean> {
  await deleteEncryptedRecord(recordId(id));
  return true;
}

export async function sendLocalAssistantMessage(
  conversationId: Id,
  content: string,
  replyLanguage?: string,
  audioInput?: AssistantAudioInput,
): Promise<AssistantTurn> {
  const conversation = await loadConversation(conversationId);
  if (!conversation) throw new Error("That conversation could not be found.");
  const normalized = content.trim();
  if (!normalized) throw new Error("Type a question before sending.");

  const settings = await getAppSettings();
  if (audioInput && settings.aiProvider !== "auto") {
    throw new Error(
      "Recorded voice questions require Automatic AI with Pearly's built-in cloud service.",
    );
  }
  const invoices = filterInvoicesByActiveHistoryDate(await listLocalInvoices());
  const [storedMemory, contact] = await Promise.all([
    getAssistantMemory(),
    getLocalContact(),
  ]);
  let memory: AssistantMemory = {
    ...storedMemory,
    preferredName:
      usablePreferredName(contact?.name) ||
      usablePreferredName(storedMemory.preferredName),
  };
  const rejectedName =
    /\b(?:i am|i['’]m)\s+not\s+[\p{L}\p{M}][\p{L}\p{M}'’-]*/iu.test(normalized);
  const correctedName = normalized.match(
    /\b(?:my name is|i am|i['’]m)\s+(?!not\b)([\p{L}\p{M}][\p{L}\p{M}'’-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'’-]*){0,2})/iu,
  )?.[1];
  if (correctedName) {
    const name = correctedName.trim().slice(0, 80);
    memory = { ...memory, preferredName: name };
    await saveAssistantMemory(memory);
    await saveLocalContact(
      contact?.phone ?? "",
      contact?.email ?? "",
      contact?.paymentQrDataUrl ?? "",
      name,
    );
    const createdAt = Date.now();
    const userMessage: Message = {
      id: crypto.randomUUID(),
      conversationId,
      content: normalized,
      createdAt,
      role: "user",
    };
    const assistantMessage: Message = {
      id: crypto.randomUUID(),
      conversationId,
      content: nameCorrectionReply(name, replyLanguage ?? memory.language),
      createdAt: Date.now(),
      role: "assistant",
    };
    const messages = [...conversation.messages, userMessage, assistantMessage];
    await saveConversation({
      conversation: conversationSummary(conversation.conversation, messages),
      messages,
    });
    return { userMessage, assistantMessage };
  }
  if (rejectedName) {
    const createdAt = Date.now();
    const userMessage: Message = {
      id: crypto.randomUUID(),
      conversationId,
      content: normalized,
      createdAt,
      role: "user",
    };
    const assistantMessage: Message = {
      id: crypto.randomUUID(),
      conversationId,
      content: nameClarificationReply(replyLanguage ?? memory.language),
      createdAt: Date.now(),
      role: "assistant",
    };
    const messages = [...conversation.messages, userMessage, assistantMessage];
    await saveConversation({
      conversation: conversationSummary(conversation.conversation, messages),
      messages,
    });
    return { userMessage, assistantMessage };
  }

  const languagePreference = normalized.match(
    /\b(?:i prefer|please use|speak to me in|reply in)\s+(English|Hindi|Nepali|Maithili|Malayalam)\b/i,
  )?.[1];
  const context =
    /\b(?:remember that|i prefer|my business|i run|i own|we run)\b/i.test(
      normalized,
    )
      ? normalized.slice(0, 180)
      : null;
  memory = {
    ...memory,
    language: languagePreference ?? memory.language,
    tone: /\b(?:casual|relaxed|friendly)\b/i.test(normalized)
      ? "warm, relaxed, respectful, and concise"
      : /\b(?:formal|professional)\b/i.test(normalized)
        ? "warm, professional, respectful, and concise"
        : memory.tone,
    context: context
      ? [...memory.context.filter((entry) => entry !== context), context].slice(
          -8,
        )
      : memory.context,
  };
  await saveAssistantMemory(memory);
  let reply: string;
  let assistantMode: "live" | "ollama" | "vault" = "vault";
  if (
    typeof navigator !== "undefined" &&
    !navigator.onLine &&
    settings.aiProvider !== "auto"
  ) {
    reply = askLocalVaultAgent(normalized, invoices, replyLanguage, memory);
  } else {
    try {
      const result = await askAssistantWithMode(
        normalized,
        conversation.messages,
        settings,
        invoices,
        replyLanguage,
        memory,
        audioInput,
      );
      reply = result.reply;
      assistantMode = result.mode;
    } catch (cause) {
      if (audioInput) throw cause;
      const message = cause instanceof Error ? cause.message : "";
      const canUseLocalVault =
        settings.aiProvider === "auto" ||
        settings.aiProvider === "ollama" ||
        cause instanceof OllamaUnavailableError ||
        message === CLOUD_AI_UNAVAILABLE_MESSAGE ||
        message === CLOUD_AI_CONSENT_MESSAGE ||
        /could not connect|took too long to respond/i.test(message);
      if (!canUseLocalVault) throw cause;
      reply = askLocalVaultAgent(normalized, invoices, replyLanguage, memory);
      assistantMode = "vault";
    }
  }
  const createdAt = Date.now();
  const userMessage: Message = {
    id: crypto.randomUUID(),
    conversationId,
    content: normalized,
    createdAt,
    role: "user",
  };
  const assistantMessage: Message = {
    id: crypto.randomUUID(),
    conversationId,
    content: reply,
    createdAt: Date.now(),
    role: "assistant",
  };
  const messages = [...conversation.messages, userMessage, assistantMessage];
  const updatedConversation = conversationSummary(
    conversation.conversation,
    messages,
  );
  await saveConversation({
    conversation: updatedConversation,
    messages,
  });
  return { userMessage, assistantMessage, assistantMode };
}
