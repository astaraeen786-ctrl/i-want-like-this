import type { AssistantMemory } from "@/types";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const MEMORY_RECORD_ID = "assistant-memory";
const MEMORY_LIMIT = 8;

export async function getAssistantMemory(): Promise<AssistantMemory> {
  const record = (await listEncryptedRecords("assistant-memory")).find(
    (item) => item.id === MEMORY_RECORD_ID,
  );
  if (!record) {
    return {
      preferredName: "",
      language: "",
      tone: "warm, relaxed, respectful, and concise",
      context: [],
      updatedAt: Date.now(),
    };
  }
  const saved = await decryptJson<Partial<AssistantMemory>>(
    record.ciphertext,
    getVaultKey(),
  );
  return {
    preferredName:
      typeof saved.preferredName === "string"
        ? saved.preferredName.slice(0, 80)
        : "",
    language: typeof saved.language === "string" ? saved.language : "",
    tone:
      typeof saved.tone === "string"
        ? saved.tone.slice(0, 120)
        : "warm, relaxed, respectful, and concise",
    context: Array.isArray(saved.context)
      ? saved.context
          .filter((entry): entry is string => typeof entry === "string")
          .slice(-MEMORY_LIMIT)
      : [],
    updatedAt:
      typeof saved.updatedAt === "number" ? saved.updatedAt : Date.now(),
  };
}

export async function saveAssistantMemory(
  memory: AssistantMemory,
): Promise<void> {
  const compact: AssistantMemory = {
    preferredName: memory.preferredName.trim().slice(0, 80),
    language: memory.language.slice(0, 40),
    tone: memory.tone.slice(0, 120),
    context: memory.context
      .map((entry) => entry.trim().slice(0, 180))
      .filter(Boolean)
      .slice(-MEMORY_LIMIT),
    updatedAt: Date.now(),
  };
  await putEncryptedRecord({
    id: MEMORY_RECORD_ID,
    kind: "assistant-memory",
    ciphertext: await encryptJson(compact, getVaultKey()),
  });
}
