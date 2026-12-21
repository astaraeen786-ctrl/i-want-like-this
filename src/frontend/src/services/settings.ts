import type { AppSettings } from "@/types";
import { getVaultKey } from "./auth";
import { decryptJson, encryptJson } from "./crypto";
import { listEncryptedRecords, putEncryptedRecord } from "./db";

const SETTINGS_RECORD_ID = "settings";

export const DEFAULT_APP_SETTINGS: AppSettings = {
  ollamaEndpoint: "http://localhost:11434/api/chat",
  ollamaModel: "qwen2.5:7b",
  allowRemoteInvoiceProcessing: false,
  remoteInvoiceConsentEndpoint: null,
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
  const consentMatchesEndpoint = consentEndpoint === endpoint;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...saved,
    ollamaEndpoint: endpoint,
    allowRemoteInvoiceProcessing:
      saved.allowRemoteInvoiceProcessing === true && consentMatchesEndpoint,
    remoteInvoiceConsentEndpoint: consentMatchesEndpoint
      ? consentEndpoint
      : null,
  };
}

export async function saveAppSettings(
  settings: AppSettings,
): Promise<AppSettings> {
  const endpoint = settings.ollamaEndpoint.trim().replace(/\/+$/, "");
  const consentGiven =
    settings.allowRemoteInvoiceProcessing &&
    settings.remoteInvoiceConsentEndpoint === endpoint;
  const normalized: AppSettings = {
    ollamaEndpoint: endpoint,
    ollamaModel: settings.ollamaModel.trim(),
    allowRemoteInvoiceProcessing: consentGiven,
    remoteInvoiceConsentEndpoint: consentGiven ? endpoint : null,
  };
  if (!normalized.ollamaEndpoint || !normalized.ollamaModel) {
    throw new Error("Enter an Ollama endpoint and model name.");
  }
  await putEncryptedRecord({
    id: SETTINGS_RECORD_ID,
    kind: "settings",
    ciphertext: await encryptJson(normalized, getVaultKey()),
  });
  return normalized;
}
