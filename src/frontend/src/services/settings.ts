import type { AppSettings } from "@/types";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const SETTINGS_RECORD_ID = "settings";
const LEGACY_DEFAULT_OLLAMA_MODEL = "qwen2.5:3b";

export function configuredAiEndpoint(
  settings: Pick<
    AppSettings,
    "aiProvider" | "cloudProvider" | "ollamaEndpoint"
  > &
    Partial<Pick<AppSettings, "cloudApiKey">>,
): string {
  if (
    settings.aiProvider === "cloud" ||
    (settings.aiProvider === "auto" && settings.cloudApiKey?.trim())
  ) {
    return settings.cloudProvider === "gemini"
      ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
      : "https://api.groq.com/openai/v1/chat/completions";
  }
  if (settings.aiProvider === "auto") return "/api/chat";
  return settings.ollamaEndpoint.trim().replace(/\/+$/, "");
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  aiProvider: "auto",
  cloudProvider: "gemini",
  cloudApiKey: "",
  ollamaEndpoint: "http://localhost:11434/api/chat",
  ollamaModel: "gemini-3.8-flash",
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
  const isPreviouslyUnconfiguredDefault =
    saved.aiProvider === "ollama" &&
    endpoint === DEFAULT_APP_SETTINGS.ollamaEndpoint &&
    saved.ollamaModel === LEGACY_DEFAULT_OLLAMA_MODEL &&
    !(typeof saved.cloudApiKey === "string" && saved.cloudApiKey.trim());
  const normalizedProvider =
    saved.aiProvider === "cloud" || saved.aiProvider === "auto"
      ? saved.aiProvider
      : isPreviouslyUnconfiguredDefault
        ? "auto"
        : "ollama";
  const normalizedCloudProvider =
    saved.cloudProvider === "groq" ? "groq" : "gemini";
  const configuredEndpoint = configuredAiEndpoint({
    aiProvider: normalizedProvider,
    cloudProvider: normalizedCloudProvider,
    ollamaEndpoint: endpoint,
    cloudApiKey: typeof saved.cloudApiKey === "string" ? saved.cloudApiKey : "",
  });
  const consentMatchesEndpoint = consentEndpoint === configuredEndpoint;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...saved,
    aiProvider: normalizedProvider,
    cloudProvider: saved.cloudProvider === "groq" ? "groq" : "gemini",
    cloudApiKey: typeof saved.cloudApiKey === "string" ? saved.cloudApiKey : "",
    ollamaEndpoint: endpoint,
    ollamaModel: isPreviouslyUnconfiguredDefault
      ? DEFAULT_APP_SETTINGS.ollamaModel
      : typeof saved.ollamaModel === "string"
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
    cloudApiKey: settings.cloudApiKey,
  });
  const consentGiven =
    settings.allowRemoteInvoiceProcessing &&
    settings.remoteInvoiceConsentEndpoint === selectedEndpoint;
  const normalized: AppSettings = {
    aiProvider:
      settings.aiProvider === "auto" || settings.aiProvider === "cloud"
        ? settings.aiProvider
        : "ollama",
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
