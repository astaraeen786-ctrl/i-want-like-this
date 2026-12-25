import type {
  AssistantTurn,
  Conversation,
  ConversationSummary,
  ConversationWithMessages,
  Id,
  Message,
} from "@/types";
import {
  CLOUD_AI_CONSENT_MESSAGE,
  CLOUD_AI_UNAVAILABLE_MESSAGE,
  OllamaUnavailableError,
  askAssistant,
  conversationSummary,
} from "./aiAssistant";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import {
  deleteEncryptedRecord,
  listEncryptedRecords,
  putEncryptedRecord,
} from "./db";
import {
  filterInvoicesByActiveHistoryDate,
  listLocalInvoices,
} from "./localInvoices";
import { askLocalVaultAgent } from "./localVaultAgent";
import { getAppSettings } from "./settings";

function recordId(id: Id): string {
  return `conversation:${id}`;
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
): Promise<AssistantTurn> {
  const conversation = await loadConversation(conversationId);
  if (!conversation) throw new Error("That conversation could not be found.");
  const normalized = content.trim();
  if (!normalized) throw new Error("Type a question before sending.");

  const settings = await getAppSettings();
  const invoices = filterInvoicesByActiveHistoryDate(await listLocalInvoices());
  let reply: string;
  try {
    reply = await askAssistant(
      normalized,
      conversation.messages,
      settings,
      invoices,
      replyLanguage,
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    const localOnlyFallback =
      !settings.cloudApiKey.trim() &&
      (cause instanceof OllamaUnavailableError ||
        message === CLOUD_AI_UNAVAILABLE_MESSAGE ||
        message === CLOUD_AI_CONSENT_MESSAGE);
    if (!localOnlyFallback) throw cause;
    reply = askLocalVaultAgent(normalized, invoices, replyLanguage);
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
  return { userMessage, assistantMessage };
}
