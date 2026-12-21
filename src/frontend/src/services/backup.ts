import { getVaultKey } from "./auth";
import {
  type Ciphertext,
  decryptBytes,
  decryptJson,
  deriveVaultKey,
  encryptBytes,
  encryptJson,
} from "./crypto";
import {
  type EncryptedRecord,
  type RecordKind,
  type VaultMetadata,
  getVaultMetadata,
  listEncryptedRecords,
  putEncryptedRecords,
} from "./db";

const BACKUP_FORMAT = "pearly-encrypted-backup";
const BACKUP_VERSION = 1;
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const ALLOWED_KINDS = new Set<RecordKind>([
  "invoice",
  "invoice-file",
  "contact",
  "settings",
  "conversation",
]);

interface SerializedCiphertext {
  iv: number[];
  data: string;
}

interface SerializedBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  metadata: Omit<VaultMetadata, "check"> & {
    check: SerializedCiphertext;
  };
  records: Array<
    Omit<EncryptedRecord, "ciphertext"> & {
      ciphertext: SerializedCiphertext;
    }
  >;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
    );
  }
  return btoa(binary);
}

function fromBase64(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function serializeCiphertext(ciphertext: Ciphertext): SerializedCiphertext {
  return { iv: ciphertext.iv, data: toBase64(ciphertext.data) };
}

function parseCiphertext(value: unknown): Ciphertext {
  if (
    value === null ||
    typeof value !== "object" ||
    !("iv" in value) ||
    !Array.isArray(value.iv) ||
    value.iv.length !== 12 ||
    !value.iv.every(
      (byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255,
    ) ||
    !("data" in value) ||
    typeof value.data !== "string"
  ) {
    throw new Error("This backup contains invalid encrypted data.");
  }
  try {
    return { iv: value.iv, data: fromBase64(value.data) };
  } catch {
    throw new Error("This backup contains invalid encrypted data.");
  }
}

export async function createEncryptedBackup(): Promise<Blob> {
  const [metadata, records] = await Promise.all([
    getVaultMetadata(),
    listEncryptedRecords(),
  ]);
  if (!metadata) throw new Error("No local vault is set up in this browser.");
  const backup: SerializedBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    metadata: {
      ...metadata,
      check: serializeCiphertext(metadata.check),
    },
    records: records.map((record) => ({
      ...record,
      ciphertext: serializeCiphertext(record.ciphertext),
    })),
  };
  return new Blob([JSON.stringify(backup)], {
    type: "application/json;charset=utf-8",
  });
}

function isRecordKind(value: unknown): value is RecordKind {
  return typeof value === "string" && ALLOWED_KINDS.has(value as RecordKind);
}

export async function importEncryptedBackup(
  file: File,
  backupPassphrase: string,
): Promise<{ added: number; skipped: number }> {
  if (!file.name.toLowerCase().endsWith(".json")) {
    throw new Error("Choose a Pearly JSON backup file.");
  }
  if (file.size > MAX_BACKUP_BYTES) {
    throw new Error("This backup is larger than Pearly can import.");
  }
  let input: unknown;
  try {
    input = JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not a valid Pearly backup.");
  }
  if (
    input === null ||
    typeof input !== "object" ||
    !("format" in input) ||
    input.format !== BACKUP_FORMAT ||
    !("version" in input) ||
    input.version !== BACKUP_VERSION ||
    !("metadata" in input) ||
    !("records" in input) ||
    !Array.isArray(input.records)
  ) {
    throw new Error("This file is not a supported Pearly backup.");
  }

  const rawMetadata = input.metadata;
  if (
    rawMetadata === null ||
    typeof rawMetadata !== "object" ||
    !("version" in rawMetadata) ||
    rawMetadata.version !== 1 ||
    !("salt" in rawMetadata) ||
    !("check" in rawMetadata) ||
    !Array.isArray(rawMetadata.salt) ||
    !rawMetadata.salt.every(
      (byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255,
    )
  ) {
    throw new Error("This backup has invalid vault metadata.");
  }
  const salt = new Uint8Array(rawMetadata.salt);
  if (salt.length !== 16) {
    throw new Error("This backup has invalid vault metadata.");
  }
  const backupKey = await deriveVaultKey(backupPassphrase, salt);
  const backupMetadata: VaultMetadata = {
    id: "vault",
    version: 1,
    salt: Array.from(salt),
    check: parseCiphertext(rawMetadata.check),
  };
  let check: string;
  try {
    check = await decryptJson<string>(backupMetadata.check, backupKey);
  } catch {
    throw new Error(
      "That backup passphrase is incorrect or the backup is damaged.",
    );
  }
  if (check !== "pearly-local-vault-v1") {
    throw new Error("That backup passphrase is incorrect.");
  }

  const currentKey = getVaultKey();
  const currentIds = new Set(
    (await listEncryptedRecords()).map((record) => record.id),
  );
  const seenIds = new Set<string>();
  const imported: EncryptedRecord[] = [];
  let skipped = 0;
  for (const rawRecord of input.records) {
    if (
      rawRecord === null ||
      typeof rawRecord !== "object" ||
      !("id" in rawRecord) ||
      typeof rawRecord.id !== "string" ||
      rawRecord.id.trim() === "" ||
      !("kind" in rawRecord) ||
      !isRecordKind(rawRecord.kind) ||
      !("ciphertext" in rawRecord)
    ) {
      throw new Error("This backup contains an invalid record.");
    }
    if (seenIds.has(rawRecord.id)) {
      throw new Error("This backup contains duplicate records.");
    }
    seenIds.add(rawRecord.id);
    const sourceCiphertext = parseCiphertext(rawRecord.ciphertext);
    let ciphertext: Ciphertext;
    if (rawRecord.kind === "invoice-file") {
      const plaintext = await decryptBytes(sourceCiphertext, backupKey);
      if (currentIds.has(rawRecord.id)) {
        skipped += 1;
        continue;
      }
      ciphertext = await encryptBytes(plaintext, currentKey);
    } else {
      const plaintext = await decryptJson<unknown>(sourceCiphertext, backupKey);
      if (currentIds.has(rawRecord.id)) {
        skipped += 1;
        continue;
      }
      ciphertext = await encryptJson(plaintext, currentKey);
    }
    imported.push({
      id: rawRecord.id,
      kind: rawRecord.kind,
      ciphertext,
    });
    currentIds.add(rawRecord.id);
  }
  await putEncryptedRecords(imported);
  return { added: imported.length, skipped };
}
