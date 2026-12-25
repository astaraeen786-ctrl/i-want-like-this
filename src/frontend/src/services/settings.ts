import type { AppSettings } from "@/types";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const SETTINGS_RECORD_ID = "settings";

export function configuredAiEndpoint(
  settings: Pick<
    AppSettings,
    "aiProvider" | "cloudProvider" | "ollamaEndpoint"
  >,
): string {
  if (settings.aiProvider === "cloud") {
    return settings.cloudProvider === "gemini"
      ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions";
  }
  return settings.ollamaEndpoint.trim().replace(/\/+$/, "");
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  aiProvider: "ollama",
  cloudProvider: "gemini",
  cloudApiKey: "",
  ollamaEndpoint: "http://localhost:11434/api/chat",
  ollamaModel: "qwen2.5:3b",
  allowRemoteInvoiceProcessing: false,
  remoteInvoiceConsentEndpoint: null,
  invoicesSinceLastBackup: 0,
  lastBackupAt: null,
  backupNudgeDismissedAt: null,
};

export async function getAppSettings(): Promise<AppSettings> {
  const record = (await listEncryptedRecords("settings")).find(
    (item) => item.id === SETTINGS_RECORD_ID,
  );
  if (!record) return DEFAULT_APP_SETTINGS;
  const saved = await decryptJson<Partial<AppSettings>>(
    record.ciphertext,
    getVaultKey(),
  );
  const endpoint =
    typeof saved.ollamaEndpoint === "string"
      ? saved.ollamaEndpoint.trim().replace(/\/+$/, "")
      : DEFAULT_APP_SETTINGS.ollamaEndpoint;
  const consentEndpoint =
    typeof saved.remoteInvoiceConsentEndpoint === "string"
      ? saved.remoteInvoiceConsentEndpoint
      : null;
  const normalizedProvider = saved.aiProvider === "cloud" ? "cloud" : "ollama";
  const normalizedCloudProvider =
    saved.cloudProvider === "groq" ? "groq" : "gemini";
  const configuredEndpoint = configuredAiEndpoint({
    aiProvider: normalizedProvider,
    cloudProvider: normalizedCloudProvider,
    ollamaEndpoint: endpoint,
  });
  const consentMatchesEndpoint = consentEndpoint === configuredEndpoint;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...saved,
    aiProvider: saved.aiProvider === "cloud" ? "cloud" : "ollama",
    cloudProvider: saved.cloudProvider === "groq" ? "groq" : "gemini",
    cloudApiKey: typeof saved.cloudApiKey === "string" ? saved.cloudApiKey : "",
    ollamaEndpoint: endpoint,
    ollamaModel:
      typeof saved.ollamaModel === "string"
        ? saved.ollamaModel
        : DEFAULT_APP_SETTINGS.ollamaModel,
    allowRemoteInvoiceProcessing:
      saved.allowRemoteInvoiceProcessing === true && consentMatchesEndpoint,
    remoteInvoiceConsentEndpoint: consentMatchesEndpoint
      ? consentEndpoint
      : null,
    invoicesSinceLastBackup:
      typeof saved.invoicesSinceLastBackup === "number"
        ? saved.invoicesSinceLastBackup
        : 0,
    lastBackupAt:
      typeof saved.lastBackupAt === "number" ? saved.lastBackupAt : null,
    backupNudgeDismissedAt:
      typeof saved.backupNudgeDismissedAt === "number"
        ? saved.backupNudgeDismissedAt
        : null,
  };
}

export async function saveAppSettings(
  settings: AppSettings,
): Promise<AppSettings> {
  const endpoint = settings.ollamaEndpoint.trim().replace(/\/+$/, "");
  const selectedEndpoint = configuredAiEndpoint({
    aiProvider: settings.aiProvider,
    cloudProvider: settings.cloudProvider,
    ollamaEndpoint: endpoint,
  });
  const consentGiven =
    settings.allowRemoteInvoiceProcessing &&
    settings.remoteInvoiceConsentEndpoint === selectedEndpoint;
  const normalized: AppSettings = {
    aiProvider: settings.aiProvider === "cloud" ? "cloud" : "ollama",
    cloudProvider: settings.cloudProvider === "groq" ? "groq" : "gemini",
    cloudApiKey: settings.cloudApiKey.trim(),
    ollamaEndpoint: endpoint,
    ollamaModel: settings.ollamaModel.trim(),
    allowRemoteInvoiceProcessing: consentGiven,
    remoteInvoiceConsentEndpoint: consentGiven ? selectedEndpoint : null,
    invoicesSinceLastBackup: settings.invoicesSinceLastBackup,
    lastBackupAt: settings.lastBackupAt,
    backupNudgeDismissedAt: settings.backupNudgeDismissedAt,
  };
  if (!normalized.ollamaEndpoint || !normalized.ollamaModel) {
    throw new Error("Enter an AI endpoint and model name.");
  }
  await putEncryptedRecord({
    id: SETTINGS_RECORD_ID,
    kind: "settings",
    ciphertext: await encryptJson(normalized, getVaultKey()),
  });
  return normalized;
}
